import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { onTestFinished } from "vitest";

export function createTempDirectory() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "katsu-config-"));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
