const { outro, log } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { checkConfigFileStatus } = require("../config-files");
const { readPackageJson } = require("../package");
const { globalOptions } = require("../utils/global-options");
const { handleError } = require("../utils/errors");

function createUpdateCommand({
  prompts = require("../ui/prompts"),
  project = require("../services/project"),
  display = require("../ui/display"),
  outroFn = outro,
  handleErrorFn = handleError,
  processRef = process,
} = {}) {
  return async function updateCommand() {
    try {
      display.showIntro();
      const projectDir = processRef.cwd();
      const pkg = readPackageJson(projectDir);
      const fileStatus = checkConfigFileStatus(projectDir);
      display.showConfigFileStatus(fileStatus);
      const selected = await prompts.getConfigFileSelection(fileStatus);
      if (!selected) return;

      const existingIds = new Set(fileStatus.filter((file) => file.exists).map((file) => file.id));
      const { results, packageUpdateResult } = await project.applyProject(
        projectDir,
        selected,
        pkg,
        existingIds,
      );
      display.showResults(results);
      if (packageUpdateResult?.error) throw new Error(`package.json: ${packageUpdateResult.error}`);
      if (!packageUpdateResult?.success) {
        processRef.exitCode = 1;
        outroFn(theme.warning("一部の設定処理に失敗しました。出力を確認してください"));
        return;
      }
      display.showAvailableCommands(packageUpdateResult);
      if (globalOptions.dryRun) {
        console.log();
        log.success(theme.warning("[DRY RUN] 実際には変更は行われませんでした"));
      }
      outroFn(theme.success("設定が完了しました!"));
    } catch (error) {
      handleErrorFn(error);
    }
  };
}

module.exports = { createUpdateCommand, updateCommand: createUpdateCommand() };
