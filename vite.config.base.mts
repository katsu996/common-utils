import { resolve } from "node:path";
import type { UserConfig } from "vite";

const isProduction = process.env["NODE_ENV"] === "production";

export default {
  build: {
    target: "esnext",
    minify: isProduction,
    sourcemap: !isProduction,
  },
  resolve: {
    alias: {
      "@": resolve(process.cwd(), "src"),
    },
  },
} satisfies UserConfig;
