const fs = require("node:fs");
const path = require("node:path");
const { applyEdits, format, parseTree } = require("jsonc-parser");
const { getConfig } = require("./config-files-data");
const { supportsBuildMode } = require("./dependencies");
const { insertProperties, setJsonValue } = require("./json");

const dependencyKeys = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
];

function readManifest(projectDir) {
  const file = path.join(projectDir, "package.json");
  try {
    if (!fs.lstatSync(file).isFile()) throw new Error("通常ファイルではありません");
    const text = fs.readFileSync(file, "utf8");
    const pkg = JSON.parse(text);
    const isObject = (value) =>
      value !== null && typeof value === "object" && !Array.isArray(value);
    if (!isObject(pkg)) throw new Error("オブジェクトが必要です");
    // JSON.parse は重複キーの最後、jsonc-parser のパス検索は先頭を採用する。
    const keys = parseTree(text)?.children?.map((entry) => entry.children?.[0]?.value) ?? [];
    for (const key of ["scripts", "type"]) {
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
    return { text, pkg };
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

function planPackageJson(dir, plan, pkg, isNew = false) {
  const scripts = collectScripts(plan, dir, pkg);
  const additions = {};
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

/** @param {import('./config-plan').ConfigPlan} plan */
function updatePackageJson(dir, plan, isNew = false, installed = false) {
  try {
    // pnpm やユーザーが更新した宣言とスクリプトを保持する。
    const { pkg, text } = isNew && plan.dryRun ? { pkg: {}, text: "{}" } : readManifest(dir);
    const changes = planPackageJson(dir, plan, pkg, isNew);
    const { scripts, warnings, unsupported, additions, addType, changed } = changes;
    const result = { success: true, scripts, warnings, unsupported, changed };
    if (!changed) return result;
    if (plan.dryRun) return { ...result, dryRun: true };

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
    fs.writeFileSync(path.join(dir, "package.json"), content);
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = { readPackageJson, collectScripts, planPackageJson, updatePackageJson };
