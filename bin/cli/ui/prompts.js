const { text, select, multiselect, isCancel, cancel } = require("@clack/prompts");
const { theme } = require("./theme");
const { globalOptions } = require("../utils/global-options");
const { CONFIG_FILES, validateConfigIds } = require("../config-files");
const { validateProjectName } = require("../package");

function createPrompts(dependencies = {}) {
  const {
    textFn = text,
    selectFn = select,
    multiselectFn = multiselect,
    isCancelFn = isCancel,
    cancelFn = cancel,
    themeModule = theme,
    configFiles = CONFIG_FILES,
    globalOptionsRef = globalOptions,
    validateConfigIdsFn = validateConfigIds,
  } = dependencies;

  function cancelled(value) {
    if (!isCancelFn(value)) return false;
    cancelFn(themeModule.warning("設定をキャンセルしました"));
    return true;
  }

  async function getProjectNameInput() {
    const result = await textFn({
      message: "プロジェクト名を入力してください",
      placeholder: "my-project",
      defaultValue: "my-project",
      validate: validateProjectName,
    });
    if (cancelled(result)) return undefined;
    return result?.trim() || "my-project";
  }

  async function getConfigFileSelection(fileStatus) {
    if (globalOptionsRef.config) {
      validateConfigIdsFn(globalOptionsRef.config);
      return globalOptionsRef.config;
    }

    const existing = new Set(fileStatus?.filter((file) => file.exists).map((file) => file.id));
    const isLinter = (file) => file.id === "oxc" || file.id === "biome";
    const existingLinter = configFiles.find((file) => isLinter(file) && existing.has(file.id));
    const linter = await selectFn({
      message: "使用するLinter, Formatterを選択してください",
      options: [
        { value: "oxc", label: "OXC設定 (.oxlintrc.json)" },
        { value: "biome", label: "Biome設定 (biome.jsonc)" },
        { value: "none", label: "使用しない" },
      ],
      initialValue: existingLinter?.id ?? (fileStatus ? "none" : "oxc"),
    });
    if (cancelled(linter) || linter === undefined) return null;

    const useLinter = linter && linter !== "none";
    const otherConfigs = configFiles.filter((file) => !isLinter(file));
    const message = fileStatus
      ? "更新・追加する設定ファイルを選択してください"
      : "適用する設定ファイルを選択してください（複数選択可）";
    const selected = await multiselectFn({
      message: `${message}\n${themeModule.muted("Spaceキーで選択/選択解除、Enterキーで確定")}`,
      required: !useLinter,
      options: otherConfigs.map(({ id, label }) => ({
        value: id,
        label: fileStatus
          ? label.replace(
              "設定",
              existing.has(id)
                ? id === "gitignore" || globalOptionsRef.overwrite
                  ? "設定を更新"
                  : "設定を保持"
                : "設定を追加",
            )
          : label,
      })),
      initialValues: otherConfigs
        .filter(({ id }) => !fileStatus || existing.has(id))
        .map(({ id }) => id),
    });
    if (cancelled(selected)) return null;
    return useLinter ? [...selected, linter] : selected;
  }

  return {
    getProjectNameInput,
    getConfigFileSelection,
    getExistingProjectConfigSelection: getConfigFileSelection,
  };
}

const promptFunctions = createPrompts();

module.exports = { createPrompts, ...promptFunctions };
