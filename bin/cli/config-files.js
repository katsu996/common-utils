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

function checkConfigFileStatus() {
  return CONFIG_FILES.map((file) => {
    const existing = existingDestination(file, process.cwd());
    return { ...file, destination: existing || file.destination, exists: !!existing };
  });
}

function applyConfigFile(file, projectDir = process.cwd(), overwrite = false) {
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
    let content = fs.readFileSync(source, "utf8");
    if (contentModifier) content = contentModifier(content, projectDir);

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

function collectDependencies(selectedConfigs, pkg = {}, versions = getLibraryVersions()) {
  const declared = {
    ...pkg.dependencies,
    ...pkg.devDependencies,
    ...pkg.optionalDependencies,
    ...pkg.peerDependencies,
  };
  const dependencies = new Set();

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

function collectScripts(selectedConfigs) {
  const scripts = {};
  const selectedSet = new Set(selectedConfigs);

  for (const configFile of CONFIG_FILES) {
    if (selectedSet.has(configFile.id) && configFile.scripts) {
      Object.assign(scripts, configFile.scripts);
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
