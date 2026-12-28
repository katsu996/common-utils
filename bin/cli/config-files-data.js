#!/usr/bin/env node

const path = require("node:path");

const packageRoot = path.resolve(__dirname, "../..");

// Vitest が vite.config.* にフォールバックする場合も Vitest の探索順を使う。
const vitestExtensions = ["ts", "mts", "cts", "js", "mjs", "cjs"];

const CONFIG_FILES = [
  {
    id: "typescript",
    label: "TypeScript設定 (tsconfig.json)",
    source: path.resolve(packageRoot, "tsconfig.base.json"),
    destination: "tsconfig.json",
    contentModifier(content, { vitestGlobals }) {
      const config = JSON.parse(content);
      // 独立したコピーでは TypeScript 5.5 未満でも解決できる相対パスを使う。
      config.compilerOptions.paths["@/*"] = ["./src/*"];
      config.compilerOptions.types = ["node"];
      if (vitestGlobals) config.compilerOptions.types.push("vitest/globals");
      return `${JSON.stringify(config, null, 2)}\n`;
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
    label: "Biome設定 (biome.jsonc)",
    source: path.resolve(packageRoot, "biome.base.jsonc"),
    destination: "biome.jsonc",
    candidates: ["biome.jsonc", "biome.json"],
    contentModifier(content, { useIgnoreFile }) {
      return useIgnoreFile
        ? content
        : content.replace('"useIgnoreFile": true', '"useIgnoreFile": false');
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
    label: "OXC設定 (.oxlintrc.json)",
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
    label: "Mise設定 (mise.toml)",
    source: path.resolve(packageRoot, "mise.toml"),
    destination: "mise.toml",
    dependencies: [],
    scripts: {},
  },
  {
    id: "vite",
    label: "Vite設定 (vite.config.ts)",
    source: path.resolve(packageRoot, "vite.config.base.mts"),
    destination: "vite.config.ts",
    candidates: ["js", "mjs", "ts", "cjs", "mts", "cts"].map((ext) => `vite.config.${ext}`),
    dependencies: ["vite"],
    scripts: {},
  },
  {
    id: "vitest",
    label: "Vitest設定 (vitest.config.ts)",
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
    label: ".gitignore設定",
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
