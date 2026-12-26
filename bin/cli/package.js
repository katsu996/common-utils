#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");
const { log } = require("@clack/prompts");

const { collectScripts } = require("./config-files");
const { globalOptions } = require("./utils/global-options");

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

function validateProjectName(value) {
  if (!value || value.trim().length === 0) {
    return undefined;
  }
  if (value.length > 255) {
    return "プロジェクト名は255文字以内で入力してください";
  }
  if (value.startsWith("-")) return "プロジェクト名の先頭にハイフンは使用できません";
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
    return "プロジェクト名は英数字とハイフン、アンダースコアのみ使用可能です";
  }
  return undefined;
}

function mergeScripts(packageJson, selectedScripts) {
  const scripts = {};
  const skipped = {};

  for (const [name, command] of Object.entries(selectedScripts)) {
    packageJson.scripts ??= {};
    const existing = packageJson.scripts[name];
    if (existing !== undefined && existing !== command) {
      skipped[name] = existing;
      log.warning(
        `スクリプト "${name}" は既に存在するため上書きしませんでした (既存: ${existing})`,
      );
      continue;
    }
    packageJson.scripts[name] = command;
    scripts[name] = command;
  }

  return { scripts, skipped };
}

function updatePackageJsonExisting(selectedConfigs) {
  return applyPackageScripts(selectedConfigs, { isNew: false });
}

function updatePackageJson(projectDir, selectedConfigs) {
  return applyPackageScripts(selectedConfigs, { isNew: true, projectDir });
}

function applyPackageScripts(selectedConfigs, { isNew, projectDir }) {
  try {
    const dir = isNew ? projectDir : process.cwd();
    const packageJsonPath = path.join(dir, "package.json");
    const packageJson = isNew && globalOptions.dryRun ? {} : readPackageJson(dir);
    const before = JSON.stringify(packageJson);

    const { scripts, skipped } = mergeScripts(
      packageJson,
      collectScripts(selectedConfigs, dir, packageJson),
    );
    if (isNew) packageJson.type ??= "module";
    if (JSON.stringify(packageJson) === before) return { success: true, scripts, skipped };
    const changes = isNew ? "スクリプトとESモジュール設定" : "スクリプト";

    if (globalOptions.dryRun) {
      log.info(`[DRY RUN] package.jsonに${changes}を追加します`);
      return { success: true, scripts, skipped, dryRun: true };
    }

    fs.writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`);
    log.success(`package.jsonに${changes}を追加しました`);

    return { success: true, scripts, skipped };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = {
  readPackageJson,
  validateProjectName,
  updatePackageJsonExisting,
  updatePackageJson,
};
