// Local-only helper: runs a real PostgreSQL server without Docker, for development
// and testing on machines where Docker is not installed. Not used by docker compose.
//   npm run db:local        (keeps running; Ctrl+C to stop)
// Then use DATABASE_URL=postgresql://herdsay:herdsay@localhost:5433/herdsay
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";

const dir = "./.local-pg";
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "herdsay",
  password: "herdsay",
  port: 5433,
  persistent: true,
  // Windows defaults to a legacy code page; Hindi/Telugu text needs UTF-8.
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
});

if (!existsSync(dir)) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase("herdsay");
} catch {
  /* already exists */
}
console.log("Local Postgres ready: postgresql://herdsay:herdsay@localhost:5433/herdsay");

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
