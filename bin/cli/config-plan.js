const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("jsonc-parser");
const { getConfig } = require("./config-files-data");
const {
  checkConfigFileStatus,
  existingDestination,
  fileStatus,
  validateDestination,
} = require("./config-files");
const { planGitignore } = require("./gitignore");

/**
 * @typedef {import('./config-files').ConfigFileStatus} ConfigFileStatus
 * @typedef {import('./config-files').PlannedFile} PlannedFile
 * @typedef {Object} ConfigPlan
 * @property {string[]} selected
 * @property {PlannedFile[]} files
 * @property {boolean} dryRun
 * @property {boolean} [vitestGlobals]
 * @property {boolean} [hasReferences]
 * @property {string} [warning]
 */

function isTemplate(projectDir, entry, id) {
  if (!entry.stat?.isFile()) return false;
  const read = (file) => fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
  return read(path.join(projectDir, entry.destination)) === read(getConfig(id).source);
}

function resolveVitestConfig(projectDir, files, vitest) {
  if (vitest.action === "overwrite") return { globals: true };
  if (vitest.exists) return { globals: isTemplate(projectDir, vitest, "vitest") };
  if (!files.some((file) => file.id === "vitest")) return { globals: false };
  const vite = existingDestination(projectDir, getConfig("vitest").fallback);
  const replacing = files.some(
    (file) => file.destination === vite?.destination && file.action === "overwrite",
  );
  if (!vite || replacing || isTemplate(projectDir, vite, "vite")) return { globals: true };
  return {
    globals: false,
    warning: `${vite.destination} を引き続き Vitest で使うため ${vitest.destination} は生成しません。必要な test 設定は ${vite.destination} に追加してください`,
  };
}

function analyzeTsConfig(projectDir, ts, selected, vitestGlobals) {
  if ((!selected && !vitestGlobals) || !ts.stat?.isFile() || ts.action === "overwrite") return {};
  const content = fs.readFileSync(path.join(projectDir, ts.destination), "utf8");
  const errors = [];
  const config = parse(content.replace(/^\uFEFF/, ""), errors, { allowTrailingComma: true });
  if (selected && (errors.length || !config || typeof config !== "object" || Array.isArray(config)))
    throw new Error(`${ts.destination} の JSONC を解析できません。オブジェクトが必要です`);
  const hasReferences = Array.isArray(config?.references) && config.references.length > 0;
  const types = config?.compilerOptions?.types;
  if (vitestGlobals && !(Array.isArray(types) && types.includes("vitest/globals"))) {
    return {
      hasReferences,
      warning:
        "既存の tsconfig.json を保持します。Vitest のグローバル API を使う場合は対象の compilerOptions.types に vitest/globals を追加してください",
    };
  }
  return { hasReferences };
}

function hasProjectReferences(projectDir) {
  const ts = fileStatus(projectDir, getConfig("typescript"), false);
  if (!ts.stat?.isFile()) throw new Error(`${ts.destination} が通常ファイルではありません`);
  return analyzeTsConfig(projectDir, ts, true, false).hasReferences;
}

/** @param {string[]} selected @returns {ConfigPlan} */
function planConfigFiles(
  projectDir,
  selected,
  status = checkConfigFileStatus(projectDir),
  dryRun = false,
) {
  const byId = new Map(status.map((entry) => [entry.id, entry]));
  const entries = selected.map((id) => {
    const entry = byId.get(id);
    if (!entry) throw new Error(`無効な設定ファイルID: ${id}`);
    validateDestination(projectDir, entry);
    return entry;
  });
  // 選択外の参照先には、対話開始時ではなく計画時の状態を使う。
  const reference = (id) =>
    entries.find((file) => file.id === id) ?? fileStatus(projectDir, getConfig(id), false);
  const typescript = selected.includes("typescript");
  const checkTypes = typescript || selected.includes("vitest");
  const generateBiome = entries.some((file) => file.id === "biome" && file.action !== "keep");
  const { globals, warning } =
    checkTypes || generateBiome
      ? resolveVitestConfig(projectDir, entries, reference("vitest"))
      : { globals: false };
  const ts = checkTypes
    ? analyzeTsConfig(projectDir, reference("typescript"), typescript, globals)
    : {};
  const ignore = reference("gitignore").stat;
  const useIgnoreFile = selected.includes("gitignore") || !!(ignore?.isFile() && ignore.size);
  const files = entries.map((entry) =>
    prepareFile(projectDir, entry, {
      vitestGlobals: globals,
      vitestWarning: warning,
      useIgnoreFile,
    }),
  );
  for (const file of files) {
    if (file.action === "overwrite" || file.action === "append")
      fs.accessSync(path.join(projectDir, file.destination), fs.constants.W_OK);
  }
  // init --dry-run では作成先ディレクトリ自体がまだ存在しない。
  if (
    files.some((file) => file.action === "create" || file.action === "overwrite") &&
    (!dryRun || fs.existsSync(projectDir))
  )
    fs.accessSync(projectDir, fs.constants.W_OK);
  return { selected, files, dryRun, vitestGlobals: globals, ...ts };
}

/** @param {ConfigFileStatus} file @returns {PlannedFile} */
function prepareFile(projectDir, file, options) {
  if (file.id === "vitest" && options.vitestWarning)
    return { ...file, action: "keep", warning: options.vitestWarning };
  if (file.action === "keep") return { ...file, action: "keep" };
  const config = getConfig(file.id);
  const template = fs.readFileSync(config.source, "utf8");
  if (file.id === "gitignore") {
    const content = file.exists
      ? fs.readFileSync(path.join(projectDir, file.destination), "utf8")
      : undefined;
    return { ...file, ...planGitignore(template, content) };
  }
  const content = config.contentModifier?.(template, options) ?? template;
  return { ...file, action: file.action, content };
}

module.exports = { planConfigFiles, hasProjectReferences };
