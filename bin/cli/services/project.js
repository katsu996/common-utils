const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { readPackageJson, planPackageJson, updatePackageJson } = require("../package");
const { log } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { showPackageUpdate } = require("../ui/display");
const { applyConfigFile } = require("../config-files");
const { getConfig } = require("../config-files-data");
const { hasProjectReferences, planConfigFiles } = require("../config-plan");
const { collectDependencies, dependencySpec, verifyInstalledVitest } = require("../dependencies");

/**
 * @typedef {{status?: import('../config-files').ConfigFileStatus[], isNew?: boolean, dryRun?: boolean, skipInstall?: boolean}} ProjectOptions
 * @typedef {Object} ProjectResult
 * @property {import('../config-files').ConfigFileResult[]} results
 * @property {Record<string, string>} [scripts]
 * @property {string} [error]
 */

function validateProjectName(value) {
  if (!value?.trim()) return;
  if (value.length > 255) return "プロジェクト名は255文字以内で入力してください";
  if (value.startsWith("-")) return "プロジェクト名の先頭にハイフンは使用できません";
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
    return "プロジェクト名は英数字とハイフン、アンダースコアのみ使用可能です";
  }
}

function createProjectService(dependencies = {}) {
  const { spawnFn = spawn, logRef = log, processRef = process } = dependencies;

  /** @returns {Promise<void>} */
  function spawnAsync(command, args, cwd) {
    return new Promise((resolve, reject) => {
      const isWindows = processRef.platform === "win32";
      const child = spawnFn(command, args, {
        cwd,
        stdio: "inherit",
        shell: isWindows,
      });
      child.on("close", (code) => {
        if (code === 0) resolve();
        else {
          reject(new Error(`${command} の実行に失敗しました (exit code: ${code})`));
        }
      });
      child.on("error", (error) => reject(error));
    });
  }

  async function createViteProject(projectName, { dryRun = false } = {}) {
    if (!projectName?.trim()) throw new Error("プロジェクト名が指定されていません");
    const error = validateProjectName(projectName);
    if (error) throw new Error(error);
    const dir = path.join(processRef.cwd(), projectName);
    const target = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (target && (!target.isDirectory() || fs.readdirSync(dir).length > 0)) {
      throw new Error(`空のディレクトリを指定してください: ${dir}`);
    }
    if (dryRun) {
      logRef.info(theme.warning(`[DRY RUN] pnpm create vite ${projectName} --no-immediate`));
      return {};
    }
    logRef.info("Viteプロジェクトを作成中...");
    await spawnAsync("pnpm", ["create", "vite", projectName, "--no-immediate"], processRef.cwd());
    // create-vite はキャンセルでも終了コード 0 を返す。
    const pkg = readPackageJson(dir);
    logRef.success(`Viteプロジェクト「${projectName}」を作成しました`);
    return pkg;
  }

  async function installDependencies(
    projectDir,
    dependenciesToInstall,
    { skipInstall = false, dryRun = false, isNew = false } = {},
  ) {
    if (skipInstall) {
      logRef.info("依存関係のインストールをスキップしました");
      return false;
    }
    // init では追加分がなくても Vite テンプレート自体の依存を導入する。
    if (!isNew && !dependenciesToInstall.length) return false;
    const args = dependenciesToInstall.length
      ? ["add", "-D", "--save-exact", ...dependenciesToInstall]
      : ["install"];
    if (dryRun) {
      logRef.info(theme.warning(`[DRY RUN] pnpm ${args.join(" ")}`));
      return false;
    }
    logRef.info("依存関係をインストール中...");
    await spawnAsync("pnpm", args, projectDir);
    logRef.success("依存関係のインストールが完了しました");
    return true;
  }

  /** @param {string[]} selected @param {ProjectOptions} options */
  function planProject(projectDir, selected, pkg, options) {
    const warnings = [];
    const missing = collectDependencies(selected, pkg, projectDir, {
      skipInstall: options.skipInstall,
      warn: (message) => warnings.push(message),
    });
    const config = planConfigFiles(projectDir, selected, options.status, options.dryRun);
    if (config.warning) warnings.push(config.warning);
    if (
      config.vitestGlobals &&
      !dependencySpec(pkg, "vitest") &&
      (options.skipInstall || !selected.includes("vitest"))
    ) {
      warnings.push(
        "Vitest が依存に未登録です。グローバル型を使う前に katsu-config update -c vitest を実行してください",
      );
    }
    const updateManifest =
      options.isNew || selected.some((id) => Object.keys(getConfig(id).scripts).length > 0);
    const changed =
      updateManifest && planPackageJson(projectDir, config, pkg, options.isNew).changed;
    if ((changed || missing.length) && !(options.isNew && options.dryRun)) {
      fs.accessSync(path.join(projectDir, "package.json"), fs.constants.W_OK);
    }
    return { config, missing, warnings, updateManifest };
  }

  /** @param {string[]} selected @param {ProjectOptions} options @returns {Promise<ProjectResult>} */
  async function applyProject(projectDir, selected, pkg, options = {}) {
    const { config, missing, warnings, updateManifest } = planProject(
      projectDir,
      selected,
      pkg,
      options,
    );
    for (const message of warnings) logRef.warning(message);
    const results = [];
    for (const file of config.files) {
      const result = applyConfigFile(file, projectDir, config);
      results.push(result);
      if (!result.success)
        return { results, error: "一部の設定処理に失敗しました。出力を確認してください" };
    }
    try {
      const installed = await installDependencies(projectDir, missing, options);
      if (installed && selected.includes("vitest")) {
        verifyInstalledVitest(projectDir, readPackageJson(projectDir));
      }
      if (!updateManifest) return { results };
      // pnpm 実行中に変更された参照と依存を反映する。
      if (installed && selected.includes("typescript"))
        config.hasReferences = hasProjectReferences(projectDir);
      const update = updatePackageJson(projectDir, config, options.isNew, installed);
      if (!update.success) return { results, error: `package.json: ${update.error}` };
      showPackageUpdate(update, options.isNew, logRef);
      return { results, scripts: update.scripts };
    } catch (error) {
      return { results, error: error.message };
    }
  }

  return {
    createViteProject,
    installDependencies,
    applyProject,
  };
}

const projectService = createProjectService();

module.exports = { validateProjectName, createProjectService, ...projectService };
