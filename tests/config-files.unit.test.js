import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createTestProject, writeSolution } from "./temp-directory";

const require = createRequire(import.meta.url);
const { planConfigFiles } = require("../bin/cli/config-plan");
const {
  applyConfigFile,
  checkConfigFileStatus,
  validateConfigIds,
} = require("../bin/cli/config-files");

describe("config files", () => {
  let dir, file, read, options;
  function apply(id, selected = [id]) {
    const plan = planConfigFiles(
      dir,
      selected,
      checkConfigFileStatus(dir, options),
      options.dryRun,
    );
    return applyConfigFile(
      plan.files.find((entry) => entry.id === id),
      dir,
      plan,
    );
  }
  beforeEach(() => {
    ({ dir, file, read } = createTestProject());
    options = {};
  });

  it("利用可能な設定 ID だけを許可する", () => {
    expect(() => validateConfigIds(["typescript", "vitest"])).not.toThrow();
    expect(() => validateConfigIds(["missing-config"])).toThrow("無効な設定ファイルID");
    expect(() => validateConfigIds(["oxc", "biome"])).toThrow("同時に選択できません");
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
    options = { dryRun: true, overwrite: true };
    expect(apply("typescript")).toMatchObject({
      dryRun: true,
      action: "create",
    });
    expect(fs.existsSync(file("tsconfig.json"))).toBe(false);
    fs.writeFileSync(file("tsconfig.json"), "{}");
    expect(apply("typescript")).toMatchObject({
      dryRun: true,
      action: "overwrite",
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

  it("Vitest の生成済み設定を検出したときだけ Biome にテスト用グローバルを追加する", () => {
    const biome = () => JSON.parse(planConfigFiles(dir, ["biome"]).files[0].content);
    expect(biome().overrides).toBeUndefined();
    apply("vitest");
    expect(biome().overrides[0].javascript.globals).toEqual(
      expect.arrayContaining(["test", "expect", "beforeEach", "vi"]),
    );
    fs.writeFileSync(file("vitest.config.ts"), "export default {test:{globals:false}}");
    expect(biome().overrides).toBeUndefined();
  });

  it("dry-run でも新規 .gitignore を反映した Biome 設定を計画する", () => {
    const plan = planConfigFiles(dir, ["biome", "gitignore"], undefined, true);
    expect(plan.files[0].content).toContain('"useIgnoreFile": true');
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("複数の設定がある場合は Vite と Vitest それぞれの探索順を使う", () => {
    fs.writeFileSync(file("vite.config.ts"), "export default {}");
    fs.writeFileSync(file("vite.config.js"), "export default {}");
    fs.writeFileSync(file("vitest.config.js"), "export default {test:{globals:false}}");
    fs.copyFileSync(
      path.resolve(import.meta.dirname, "../vitest.config.base.mts"),
      file("vitest.config.mts"),
    );
    options = { overwrite: true };
    expect(apply("vite")).toMatchObject({ action: "keep", file: "vite.config.js" });
    apply("typescript");
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toContain("vitest/globals");
  });

  it("Vitest のフォールバック先を Vite 本体の探索順で誤判定しない", () => {
    fs.copyFileSync(
      path.resolve(import.meta.dirname, "../vite.config.base.mts"),
      file("vite.config.js"),
    );
    fs.writeFileSync(file("vite.config.mts"), "export default {test:{globals:false}}");
    expect(apply("vitest")).toMatchObject({
      action: "keep",
      warning: expect.stringContaining("vite.config.mts"),
    });
  });

  it("独自 Vite 設定を隠す Vitest 設定やグローバル型は作らない", () => {
    fs.writeFileSync(file("vite.config.mts"), "export default {test: {globals: false}}");
    expect(apply("vitest")).toMatchObject({
      action: "keep",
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

  it.each(['{"references": [', "null", "[]", "true"])("不正な tsconfig を拒否する: %s", (raw) => {
    fs.writeFileSync(file("tsconfig.json"), raw);
    expect(() => planConfigFiles(dir, ["typescript"])).toThrow("tsconfig.json");
  });

  it.each([
    ['{"files":[],"references":[{"path":"./app"}]}', "{}", "solution"],
    [
      '{"files":[],"references":[{"path":"./app/tsconfig.json"}]}',
      '{/* JSONC */ "references":[],}',
      "solution",
    ],
    ['{"references":[{"path":"./app"}]}', "{}", "unsupported"],
    ['{"files":[],"include":["*.ts"],"references":[{"path":"./app"}]}', "{}", "unsupported"],
    ['{"files":[],"references":[{"path":"./missing"}]}', "{}", "unsupported"],
    ['{"files":[],"references":[{"path":"./app"}]}', "{", "unsupported"],
    [
      '{"files":[],"references":[{"path":"./app"}]}',
      '{"references":[{"path":"../lib"}]}',
      "unsupported",
    ],
  ])("参照の構成を判定する: %s / %s", (root, app, expected) => {
    writeSolution(dir);
    fs.writeFileSync(file("tsconfig.json"), root);
    fs.writeFileSync(file("app/tsconfig.json"), app);
    expect(planConfigFiles(dir, ["typescript"]).referenceMode).toBe(expected);
  });

  it("独自の Vitest 設定ではグローバル型を仮定しない", () => {
    fs.writeFileSync(file("vitest.config.ts"), "export default {test:{globals:false}}");
    apply("typescript", ["typescript", "vitest"]);
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toEqual(["node"]);
  });

  it("同名の Vite 設定の置換予定をプレビューに反映し、別拡張子なら維持する", () => {
    fs.writeFileSync(file("vite.config.ts"), "export default { plugins: [] }");
    options = { dryRun: true, overwrite: true };
    expect(apply("vitest", ["vitest", "vite"])).toMatchObject({ action: "create" });
    fs.renameSync(file("vite.config.ts"), file("vite.config.mts"));
    expect(apply("vitest", ["vitest", "vite"])).toMatchObject({ action: "keep" });
  });

  it.each([
    ["oxc", "oxlint.config.ts"],
    ["vite", "vite.config.mts"],
  ])("上書きでも別名の設定を保持: %s", (id, name) => {
    fs.writeFileSync(file(name), "export default {}");
    options = { overwrite: true };
    expect(apply(id)).toMatchObject({ success: true, action: "keep", file: name });
    expect(read(name)).toBe("export default {}");
    expect(fs.readdirSync(dir)).toEqual([name]);
  });

  it("Biome は両方あれば biome.json を優先し、どちらも上書きしない", () => {
    fs.writeFileSync(file("biome.json"), "{}");
    fs.writeFileSync(file("biome.jsonc"), "// original");
    options = { overwrite: true };
    expect(apply("biome")).toMatchObject({ action: "keep", file: "biome.json" });
    expect(read("biome.jsonc")).toBe("// original");
  });

  it("Oxlint の競合は選択時だけ拒否し、計画後も再確認する", () => {
    fs.writeFileSync(file(".oxlintrc.json"), "{}");
    const status = checkConfigFileStatus(dir, { overwrite: true });
    const plan = planConfigFiles(dir, ["oxc"], status);
    fs.writeFileSync(file("oxlint.config.ts"), "export default {}");
    expect(applyConfigFile(plan.files[0], dir, plan)).toMatchObject({ success: false });
    expect(() => planConfigFiles(dir, ["mise", "oxc"])).toThrow(
      /\.oxlintrc.json.*oxlint.config.ts/,
    );
    expect(read(".oxlintrc.json")).toBe("{}");
    expect(apply("mise").success).toBe(true);
  });

  it("上書き指定でも設定ファイルと同名のディレクトリは拒否する", () => {
    fs.mkdirSync(file("tsconfig.json"));
    options = { overwrite: true };
    expect(() => apply("typescript")).toThrow("通常ファイルではありません");
  });

  it("対話中に追加された選択外の Vitest 設定を型の判定に使う", () => {
    const status = checkConfigFileStatus(dir, { overwrite: true });
    apply("vitest");
    const plan = planConfigFiles(dir, ["typescript"], status);
    expect(JSON.parse(plan.files[0].content).compilerOptions.types).toContain("vitest/globals");
  });

  it("選択中と計画後のどちらで編集されても同名のファイルを上書きしない", () => {
    fs.writeFileSync(file("tsconfig.json"), "{}");
    const status = checkConfigFileStatus(dir, { overwrite: true });
    const plan = planConfigFiles(dir, ["typescript"], status);
    const original = '{"compilerOptions":{"jsx":"react-jsx"}}';
    fs.writeFileSync(file("tsconfig.json"), original);
    expect(() => planConfigFiles(dir, ["typescript"], status)).toThrow("状態が変わりました");
    expect(applyConfigFile(plan.files[0], dir, plan)).toMatchObject({ success: false });
    expect(read("tsconfig.json")).toBe(original);
  });

  it("上書きの途中で失敗しても元の内容を保持し、再試行時に権限を引き継ぐ", () => {
    options = { overwrite: true };
    fs.writeFileSync(file("mise.toml"), "original", { mode: 0o600 });
    const mode = fs.statSync(file("mise.toml")).mode;
    const write = fs.writeFileSync;
    const spy = vi.spyOn(fs, "writeFileSync").mockImplementationOnce((fd) => {
      write(fd, "partial");
      throw new Error("disk full");
    });
    try {
      expect(apply("mise")).toMatchObject({ success: false, error: "disk full" });
    } finally {
      spy.mockRestore();
    }
    expect(read("mise.toml")).toBe("original");
    expect(fs.readdirSync(dir)).toEqual(["mise.toml"]);
    expect(apply("mise").success).toBe(true);
    expect(fs.statSync(file("mise.toml")).mode).toBe(mode);
    expect(read("mise.toml")).toContain("[tools]");
  });

  it("計画後に作成された設定ファイルを上書きしない", () => {
    const plan = planConfigFiles(dir, ["vite"]);
    fs.writeFileSync(file("vite.config.ts"), "original");
    expect(applyConfigFile(plan.files[0], dir, plan)).toMatchObject({ success: false });
    expect(read("vite.config.ts")).toBe("original");
  });
});
