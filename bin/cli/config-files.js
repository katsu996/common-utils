const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("jsonc-parser");
const { CONFIG_FILES, getConfig } = require("./config-files-data");
const { planGitignore } = require("./gitignore");

/**
 * @typedef {"create"|"append"|"overwrite"|"keep"} Action
 * @typedef {Object} ConfigFileStatus
 * @property {string} id
 * @property {string} destination
 * @property {boolean} exists
 * @property {Action} action
 * @property {import('node:fs').BigIntStats} [stat]
 *
 * @typedef {ConfigFileStatus & {content?: string, added?: string[], warning?: string}} PlannedFile
 *
 * @typedef {Object} ConfigPlan
 * @property {string[]} selected
 * @property {PlannedFile[]} files
 * @property {boolean} dryRun
 * @property {boolean} [vitestGlobals]
 * @property {boolean} [hasReferences]
 * @property {string} [warning]
 *
 * @typedef {{success: true, file: string, action: Action, dryRun?: boolean, warning?: string, added?: string[]} | {success: false, file: string, error: string}} ConfigFileResult
 */

function validateConfigIds(configIds) {
  const validIds = CONFIG_FILES.map((file) => file.id);
  const invalid = configIds.filter((id) => !validIds.includes(id));
  if (invalid.length) {
    throw new Error(
      `無効な設定ファイルID: ${invalid.join(", ")}\n  利用可能なID: ${validIds.join(", ")}`,
    );
  }
  if (configIds.filter((id) => getConfig(id).category === "linter").length > 1) {
    throw new Error("OXCとBiomeは同時に選択できません");
  }
}

function existingDestination(projectDir, candidates) {
  for (const destination of candidates) {
    const stat = fs.lstatSync(path.join(projectDir, destination), {
      bigint: true,
      throwIfNoEntry: false,
    });
    if (stat) return { destination, stat };
  }
}

/** @returns {ConfigFileStatus} */
function fileStatus(projectDir, file, overwrite) {
  const existing = existingDestination(projectDir, file.candidates ?? [file.destination]);
  if (!existing)
    return { id: file.id, destination: file.destination, exists: false, action: "create" };
  const replace = overwrite && existing.destination === file.destination;
  return {
    id: file.id,
    ...existing,
    exists: true,
    action: file.id === "gitignore" ? "append" : replace ? "overwrite" : "keep",
  };
}

function checkConfigFileStatus(projectDir, { overwrite = false } = {}) {
  return CONFIG_FILES.map((file) => fileStatus(projectDir, file, overwrite));
}

/** @param {ConfigFileStatus} file */
function validateDestination(projectDir, file) {
  const config = getConfig(file.id);
  const { destination, stat } = fileStatus(projectDir, config, false);
  if (file.id === "oxc" && stat && destination === config.destination) {
    const other = existingDestination(projectDir, config.candidates?.slice(1) ?? []);
    if (other) throw new Error(`${destination} と ${other.destination} は併用できません`);
  }
  if (stat && !stat.isFile()) throw new Error(`${destination} が通常ファイルではありません`);
  if (
    destination !== file.destination ||
    stat?.ino !== file.stat?.ino ||
    stat?.mtimeNs !== file.stat?.mtimeNs ||
    stat?.ctimeNs !== file.stat?.ctimeNs ||
    stat?.size !== file.stat?.size
  ) {
    throw new Error(
      `${file.destination}: 選択後に設定ファイルの状態が変わりました。再実行してください`,
    );
  }
}

function isTemplate(projectDir, entry, id) {
  if (!entry.stat?.isFile()) return false;
  const read = (file) => fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  return read(path.join(projectDir, entry.destination)) === read(getConfig(id).source);
}

/** @param {ConfigPlan} plan */
function resolveVitestConfig(projectDir, plan, vitest) {
  const testFile = plan.files.find((file) => file.id === "vitest");
  if (testFile?.action === "overwrite") return true;
  if (vitest.exists) return isTemplate(projectDir, vitest, "vitest");
  if (!testFile) return false;
  const vite = existingDestination(projectDir, getConfig("vitest").fallback);
  const replacing = plan.files.some(
    (file) => file.destination === vite?.destination && file.action === "overwrite",
  );
  if (!vite || replacing || isTemplate(projectDir, vite, "vite")) return true;
  testFile.action = "keep";
  testFile.warning = `${vite.destination} を引き続き Vitest で使うため ${testFile.destination} は生成しません。必要な test 設定は ${vite.destination} に追加してください`;
  return false;
}

