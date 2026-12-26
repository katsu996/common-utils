import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { createTempDirectory } from "./temp-directory";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createProjectService } = require("../bin/cli/services/project");

function createChild() {
  const child = new EventEmitter();
  child.on = vi.fn(child.on.bind(child));
  return child;
}

function createDependencies(overrides = {}) {
  return {
    spawnFn: vi.fn(),
    logRef: { info: vi.fn(), success: vi.fn() },
    themeModule: { warning: vi.fn((message) => message) },
    globalOptionsRef: { dryRun: false, skipInstall: false },
    configFiles: [{ id: "typescript", filename: "tsconfig.json" }],
    applyConfigFileFn: vi.fn().mockReturnValue({ success: true, file: "tsconfig.json" }),
    processRef: { platform: "linux", cwd: () => "/workspace" },
    ...overrides,
  };
}

describe("project service", () => {
  let dependencies;

  beforeEach(() => {
    dependencies = createDependencies();
  });

  it("Vite プロジェクトを作成し、成功時に完了を通知する", async () => {
    const child = createChild();
    dependencies.spawnFn.mockReturnValue(child);
    const service = createProjectService(dependencies);

    const dir = createTempDirectory();
    dependencies.processRef.cwd = () => dir;
    const creating = service.createViteProject("sample-app");
    fs.mkdirSync(path.join(dir, "sample-app"));
    fs.writeFileSync(path.join(dir, "sample-app/package.json"), "{}");
    child.emit("close", 0);
    await creating;

    expect(dependencies.spawnFn).toHaveBeenCalledWith(
      "pnpm",
      ["create", "vite", "sample-app", "--no-immediate"],
      {
        cwd: dir,
        stdio: "inherit",
        shell: false,
      },
    );
    expect(dependencies.logRef.success).toHaveBeenCalledWith(
      "Viteプロジェクト「sample-app」を作成しました",
    );
  });

  it("既存ディレクトリを拒否し、終了コード0でも未作成なら失敗する", async () => {
    const dir = createTempDirectory();
    dependencies.processRef.cwd = () => dir;
    const service = createProjectService(dependencies);
    fs.mkdirSync(path.join(dir, "demo"));
    fs.writeFileSync(path.join(dir, "demo/package.json"), "original");
    await expect(service.createViteProject("demo")).rejects.toThrow("空のディレクトリ");
    expect(dependencies.spawnFn).not.toHaveBeenCalled();
    const child = createChild();
    dependencies.spawnFn.mockReturnValue(child);
    const creating = service.createViteProject("cancelled");
    child.emit("close", 0);
    await expect(creating).rejects.toThrow("package.json");
    expect(dependencies.logRef.success).not.toHaveBeenCalled();
  });

  it("外部コマンドが失敗した場合は終了コードを含むエラーを返す", async () => {
    const child = createChild();
    dependencies.spawnFn.mockReturnValue(child);
    const service = createProjectService(dependencies);

    const creating = service.createViteProject("sample-app");
    child.emit("close", 1);

    await expect(creating).rejects.toThrow("pnpm の実行に失敗しました (exit code: 1)");
  });

  it("dry-run 時は Vite プロジェクトを作成しない", async () => {
    dependencies.globalOptionsRef.dryRun = true;
    const service = createProjectService(dependencies);

    await service.createViteProject("sample-app");

    expect(dependencies.spawnFn).not.toHaveBeenCalled();
    expect(dependencies.logRef.info).toHaveBeenCalledWith(
      "[DRY RUN] pnpm create vite sample-app --no-immediate",
    );
  });

  it("依存関係を導入し、成功時に完了を通知する", async () => {
    const child = createChild();
    dependencies.spawnFn.mockReturnValue(child);
    const service = createProjectService(dependencies);

    const installing = service.installDependencies("/workspace/app", ["typescript", "vitest"]);
    child.emit("close", 0);
    await installing;

    expect(dependencies.spawnFn).toHaveBeenCalledWith(
      "pnpm",
      ["add", "-D", "--save-exact", "typescript", "vitest"],
      { cwd: "/workspace/app", stdio: "inherit", shell: false },
    );
    expect(dependencies.logRef.success).toHaveBeenCalledWith(
      "依存関係のインストールが完了しました",
    );
  });

  it("追加分がなければ生成済みの依存関係をインストールする", async () => {
    const child = createChild();
    dependencies.spawnFn.mockReturnValue(child);
    const installing = createProjectService(dependencies).installDependencies("/workspace/app", []);
    child.emit("close", 0);
    await installing;
    expect(dependencies.spawnFn).toHaveBeenCalledWith(
      "pnpm",
      ["install"],
      expect.objectContaining({ cwd: "/workspace/app" }),
    );
  });

  it("skip-install 時は外部コマンドを起動しない", async () => {
    const service = createProjectService(dependencies);
    dependencies.globalOptionsRef.skipInstall = true;
    await service.installDependencies("/workspace/app", []);
    await service.installDependencies("/workspace/app", ["typescript"]);

    expect(dependencies.spawnFn).not.toHaveBeenCalled();
    expect(dependencies.logRef.info).toHaveBeenCalledWith(
      "依存関係のインストールをスキップしました",
    );
  });

  it("更新前の状態に基づいて選択順に作成と更新を区別する", () => {
    dependencies.configFiles.push({ id: "vite", filename: "vite.config.ts" });
    dependencies.applyConfigFileFn.mockImplementation(({ filename }) => ({
      success: true,
      file: filename,
    }));
    const results = createProjectService(dependencies).applyConfigFiles(
      "/workspace/app",
      ["vite", "typescript"],
      new Set(["typescript"]),
    );
    expect(results).toEqual([
      { success: true, file: "vite.config.ts", wasExisting: false },
      { success: true, file: "tsconfig.json", wasExisting: true },
    ]);
  });

  it("上書きは update で選択した既存設定に限り、全ファイルに置換予定を渡す", () => {
    dependencies.globalOptionsRef.overwrite = true;
    dependencies.configFiles.push({ id: "vite", filename: "vite.config.ts" });
    const service = createProjectService(dependencies);
    const selected = ["typescript", "vite"];
    service.applyConfigFiles("/workspace/app", selected, new Set(["vite", "biome"]));
    const plan = { selected, replacing: ["vite"] };
    expect(dependencies.applyConfigFileFn.mock.calls.map((args) => args.slice(2))).toEqual([
      [false, plan],
      [true, plan],
    ]);
    service.applyConfigFiles("/workspace/app", ["vite"]);
    expect(dependencies.applyConfigFileFn.mock.lastCall.slice(2)).toEqual([
      false,
      { selected: ["vite"], replacing: [] },
    ]);
  });

  it("gitignore と未知の設定 ID を除外して既知の設定のみ適用する", () => {
    const service = createProjectService(dependencies);

    const results = service.applyConfigFiles("/workspace/app", [
      "typescript",
      "gitignore",
      "not-found",
    ]);

    expect(dependencies.applyConfigFileFn).toHaveBeenCalledWith(
      { id: "typescript", filename: "tsconfig.json" },
      "/workspace/app",
      false,
      { selected: ["typescript", "not-found"], replacing: [] },
    );
    expect(results).toEqual([{ success: true, file: "tsconfig.json" }]);
  });
});
