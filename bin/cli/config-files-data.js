#!/usr/bin/env node

const path = require("node:path");
const { setJsonValue, insertProperties } = require("./json");

const packageRoot = path.resolve(__dirname, "../..");

// Vitest が vite.config.* にフォールバックする場合も Vitest の探索順を使う。
const vitestExtensions = ["ts", "mts", "cts", "js", "mjs", "cjs"];

/**
 * @typedef {{vitestGlobals: boolean, useIgnoreFile: boolean}} TemplateOptions
 * @typedef {Object} ConfigFile
 * @property {string} id
 * @property {string} name
 * @property {string} source
 * @property {string} destination
 * @property {string[]} dependencies
 * @property {Record<string, string>} scripts
 * @property {"linter"} [category]
 * @property {string[]} [candidates]
 * @property {string[]} [fallback]
 * @property {string} [referenceScript]
 * @property {(content: string, options: TemplateOptions) => string} [contentModifier]
 */
/** @type {ConfigFile[]} */
const CONFIG_FILES = [
  {
    id: "typescript",
    name: "TypeScript",
    source: path.resolve(packageRoot, "tsconfig.base.json"),
    destination: "tsconfig.json",
    contentModifier(content, { vitestGlobals }) {
      const { compilerOptions } = JSON.parse(content);
      // 独立したコピーでは TypeScript 5.5 未満でも解決できる相対パスを使う。
      const config = setJsonValue(content, ["compilerOptions", "paths", "@/*"], ["./src/*"]);
      const types = vitestGlobals ? ["node", "vitest/globals"] : ["node"];
      return Object.hasOwn(compilerOptions, "types")
        ? setJsonValue(config, ["compilerOptions", "types"], types)
        : insertProperties(config, ["compilerOptions"], { types });
    },
    dependencies: ["typescript", "@types/node"],
    referenceScript: "tsc -b --noEmit",
    scripts: {
      "type-check": "tsc --noEmit",
    },
  },
  {
    id: "biome",
    category: "linter",
    name: "Biome",
    source: path.resolve(packageRoot, "biome.base.jsonc"),
    destination: "biome.jsonc",
    candidates: ["biome.json", "biome.jsonc"],
    contentModifier(content, { useIgnoreFile, vitestGlobals }) {
      const config = setJsonValue(content, ["vcs", "useIgnoreFile"], useIgnoreFile);
      if (!vitestGlobals) return config;
      const globals = [
        "suite",
        "test",
        "describe",
        "it",
        "chai",
        "expect",
        "assert",
        "expectTypeOf",
        "assertType",
        "vitest",
        "vi",
        "beforeAll",
        "afterAll",
        "beforeEach",
        "afterEach",
        "onTestFinished",
        "onTestFailed",
        "aroundEach",
        "aroundAll",
      ];
      const includes = ["**/*.{test,spec}.{js,jsx,ts,tsx,mjs,mjsx,mts,mtsx,cjs,cjsx,cts,ctsx}"];
      return setJsonValue(config, ["overrides"], [{ includes, javascript: { globals } }], {
        formattingOptions: { insertSpaces: true, tabSize: 2 },
      });
    },
    dependencies: ["@biomejs/biome"],
    scripts: {
      lint: "biome lint .",
      "lint:fix": "biome lint --write .",
      check: "biome check .",
      "check:fix": "biome check --write .",
      format: "biome format --write .",
      "format:check": "biome format .",
    },
  },
  {
    id: "oxc",
    category: "linter",
    name: "OXC",
    source: path.resolve(packageRoot, "oxlint.base.json"),
    destination: ".oxlintrc.json",
    candidates: [".oxlintrc.json", "oxlint.config.ts"],
    dependencies: ["oxlint", "oxfmt"],
    scripts: {
      lint: "oxlint",
      "lint:fix": "oxlint --fix",
      format: "oxfmt --write .",
      "format:check": "oxfmt --check .",
    },
  },
  {
    id: "mise",
    name: "Mise",
    source: path.resolve(packageRoot, "mise.toml"),
    destination: "mise.toml",
    dependencies: [],
    scripts: {},
  },
  {
    id: "vite",
    name: "Vite",
    source: path.resolve(packageRoot, "vite.config.base.mts"),
    destination: "vite.config.ts",
    candidates: ["js", "mjs", "ts", "cjs", "mts", "cts"].map((ext) => `vite.config.${ext}`),
    dependencies: ["vite"],
    scripts: {},
  },
  {
    id: "vitest",
    name: "Vitest",
    source: path.resolve(packageRoot, "vitest.config.base.mts"),
    destination: "vitest.config.ts",
    candidates: vitestExtensions.map((ext) => `vitest.config.${ext}`),
    fallback: vitestExtensions.map((ext) => `vite.config.${ext}`),
    dependencies: ["vitest", "@vitest/coverage-v8"],
    scripts: {
      test: "vitest",
      "test:watch": "vitest --watch",
      "test:coverage": "vitest --coverage",
    },
  },
  {
    id: "gitignore",
    name: ".gitignore",
    source: path.resolve(packageRoot, ".gitignore.template"),
    destination: ".gitignore",
    dependencies: [],
    scripts: {},
  },
];

const CONFIG_BY_ID = new Map(CONFIG_FILES.map((file) => [file.id, file]));

function getConfig(id) {
  const config = CONFIG_BY_ID.get(id);
  if (!config) throw new Error(`無効な設定ファイルID: ${id}`);
  return config;
}

module.exports = { CONFIG_FILES, getConfig, packageRoot };
