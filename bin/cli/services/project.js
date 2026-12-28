const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { readPackageJson, collectScripts, updatePackageJson } = require("../package");
const { log } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { applyConfigFile, planConfigFiles } = require("../config-files");
const { collectDependencies, verifyInstalledVitest } = require("../dependencies");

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
    { skipInstall = false, dryRun = false } = {},
  ) {
    if (skipInstall) {
      logRef.info("依存関係のインストールをスキップしました");
      return false;
    }
    // init では追加分がなくても Vite テンプレート自体の依存を導入する。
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
    const missing = collectDependencies(selected, pkg, projectDir, {
      skipInstall: options.skipInstall,
      warn: logRef.warning,
    });
    const config = planConfigFiles(projectDir, selected, options.status, options.dryRun);
    const scripts = collectScripts(config, projectDir, pkg);
    return { config, missing, scripts };
  }

  /** @param {string[]} selected @param {ProjectOptions} options @returns {Promise<ProjectResult>} */
  async function applyProject(projectDir, selected, pkg, options = {}) {
    const { isNew, dryRun, skipInstall } = options;
    const { config, missing, scripts } = planProject(projectDir, selected, pkg, options);
    if (config.warning) logRef.warning(config.warning);
    const results = [];
    for (const file of config.files) {
      const result = applyConfigFile(file, projectDir, config);
      results.push(result);
      if (!result.success)
        return { results, error: "一部の設定処理に失敗しました。出力を確認してください" };
    }
    let installed = false;
    if (isNew || missing.length || skipInstall) {
      try {
        installed = await installDependencies(projectDir, missing, { dryRun, skipInstall });
        if (installed && selected.includes("vitest")) {
          verifyInstalledVitest(projectDir, readPackageJson(projectDir));
        }
      } catch (error) {
        return { results, error: error.message };
      }
    }
    if (!isNew && selected.every((id) => id === "gitignore")) return { results };
    // pnpm 実行後は依存バージョンが変わるため、スクリプトを再判定する。
    const update = updatePackageJson(projectDir, config, isNew, installed ? undefined : scripts);
    if (!update.success) return { results, error: `package.json: ${update.error}` };
    return { results, scripts: update.scripts };
  }

  return {
    createViteProject,
    installDependencies,
    applyProject,
  };
}

const projectService = createProjectService();

module.exports = { validateProjectName, createProjectService, ...projectService };