/** @param {ConfigPlan} plan */
function analyzeTsConfig(projectDir, plan, ts) {
  const selected = plan.selected.includes("typescript");
  if ((!selected && !plan.vitestGlobals) || !ts.stat?.isFile() || ts.action === "overwrite") return;
  const content = fs.readFileSync(path.join(projectDir, ts.destination), "utf8");
  const errors = [];
  const config = parse(content.replace(/^\uFEFF/, ""), errors, { allowTrailingComma: true });
  if (selected && (errors.length || !config || typeof config !== "object" || Array.isArray(config)))
    throw new Error(`${ts.destination} の JSONC を解析できません。オブジェクトが必要です`);
  plan.hasReferences = Array.isArray(config?.references) && config.references.length > 0;
  const types = config?.compilerOptions?.types;
  if (plan.vitestGlobals && !(Array.isArray(types) && types.includes("vitest/globals"))) {
    plan.warning =
      "既存の tsconfig.json を保持します。Vitest のグローバル API を使う場合は対象の compilerOptions.types に vitest/globals を追加してください";
  }
}

/** @param {string[]} selected @returns {ConfigPlan} */
function planConfigFiles(
  projectDir,
  selected,
  status = checkConfigFileStatus(projectDir),
  dryRun = false,
) {
  const byId = new Map(status.map((entry) => [entry.id, entry]));
  const files = selected.map((id) => {
    const entry = byId.get(id);
    if (!entry) throw new Error(`無効な設定ファイルID: ${id}`);
    validateDestination(projectDir, entry);
    return { ...entry };
  });
  /** @type {ConfigPlan} */
  const plan = { selected, files, dryRun };
  // 選択外の参照先には、対話開始時ではなく計画時の状態を使う。
  const reference = (id) =>
    files.find((file) => file.id === id) ?? fileStatus(projectDir, getConfig(id), false);
  if (selected.includes("typescript") || selected.includes("vitest")) {
    plan.vitestGlobals = resolveVitestConfig(projectDir, plan, reference("vitest"));
    analyzeTsConfig(projectDir, plan, reference("typescript"));
  }

  prepareContents(projectDir, plan, reference("gitignore"));
  return plan;
}

/** @param {ConfigPlan} plan @param {ConfigFileStatus} ignore */
function prepareContents(projectDir, plan, ignore) {
  // dry-run でも実行時と同じ .gitignore 適用後の状態から Biome 設定を生成する。
  const useIgnoreFile =
    plan.selected.includes("gitignore") || !!(ignore.stat?.isFile() && ignore.stat.size);
  for (const file of plan.files) {
    if (file.action === "keep") continue;
    const target = path.join(projectDir, file.destination);
    const config = getConfig(file.id);
    const template = fs.readFileSync(config.source, "utf8");
    if (file.id === "gitignore") {
      const content = file.exists ? fs.readFileSync(target, "utf8") : undefined;
      Object.assign(file, planGitignore(template, content));
    } else {
      file.content =
        config.contentModifier?.(template, { vitestGlobals: plan.vitestGlobals, useIgnoreFile }) ??
        template;
    }
    if (file.action === "overwrite" || file.action === "append")
      fs.accessSync(target, fs.constants.W_OK);
  }
  // init --dry-run では作成先ディレクトリ自体がまだ存在しない。
  if (
    plan.files.some((file) => file.action === "create") &&
    (!plan.dryRun || fs.existsSync(projectDir))
  )
    fs.accessSync(projectDir, fs.constants.W_OK);
}

/** @param {PlannedFile} file @param {ConfigPlan} plan @returns {ConfigFileResult} */
function applyConfigFile(file, projectDir, plan) {
  const { destination, action, warning, added, content } = file;
  /** @type {ConfigFileResult} */
  const result = { file: destination, action, success: true, warning, added };
  try {
    validateDestination(projectDir, file);
    if (action === "keep") return result;
    if (content === undefined) throw new Error("設定ファイルの内容が未定義です");
    if (plan.dryRun) return { ...result, dryRun: true };
    const flag = { create: "wx", overwrite: "w", append: "a" }[action];
    fs.writeFileSync(path.join(projectDir, destination), content, { flag });
    return result;
  } catch (error) {
    return { success: false, file: destination, error: error.message };
  }
}

module.exports = { validateConfigIds, checkConfigFileStatus, planConfigFiles, applyConfigFile };
