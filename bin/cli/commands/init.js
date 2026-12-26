const path = require("node:path");
const { outro } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { showIntro, showProjectResults, showCompletionMessage } = require("../ui/display");
const { getProjectNameInput, getConfigFileSelection } = require("../ui/prompts");
const { createViteProject, installDependencies, applyConfigFiles } = require("../services/project");
const { updateGitignore, collectDependencies } = require("../config-files");
const { updatePackageJson } = require("../package");
const { globalOptions } = require("../utils/global-options");
const { handleError } = require("../utils/errors");

function createInitCommand(dependencies = {}) {
  const {
    pathModule = path,
    outroFn = outro,
    themeModule = theme,
    showIntroFn = showIntro,
    showProjectResultsFn = showProjectResults,
    showCompletionMessageFn = showCompletionMessage,
    getProjectNameInputFn = getProjectNameInput,
    getConfigFileSelectionFn = getConfigFileSelection,
    createViteProjectFn = createViteProject,
    installDependenciesFn = installDependencies,
    applyConfigFilesFn = applyConfigFiles,
    updateGitignoreFn = updateGitignore,
    collectDependenciesFn = collectDependencies,
    updatePackageJsonFn = updatePackageJson,
    globalOptionsRef = globalOptions,
    handleErrorFn = handleError,
    processRef = process,
    consoleRef = console,
  } = dependencies;

  return async function initCommand() {
    try {
      showIntroFn();
      const projectName = await getProjectNameInputFn();
      if (!projectName) return;

      const selectedConfigs = await getConfigFileSelectionFn();
      if (!selectedConfigs) return;

      const projectDir = pathModule.join(processRef.cwd(), projectName);
      const pkg = await createViteProjectFn(projectName);
      const ignore = selectedConfigs.includes("gitignore") && updateGitignoreFn(projectDir);
      const results = applyConfigFilesFn(projectDir, selectedConfigs);
      if (ignore) results.push({ ...ignore, file: ".gitignore" });
      let packageUpdateResult;
      if (results.every((result) => result.success)) {
        const missing = collectDependenciesFn(selectedConfigs, pkg, undefined, projectDir);
        await installDependenciesFn(projectDir, missing);
        packageUpdateResult = updatePackageJsonFn(projectDir, selectedConfigs);
        if (!packageUpdateResult.success) {
          consoleRef.error(
            `${themeModule.error("package.json更新エラー:")} ${packageUpdateResult.error}`,
          );
        }
      }
      showProjectResultsFn(projectDir, results, packageUpdateResult);
      const hasFailure = !packageUpdateResult?.success;
      if (hasFailure) processRef.exitCode = 1;
      if (!globalOptionsRef.dryRun && !hasFailure) {
        showCompletionMessageFn(projectName);
      }
      outroFn(
        hasFailure
          ? themeModule.warning("一部の設定処理に失敗しました。出力を確認してください")
          : themeModule.success("設定が完了しました!"),
      );
      return !hasFailure;
    } catch (error) {
      handleErrorFn(error);
    }
  };
}

const initCommand = createInitCommand();

module.exports = { createInitCommand, initCommand };
