const { outro, isCancel, cancel, log } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const {
  showIntro,
  showConfigFileStatus,
  showResults,
  showAvailableCommands,
} = require("../ui/display");
const { getExistingProjectConfigSelection } = require("../ui/prompts");
const { installDependencies, applyConfigFiles } = require("../services/project");
const { checkConfigFileStatus, updateGitignore, collectDependencies } = require("../config-files");
const { updatePackageJsonExisting } = require("../package");
const { globalOptions } = require("../utils/global-options");
const { handleError } = require("../utils/errors");

function createUpdateCommand(dependencies = {}) {
  const {
    outroFn = outro,
    isCancelFn = isCancel,
    cancelFn = cancel,
    logRef = log,
    themeModule = theme,
    showIntroFn = showIntro,
    showConfigFileStatusFn = showConfigFileStatus,
    showResultsFn = showResults,
    showAvailableCommandsFn = showAvailableCommands,
    getExistingProjectConfigSelectionFn = getExistingProjectConfigSelection,
    installDependenciesFn = installDependencies,
    checkConfigFileStatusFn = checkConfigFileStatus,
    applyConfigFilesFn = applyConfigFiles,
    updateGitignoreFn = updateGitignore,
    collectDependenciesFn = collectDependencies,
    updatePackageJsonExistingFn = updatePackageJsonExisting,
    globalOptionsRef = globalOptions,
    handleErrorFn = handleError,
    processRef = process,
    consoleRef = console,
  } = dependencies;

  return async function updateCommand() {
    try {
      showIntroFn();
      const fileStatus = checkConfigFileStatusFn();
      showConfigFileStatusFn(fileStatus);
      const selectedConfigs = await getExistingProjectConfigSelectionFn(fileStatus);
      if (
        selectedConfigs === null ||
        selectedConfigs === undefined ||
        isCancelFn(selectedConfigs)
      ) {
        cancelFn(themeModule.warning("設定をキャンセルしました"));
        return;
      }

      const projectDir = processRef.cwd();
      const existingIds = new Set(fileStatus.filter((file) => file.exists).map((file) => file.id));
      const otherConfigs = selectedConfigs.filter((id) => id !== "gitignore");
      const results = applyConfigFilesFn(projectDir, otherConfigs, existingIds);

      if (selectedConfigs.includes("gitignore")) {
        const { success, error } = updateGitignoreFn(projectDir, otherConfigs);
        const result = { success, file: ".gitignore", wasExisting: true };
        if (!success) result.error = error;
        results.push(result);
      }

      const newlyAddedConfigs = otherConfigs.filter((id) => !existingIds.has(id));
      if (newlyAddedConfigs.length > 0) {
        const dependenciesToInstall = collectDependenciesFn(newlyAddedConfigs);
        await installDependenciesFn(projectDir, dependenciesToInstall);
        const packageUpdateResult = updatePackageJsonExistingFn(newlyAddedConfigs);
        if (
          packageUpdateResult?.success &&
          Object.keys(packageUpdateResult.scripts || {}).length > 0
        ) {
          showAvailableCommandsFn(packageUpdateResult);
        }
      }

      showResultsFn(results);
      if (globalOptionsRef.dryRun) {
        consoleRef.log();
        logRef.success(themeModule.warning("[DRY RUN] 実際には変更は行われませんでした"));
      }
      outroFn(themeModule.success("設定が完了しました!"));
    } catch (error) {
      handleErrorFn(error);
    }
  };
}

const updateCommand = createUpdateCommand();

module.exports = { createUpdateCommand, updateCommand };
