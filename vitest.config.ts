import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Most tests create git repositories and run dependency-cruiser.
    testTimeout: 30_000,
  },
});
