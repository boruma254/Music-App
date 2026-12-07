import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{app,components,hooks,services}/**/*.test.{ts,tsx}"],
    // A zone with daylight saving, so date code is tested across clock changes.
    env: { TZ: "America/New_York" },
  },
});
