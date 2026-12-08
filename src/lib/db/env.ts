import fs from "node:fs";
import path from "node:path";

/** Load KEY=VALUE pairs from a dotenv-style file without overriding existing env. */
export function loadEnvFile(file: string): void {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]!]) continue;
    process.env[m[1]!] = m[2]!.replace(/^['"]|['"]$/g, "");
  }
}

/** Load `.env` then `.env.example` from cwd (or a given root). */
export function loadProjectEnv(root = process.cwd()): void {
  loadEnvFile(path.resolve(root, ".env"));
  loadEnvFile(path.resolve(root, ".env.example"));
}

export function requireDatabaseUrl(): string {
  loadProjectEnv();
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (copy .env.example → .env)");
  return url;
}
