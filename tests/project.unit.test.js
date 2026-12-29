import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import {
  createTestProject,
  installMockDependency,
  writePackageJson,
  writeSolution,
} from "./temp-directory";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createProjectService } = require("../bin/cli/services/project");
const { checkConfigFileStatus } = require("../bin/cli/config-files");

describe("project service", () => {
  let dir, file, read, child, spawnFn, logRef, processRef, service;
  beforeEach(() => {
    ({ dir, file, read } = createTestProject());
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

  it.each([true, false])(
    "TypeScript 未宣言時は導入予定がある場合だけ参照用コマンドを提案する: skipInstall=%s",
    async (skipInstall) => {
      writePackageJson(dir, {});
      writeSolution(dir);
      const { packageUpdate } = await service.applyProject(
        dir,
        ["typescript"],
        {},
        { skipInstall, dryRun: true },
      );
      expect(packageUpdate.scripts["type-check"]).toBe(skipInstall ? undefined : "tsc -b --noEmit");
      expect(read("package.json")).toBe("{}");
    },
  );

  it("導入中に参照先が別プロジェクトを参照し始めたら type-check を追加しない", async () => {
    const pkg = { devDependencies: { typescript: "7.0.2" } };
    writePackageJson(dir, pkg);
    writeSolution(dir);
    const applying = service.applyProject(dir, ["typescript"], pkg);
    fs.writeFileSync(file("app/tsconfig.json"), '{"references":[{"path":"../lib"}]}');
    child.emit("close", 0);
    const { packageUpdate } = await applying;
    expect(packageUpdate.typeCheckWarning).toContain("手動");
    expect(JSON.parse(read("package.json"))).toEqual(pkg);
  });

  it("update は不足依存がなければ起動せず、既存設定にもスクリプトを補う", async () => {
    const pkg = { devDependencies: { typescript: "5.6.3", "@types/node": "22" } };
    fs.writeFileSync(file("package.json"), JSON.stringify(pkg));
    writeSolution(dir);
    const result = await service.applyProject(dir, ["typescript"], pkg);
    expect(result.results[0]).toMatchObject({ action: "keep" });
    expect(spawnFn).not.toHaveBeenCalled();
    expect(JSON.parse(read("package.json")).scripts["type-check"]).toBe("tsc -b --noEmit");
  });

  it("gitignore の作成計画を Biome に反映し、選択順に作成と更新を報告する", async () => {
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

  it("依存の導入失敗時も既存設定と適用済みファイルの結果を返す", async () => {
    writePackageJson(dir, {});
    fs.writeFileSync(file("vite.config.ts"), "original");
    const applying = service.applyProject(dir, ["vite", "typescript"], {});
    child.emit("close", 1);
    expect(await applying).toMatchObject({
      results: [{ action: "keep" }, { action: "create", file: "tsconfig.json" }],
      error: expect.stringContaining("pnpm"),
    });
  });

  it("pnpm が正常終了してもカバレッジが未導入ならスクリプトを追加しない", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    const applying = service.applyProject(dir, ["vitest"], {});
    installMockDependency(dir, "vitest", "4.1.12");
    child.emit("close", 0);
    expect((await applying).error).toContain("導入を確認できません");
    expect(read("package.json")).toBe("{}");
  });

  it("導入後に Vitest とカバレッジのバージョンがずれたら完了と扱わない", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    const applying = service.applyProject(dir, ["vitest"], {});
    installMockDependency(dir, "vitest", "4.1.12");
    installMockDependency(dir, "@vitest/coverage-v8", "3.2.6");
    child.emit("close", 0);
    expect((await applying).error).toContain("揃えて");
    expect(read("package.json")).toBe("{}");
  });

  it("導入後は pnpm が追加した宣言と実体の不一致も検出する", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    const applying = service.applyProject(dir, ["vitest"], {});
    const devDependencies = { vitest: "4.1.12", "@vitest/coverage-v8": "4.1.12" };
    writePackageJson(dir, { devDependencies });
    for (const name of Object.keys(devDependencies)) installMockDependency(dir, name, "3.2.6");
    child.emit("close", 0);
    expect((await applying).error).toContain("pnpm install");
    expect(JSON.parse(read("package.json"))).toEqual({ devDependencies });
  });

  it.each([
    [{ vitest: "^3", typescript: "^7" }, "containSubset"],
    [{}, "katsu-config update -c vitest"],
  ])("依存導入を省く際も必要な案内だけを一度表示する: %j", async (devDependencies, message) => {
    const pkg = { devDependencies };
    writePackageJson(dir, pkg);
    const result = await service.applyProject(dir, ["vitest"], pkg, {
      skipInstall: true,
      dryRun: true,
    });
    expect(result.error).toBeUndefined();
    expect(logRef.warning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(message));
    expect(spawnFn).not.toHaveBeenCalled();
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
  });

  it("プロジェクト参照に対応しない TypeScript では未対応を返しスクリプトを追加しない", async () => {
    const pkg = { devDependencies: { typescript: "5.5.4" } };
    fs.writeFileSync(file("package.json"), JSON.stringify(pkg));
    writeSolution(dir);
    const result = await service.applyProject(dir, ["typescript"], pkg, { skipInstall: true });
    expect(result.error).toBeUndefined();
    expect(result.packageUpdate.typeCheckWarning).toContain("TypeScript 5.6");
    expect(JSON.parse(read("package.json"))).toEqual(pkg);
  });

  it("導入後に解決された TypeScript でプロジェクト参照用スクリプトを再判定する", async () => {
    const pkg = { devDependencies: { typescript: "^5.5.0" } };
    fs.writeFileSync(file("package.json"), JSON.stringify(pkg));
    writeSolution(dir);
    const applying = service.applyProject(dir, ["typescript"], pkg);
    installMockDependency(dir, "typescript", "5.9.3");
    child.emit("close", 0);
    expect((await applying).packageUpdate.scripts["type-check"]).toBe("tsc -b --noEmit");
  });

  it.each([true, false])(
    "導入中の tsconfig の変更を反映する: references=%s",
    async (references) => {
      const pkg = { devDependencies: { typescript: "7.0.2" } };
      writePackageJson(dir, pkg);
      writeSolution(dir);
      const config = read("tsconfig.json");
      fs.writeFileSync(file("tsconfig.json"), references ? "{}" : config);
      const applying = service.applyProject(dir, ["typescript"], pkg);
      fs.writeFileSync(file("tsconfig.json"), references ? config : "{}");
      child.emit("close", 0);
      expect((await applying).packageUpdate.scripts["type-check"]).toBe(
        references ? "tsc -b --noEmit" : "tsc --noEmit",
      );
    },
  );

  it("導入後に package.json が読めない場合は適用済みファイルとエラーを返す", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    const applying = service.applyProject(dir, ["typescript"], {});
    fs.writeFileSync(file("package.json"), "{");
    child.emit("close", 0);
    const result = await applying;
    expect(result.error).toMatch(/^package\.json:/);
    expect(result.results).toMatchObject([{ file: "tsconfig.json", success: true }]);
    expect(read("package.json")).toBe("{");
  });

  it("gitignore 単独の更新では依存の導入や package.json の書き換えをしない", async () => {
    fs.writeFileSync(file("package.json"), "{}");
    const result = await service.applyProject(dir, ["gitignore"], {});
    expect(result.error).toBeUndefined();
    expect(result.results[0].success).toBe(true);
    expect(spawnFn).not.toHaveBeenCalled();
    expect(read("package.json")).toBe("{}");
  });

  it("後続のテンプレートの読み取りに失敗したら何も適用しない", async () => {
    const readFile = fs.readFileSync;
    const spy = vi.spyOn(fs, "readFileSync").mockImplementation((name, ...args) => {
      if (path.basename(name) === "mise.toml") throw new Error("missing template");
      return readFile(name, ...args);
    });
    try {
      await expect(
        service.applyProject(dir, ["gitignore", "typescript", "mise"], {}),
      ).rejects.toThrow("missing template");
      expect(fs.readdirSync(dir)).toEqual([]);
      expect(spawnFn).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("新規作成先の権限不足を既存設定の上書き前に検出する", async () => {
    fs.writeFileSync(file("tsconfig.json"), "{}");
    const status = checkConfigFileStatus(dir, { overwrite: true });
    const access = fs.accessSync;
    const spy = vi.spyOn(fs, "accessSync").mockImplementation((name, mode) => {
      if (name === dir && mode === fs.constants.W_OK) throw new Error("permission denied");
      access(name, mode);
    });
    try {
      await expect(
        service.applyProject(dir, ["typescript", "mise"], {}, { status }),
      ).rejects.toThrow("permission denied");
      expect(read("tsconfig.json")).toBe("{}");
      expect(spawnFn).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it.each([{}, { dryRun: true }, { skipInstall: true }])(
    "package.json を更新できない場合は設定の上書き前に中止する: %j",
    async (options) => {
      writePackageJson(dir, {});
      fs.writeFileSync(file("tsconfig.json"), "{}");
      const status = checkConfigFileStatus(dir, { overwrite: true });
      const access = fs.accessSync;
      const spy = vi.spyOn(fs, "accessSync").mockImplementation((name, mode) => {
        if (name === file("package.json") && mode === fs.constants.W_OK)
          throw new Error("read-only package.json");
        access(name, mode);
      });
      try {
        await expect(
          service.applyProject(dir, ["typescript"], {}, { status, ...options }),
        ).rejects.toThrow("read-only package.json");
        expect(read("tsconfig.json")).toBe("{}");
        expect(spawnFn).not.toHaveBeenCalled();
        const unchanged = { scripts: { "type-check": "custom" } };
        writePackageJson(dir, unchanged);
        const result = await service.applyProject(dir, ["typescript"], unchanged, {
          skipInstall: true,
        });
        expect(result.error).toBeUndefined();
        expect(result.packageUpdate.warnings).toEqual([expect.stringContaining("custom")]);
      } finally {
        spy.mockRestore();
      }
    },
  );

  it("書き込み時の失敗を結果に含め、以降の処理を止める", async () => {
    writePackageJson(dir, {});
    const spy = vi.spyOn(fs, "writeFileSync").mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    try {
      const result = await service.applyProject(dir, ["typescript", "gitignore"], {});
      expect(result.error).toContain("一部の設定処理に失敗");
      expect(result.results).toEqual([
        { file: "tsconfig.json", success: false, error: "disk full" },
      ]);
      expect(fs.readdirSync(dir)).toEqual(["package.json"]);
      expect(spawnFn).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it.each([".gitignore", "tsconfig.json"])(
    "%s がディレクトリなら、他のファイルを書き込む前に止める",
    async (name) => {
      fs.mkdirSync(file(name));
      fs.writeFileSync(file("package.json"), "{}");
      await expect(service.applyProject(dir, ["typescript", "gitignore"], {})).rejects.toThrow(
        "通常ファイルではありません",
      );
      expect(fs.readdirSync(dir).sort()).toEqual([name, "package.json"].sort());
      expect(spawnFn).not.toHaveBeenCalled();
      expect(read("package.json")).toBe("{}");
    },
  );
});
