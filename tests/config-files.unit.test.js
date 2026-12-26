import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createTempDirectory } from "./temp-directory";

const require = createRequire(import.meta.url);
const { setGlobalOptions, resetGlobalOptions } = require("../bin/cli/utils/global-options");
const { CONFIG_FILES } = require("../bin/cli/config-files-data");
const {
  applyConfigFile,
  planConfigFiles,
  checkConfigFileStatus,
  validateConfigIds,
} = require("../bin/cli/config-files");

describe("config files", () => {
  let dir;
  const file = (name) => path.join(dir, name);
  const read = (name) => fs.readFileSync(file(name), "utf8");
  const config = (id) => CONFIG_FILES.find((entry) => entry.id === id);
  function apply(id, selected = [id]) {
    const existing = new Set(
      checkConfigFileStatus(dir)
        .filter((entry) => entry.exists)
        .map((entry) => entry.id),
    );
    return applyConfigFile(config(id), dir, planConfigFiles(dir, selected, existing));
  }
  beforeEach(() => {
    dir = createTempDirectory();
  });
  afterEach(resetGlobalOptions);

  it("利用可能な設定 ID だけを許可する", () => {
    expect(() => validateConfigIds(["typescript", "vitest"])).not.toThrow();
    for (const ids of [["missing-config"], ["oxc", "biome"]]) {
      expect(() => validateConfigIds(ids)).toThrow('process.exit unexpectedly called with "1"');
    }
  });

  it("一時プロジェクト上で既存設定と別拡張子を報告する", () => {
    fs.writeFileSync(file("tsconfig.json"), "{}");
    fs.writeFileSync(file("vite.config.mts"), "export default {}");
    const status = checkConfigFileStatus(dir);
    expect(status).toContainEqual(expect.objectContaining({ id: "typescript", exists: true }));
    expect(status).toContainEqual(
      expect.objectContaining({ id: "vite", destination: "vite.config.mts", exists: true }),
    );
    expect(status.some((entry) => !entry.exists)).toBe(true);
  });

  it("dry-run では作成と更新を区別し、どちらも書き込まない", () => {
    setGlobalOptions({ dryRun: true, overwrite: true });
    expect(apply("typescript")).toMatchObject({
      dryRun: true,
      wouldCreate: true,
      wouldUpdate: false,
    });
    expect(fs.existsSync(file("tsconfig.json"))).toBe(false);
    fs.writeFileSync(file("tsconfig.json"), "{}");
    expect(apply("typescript")).toMatchObject({
      dryRun: true,
      wouldCreate: false,
      wouldUpdate: true,
    });
    expect(read("tsconfig.json")).toBe("{}");
  });

  it.each([
    [undefined, false],
    ["", false],
    ["dist/\n", true],
  ])("Biome は空でない .gitignore だけを利用する: %j", (ignore, enabled) => {
    if (ignore !== undefined) fs.writeFileSync(file(".gitignore"), ignore);
    expect(apply("biome").success).toBe(true);
    expect(read("biome.jsonc")).toContain(`"useIgnoreFile": ${enabled}`);
  });

  it.each([
    [["typescript"], ["node"]],
    [
      ["typescript", "vitest"],
      ["node", "vitest/globals"],
    ],
  ])("生成する型定義は選択した設定に合わせる: %j", (selected, types) => {
    expect(apply("typescript", selected).success).toBe(true);
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toEqual(types);
  });

  it("独自 Vite 設定を隠す Vitest 設定やグローバル型は作らない", () => {
    fs.writeFileSync(file("vite.config.mts"), "export default {test: {globals: false}}");
    expect(apply("vitest")).toMatchObject({
      skipped: true,
      warning: expect.stringContaining("vite.config.mts"),
    });
    expect(fs.existsSync(file("vitest.config.ts"))).toBe(false);
    apply("typescript", ["typescript", "vitest"]);
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toEqual(["node"]);
  });

  it("CLI 生成済みの Vitest 設定なら改行コードや Vite 設定によらずグローバル型を含める", () => {
    apply("vitest");
    fs.writeFileSync(file("vitest.config.ts"), read("vitest.config.ts").replace(/\r?\n/g, "\r\n"));
    fs.writeFileSync(file("vite.config.ts"), "export default {}");
    apply("typescript");
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toContain("vitest/globals");
  });

  it("グローバル型の案内は既存設定に型がない場合だけ表示する", () => {
    fs.writeFileSync(file("tsconfig.json"), "{}");
    expect(planConfigFiles(dir, ["vitest"]).warning).toContain("vitest/globals");
    fs.writeFileSync(file("tsconfig.json"), '{"compilerOptions":{"types":["vitest/globals"]}}');
    expect(planConfigFiles(dir, ["vitest"]).warning).toBeUndefined();
    fs.writeFileSync(file("tsconfig.json"), "{");
    expect(() => planConfigFiles(dir, ["typescript"])).toThrow("tsconfig.json");
  });

  it("独自の Vitest 設定ではグローバル型を仮定しない", () => {
    fs.writeFileSync(file("vitest.config.ts"), "export default {test:{globals:false}}");
    apply("typescript", ["typescript", "vitest"]);
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toEqual(["node"]);
  });

  it("同名の Vite 設定の置換予定をプレビューに反映し、別拡張子なら維持する", () => {
    fs.writeFileSync(file("vite.config.ts"), "export default { plugins: [] }");
    setGlobalOptions({ dryRun: true, overwrite: true });
    expect(apply("vitest", ["vitest", "vite"])).toMatchObject({ wouldCreate: true });
    fs.renameSync(file("vite.config.ts"), file("vite.config.mts"));
    expect(apply("vitest", ["vitest", "vite"])).toMatchObject({ skipped: true });
  });

  it.each([
    ["oxc", "oxlint.config.ts"],
    ["vite", "vite.config.mts"],
  ])("上書きでも別名の設定を保持: %s", (id, name) => {
    fs.writeFileSync(file(name), "export default {}");
    setGlobalOptions({ overwrite: true });
    expect(apply(id)).toMatchObject({ success: true, skipped: true, file: name });
    expect(read(name)).toBe("export default {}");
    expect(fs.existsSync(file(config(id).destination))).toBe(false);
  });

  it("上書き指定でも設定ファイルと同名のディレクトリは拒否する", () => {
    fs.mkdirSync(file("tsconfig.json"));
    setGlobalOptions({ overwrite: true });
    expect(apply("typescript")).toMatchObject({
      success: false,
      error: expect.stringContaining("通常ファイルではありません"),
    });
  });

  it("設定ファイルの source 不備を失敗結果として返す", () => {
    for (const source of [undefined, file("missing")]) {
      expect(applyConfigFile({ source, destination: "missing.txt" }, dir)).toMatchObject({
        success: false,
        file: "missing.txt",
      });
    }
  });
});
