const { text, select, multiselect, isCancel, cancel } = require("@clack/prompts");
const { theme } = require("./theme");
const { CONFIG_FILES } = require("../config-files-data");
const { validateProjectName } = require("../services/project");

function selectionLabel(file, status) {
  if (!status) return file.label;
  const verbs = { keep: "保持", create: "追加", overwrite: "更新", append: "追記" };
  return file.label
    .replace(file.destination, status.destination)
    .replace("設定", `設定を${verbs[status.action]}`);
}

function createPrompts({
  textFn = text,
  selectFn = select,
  multiselectFn = multiselect,
  isCancelFn = isCancel,
  cancelFn = cancel,
} = {}) {
  /** @returns {value is symbol} */
  function cancelled(value) {
    if (!isCancelFn(value)) return false;
    cancelFn(theme.warning("設定をキャンセルしました"));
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
    const status = new Map(fileStatus?.map((file) => [file.id, file]));
    const exists = ({ id }) => status.get(id)?.exists;
    const option = (file) => ({ value: file.id, label: selectionLabel(file, status.get(file.id)) });
    const linters = CONFIG_FILES.filter((file) => file.category === "linter");
    const linter = await selectFn({
      message: "使用するLinter, Formatterを選択してください",
      options: [...linters.map(option), { value: "none", label: "使用しない" }],
      initialValue: linters.find(exists)?.id ?? (fileStatus ? "none" : "oxc"),
    });
    if (cancelled(linter) || linter === undefined) return null;

    const useLinter = linter !== "none";
    const otherConfigs = CONFIG_FILES.filter((file) => file.category !== "linter");
    const message = fileStatus
      ? "更新・追加する設定ファイルを選択してください"
      : "適用する設定ファイルを選択してください（複数選択可）";
    const selected = await multiselectFn({
      message: `${message}\n${theme.muted("Spaceキーで選択/選択解除、Enterキーで確定")}`,
      required: !useLinter,
      options: otherConfigs.map(option),
      initialValues: otherConfigs.filter((file) => !fileStatus || exists(file)).map(({ id }) => id),
    });
    if (cancelled(selected)) return null;
    return useLinter ? [...selected, linter] : selected;
  }

  return { getProjectNameInput, getConfigFileSelection };
}

module.exports = { createPrompts, ...createPrompts() };
