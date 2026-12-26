const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { readPackageJson, updatePackageJson } = require("../package");
const { log } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { applyConfigFile, planConfigFiles } = require("../config-files");
const { updateGitignore } = require("../gitignore");
const { collectDependencies, verifyInstalledVitest } = require("../dependencies");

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
      return;
    }
    // init では追加分がなくても Vite テンプレート自体の依存を導入する。
    const args = dependenciesToInstall.length
      ? ["add", "-D", "--save-exact", ...dependenciesToInstall]
      : ["install"];
    if (dryRun) {
      logRef.info(theme.warning(`[DRY RUN] pnpm ${args.join(" ")}`));
      return;
    }
    logRef.info("依存関係をインストール中...");
    await spawnAsync("pnpm", args, projectDir);
    logRef.success("依存関係のインストールが完了しました");
  }

  /** @param {{status?: ReturnType<typeof import('../config-files').checkConfigFileStatus>, isNew?: boolean, dryRun?: boolean, skipInstall?: boolean}} options */
  async function applyProject(projectDir, selected, pkg, options = {}) {
    const { status, isNew, dryRun, skipInstall } = options;
    const missing = collectDependencies(selected, pkg, projectDir, {
      skipInstall,
      warn: logRef.warning,
    });
    const plan = planConfigFiles(projectDir, selected, status);
    plan.dryRun = dryRun;
    if (plan.warning) logRef.warning(plan.warning);
    const results = applyConfigFiles(projectDir, plan);
    if (results.some((result) => !result.success))
      return { results, packageUpdateResult: undefined };
    if (isNew || missing.length || skipInstall) {
      try {
        await installDependencies(projectDir, missing, { dryRun, skipInstall });
        if (!dryRun && !skipInstall && selected.includes("vitest"))
          verifyInstalledVitest(projectDir);
      } catch (error) {
        const applied = results
          .filter((result) => result.action !== "keep")
          .map((result) => result.file);
        if (applied.length) logRef.warning(`適用済みの設定ファイル: ${applied.join(", ")}`);
        throw error;
      }
    }
    const packageUpdateResult =
      isNew || selected.some((id) => id !== "gitignore")
        ? updatePackageJson(projectDir, plan, isNew)
        : { success: true };
    return { results, packageUpdateResult };
  }

  return {
    createViteProject,
    installDependencies,
    applyProject,
  };
}

function applyConfigFiles(projectDir, plan) {
  // Biome は .gitignore の有無で内容が変わるため先に処理する。
  const ignore = plan.selected.includes("gitignore") && updateGitignore(projectDir, plan);
  const results = plan.files
    .filter(({ id }) => id !== "gitignore")
    .map((file) => applyConfigFile(file, projectDir, plan));
  if (ignore) results.push({ ...ignore, file: ".gitignore" });
  return results;
}

const projectService = createProjectService();

module.exports = { validateProjectName, createProjectService, ...projectService };
