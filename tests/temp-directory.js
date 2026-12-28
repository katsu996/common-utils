import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { onTestFinished } from "vitest";

export function writePackageJson(dir, pkg) {
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2));
}

export function installMockDependency(dir, name, version) {
  const target = path.join(dir, "node_modules", name);
  fs.mkdirSync(target, { recursive: true });
  writePackageJson(target, { version });
}

export function createTempDirectory() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "katsu-config-"));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
