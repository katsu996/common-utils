import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import { createTempDirectory } from "./temp-directory";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { setGlobalOptions } = require("../bin/cli/utils/global-options");
const configFiles = require("../bin/cli/config-files");

describe("config files", () => {
  let temporaryDirectory;
  let originalDirectory;

  beforeEach(() => {
    originalDirectory = process.cwd();
    temporaryDirectory = createTempDirectory();
    setGlobalOptions({ dryRun: false, skipInstall: false, config: null });
  });

  afterEach(() => {
    process.chdir(originalDirectory);
    setGlobalOptions({ dryRun: false, skipInstall: false, config: null });
  });

  it("ライブラリバージョンを取得し、設定 ID を検証する", () => {
    const versions = configFiles.getLibraryVersions();

    expect(versions["@katsu996/common-utils"]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(() => configFiles.validateConfigIds(["typescript", "vitest"])).not.toThrow();
    expect(() => configFiles.validateConfigIds(["missing-config"])).toThrow(
      'process.exit unexpectedly called with "1"',
    );
  });

  it("一時プロジェクト上で設定ファイルの存在状態を報告する", () => {
    process.chdir(temporaryDirectory);
    fs.writeFileSync(path.join(temporaryDirectory, "tsconfig.json"), "{}");

    const status = configFiles.checkConfigFileStatus();
    const typeScriptStatus = status.find((file) => file.id === "typescript");

    expect(typeScriptStatus).toMatchObject({ exists: true });
    expect(status.some((file) => file.exists === false)).toBe(true);
  });

  it("設定ファイルを生成し、dry-run では書き込まない", () => {
    const sourcePath = path.join(temporaryDirectory, "template.txt");
    fs.writeFileSync(sourcePath, "template-content");
    const file = {
      id: "test",
      source: sourcePath,
      destination: "generated.txt",
      contentModifier: (content) => `${content}-modified`,
    };

    const result = configFiles.applyConfigFile(file, temporaryDirectory);

    expect(result).toEqual({ success: true, file: "generated.txt" });
    expect(fs.readFileSync(path.join(temporaryDirectory, "generated.txt"), "utf8")).toBe(
      "template-content-modified",
    );

    setGlobalOptions({ dryRun: true });
    const preview = configFiles.applyConfigFile(
      { ...file, destination: "preview.txt" },
      temporaryDirectory,
    );

    expect(preview).toMatchObject({
      success: true,
      dryRun: true,
      wouldCreate: true,
    });
    expect(fs.existsSync(path.join(temporaryDirectory, "preview.txt"))).toBe(false);
  });

  it.each([
    [undefined, false],
    ["", false],
    ["dist/\n", true],
  ])("Biome は空でない .gitignore だけを利用する: %j", (ignore, enabled) => {
    if (ignore !== undefined) fs.writeFileSync(path.join(temporaryDirectory, ".gitignore"), ignore);
    const biome = configFiles.CONFIG_FILES.find((file) => file.id === "biome");
    expect(configFiles.applyConfigFile(biome, temporaryDirectory).success).toBe(true);
    expect(fs.readFileSync(path.join(temporaryDirectory, "biome.jsonc"), "utf8")).toContain(
      `"useIgnoreFile": ${enabled}`,
    );
  });

  it("上書き指定でも別拡張子の Vite 設定を保持し、設定を二重に作らない", () => {
    const vite = configFiles.CONFIG_FILES.find((file) => file.id === "vite");
    const existing = path.join(temporaryDirectory, "vite.config.mts");
    fs.writeFileSync(existing, "export default { plugins: [] }");
    expect(configFiles.applyConfigFile(vite, temporaryDirectory, true)).toMatchObject({
      success: true,
      skipped: true,
      file: "vite.config.mts",
    });
    expect(fs.readFileSync(existing, "utf8")).toBe("export default { plugins: [] }");
    expect(fs.existsSync(path.join(temporaryDirectory, vite.destination))).toBe(false);
  });

  it("上書き指定でも設定ファイルと同名のディレクトリは拒否する", () => {
    const ts = configFiles.CONFIG_FILES.find((file) => file.id === "typescript");
    fs.mkdirSync(path.join(temporaryDirectory, ts.destination));
    expect(configFiles.applyConfigFile(ts, temporaryDirectory, true)).toMatchObject({
      success: false,
      error: expect.stringContaining("通常ファイルではありません"),
    });
  });

  it("設定ファイルの source 不備を失敗結果として返す", () => {
    expect(
      configFiles.applyConfigFile({ id: "test", destination: "missing.txt" }, temporaryDirectory),
    ).toMatchObject({ success: false, error: "source path is not defined" });
    expect(
      configFiles.applyConfigFile(
        {
          id: "test",
          source: path.join(temporaryDirectory, "not-found"),
          destination: "missing.txt",
        },
        temporaryDirectory,
      ),
    ).toMatchObject({ success: false, file: "missing.txt" });
  });

  it("gitignore に不足パターンを追加し、再実行時は重複追加しない", () => {
    fs.writeFileSync(path.join(temporaryDirectory, ".gitignore"), "node_modules\n");

    const first = configFiles.updateGitignore(temporaryDirectory);
    const content = fs.readFileSync(path.join(temporaryDirectory, ".gitignore"), "utf8");
    const second = configFiles.updateGitignore(temporaryDirectory);

    expect(first).toMatchObject({ success: true });
    expect(first.added.length).toBeGreaterThan(0);
    expect(content).toContain("coverage");
    expect(second).toMatchObject({ success: true, added: [], skipped: true });
  });

  it("gitignore のみ選択かつ未存在の場合はテンプレートから作成する", () => {
    const gitignorePath = path.join(temporaryDirectory, ".gitignore");

    const result = configFiles.updateGitignore(temporaryDirectory);

    expect(result).toMatchObject({ success: true, wasExisting: false });
    expect(fs.existsSync(gitignorePath)).toBe(true);
    expect(fs.readFileSync(gitignorePath, "utf8")).toContain("node_modules");
  });

  it("gitignore の dry-run と書き込み失敗を扱う", () => {
    setGlobalOptions({ dryRun: true });
    const preview = configFiles.updateGitignore(temporaryDirectory);

    expect(preview).toMatchObject({ success: true, dryRun: true });
    expect(fs.existsSync(path.join(temporaryDirectory, ".gitignore"))).toBe(false);

    setGlobalOptions({ dryRun: false });
    const failure = configFiles.updateGitignore(path.join(temporaryDirectory, "missing-directory"));
    expect(failure).toMatchObject({ success: false });
  });

  it("依存関係を宣言済みの正確なバージョンで重複なく収集する", () => {
    const versions = configFiles.getLibraryVersions();
    const dependencies = configFiles.collectDependencies(["typescript", "vitest", "typescript"]);
    const scripts = configFiles.collectScripts(["typescript", "vitest", "typescript"]);

    expect(dependencies).toEqual([
      `typescript@${versions.typescript}`,
      `@types/node@${versions["@types/node"]}`,
      `vitest@${versions.vitest}`,
      `@vitest/coverage-v8@${versions["@vitest/coverage-v8"]}`,
    ]);
    expect(scripts).toMatchObject({
      "type-check": "tsc --noEmit",
      test: "vitest",
    });
  });

  it("OXC の依存関係をパッケージのバージョンで収集する", () => {
    const versions = configFiles.getLibraryVersions();
    expect(configFiles.collectDependencies(["oxc"])).toEqual([
      `oxlint@${versions.oxlint}`,
      `oxfmt@${versions.oxfmt}`,
    ]);
  });

  it("既存の依存バージョンをすべての宣言欄で保持する", () => {
    const pkg = {
      dependencies: { typescript: "^5" },
      devDependencies: { "@types/node": "22" },
      optionalDependencies: { vite: "8" },
      peerDependencies: { vitest: "*" },
    };
    expect(configFiles.collectDependencies(["typescript", "vite", "vitest"], pkg)).toEqual([
      `@vitest/coverage-v8@${configFiles.getLibraryVersions()["@vitest/coverage-v8"]}`,
    ]);
  });

  it("バージョン不明の依存関係はエラーとして報告する", () => {
    expect(() => configFiles.collectDependencies(["typescript"], {}, {})).toThrow(
      '依存関係 "typescript" のバージョンを解決できませんでした',
    );
    expect(() => configFiles.collectDependencies(["mise"], {}, {})).not.toThrow();
  });
});
