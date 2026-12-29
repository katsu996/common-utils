import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { createTempDirectory, installMockDependency, writePackageJson } from "./temp-directory";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const packageUtils = require("../bin/cli/package");
const { validateProjectName } = require("../bin/cli/services/project");

describe("package utilities", () => {
  let temporaryDirectory;

  beforeEach(() => {
    temporaryDirectory = createTempDirectory();
  });

  function update(selected, isNew = false, dryRun = false) {
    return packageUtils.updatePackageJson(
      temporaryDirectory,
      { selected, dryRun, referenceMode: "none" },
      isNew,
    );
  }

  it("プロジェクト参照には対応した TypeScript でのみビルドモードを使う", () => {
    const scripts = (typescript) =>
      packageUtils.planPackageJson(
        temporaryDirectory,
        { selected: ["typescript"], referenceMode: "solution" },
        { devDependencies: { typescript } },
      ).scripts;
    expect(scripts("5.6.3")["type-check"]).toBe("tsc -b --noEmit");
    expect(scripts("5.5.4")).not.toHaveProperty("type-check");
    expect(scripts("~5.5.0")).not.toHaveProperty("type-check");
    expect(scripts("workspace:*")).not.toHaveProperty("type-check");
    expect(scripts("^5.6.0")["type-check"]).toBe("tsc -b --noEmit");
  });

  it("プロジェクト参照用の TypeScript の宣言と実体が異なる場合は中止する", () => {
    installMockDependency(temporaryDirectory, "typescript", "5.5.4");
    expect(() =>
      packageUtils.planPackageJson(
        temporaryDirectory,
        { selected: ["typescript"], referenceMode: "solution" },
        { devDependencies: { typescript: "5.6.3" } },
      ),
    ).toThrow(/typescript.*pnpm install/);
  });

  it("scripts のない package.json にスクリプトを追加する", () => {
    writePackageJson(temporaryDirectory, { name: "demo" });
    expect(update(["typescript"])).toMatchObject({
      success: true,
      scripts: { "type-check": "tsc --noEmit" },
    });
  });

  it.each([
    null,
    [],
    { scripts: "invalid" },
    { devDependencies: [] },
    { scripts: { test: false } },
    { devDependencies: { typescript: null } },
    { dependencies: { vite: 123 } },
  ])("不正なマニフェストを拒否する: %j", (pkg) => {
    writePackageJson(temporaryDirectory, pkg);
    expect(() => packageUtils.readPackageJson(temporaryDirectory)).toThrow("package.json");
  });

  it.each([
    "scripts",
    "type",
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ])("重複したルートキーを拒否する: %s", (key) => {
    const source = `{"${key}":{},"${key}":{}}`;
    fs.writeFileSync(path.join(temporaryDirectory, "package.json"), source);
    expect(() => packageUtils.readPackageJson(temporaryDirectory)).toThrow(`${key} が重複`);
  });

  describe("package.json の置換", () => {
    afterEach(() => vi.restoreAllMocks());

    it("一時ファイルへの書き込み中に行われた編集を消さない", () => {
      const target = path.join(temporaryDirectory, "package.json");
      writePackageJson(temporaryDirectory, {});
      const write = fs.writeFileSync;
      vi.spyOn(fs, "writeFileSync").mockImplementationOnce((fd, content) => {
        write(fd, content);
        write(target, '{"name":"edited"}');
      });
      expect(update(["typescript"])).toMatchObject({
        success: false,
        error: expect.stringContaining("変更"),
      });
      expect(fs.readFileSync(target, "utf8")).toBe('{"name":"edited"}');
      expect(fs.readdirSync(temporaryDirectory)).toEqual(["package.json"]);
    });

    it("置換失敗時も元の内容を維持し、一時ファイルを残さない", () => {
      writePackageJson(temporaryDirectory, {});
      vi.spyOn(fs, "renameSync").mockImplementationOnce(() => {
        throw new Error("rename failed");
      });
      expect(update(["typescript"])).toMatchObject({ success: false, error: "rename failed" });
      expect(fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8")).toBe("{}");
      expect(fs.readdirSync(temporaryDirectory)).toEqual(["package.json"]);
    });
  });

  it("プロジェクト名を検証する", () => {
    expect(validateProjectName("")).toBeUndefined();
    expect(validateProjectName(null)).toBeUndefined();
    expect(validateProjectName("invalid@name")).toBeDefined();
    expect(validateProjectName("-demo")).toBeDefined();
    expect(validateProjectName("a".repeat(256))).toBe(
      "プロジェクト名は255文字以内で入力してください",
    );
    expect(validateProjectName("invalid name")).toBe(
      "プロジェクト名は英数字とハイフン、アンダースコアのみ使用可能です",
    );
    expect(validateProjectName("valid_name-1")).toBeUndefined();
  });

  it("既存 package.json に設定スクリプトを追加し、依存関係の指定を書き換えない", () => {
    writePackageJson(temporaryDirectory, {
      name: "demo-project",
      version: "1.0.0",
      type: "commonjs",
      dependencies: { commander: "15.0.0", shared: "workspace:*" },
      devDependencies: { vite: "^8.2.1" },
      scripts: { existing: "node existing.js" },
    });

    const result = update(["typescript"]);
    const updated = JSON.parse(
      fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8"),
    );

    expect(result).toMatchObject({ success: true });
    expect(updated.scripts).toMatchObject({
      existing: "node existing.js",
      "type-check": "tsc --noEmit",
    });
    expect(updated.type).toBe("commonjs");
    expect(updated.dependencies.commander).toBe("15.0.0");
    expect(updated.dependencies.shared).toBe("workspace:*");
    expect(updated.devDependencies.vite).toBe("^8.2.1");
  });

  it("更新対象外の数値表記・タブ・CRLFと既存コマンドを維持し、再実行しても変わらない", () => {
    const file = path.join(temporaryDirectory, "package.json");
    const original =
      '{\r\n\t"config": {"id": 9007199254740993},\r\n\t"scripts": {\r\n\t\t"start": "vite"\r\n\t}\r\n}\r\n';
    fs.writeFileSync(file, original);
    const expected = original.replace('"vite"', '"vite",\r\n\t\t"type-check": "tsc --noEmit"');
    expect(update(["typescript"]).changed).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toBe(expected);
    expect(update(["typescript"]).changed).toBe(false);
    expect(fs.readFileSync(file, "utf8")).toBe(expected);
  });

  it("pnpm が1行で書いたマニフェストでも数値を丸めずスクリプトを追記する", () => {
    const file = path.join(temporaryDirectory, "package.json");
    fs.writeFileSync(file, '{"id":9007199254740993,"scripts":{"dev":"vite"}}\n');
    const result = packageUtils.updatePackageJson(
      temporaryDirectory,
      { selected: ["oxc"], referenceMode: "none" },
      false,
      true,
    );
    expect(result.success).toBe(true);
    const text = fs.readFileSync(file, "utf8");
    expect(text).toContain('"id": 9007199254740993');
    expect(text).toContain('    "dev": "vite",\n    "lint": "oxlint",\n    "lint:fix":');
  });

  it("新規プロジェクトの type: null はキーを重複させず更新する", () => {
    writePackageJson(temporaryDirectory, { type: null });
    expect(update(["typescript"], true).success).toBe(true);
    const text = fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8");
    expect(text.match(/"type":/g)).toHaveLength(1);
    expect(JSON.parse(text).type).toBe("module");
  });

  it("新規プロジェクトの package.json に ES モジュール設定とスクリプトを追加する", () => {
    writePackageJson(temporaryDirectory, {
      name: "demo-project",
      version: "1.0.0",
      devDependencies: { vitest: "4.1.10" },
    });

    const result = update(["vitest"], true);
    const updated = JSON.parse(
      fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8"),
    );

    expect(result).toMatchObject({ success: true });
    expect(updated.type).toBe("module");
    expect(updated.scripts).toMatchObject({
      test: "vitest",
      "test:watch": "vitest --watch",
      "test:coverage": "vitest --coverage",
    });
    expect(updated.devDependencies.vitest).toBe("4.1.10");
  });

  it("名前が衝突するスクリプトは既存コマンドを保持して報告する", () => {
    writePackageJson(temporaryDirectory, {
      name: "demo-project",
      scripts: { lint: "custom lint", test: "vitest" },
    });

    const result = update(["biome", "vitest"], true);
    const updated = JSON.parse(
      fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8"),
    );

    expect(updated.scripts.lint).toBe("custom lint");
    expect(updated.scripts.check).toBe("biome check .");
    expect(updated.scripts.test).toBe("vitest");
    expect(result.scripts).not.toHaveProperty("lint");
  });

  it("dry-run 時は既存プロジェクトの package.json を書き換えない", () => {
    writePackageJson(temporaryDirectory, {
      name: "demo-project",
      scripts: {},
    });
    const before = fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8");

    const result = update(["typescript"], false, true);
    const after = fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8");

    expect(after).toBe(before);
    expect(result).toMatchObject({
      success: true,
      dryRun: true,
      scripts: { "type-check": "tsc --noEmit" },
    });
  });

  it("dry-run 時は新規プロジェクトの package.json を書き換えない", () => {
    writePackageJson(temporaryDirectory, {
      name: "demo-project",
      scripts: { test: "custom test" },
    });
    const before = fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8");

    const result = update(["typescript", "vitest"], true, true);
    const after = fs.readFileSync(path.join(temporaryDirectory, "package.json"), "utf8");

    expect(after).toBe(before);
    expect(result).toMatchObject({
      success: true,
      dryRun: true,
      scripts: expect.objectContaining({ test: "vitest" }),
    });
  });

  it("読み取りに失敗した場合は更新失敗結果を返す", () => {
    fs.writeFileSync(path.join(temporaryDirectory, "package.json"), "{");
    expect(update(["typescript"])).toMatchObject({ success: false });
    expect(update(["typescript"], true)).toMatchObject({
      success: false,
    });
  });
});
