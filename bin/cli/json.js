const { applyEdits, findNodeAtLocation, modify, parseTree } = require("jsonc-parser");

function setJsonValue(text, path, value, options = {}) {
  return applyEdits(text, modify(text, path, value, options));
}

// 追加位置の前後にある既存の行は再整形しない。数値の表記や改行もそのまま残す。
function insertProperties(text, path, additions, before = []) {
  const root = parseTree(text);
  const parent = root && findNodeAtLocation(root, path);
  if (parent?.type !== "object") throw new Error(`${path.join(".")} がオブジェクトではありません`);
  const entries = parent.children ?? [];
  const next = entries.find((entry) => before.includes(entry.children?.[0]?.value));
  const last = entries.at(-1);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const indent = text.match(/\n([ \t]+)"/)?.[1] ?? "  ";
  const line = eol + indent.repeat(path.length + 1);
  const properties = Object.entries(additions)
    .map(([key, value]) => {
      const encoded = Array.isArray(value)
        ? `[${value.map((item) => JSON.stringify(item)).join(", ")}]`
        : JSON.stringify(value, null, indent).replaceAll("\n", line);
      return `${JSON.stringify(key)}: ${encoded}`;
    })
    .join(`,${line}`);
  if (next)
    return applyEdits(text, [{ offset: next.offset, length: 0, content: properties + "," + line }]);
  if (last)
    return applyEdits(text, [
      { offset: last.offset + last.length, length: 0, content: "," + line + properties },
    ]);
  const content = line + properties + eol + indent.repeat(path.length);
  return applyEdits(text, [{ offset: parent.offset + 1, length: parent.length - 2, content }]);
}

module.exports = { setJsonValue, insertProperties };
