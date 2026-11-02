import path from "node:path";
import type { NextConfig } from "next";

// ~/package.json belongs to another project. Without pinning the root, Next
// walks up to it and infers the wrong workspace.
const root = path.resolve(import.meta.dirname);

const nextConfig: NextConfig = {
  outputFileTracingRoot: root,
  turbopack: { root },
  eslint: { ignoreDuringBuilds: false },
};

export default nextConfig;
