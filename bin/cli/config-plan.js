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
 * @typedef {"none" | "solution" | "unsupported"} ReferenceMode
 * @typedef {import('./config-files-data').TemplateOptions & {vitestWarning?: string}} ConfigContext
 * @typedef {Object} ConfigPlan
 * @property {string[]} selected
 * @property {PlannedFile[]} files
 * @property {boolean} dryRun
 * @property {boolean} vitestGlobals
 * @property {ReferenceMode} referenceMode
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

function readTsConfig(file) {
  const errors = [];
  const content = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const config = parse(content, errors, { allowTrailingComma: true });
  if (!errors.length && config && typeof config === "object" && !Array.isArray(config))
    return config;
}

function isLeafProject(projectDir, reference) {
  if (typeof reference?.path !== "string" || !reference.path) return false;
  const target = path.resolve(projectDir, reference.path);
  const file = target.endsWith(".json") ? target : path.join(target, "tsconfig.json");
  try {
    if (!fs.lstatSync(file).isFile()) return false;
    const config = readTsConfig(file);
    return !!config && (config.references === undefined || isEmptyArray(config.references));
  } catch {
    // 参照先を確認できなければスクリプトの自動追加だけを保留する。
    return false;
  }
}

function isEmptyArray(value) {
  return Array.isArray(value) && value.length === 0;
}

/** @returns {ReferenceMode} */
function referenceMode(projectDir, config) {
  if (config.references === undefined || isEmptyArray(config.references)) return "none";
  // ソースを持つプロジェクトからの参照に --noEmit を強制すると TS6310 になる。
  const solution =
    isEmptyArray(config.files) &&
    (isEmptyArray(config.include) || (config.include === undefined && !config.extends));
  return solution &&
    Array.isArray(config.references) &&
    config.references.every((ref) => isLeafProject(projectDir, ref))
    ? "solution"
    : "unsupported";
}

/** @param {ConfigFileStatus} ts @returns {{referenceMode: ReferenceMode, warning?: string}} */
function analyzeTsConfig(projectDir, ts, selected, vitestGlobals) {
  if ((!selected && !vitestGlobals) || !ts.stat?.isFile() || ts.action === "overwrite")
    return { referenceMode: "none" };
  const config = readTsConfig(path.join(projectDir, ts.destination));
  if (selected && !config)
    throw new Error(`${ts.destination} の JSONC を解析できません。オブジェクトが必要です`);
  const types = config?.compilerOptions?.types;
  return {
    referenceMode: selected ? referenceMode(projectDir, config) : "none",
    warning:
      vitestGlobals && !(Array.isArray(types) && types.includes("vitest/globals"))
        ? "既存の tsconfig.json を保持します。Vitest のグローバル API を使う場合は対象の compilerOptions.types に vitest/globals を追加してください"
        : undefined,
  };
}

function readReferenceMode(projectDir) {
  const ts = fileStatus(projectDir, getConfig("typescript"), false);
  if (!ts.stat?.isFile()) throw new Error(`${ts.destination} が通常ファイルではありません`);
  return analyzeTsConfig(projectDir, ts, true, false).referenceMode;
}

/** @param {ConfigFileStatus[]} entries */
function resolveConfigContext(projectDir, entries) {
  const selected = (id) => entries.find((file) => file.id === id);
  // 選択外の参照先には、対話開始時ではなく計画時の状態を使う。
  const reference = (id) => selected(id) ?? fileStatus(projectDir, getConfig(id), false);
  const typescript = !!selected("typescript");
  const checkTypes = typescript || !!selected("vitest");
  const biome = selected("biome");
  const { globals, warning } =
    checkTypes || (biome && biome.action !== "keep")
      ? resolveVitestConfig(projectDir, entries, reference("vitest"))
      : { globals: false };
  const ignore = reference("gitignore").stat;
  return {
    vitestGlobals: globals,
    vitestWarning: warning,
    useIgnoreFile: !!selected("gitignore") || !!(ignore?.isFile() && ignore.size),
    ...analyzeTsConfig(projectDir, reference("typescript"), typescript, checkTypes && globals),
  };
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
  const context = resolveConfigContext(projectDir, entries);
  const files = entries.map((entry) => prepareFile(projectDir, entry, context));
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
  const { vitestGlobals, referenceMode, warning } = context;
  return { selected, files, dryRun, vitestGlobals, referenceMode, warning };
}

/** @param {ConfigFileStatus} file @param {ConfigContext} options @returns {PlannedFile} */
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

module.exports = { planConfigFiles, readReferenceMode };
