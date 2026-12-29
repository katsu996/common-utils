const { checkConfigFileStatus } = require("../config-files");
const { readPackageJson } = require("../package");
const { showIntro, showConfigFileStatus, showProjectResults } = require("../ui/display");

function createUpdateCommand({
  prompts = require("../ui/prompts"),
  project = require("../services/project"),
  processRef = process,
} = {}) {
  /** @param {import('../services/project').CliOptions} options */
  return async function updateCommand(options = {}) {
    showIntro();
    const projectDir = processRef.cwd();
    let pkg = readPackageJson(projectDir);
    const status = checkConfigFileStatus(projectDir, options);
    showConfigFileStatus(status);
    const selected = options.config ?? (await prompts.getConfigFileSelection(status));
    if (!selected) return;

    // 対話中に別のプロセスが追加した依存も保持する。
    if (!options.config) pkg = readPackageJson(projectDir);
    const result = await project.applyProject(projectDir, selected, pkg, { ...options, status });
    showProjectResults(result, options);
    if (result.error) throw new Error(result.error);
  };
}

module.exports = { createUpdateCommand, updateCommand: createUpdateCommand() };
