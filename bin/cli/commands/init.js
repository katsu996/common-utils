const path = require("node:path");
const { outro } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { globalOptions } = require("../utils/global-options");
const { handleError } = require("../utils/errors");

function createInitCommand({
  prompts = require("../ui/prompts"),
  project = require("../services/project"),
  display = require("../ui/display"),
  outroFn = outro,
  handleErrorFn = handleError,
  processRef = process,
} = {}) {
  return async function initCommand() {
    try {
      display.showIntro();
      const projectName = await prompts.getProjectNameInput();
      if (!projectName) return;
      const selected = await prompts.getConfigFileSelection();
      if (!selected) return;

      const projectDir = path.join(processRef.cwd(), projectName);
      const pkg = await project.createViteProject(projectName);
      const { results, packageUpdateResult } = await project.applyProject(
        projectDir,
        selected,
        pkg,
      );
      display.showProjectResults(projectDir, results, packageUpdateResult);
      if (packageUpdateResult?.error) throw new Error(`package.json: ${packageUpdateResult.error}`);
      if (!packageUpdateResult?.success) {
        processRef.exitCode = 1;
        outroFn(theme.warning("一部の設定処理に失敗しました。出力を確認してください"));
        return false;
      }
      if (!globalOptions.dryRun) display.showCompletionMessage(projectName);
      outroFn(theme.success("設定が完了しました!"));
      return true;
    } catch (error) {
      handleErrorFn(error);
    }
  };
}

module.exports = { createInitCommand, initCommand: createInitCommand() };
