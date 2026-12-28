const { checkConfigFileStatus } = require("../config-files");
const { readPackageJson } = require("../package");
const { showIntro, showConfigFileStatus, showProjectResults } = require("../ui/display");

function createUpdateCommand({
  prompts = require("../ui/prompts"),
  project = require("../services/project"),
  processRef = process,
} = {}) {
  return async function updateCommand(options = {}) {
    showIntro();
    const projectDir = processRef.cwd();
    const pkg = readPackageJson(projectDir);
    const status = checkConfigFileStatus(projectDir, options);
    showConfigFileStatus(status);
    const selected = options.config ?? (await prompts.getConfigFileSelection(status));
    if (!selected) return;

    const result = await project.applyProject(projectDir, selected, pkg, { ...options, status });
    showProjectResults(result, options);
    if (result.error) throw new Error(result.error);
  };
}

module.exports = { createUpdateCommand, updateCommand: createUpdateCommand() };
