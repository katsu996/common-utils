const fs = require("node:fs");
const path = require("node:path");
const { applyEdits, format, parseTree } = require("jsonc-parser");
const { getConfig } = require("./config-files-data");
const { dependencyKeys, supportsBuildMode } = require("./dependencies");
const { replaceFile, sameFile } = require("./utils/file-write");
const { insertProperties, setJsonValue } = require("./json");

function readManifest(projectDir) {
  const file = path.join(projectDir, "package.json");
  try {
    const stat = fs.lstatSync(file, { bigint: true });
    if (!stat.isFile()) throw new Error("通常ファイルではありません");
    const text = fs.readFileSync(file, "utf8");
    const pkg = JSON.parse(text);
    const isObject = (value) =>
      value !== null && typeof value === "object" && !Array.isArray(value);
    if (!isObject(pkg)) throw new Error("オブジェクトが必要です");
    // JSON.parse は重複キーの最後、jsonc-parser のパス検索は先頭を採用する。
    const keys = parseTree(text)?.children?.map((entry) => entry.children?.[0]?.value) ?? [];
    for (const key of ["scripts", "type", ...dependencyKeys]) {
      if (keys.indexOf(key) !== keys.lastIndexOf(key)) throw new Error(`${key} が重複しています`);
    }
    for (const key of ["scripts", ...dependencyKeys]) {
      if (
        key in pkg &&
        (!isObject(pkg[key]) || Object.values(pkg[key]).some((value) => typeof value !== "string"))
      ) {
        throw new Error(`不正な形式です (${key})`);
      }
    }
    return { text, pkg, stat };
  } catch (error) {
    throw new Error(`${file}: ${error.message}`, { cause: error });
  }
}

function readPackageJson(projectDir) {
  return readManifest(projectDir).pkg;
}

/** @param {Pick<import('./config-plan').ConfigPlan, 'selected' | 'hasReferences'>} plan */
function collectScripts({ selected, hasReferences }, projectDir, pkg) {
  /** @type {Record<string, string>} */
  const scripts = {};
  for (const id of selected) {
    const config = getConfig(id);
    Object.assign(scripts, config.scripts);
    if (hasReferences && config.referenceScript) {
      if (supportsBuildMode(pkg, projectDir)) scripts["type-check"] = config.referenceScript;
      else delete scripts["type-check"];
    }
  }
  return scripts;
}

/** @param {Pick<import('./config-plan').ConfigPlan, 'selected' | 'hasReferences'>} plan */
function planPackageJson(dir, plan, pkg, isNew = false) {
  const scripts = collectScripts(plan, dir, pkg);
  /** @type {Record<string, string>} */
  const additions = {};
  /** @type {string[]} */
  const warnings = [];
  for (const [name, command] of Object.entries(scripts)) {
    const existing = pkg.scripts?.[name];
    if (existing === undefined) additions[name] = command;
    else if (existing !== command) {
      warnings.push(
        `スクリプト "${name}" は既に存在するため上書きしませんでした (既存: ${existing})`,
      );
      delete scripts[name];
    }
  }
  const unsupported =
    plan.hasReferences &&
    plan.selected.includes("typescript") &&
    !scripts["type-check"] &&
    pkg.scripts?.["type-check"] === undefined;
  const addType = isNew && pkg.type == null;
  return {
    scripts,
    additions,
    warnings,
    unsupported,
    addType,
    changed: addType || Object.keys(additions).length > 0,
  };
}

/** @param {ReturnType<typeof planPackageJson>} changes */
function renderPackageJson(text, pkg, changes, installed) {
  const { additions, addType } = changes;
  let content = text;
  // pnpm が一行で出力した場合だけ、数値を再シリアライズせずに空白を整える。
  if (installed && !text.trim().includes("\n")) {
    content = applyEdits(
      text,
      format(text, undefined, { insertSpaces: true, tabSize: 2, insertFinalNewline: true }),
    );
  }
  if (addType) {
    content =
      pkg.type === null
        ? setJsonValue(content, ["type"], "module")
        : insertProperties(content, [], { type: "module" }, ["scripts", ...dependencyKeys]);
  }
  if (Object.keys(additions).length) {
    content = pkg.scripts
      ? insertProperties(content, ["scripts"], additions)
      : insertProperties(content, [], { scripts: additions }, dependencyKeys);
  }
  return content;
}

/**
 * @typedef {ReturnType<typeof planPackageJson> & {success: true, dryRun: boolean}} PackageUpdate
 * @param {import('./config-plan').ConfigPlan} plan
 * @returns {PackageUpdate | {success: false, error: string}}
 */
function updatePackageJson(dir, plan, isNew = false, installed = false) {
  try {
    // pnpm やユーザーが更新した宣言とスクリプトを保持する。
    const manifest = isNew && plan.dryRun ? undefined : readManifest(dir);
    const changes = planPackageJson(dir, plan, manifest?.pkg ?? {}, isNew);
    if (manifest && changes.changed && !plan.dryRun) {
      const { text, pkg, stat } = manifest;
      const target = path.join(dir, "package.json");
      const content = renderPackageJson(text, pkg, changes, installed);
      fs.accessSync(target, fs.constants.W_OK);
      replaceFile(target, content, stat, () => {
        if (!sameFile(stat, fs.lstatSync(target, { bigint: true })))
          throw new Error("読み込み後に package.json が変更されました。再実行してください");
      });
    }
    return { success: true, ...changes, dryRun: plan.dryRun };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = { readPackageJson, collectScripts, planPackageJson, updatePackageJson };
