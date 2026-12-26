import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { createTempDirectory } from "./temp-directory";

const require = createRequire(import.meta.url);
const { createPrompts } = require("../bin/cli/ui/prompts");
const { checkConfigFileStatus } = require("../bin/cli/config-files");

function createDependencies(overrides = {}) {
  return {
    textFn: vi.fn().mockResolvedValue("sample-app"),
    selectFn: vi.fn().mockResolvedValue("oxc"),
    multiselectFn: vi.fn().mockResolvedValue(["typescript"]),
    isCancelFn: vi.fn().mockReturnValue(false),
    cancelFn: vi.fn(),
    ...overrides,
  };
}

describe("prompts", () => {
  let dependencies;

  beforeEach(() => {
    dependencies = createDependencies();
  });

  it("プロジェクト名をトリムし、空入力には既定名を返す", async () => {
    dependencies.textFn.mockResolvedValue("  sample-app  ");
    const prompts = createPrompts(dependencies);

    await expect(prompts.getProjectNameInput()).resolves.toBe("sample-app");

    dependencies.textFn.mockResolvedValue("   ");
    await expect(prompts.getProjectNameInput()).resolves.toBe("my-project");
  });

  it("プロジェクト名入力のキャンセルを通知して undefined を返す", async () => {
    const cancelled = Symbol("cancelled");
    dependencies.textFn.mockResolvedValue(cancelled);
    dependencies.isCancelFn.mockImplementation((value) => value === cancelled);
    const prompts = createPrompts(dependencies);
    const result = await prompts.getProjectNameInput();
    expect(result).toBeUndefined();
    expect(stripVTControlCharacters(dependencies.cancelFn.mock.calls[0][0])).toBe(
      "設定をキャンセルしました",
    );
  });

  it("プロジェクト名のバリデーションで文字数と使用可能文字を検証する", async () => {
    const prompts = createPrompts(dependencies);
    await prompts.getProjectNameInput();
    const validate = dependencies.textFn.mock.calls[0][0].validate;

    expect(validate("a".repeat(255))).toBeUndefined();
    expect(validate("a".repeat(256))).toBe("プロジェクト名は255文字以内で入力してください");
    expect(validate("invalid name")).toBe(
      "プロジェクト名は英数字とハイフン、アンダースコアのみ使用可能です",
    );
    expect(validate("valid_name-1")).toBeUndefined();
  });

  it("上書き指定でも別拡張子の設定は実際の名前で保持と表示する", async () => {
    const dir = createTempDirectory();
    fs.writeFileSync(path.join(dir, "vite.config.mts"), "export default {}");
    fs.writeFileSync(path.join(dir, "biome.json"), "{}");
    await createPrompts(dependencies).getConfigFileSelection(
      checkConfigFileStatus(dir, { overwrite: true }),
    );
    expect(dependencies.multiselectFn.mock.calls[0][0].options).toContainEqual({
      value: "vite",
      label: "Vite設定を保持 (vite.config.mts)",
    });
    expect(dependencies.selectFn.mock.calls[0][0].options).toContainEqual({
      value: "biome",
      label: "Biome設定を保持 (biome.json)",
    });
  });

  it("linter 選択が undefined の場合は複数選択に進まない", async () => {
    dependencies.selectFn.mockResolvedValue(undefined);
    await expect(createPrompts(dependencies).getConfigFileSelection()).resolves.toBeNull();
    expect(dependencies.multiselectFn).not.toHaveBeenCalled();
  });

  it("対話選択では linter を設定ファイル選択結果に追加する", async () => {
    const result = await createPrompts(dependencies).getConfigFileSelection();

    expect(result).toEqual(["typescript", "oxc"]);
    expect(dependencies.multiselectFn).toHaveBeenCalledWith(
      expect.objectContaining({
        initialValues: ["typescript", "mise", "vite", "vitest", "gitignore"],
      }),
    );
  });

  it("linter を使用しない場合はその他の選択だけを返す", async () => {
    dependencies.selectFn.mockResolvedValue("none");
    dependencies.multiselectFn.mockResolvedValue(["vite"]);

    await expect(createPrompts(dependencies).getConfigFileSelection()).resolves.toEqual(["vite"]);
  });

  it("既存プロジェクトに linter を既定で追加せず、単独選択も許可する", async () => {
    dependencies.multiselectFn.mockResolvedValue([]);
    const selected = await createPrompts(dependencies).getConfigFileSelection([]);
    expect(dependencies.selectFn).toHaveBeenCalledWith(
      expect.objectContaining({ initialValue: "none" }),
    );
    expect(dependencies.multiselectFn).toHaveBeenCalledWith(
      expect.objectContaining({ required: false }),
    );
    expect(selected).toEqual(["oxc"]);
  });

  it("設定ファイル選択のキャンセルを通知して null を返す", async () => {
    const cancelled = Symbol("cancelled");
    dependencies.multiselectFn.mockResolvedValue(cancelled);
    dependencies.isCancelFn.mockImplementation((value) => value === cancelled);

    const result = await createPrompts(dependencies).getConfigFileSelection();

    expect(result).toBeNull();
    expect(stripVTControlCharacters(dependencies.cancelFn.mock.calls[0][0])).toBe(
      "設定をキャンセルしました",
    );
  });

  it("既存プロジェクトでは存在する設定を初期選択し、linter を保持する", async () => {
    dependencies.selectFn.mockResolvedValue("biome");
    dependencies.multiselectFn.mockResolvedValue(["typescript", "vite"]);
    const dir = createTempDirectory();
    fs.writeFileSync(path.join(dir, "tsconfig.json"), "{}");
    fs.writeFileSync(path.join(dir, "biome.jsonc"), "{}");
    const fileStatus = checkConfigFileStatus(dir);

    const result = await createPrompts(dependencies).getConfigFileSelection(fileStatus);

    expect(result).toEqual(["typescript", "vite", "biome"]);
    expect(dependencies.selectFn).toHaveBeenCalledWith(
      expect.objectContaining({ initialValue: "biome" }),
    );
    expect(dependencies.multiselectFn).toHaveBeenCalledWith(
      expect.objectContaining({
        initialValues: ["typescript"],
        options: expect.arrayContaining([
          { value: "typescript", label: "TypeScript設定を保持 (tsconfig.json)" },
          { value: "vite", label: "Vite設定を追加 (vite.config.ts)" },
        ]),
      }),
    );
  });
});
