import { defineConfig } from "vitest/config";
import baseConfig from "./vitest.config.base.mts";

export default defineConfig({
  test: { ...baseConfig.test, include: ["tests/**/*.{test,spec}.{js,ts}"] },
});
