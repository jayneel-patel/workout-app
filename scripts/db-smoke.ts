/**
 * Smoke-check the local database after migrations.
 *   npm run db:smoke
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

function loadEnvFile(file: string) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]!]) continue;
    process.env[m[1]!] = m[2]!.replace(/^['"]|['"]$/g, "");
  }
}

loadEnvFile(path.resolve(".env"));
loadEnvFile(path.resolve(".env.example"));

const databaseUrl = process.env.DATABASE_URL!;
const client = new pg.Client({ connectionString: databaseUrl });

const expectedTables = [
  "users",
  "gyms",
  "exercises",
  "exercise_variants",
  "exercise_aliases",
  "import_batches",
  "raw_import_records",
  "raw_import_lines",
  "workouts",
  "workout_exercises",
  "workout_sets",
  "cardio_entries",
  "import_review_decisions",
  "interpretation_rules",
  "data_revisions",
  "validation_runs",
  "validation_checks",
  "validation_signoffs",
  "progress_milestones",
];

async function main() {
  await client.connect();
  const { rows: ver } = await client.query<{ version: string }>("SELECT version()");
  console.log(ver[0]!.version.split(",")[0]);

  const { rows: tables } = await client.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  );
  const have = new Set(tables.map((t) => t.tablename));
  const missing = expectedTables.filter((t) => !have.has(t));
  if (missing.length) {
    console.error("Missing tables:", missing.join(", "));
    process.exitCode = 1;
    return;
  }
  console.log(`Tables OK (${expectedTables.length} expected tables present).`);

  const { rows: migrations } = await client.query<{ filename: string }>(
    "SELECT filename FROM schema_migrations ORDER BY filename",
  );
  console.log("Migrations applied:");
  for (const m of migrations) console.log(`  ${m.filename}`);

  const { rows: users } = await client.query<{ id: string; display_name: string }>(
    "SELECT id::text, display_name FROM users",
  );
  console.log(`Users: ${users.length} (seed=${users[0]?.display_name ?? "none"})`);

  const { rows: views } = await client.query<{ viewname: string }>(
    `SELECT viewname FROM pg_views WHERE schemaname = 'public' AND viewname LIKE 'v_%' ORDER BY viewname`,
  );
  console.log("Views:", views.map((v) => v.viewname).join(", ") || "(none)");
  console.log("Smoke check passed.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => client.end());
