/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * `npm run dcrs:mark-imported -- <levelid>... | --all-unmarked [--yes] [--dry-run]`
 *
 * Records the import marker (scripts/lib/dcrs-content-guard.js, table `contentimports`) for modules that were loaded before markers
 * existed, so that their next import is guarded like any other. It records each module's CURRENT latest edit time: run it when the
 * module is as it should be, because everything up to that time is then taken as the import's own.
 *
 *  - `<levelid>...`: the levels named on the command line; each must exist.
 *  - `--all-unmarked`: every level under the importer's grade that has no marker and whose id the importer's id scheme produced
 *    (module numbers 1 to MODULE_SCAN_LIMIT); a level under that grade that no module number in that range explains is listed in a warning.
 *  - `--yes`: required to write. Without it the run is a dry run: it reads and prints, writes nothing, and says so.
 *  - `--dry-run`: reads and prints, writes nothing (the same as leaving out `--yes`).
 *  - A marker that is already there is never overwritten: a named level that has one refuses the whole run (nothing is written);
 *    `--all-unmarked` leaves such levels out.
 *  - It prints each module by name with the time it recorded (or would record).
 *
 * Connects with DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and DB_NAME, read from edtech-lms-api/.env (loaded first, as `seed:dcrs` does), and
 * prints the host and database it will use before it queries anything.
 */
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, "..", ".env") });

const mysql = require("mysql2/promise");
const { markModules, MarkRefused, MarkerTableMissing, TranslationsTableMissing, findImportedLevels } = require("./lib/dcrs-content-guard");
const { slotsOf } = require("./lib/dcrs-content-plan");

function parseArgs(argv) {
  const out = { levelids: [], allUnmarked: false, dryRun: false, yes: false, bad: [] };
  for (const a of argv) {
    if (a === "--all-unmarked") out.allUnmarked = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--yes") out.yes = true;
    else if (a.startsWith("--")) out.bad.push(a);
    else out.levelids.push(a);
  }
  return out;
}

/** Runs the script; resolves to the exit code. `env`, `connect` and the two printers can be replaced (the specs do). */
async function run({ argv, env = process.env, connect = (cfg) => mysql.createConnection(cfg), log = console.log, error = console.error }) {
  const args = parseArgs(argv);
  if (args.bad.length > 0 || (args.allUnmarked && args.levelids.length > 0) || (!args.allUnmarked && args.levelids.length === 0)) {
    error(
      `${args.bad.length > 0 ? `Unknown option ${args.bad.join(", ")}. ` : ""}Use: dcrs-mark-imported.js <levelid>... | --all-unmarked  [--yes] [--dry-run]  (a level list or --all-unmarked, not both)`,
    );
    return 1;
  }
  const user = env.DB_USER;
  const password = env.DB_PASSWORD;
  if (!user || password === undefined) {
    error("Missing DB_USER or DB_PASSWORD in edtech-lms-api/.env");
    return 1;
  }
  const host = env.DB_HOST || "127.0.0.1";
  const port = parseInt(String(env.DB_PORT || "3306"), 10);
  const database = env.DB_NAME || "edtech_lms";
  log(`Database: host ${host}:${port}, database ${database}`);
  const write = args.yes && !args.dryRun;
  if (!write) log(args.dryRun ? "Dry run: nothing will be written." : "No --yes given, so this is a dry run: nothing will be written. Add --yes to record the markers.");
  const { ID } = require("./seed-dcrs-content");
  const conn = await connect({ host, port, user, password, database, multipleStatements: false });
  try {
    let candidates = [];
    if (args.allUnmarked) {
      const found = await findImportedLevels(conn, { gradeid: ID.grade, levelIdOf: (n) => slotsOf(ID, n).level });
      candidates = found.levelids;
      log(`Looked at the levels under the importer's grade for module numbers 1 to ${found.scanned}.`);
      if (found.unexplained.length > 0) {
        log(
          `Warning: ${found.unexplained.length} level(s) under the importer's grade match no module number from 1 to ${found.scanned} and are left alone: ${found.unexplained.join(", ")}. ` +
            "Name them on the command line if they were imported.",
        );
      }
    }
    const done = await markModules(conn, { levelids: args.allUnmarked ? null : args.levelids, candidates, dryRun: !write });
    const verb = write ? "recorded" : "would record";
    for (const m of done) log(`module "${m.name}": ${verb} an import marker at its latest edit time ${m.markeredit === null ? "(none: it holds no time)" : m.markeredit.toISOString()}`);
    log(done.length === 0 ? "No module needed a marker." : `${write ? "" : "Dry run: nothing was written. "}${done.length} module(s) ${verb}.`);
    return 0;
  } catch (err) {
    if (err instanceof MarkRefused) {
      error(err.problems.join("\n"));
      return 1;
    }
    if (err instanceof MarkerTableMissing) {
      error("Refusing to run: this database has no contentimports table; run the migrations first. Nothing was marked.");
      return 1;
    }
    if (err instanceof TranslationsTableMissing) {
      error("Refusing to run: this database has no contenttranslations table; run the migrations first. Nothing was marked.");
      return 1;
    }
    throw err;
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  run({ argv: process.argv.slice(2) }).then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}

module.exports = { parseArgs, run };
