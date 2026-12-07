import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.mjs"],
    // The API tests share one database, so test files run one at a time.
    fileParallelism: false,
  },
});
