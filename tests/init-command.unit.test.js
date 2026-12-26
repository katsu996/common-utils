import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createInitCommand } = require("../bin/cli/commands/init");

describe("initCommand", () => {
  let prompts, project, init, output;
  beforeEach(() => {
    prompts = {
      getProjectNameInput: vi.fn().mockResolvedValue("sample-app"),
      getConfigFileSelection: vi.fn().mockResolvedValue(["typescript"]),
    };
    project = {
      createViteProject: vi.fn().mockResolvedValue({ name: "demo" }),
      applyProject: vi
        .fn()
        .mockResolvedValue({ results: [], packageUpdateResult: { success: true } }),
    };
    output = vi.spyOn(console, "log").mockImplementation(() => {});
    init = createInitCommand({ prompts, project, processRef: { cwd: () => "/workspace" } });
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(["getProjectNameInput", "getConfigFileSelection"])(
    "%s をキャンセルした場合は作成しない",
    async (method) => {
      prompts[method].mockResolvedValue(null);
      await init();
      if (method === "getProjectNameInput")
        expect(prompts.getConfigFileSelection).not.toHaveBeenCalled();
      expect(project.createViteProject).not.toHaveBeenCalled();
      expect(project.applyProject).not.toHaveBeenCalled();
    },
  );

  it.each([true, false])("通常実行だけ開始方法を表示する: dryRun=%s", async (dryRun) => {
    await init({ dryRun });
    expect(project.applyProject).toHaveBeenCalledWith(
      path.join("/workspace", "sample-app"),
      ["typescript"],
      { name: "demo" },
      { dryRun, isNew: true },
    );
    expect(output.mock.calls.flat().join("\n").includes("cd sample-app")).toBe(!dryRun);
  });

  it("設定ID指定時は設定の選択画面を省く", async () => {
    await init({ config: ["vite"] });
    expect(prompts.getConfigFileSelection).not.toHaveBeenCalled();
    expect(project.applyProject.mock.calls[0][1]).toEqual(["vite"]);
  });

  it("設定失敗時は開始方法を表示しない", async () => {
    project.applyProject.mockResolvedValue({
      results: [{ success: false, file: ".gitignore", error: "write failed" }],
    });
    await expect(init()).rejects.toThrow("一部の設定処理に失敗");
    expect(output.mock.calls.flat().join("\n")).not.toContain("cd sample-app");
  });

  it("初期化中の例外をCLIに伝える", async () => {
    project.createViteProject.mockRejectedValue(new Error("create failed"));
    await expect(init()).rejects.toThrow("create failed");
  });
});
