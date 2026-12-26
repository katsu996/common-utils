import { resolve } from "node:path";
import type { ViteUserConfig } from "vitest/config";

export default {
  resolve: { alias: { "@": resolve(process.cwd(), "src") } },
  test: {
    globals: true,
    environment: "node",
    exclude: ["**/node_modules/**", "**/.git/**", "**/dist/**", "**/build/**"],
    coverage: {
      provider: "v8",
      include: ["{src,bin}/**/*.?(c|m)[jt]s?(x)"],
      exclude: [
        "**/node_modules/**",
        "**/dist/**",
        "**/build/**",
        "**/*.d.?(c|m)ts",
        "**/*.{test,spec}.?(c|m)[jt]s?(x)",
        "**/*.config.*",
        "**/coverage/**",
      ],
      reporter: ["text", "html", "lcov", "json-summary"],
      reportsDirectory: "coverage",
      reportOnFailure: true,
    },
  },
} satisfies ViteUserConfig;
