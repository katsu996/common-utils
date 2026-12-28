const fs = require("node:fs");
const path = require("node:path");
const { CONFIG_FILES, getConfig } = require("./config-files-data");
const { replaceFile, sameFile } = require("./utils/file-write");

/**
 * @typedef {"create"|"append"|"overwrite"|"keep"} Action
 * @typedef {Object} ConfigFileStatus
 * @property {string} id
 * @property {string} destination
 * @property {boolean} exists
 * @property {Action} action
 * @property {import('node:fs').BigIntStats} [stat]
 *
 * @typedef {{action: 'keep', warning?: string} | {action: 'create' | 'overwrite' | 'append', content: string}} FileChange
 * @typedef {ConfigFileStatus & FileChange & {added?: string[]}} PlannedFile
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
  if (destination !== file.destination || !sameFile(file.stat, stat)) {
    throw new Error(
      `${file.destination}: 選択後に設定ファイルの状態が変わりました。再実行してください`,
    );
  }
}

/** @param {PlannedFile} file @param {{dryRun: boolean}} options @returns {ConfigFileResult} */
function applyConfigFile(file, projectDir, options) {
  const { destination, action, added } = file;
  const warning = action === "keep" ? file.warning : undefined;
  /** @type {ConfigFileResult} */
  const result = { file: destination, action, success: true, warning, added };
  try {
    validateDestination(projectDir, file);
    if (action === "keep") return result;
    if (options.dryRun) return { ...result, dryRun: true };
    const target = path.join(projectDir, destination);
    if (action === "overwrite") {
      if (!file.stat) throw new Error(`${destination} が存在しません`);
      replaceFile(target, file.content, file.stat, () => validateDestination(projectDir, file));
    } else {
      fs.writeFileSync(target, file.content, { flag: action === "create" ? "wx" : "a" });
    }
    return result;
  } catch (error) {
    return { success: false, file: destination, error: error.message };
  }
}

module.exports = {
  validateConfigIds,
  checkConfigFileStatus,
  existingDestination,
  fileStatus,
  validateDestination,
  applyConfigFile,
};
