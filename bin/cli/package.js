#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const { log } = require("@clack/prompts");

const { getConfig } = require("./config-files-data");
const { supportsBuildMode } = require("./dependencies");

function readPackageJson(projectDir) {
  const file = path.join(projectDir, "package.json");
  try {
    if (!fs.lstatSync(file).isFile()) throw new Error("通常ファイルではありません");
    const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
    const isObject = (value) =>
      value !== null && typeof value === "object" && !Array.isArray(value);
    if (!isObject(pkg)) throw new Error("オブジェクトが必要です");
    for (const key of [
      "scripts",
      "dependencies",
      "devDependencies",
      "optionalDependencies",
      "peerDependencies",
    ]) {
      if (
        key in pkg &&
        (!isObject(pkg[key]) || Object.values(pkg[key]).some((value) => typeof value !== "string"))
      ) {
        throw new Error(`不正な形式です (${key})`);
      }
    }
    return pkg;
  } catch (error) {
    throw new Error(`${file}: ${error.message}`, { cause: error });
  }
}

function mergeScripts(packageJson, selectedScripts) {
  const scripts = {};

  for (const [name, command] of Object.entries(selectedScripts)) {
    packageJson.scripts ??= {};
    const existing = packageJson.scripts[name];
    if (existing !== undefined && existing !== command) {
      log.warning(
        `スクリプト "${name}" は既に存在するため上書きしませんでした (既存: ${existing})`,
      );
      continue;
    }
    packageJson.scripts[name] = command;
    scripts[name] = command;
  }

  return scripts;
}

function collectScripts({ selected, hasReferences }, projectDir, pkg) {
  const scripts = {};
  for (const id of selected) Object.assign(scripts, getConfig(id).scripts);
  if (scripts["type-check"] && hasReferences) {
    if (!supportsBuildMode(pkg, projectDir)) {
      if (!pkg.scripts?.["type-check"])
        console.warn(
          "TypeScript 5.6 以上を確認できないため、プロジェクト参照用の type-check は追加しません",
        );
      delete scripts["type-check"];
    } else {
      scripts["type-check"] = getConfig("typescript").referenceScript;
    }
  }
  return scripts;
}

function updatePackageJson(dir, plan, isNew = false) {
  try {
    const packageJsonPath = path.join(dir, "package.json");
    const packageJson = isNew && plan.dryRun ? {} : readPackageJson(dir);
    const before = JSON.stringify(packageJson);

    const scripts = mergeScripts(packageJson, collectScripts(plan, dir, packageJson));
    if (isNew) packageJson.type ??= "module";
    if (JSON.stringify(packageJson) === before) return { success: true, scripts };
    const changes = isNew ? "スクリプトとESモジュール設定" : "スクリプト";

    if (plan.dryRun) {
      log.info(`[DRY RUN] package.jsonに${changes}を追加します`);
      return { success: true, scripts, dryRun: true };
    }

    fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`);
    log.success(`package.jsonに${changes}を追加しました`);

    return { success: true, scripts };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = {
  readPackageJson,
  collectScripts,
  updatePackageJson,
};
