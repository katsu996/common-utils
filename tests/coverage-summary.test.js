import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { createTempDirectory } from "./temp-directory";

it("sandbox 以外のパッケージだけを加重集計する", () => {
  const cwd = createTempDirectory();
  for (const [name, covered, count] of [
    [".", 10, 10],
    ["packages/child", 6, 30],
    ["sandbox/app", 0, 10],
  ]) {
    const dir = path.join(cwd, name);
    fs.mkdirSync(path.join(dir, "coverage"), { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name }));
    const total = Object.fromEntries(
      ["statements", "branches", "functions", "lines"].map((key) => [
        key,
        { covered, total: count },
      ]),
    );
    fs.writeFileSync(path.join(dir, "coverage/coverage-summary.json"), JSON.stringify({ total }));
  }
  const script = path.resolve(import.meta.dirname, "../scripts/coverage-summary.mjs");
  const output = execFileSync(process.execPath, [script], { cwd, encoding: "utf8" });
  expect(output).not.toContain("sandbox");
  expect(output).toContain("40.00% (16/40)");
});
