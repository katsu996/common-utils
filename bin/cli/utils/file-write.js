const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const path = require("node:path");

/** @param {import('node:fs').BigIntStats | undefined} before @param {import('node:fs').BigIntStats | undefined} after */
function sameFile(before, after) {
  return (
    before?.dev === after?.dev &&
    before?.ino === after?.ino &&
    before?.mtimeNs === after?.mtimeNs &&
    before?.ctimeNs === after?.ctimeNs &&
    before?.size === after?.size
  );
}

/** @param {import('node:fs').BigIntStats} stat @param {() => void} validate */
function replaceFile(target, content, stat, validate) {
  // 同じディレクトリで書き込みを完了してから置換し、失敗時は元のファイルを残す。
  const temp = path.join(path.dirname(target), `.katsu-${randomUUID()}.tmp`);
  const fd = fs.openSync(temp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, content);
      fs.fchmodSync(fd, Number(stat.mode & 0o777n));
    } finally {
      fs.closeSync(fd);
    }
    validate();
    fs.renameSync(temp, target);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}

module.exports = { replaceFile, sameFile };
