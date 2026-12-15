import { defineConfig } from "tsup";

export default defineConfig({
  entry: { index: "src/index.ts" },
  format: ["esm"],
  dts: false,
  clean: true,
  sourcemap: true,
  platform: "neutral",
  external: ["@cogni-test-org/node-host", "@cogni-test-org/extension-kit"],
});
