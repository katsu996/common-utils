#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const pc = require("picocolors");

const { globalOptions } = require("./utils/global-options");
const { CONFIG_FILES, packageRoot } = require("./config-files-data");
const { updateGitignore } = require("./gitignore");

function getLibraryVersions() {
  try {
    const packageJsonPath = path.join(packageRoot, "package.json");
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));

    return {
      "@katsu996/common-utils": packageJson.version,
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
    };
  } catch (error) {
    console.warn(`警告: ライブラリバージョンの取得に失敗しました: ${error.message}`);
    console.warn("代替処理: 基本バージョンを使用します。");
    return {
      "@katsu996/common-utils": "latest",
    };
  }
}

function validateConfigIds(configIds) {
  const validIds = CONFIG_FILES.map((f) => f.id);
  const invalidIds = configIds.filter((id) => !validIds.includes(id));
  if (invalidIds.length > 0) {
    console.error(`${pc.red("エラー:")} 無効な設定ファイルID: ${invalidIds.join(", ")}`);
    console.error(`  利用可能なID: ${validIds.join(", ")}`);
    process.exit(1);
  }
  if (configIds.includes("oxc") && configIds.includes("biome")) {
    console.error(`${pc.red("エラー:")} OXCとBiomeは同時に選択できません`);
    process.exit(1);
  }
}

function existingDestination(file, projectDir) {
  return [file.destination, ...(file.alternatives || [])].find((name) =>
    fs.lstatSync(path.join(projectDir, name), { throwIfNoEntry: false }),
  );
}

function customConfig(id, projectDir, replacing) {
  const file = CONFIG_FILES.find((entry) => entry.id === id);
  const name = existingDestination(file, projectDir);
  // 選択順や dry-run によらず、同名設定の置換後を基準にする。
  if (!name || (name === file.destination && replacing.includes(id))) return;
  const config = path.join(projectDir, name);
  if (
    !fs.lstatSync(config).isFile() ||
    fs.readFileSync(config, "utf8") !== fs.readFileSync(file.source, "utf8")
  )
    return name;
}

function checkConfigFileStatus() {
  return CONFIG_FILES.map((file) => {
    const existing = existingDestination(file, process.cwd());
    return { ...file, destination: existing || file.destination, exists: !!existing };
  });
}

function applyConfigFile(
  file,
  projectDir = process.cwd(),
  overwrite = false,
  { selected = [], replacing = [] } = {},
) {
  const { source, destination, contentModifier } = file;
  const fullDestination = path.join(projectDir, destination);

  if (!source) {
    return {
      success: false,
      file: destination,
      error: "source path is not defined",
    };
  }

  try {
    const existing = existingDestination(file, projectDir);
    if (existing) {
      if (!fs.lstatSync(path.join(projectDir, existing)).isFile()) {
        throw new Error(`${existing} が通常ファイルではありません`);
      }
      if (!overwrite || existing !== destination) {
        return { success: true, file: existing, skipped: true };
      }
    }
    // 独立した Vitest 設定は Vite のプラグインや test 設定を隠してしまう。
    if (file.id === "vitest" && !existing) {
      const name = customConfig("vite", projectDir, replacing);
      if (name) {
        return {
          success: true,
          skipped: true,
          file: destination,
          warning: `${name} を引き続き Vitest で使うため ${destination} は生成しません。必要な test 設定は ${name} に追加してください`,
        };
      }
    }
    let content = fs.readFileSync(source, "utf8");
    if (contentModifier) {
      const vitestGlobals =
        file.id === "typescript" &&
        selected.includes("vitest") &&
        !customConfig("vitest", projectDir, replacing) &&
        (existingDestination(
          CONFIG_FILES.find((entry) => entry.id === "vitest"),
          projectDir,
        ) ||
          !customConfig("vite", projectDir, replacing));
      content = contentModifier(content, projectDir, vitestGlobals);
    }

    if (globalOptions.dryRun) {
      const exists = !!existing;
      return {
        success: true,
        file: destination,
        dryRun: true,
        wouldCreate: !exists,
        wouldUpdate: exists,
      };
    }

    fs.writeFileSync(fullDestination, content, { flag: existing ? "w" : "wx" });
    return { success: true, file: destination };
  } catch (error) {
    return { success: false, file: destination, error: error.message };
  }
}

