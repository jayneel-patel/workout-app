import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep server-only modules out of the client bundle.
  serverExternalPackages: ["pg"],
  // Phone / LAN testing: allow the Mac's LAN IP as a dev origin.
  allowedDevOrigins: ["192.168.1.155", "127.0.0.1", "localhost"],
  // Avoid picking up a package-lock.json from a parent home directory.
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
