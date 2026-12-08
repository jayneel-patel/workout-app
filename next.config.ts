import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep server-only modules out of the client bundle.
  serverExternalPackages: ["pg"],
  // Avoid picking up a package-lock.json from a parent home directory.
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
