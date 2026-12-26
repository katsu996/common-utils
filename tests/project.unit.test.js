import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { createTempDirectory } from "./temp-directory";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createProjectService } = require("../bin/cli/services/project");
const { checkConfigFileStatus } = require("../bin/cli/config-files");

describe("project service", () => {
  let dir, child, spawnFn, logRef, processRef, service;
  const file = (name) => path.join(dir, name);
  const read = (name) => fs.readFileSync(file(name), "utf8");
  beforeEach(() => {
    dir = createTempDirectory();
    child = new EventEmitter();
    spawnFn = vi.fn(() => child);
    logRef = { info: vi.fn(), success: vi.fn(), warning: vi.fn() };
    processRef = { platform: "linux", cwd: () => dir };
    service = createProjectService({ spawnFn, logRef, processRef });
  });

  it("Vite プロジェクトを作成し、生成済みのマニフェストを返す", async () => {
    const creating = service.createViteProject("sample-app");
    fs.mkdirSync(file("sample-app"));
    fs.writeFileSync(file("sample-app/package.json"), '{"name":"sample-app"}');
    child.emit("close", 0);
    expect(await creating).toEqual({ name: "sample-app" });
    expect(spawnFn).toHaveBeenCalledWith(
      "pnpm",
      ["create", "vite", "sample-app", "--no-immediate"],
      { cwd: dir, stdio: "inherit", shell: false },
    );
    expect(logRef.success).toHaveBeenCalledOnce();
  });

  it("既存ディレクトリを拒否し、終了コード0でも未作成なら失敗する", async () => {
    fs.mkdirSync(file("demo"));
    fs.writeFileSync(file("demo/package.json"), "original");
    await expect(service.createViteProject("demo")).rejects.toThrow("空のディレクトリ");
    expect(spawnFn).not.toHaveBeenCalled();
    const creating = service.createViteProject("cancelled");
    child.emit("close", 0);
    await expect(creating).rejects.toThrow("package.json");
    expect(logRef.success).not.toHaveBeenCalled();
  });

  it("外部コマンドが失敗した場合は終了コードを含むエラーを返す", async () => {
    const creating = service.createViteProject("demo");
    child.emit("close", 1);
    await expect(creating).rejects.toThrow("pnpm の実行に失敗しました (exit code: 1)");
  });

  it("子プロセスの error イベントを呼び出し元へ再送出する", async () => {
    const creating = service.createViteProject("demo");
    const error = new Error("spawn failed");
    child.emit("error", error);
    await expect(creating).rejects.toBe(error);
  });

  it("dry-run では作成・インストールせずコマンドを表示する", async () => {
    await service.createViteProject("demo", { dryRun: true });
    await service.installDependencies(dir, ["typescript", "vitest"], { dryRun: true });
    expect(spawnFn).not.toHaveBeenCalled();
    expect(logRef.info).toHaveBeenCalledWith(
      expect.stringContaining("[DRY RUN] pnpm create vite demo --no-immediate"),
    );
    expect(logRef.info).toHaveBeenCalledWith(
      expect.stringContaining("[DRY RUN] pnpm add -D --save-exact typescript vitest"),
    );
  });

  it.each(["linux", "win32"])("%s で不足分を固定バージョンでインストールする", async (platform) => {
    processRef.platform = platform;
    const installing = service.installDependencies(dir, ["typescript", "vitest"]);
    child.emit("close", 0);
    await installing;
    expect(spawnFn).toHaveBeenCalledWith(
      "pnpm",
      ["add", "-D", "--save-exact", "typescript", "vitest"],
      { cwd: dir, stdio: "inherit", shell: platform === "win32" },
    );
    expect(logRef.success).toHaveBeenCalledOnce();
  });

  it("init では --overwrite でもテンプレートを維持し、追加依存がなくても install する", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    fs.writeFileSync(file("vite.config.ts"), "original");
    const applying = service.applyProject(
      dir,
      ["vite"],
      { devDependencies: { vite: "^8" } },
      { isNew: true, overwrite: true },
    );
    child.emit("close", 0);
    const { results } = await applying;
    expect(results[0]).toMatchObject({ action: "keep" });
    expect(read("vite.config.ts")).toBe("original");
    expect(JSON.parse(read("package.json")).type).toBe("module");
    expect(spawnFn).toHaveBeenCalledWith(
      "pnpm",
      ["install"],
      expect.objectContaining({ cwd: dir }),
    );
  });

  it("update は不足依存がなければ起動せず、既存設定にもスクリプトを補う", async () => {
    const pkg = { devDependencies: { typescript: "5.6.3", "@types/node": "22" } };
    fs.writeFileSync(file("package.json"), JSON.stringify(pkg));
    fs.writeFileSync(file("tsconfig.json"), '{"references":[{"path":"./app"}]}');
    const result = await service.applyProject(dir, ["typescript"], pkg);
    expect(result.results[0]).toMatchObject({ action: "keep" });
    expect(spawnFn).not.toHaveBeenCalled();
    expect(JSON.parse(read("package.json")).scripts["type-check"]).toBe("tsc -b --noEmit");
  });

  it("gitignore を Biome より先に適用し、選択順に作成と更新を報告する", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    fs.writeFileSync(file("vite.config.ts"), "original");
    const { results } = await service.applyProject(
      dir,
      ["biome", "vite", "gitignore"],
      {},
      { status: checkConfigFileStatus(dir, { overwrite: true }), skipInstall: true },
    );
    expect(results.map(({ file, action }) => [file, action])).toEqual([
      ["biome.jsonc", "create"],
      ["vite.config.ts", "overwrite"],
      [".gitignore", "create"],
    ]);
    expect(read("biome.jsonc")).toContain('"useIgnoreFile": true');
    expect(read("vite.config.ts")).not.toBe("original");
    expect(spawnFn).not.toHaveBeenCalled();
  });

  it("依存の導入失敗時は既存設定を除いた適用済みファイルを伝える", async () => {
    fs.writeFileSync(file("vite.config.ts"), "original");
    const applying = service.applyProject(dir, ["vite", "typescript"], {});
    child.emit("close", 1);
    await expect(applying).rejects.toThrow("pnpm");
    expect(logRef.warning).toHaveBeenCalledWith("適用済みの設定ファイル: tsconfig.json");
  });

  it("導入後に Vitest とカバレッジのバージョンがずれたら完了と扱わない", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    const applying = service.applyProject(dir, ["vitest"], {});
    for (const [name, version] of [
      ["vitest", "4.1.12"],
      ["@vitest/coverage-v8", "3.2.6"],
    ]) {
      fs.mkdirSync(file(`node_modules/${name}`), { recursive: true });
      fs.writeFileSync(file(`node_modules/${name}/package.json`), JSON.stringify({ version }));
    }
    child.emit("close", 0);
    await expect(applying).rejects.toThrow("揃えて");
    expect(read("package.json")).toBe("{}");
  });

  it("gitignore 単独の更新では依存の導入や package.json の書き換えをしない", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    const { packageUpdateResult } = await service.applyProject(dir, ["gitignore"], {});
    expect(packageUpdateResult.success).toBe(true);
    expect(spawnFn).not.toHaveBeenCalled();
    expect(read("package.json")).toBe("{}");
  });

  it.each([".gitignore", "tsconfig.json"])(
    "%s の失敗と成功した結果を保持し、導入とマニフェスト変更を止める",
    async (name) => {
      fs.mkdirSync(file(name));
      fs.writeFileSync(file("package.json"), "{}");
      const { results, packageUpdateResult } = await service.applyProject(
        dir,
        ["typescript", "gitignore"],
        {},
      );
      expect(results).toContainEqual(expect.objectContaining({ file: name, success: false }));
      expect(results).toContainEqual(expect.objectContaining({ success: true }));
      expect(packageUpdateResult).toBeUndefined();
      expect(spawnFn).not.toHaveBeenCalled();
      expect(read("package.json")).toBe("{}");
    },
  );
});
