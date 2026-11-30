/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * `npm run dcrs:mark-imported -- <levelid>... | --all-unmarked [--dry-run]`
 *
 * Records the import marker (scripts/lib/dcrs-content-guard.js, table `contentimports`) for modules that were loaded before markers
 * existed, so that their next import is guarded like any other. It records each module's CURRENT latest edit time: run it when the
 * module is as it should be, because everything up to that time is then taken as the import's own.
 *
 *  - `<levelid>...`: the levels named on the command line; each must exist.
 *  - `--all-unmarked`: every level the importer could have written (module numbers 1 to 50) that exists and has no marker.
 *  - `--dry-run`: reads and prints, writes nothing.
 *  - A marker that is already there is never overwritten: a named level that has one refuses the whole run (nothing is written);
 *    `--all-unmarked` leaves such levels out.
 *  - It prints each module by name with the time it recorded (or would record).
 *
 * Connects with DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME, as `seed:dcrs` does.
 */
const mysql = require("mysql2/promise");
const { markModules, MarkRefused, MarkerTableMissing, MAX_MODULES } = require("./lib/dcrs-content-guard");
const { slotsOf } = require("./lib/dcrs-content-plan");

function parseArgs(argv) {
  const out = { levelids: [], allUnmarked: false, dryRun: false, bad: [] };
  for (const a of argv) {
    if (a === "--all-unmarked") out.allUnmarked = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a.startsWith("--")) out.bad.push(a);
    else out.levelids.push(a);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.bad.length > 0 || (args.allUnmarked && args.levelids.length > 0) || (!args.allUnmarked && args.levelids.length === 0)) {
    console.error(
      `${args.bad.length > 0 ? `Unknown option ${args.bad.join(", ")}. ` : ""}Use: dcrs-mark-imported.js <levelid>... | --all-unmarked  [--dry-run]  (a level list or --all-unmarked, not both)`,
    );
    process.exit(1);
  }
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  if (!user || password === undefined) {
    console.error("Missing DB_USER or DB_PASSWORD in edtech-lms-api/.env");
    process.exit(1);
  }
  const { ID } = require("./seed-dcrs-content");
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: parseInt(String(process.env.DB_PORT || "3306"), 10),
    user,
    password,
    database: process.env.DB_NAME || "edtech_lms",
    multipleStatements: false,
  });
  try {
    const candidates = args.allUnmarked ? Array.from({ length: MAX_MODULES }, (_, i) => slotsOf(ID, i + 1).level) : [];
    const done = await markModules(conn, { levelids: args.allUnmarked ? null : args.levelids, candidates, dryRun: args.dryRun });
    const verb = args.dryRun ? "would record" : "recorded";
    for (const m of done) console.log(`module "${m.name}": ${verb} an import marker at its latest edit time ${m.markeredit === null ? "(none: it holds no time)" : m.markeredit.toISOString()}`);
    console.log(done.length === 0 ? "No module needed a marker." : `${args.dryRun ? "Dry run: nothing was written. " : ""}${done.length} module(s) ${verb}.`);
  } catch (err) {
    if (err instanceof MarkRefused) {
      console.error(err.problems.join("\n"));
      process.exit(1);
    }
    if (err instanceof MarkerTableMissing) {
      console.error("Refusing to run: this database has no contentimports table; run the migrations first. Nothing was marked.");
      process.exit(1);
    }
    throw err;
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { parseArgs };
