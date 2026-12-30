import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: ["core/*.js", "apps/**/*.js"],
      reportsDirectory: "coverage",
      reporter: ["json", "text"],
    },
  },
});