function resolvedVersion(projectDir, name, spec) {
  const exact = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;
  if (spec === undefined) return;
  if (exact.test(spec)) return spec;
  const manifest = path.join(projectDir, "node_modules", name, "package.json");
  if (!fs.existsSync(manifest)) return;
  const { version } = JSON.parse(fs.readFileSync(manifest, "utf8"));
  if (typeof version === "string" && exact.test(version)) return version;
}

function collectDependencies(
  selectedConfigs,
  pkg = {},
  versions = getLibraryVersions(),
  projectDir = process.cwd(),
) {
  const declared = {
    ...pkg.dependencies,
    ...pkg.devDependencies,
    ...pkg.optionalDependencies,
    ...pkg.peerDependencies,
  };
  const dependencies = new Set();
  if (selectedConfigs.includes("vitest") && !globalOptions.skipInstall) {
    const coverage = "@vitest/coverage-v8";
    const runner = resolvedVersion(projectDir, "vitest", declared.vitest);
    const provider = resolvedVersion(projectDir, coverage, declared[coverage]);
    if (Object.hasOwn(declared, "vitest") && Object.hasOwn(declared, coverage)) {
      if (runner && provider && runner !== provider)
        throw new Error(
          `vitest (${runner}) と ${coverage} (${provider}) のバージョンを揃えてください`,
        );
    } else if (Object.hasOwn(declared, "vitest") || Object.hasOwn(declared, coverage)) {
      const version = runner ?? provider;
      if (!version)
        throw new Error(
          `vitest と ${coverage} のバージョンを特定できません。pnpm install 後に再実行してください`,
        );
      versions = { ...versions, vitest: version, [coverage]: version };
    }
  }

  for (const configId of selectedConfigs) {
    const configFile = CONFIG_FILES.find((f) => f.id === configId);
    if (configFile?.dependencies) {
      for (const dep of configFile.dependencies) {
        if (Object.hasOwn(declared, dep)) continue;
        const version = versions[dep];
        if (!version) {
          throw new Error(`依存関係 "${dep}" のバージョンを解決できませんでした`);
        }
        dependencies.add(`${dep}@${version}`);
      }
    }
  }

  return Array.from(dependencies);
}

function collectScripts(selectedConfigs, projectDir = process.cwd(), pkg = {}) {
  const scripts = {};
  const selectedSet = new Set(selectedConfigs);

  for (const configFile of CONFIG_FILES) {
    if (selectedSet.has(configFile.id) && configFile.scripts) {
      Object.assign(scripts, configFile.scripts);
    }
  }

  const tsconfig = path.join(projectDir, "tsconfig.json");
  if (
    scripts["type-check"] &&
    fs.existsSync(tsconfig) &&
    /"references"\s*:\s*\[/.test(fs.readFileSync(tsconfig, "utf8"))
  ) {
    const spec = pkg.devDependencies?.typescript ?? pkg.dependencies?.typescript;
    const version = resolvedVersion(projectDir, "typescript", spec);
    if (version && /^(?:[0-4]\.|5\.[0-5]\.)/.test(version)) {
      if (!pkg.scripts?.["type-check"])
        console.warn(
          "プロジェクト参照の型チェックには TypeScript 5.6 以上が必要です。type-check は追加しません",
        );
      delete scripts["type-check"];
    } else {
      scripts["type-check"] = CONFIG_FILES.find((file) => file.id === "typescript").referenceScript;
    }
  }
  return scripts;
}

module.exports = {
  CONFIG_FILES,
  getLibraryVersions,
  validateConfigIds,
  checkConfigFileStatus,
  applyConfigFile,
  updateGitignore,
  collectDependencies,
  collectScripts,
};
