// Applies drizzle/migrations (up to an optional last tag) to the local stand-in and reloads PostgREST.
import pg from "pg";
import fs from "fs";
const repo = process.argv[2],
  upto = process.argv[3] ?? "9999",
  from = process.argv[4] ?? "0000";
const c = new pg.Client({ host: "127.0.0.1", port: 54329, user: "postgres", database: "postgres" });
await c.connect();
const dir = `${repo}/drizzle/migrations`;
for (const f of fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  if (f.slice(0, 4) > upto) break;
  if (f.slice(0, 4) < from) continue;
  try {
    await c.query(
      fs.readFileSync(`${dir}/${f}`, "utf8").replaceAll("--> statement-breakpoint", ""),
    );
    console.log("applied", f);
  } catch (e) {
    console.log("FAILED", f, e.message);
    process.exitCode = 1;
    break;
  }
}
await c.query("notify pgrst, 'reload schema'");
await c.end();
