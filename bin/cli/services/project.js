const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { validateProjectName, readPackageJson } = require("../package");
const { log } = require("@clack/prompts");
const { theme } = require("../ui/theme");
const { globalOptions } = require("../utils/global-options");
const { CONFIG_FILES, applyConfigFile } = require("../config-files");

function createProjectService(dependencies = {}) {
  const {
    spawnFn = spawn,
    logRef = log,
    themeModule = theme,
    globalOptionsRef = globalOptions,
    configFiles = CONFIG_FILES,
    applyConfigFileFn = applyConfigFile,
    processRef = process,
  } = dependencies;

  function spawnAsync(command, args, cwd) {
    return new Promise((resolve, reject) => {
      const isWindows = processRef.platform === "win32";
      const child = spawnFn(command, args, {
        cwd,
        stdio: globalOptionsRef.dryRun ? "pipe" : "inherit",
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
    if (globalOptionsRef.dryRun) {
      logRef.info(themeModule.warning(`[DRY RUN] pnpm create vite ${projectName} --no-immediate`));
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
    if (globalOptionsRef.skipInstall) {
      logRef.info("依存関係のインストールをスキップしました");
      return;
    }
    // init では追加分がなくても Vite テンプレート自体の依存を導入する。
    const args = dependenciesToInstall.length
      ? ["add", "-D", "--save-exact", ...dependenciesToInstall]
      : ["install"];
    if (globalOptionsRef.dryRun) {
      logRef.info(themeModule.warning(`[DRY RUN] pnpm ${args.join(" ")}`));
      return;
    }
    logRef.info("依存関係をインストール中...");
    await spawnAsync("pnpm", args, projectDir);
    logRef.success("依存関係のインストールが完了しました");
  }

  function applyConfigFiles(projectDir, selectedConfigs, existingIds) {
    const results = [];
    const normalConfigs = selectedConfigs.filter((id) => id !== "gitignore");
    const replacing = globalOptionsRef.overwrite
      ? normalConfigs.filter((id) => existingIds?.has(id))
      : [];
    for (const configId of normalConfigs) {
      const configFile = configFiles.find((file) => file.id === configId);
      if (configFile) {
        const result = applyConfigFileFn(configFile, projectDir, replacing.includes(configId), {
          selected: normalConfigs,
          replacing,
        });
        results.push(existingIds ? { ...result, wasExisting: existingIds.has(configId) } : result);
      }
    }
    return results;
  }

  return {
    spawnAsync,
    createViteProject,
    installDependencies,
    applyConfigFiles,
  };
}

const projectService = createProjectService();

module.exports = { createProjectService, ...projectService };
