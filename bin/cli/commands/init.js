const path = require("node:path");
const { showIntro, showProjectResults } = require("../ui/display");

function createInitCommand({
  prompts = require("../ui/prompts"),
  project = require("../services/project"),
  processRef = process,
} = {}) {
  /** @param {import('../services/project').CliOptions} options */
  return async function initCommand(options = {}) {
    showIntro();
    const projectName = await prompts.getProjectNameInput();
    if (!projectName) return;
    const selected = options.config ?? (await prompts.getConfigFileSelection());
    if (!selected) return;

    const projectDir = path.join(processRef.cwd(), projectName);
    const pkg = await project.createViteProject(projectName, options);
    const result = await project.applyProject(projectDir, selected, pkg, {
      ...options,
      isNew: true,
    });
    showProjectResults(result, { ...options, projectName, projectDir });
    if (result.error) throw new Error(result.error);
  };
}

module.exports = { createInitCommand, initCommand: createInitCommand() };
