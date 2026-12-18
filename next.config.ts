import type { NextConfig } from "next";

const config: NextConfig = {
  // The canvas package ships a native binary, so it must not be bundled.
  serverExternalPackages: ["@napi-rs/canvas"],
  // Fonts are read from disk at runtime, so the function needs them in its trace.
  outputFileTracingIncludes: {
    "/api/timer.gif": ["./assets/fonts/*.woff2"],
    // Saving a timer measures its image.
    "/api/timers/*": ["./assets/fonts/*.woff2"],
  },
};

export default config;
