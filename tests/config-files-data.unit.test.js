import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { CONFIG_FILES, packageRoot } = require("../bin/cli/config-files-data");

describe("config file definitions", () => {
  it("すべての設定 ID、保存先、依存関係、スクリプト定義を公開する", () => {
    expect(CONFIG_FILES.map((file) => file.id)).toEqual([
      "typescript",
      "biome",
      "oxc",
      "mise",
      "vite",
      "vitest",
      "gitignore",
    ]);

    for (const file of CONFIG_FILES) {
      expect(file.destination).toEqual(expect.any(String));
      expect(file.dependencies).toEqual(expect.any(Array));
      expect(file.scripts).toEqual(expect.any(Object));
    }
  });

  it("すべての設定ファイルは実在するテンプレートを参照する", () => {
    for (const file of CONFIG_FILES) {
      expect(file.source).toEqual(expect.any(String));
      expect(fs.existsSync(file.source)).toBe(true);
      expect(path.dirname(file.source).startsWith(packageRoot)).toBe(true);
    }
  });

  it("すべての導入対象には固定バージョンがある", () => {
    const { devDependencies: versions } = require("../package.json");
    for (const dep of CONFIG_FILES.flatMap((file) => file.dependencies)) {
      expect(versions[dep]).toMatch(/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
    }
  });

  it("TypeScript は不正なテンプレートを拒否し、型指定を重複させない", () => {
    const ts = CONFIG_FILES.find((file) => file.id === "typescript");
    expect(() => ts.contentModifier("{", {})).toThrow(SyntaxError);
    const source = '{"compilerOptions":{"paths":{},"types":["old"]}}';
    const result = ts.contentModifier(source, { vitestGlobals: true });
    expect(result.match(/"types":/g)).toHaveLength(1);
    expect(JSON.parse(result).compilerOptions.types).toEqual(["node", "vitest/globals"]);
  });

  it("Biome は JSONC の空白やコメントに依存せず vcs だけを変更する", () => {
    const biome = CONFIG_FILES.find((file) => file.id === "biome");
    const source = '{ // "useIgnoreFile": true\n"vcs":{"useIgnoreFile":true}}';
    expect(biome.contentModifier(source, { useIgnoreFile: false })).toBe(
      '{ // "useIgnoreFile": true\n"vcs":{"useIgnoreFile":false}}',
    );
  });

  it("設定別の依存関係とスクリプトを正しく定義する", () => {
    const byId = Object.fromEntries(CONFIG_FILES.map((file) => [file.id, file]));

    expect(byId.typescript).toMatchObject({
      dependencies: ["typescript", "@types/node"],
      scripts: { "type-check": "tsc --noEmit" },
    });
    expect(byId.biome.scripts).toMatchObject({ lint: "biome lint ." });
    expect(byId.oxc).toMatchObject({
      destination: ".oxlintrc.json",
      dependencies: ["oxlint", "oxfmt"],
      scripts: { lint: "oxlint", format: "oxfmt --write ." },
    });
    expect(byId.vitest).toMatchObject({
      dependencies: ["vitest", "@vitest/coverage-v8"],
      scripts: { test: "vitest", "test:coverage": "vitest --coverage" },
    });
  });
});
