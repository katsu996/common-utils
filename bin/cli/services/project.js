const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { validateProjectName, readPackageJson, updatePackageJson } = require("../package");
const { log } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { globalOptions } = require("../utils/global-options");
const { CONFIG_FILES } = require("../config-files-data");
const { applyConfigFile, planConfigFiles } = require("../config-files");
const { updateGitignore } = require("../gitignore");
const { collectDependencies } = require("../dependencies");

function createProjectService(dependencies = {}) {
  const { spawnFn = spawn, logRef = log, processRef = process } = dependencies;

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

  async function createViteProject(projectName) {
    if (!projectName?.trim()) throw new Error("プロジェクト名が指定されていません");
    const error = validateProjectName(projectName);
    if (error) throw new Error(error);
    const dir = path.join(processRef.cwd(), projectName);
    const target = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (target && (!target.isDirectory() || fs.readdirSync(dir).length > 0)) {
      throw new Error(`空のディレクトリを指定してください: ${dir}`);
    }
    if (globalOptions.dryRun) {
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

  async function installDependencies(projectDir, dependenciesToInstall) {
    if (globalOptions.skipInstall) {
      logRef.info("依存関係のインストールをスキップしました");
      return;
    }
    // init では追加分がなくても Vite テンプレート自体の依存を導入する。
    const args = dependenciesToInstall.length
      ? ["add", "-D", "--save-exact", ...dependenciesToInstall]
      : ["install"];
    if (globalOptions.dryRun) {
      logRef.info(theme.warning(`[DRY RUN] pnpm ${args.join(" ")}`));
      return;
    }
    logRef.info("依存関係をインストール中...");
    await spawnAsync("pnpm", args, projectDir);
    logRef.success("依存関係のインストールが完了しました");
  }

  async function applyProject(projectDir, selected, pkg, existingIds) {
    const isNew = !existingIds;
    const missing = collectDependencies(selected, pkg, projectDir);
    const plan = planConfigFiles(projectDir, selected, existingIds);
    if (plan.warning) logRef.warning(plan.warning);
    const results = applyConfigFiles(projectDir, plan, existingIds);
    if (results.some((result) => !result.success)) return { results };
    if (isNew || missing.length) {
      try {
        await installDependencies(projectDir, missing);
      } catch (error) {
        const applied = results.filter((result) => !result.skipped).map((result) => result.file);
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

function applyConfigFiles(projectDir, plan, existingIds) {
  // Biome は .gitignore の有無で内容が変わるため先に処理する。
  const ignore = plan.selected.includes("gitignore") && updateGitignore(projectDir);
  const results = [];
  for (const id of plan.selected) {
    if (id === "gitignore") continue;
    const file = CONFIG_FILES.find((entry) => entry.id === id);
    const result = applyConfigFile(file, projectDir, plan);
    results.push(existingIds ? { ...result, wasExisting: existingIds.has(id) } : result);
  }
  if (ignore) results.push({ ...ignore, file: ".gitignore" });
  return results;
}

const projectService = createProjectService();

module.exports = { createProjectService, ...projectService };
