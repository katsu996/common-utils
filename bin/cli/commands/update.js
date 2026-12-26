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
const { readPackageJson, updatePackageJsonExisting } = require("../package");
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
    readPackageJsonFn = readPackageJson,
    updatePackageJsonExistingFn = updatePackageJsonExisting,
    globalOptionsRef = globalOptions,
    handleErrorFn = handleError,
    processRef = process,
    consoleRef = console,
  } = dependencies;

  return async function updateCommand() {
    try {
      showIntroFn();
      const projectDir = processRef.cwd();
      const pkg = readPackageJsonFn(projectDir);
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

      const existingIds = new Set(fileStatus.filter((file) => file.exists).map((file) => file.id));
      const otherConfigs = selectedConfigs.filter((id) => id !== "gitignore");
      const missing = otherConfigs.length ? collectDependenciesFn(otherConfigs, pkg) : [];
      const ignore = selectedConfigs.includes("gitignore") && updateGitignoreFn(projectDir);
      const results = applyConfigFilesFn(projectDir, otherConfigs, existingIds);
      if (ignore)
        results.push({ ...ignore, file: ".gitignore", wasExisting: existingIds.has("gitignore") });

      showResultsFn(results);
      if (results.some((result) => !result.success)) {
        processRef.exitCode = 1;
        outroFn(themeModule.warning("一部の設定処理に失敗しました。出力を確認してください"));
        return;
      }
      if (otherConfigs.length) {
        if (missing.length) await installDependenciesFn(projectDir, missing);
        const result = updatePackageJsonExistingFn(otherConfigs);
        if (!result.success) throw new Error(`package.json: ${result.error}`);
        showAvailableCommandsFn(result);
      }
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
