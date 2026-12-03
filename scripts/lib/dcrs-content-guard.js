/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * Central only (it has no twin in the learning-server API): the guard `seed:dcrs -- --content` runs before it writes anything.
 *
 * Once authors edit modules in the admin, a re-import must not replace or hide their work: it hides every lesson of the module that the
 * file does not name, and finds a later module's lessons by their order. So the importer leaves a marker per module it loads
 * (`contentimports`: when, and the module's latest edit time read back right after), and before a run it refuses a module whose
 * latest edit time is later than its marker. A module with no marker (imported before the marker existed) and a module that is not
 * there yet are allowed, and get a marker afterwards.
 *
 * The marker is written INSIDE the import's transaction (the importer passes `markerHook` to `applyPlan` as `beforeCommit`), so a failure
 * writing it rolls the whole import back: a module is never left imported but unmarked, or blocked for good by a half-done run.
 *
 * "The module's latest edit time" is the latest audit time (created, updated, deleted) over: the level; its lessons, switched off or
 * deleted ones too; their learning items, plans, practices and quizzes; the documents those items point at (a learning item's and a plan's
 * `documentid`, and the extra documents of `lessonlearningdocuments`; their `lastupdated` counts too); the bank questions linked from the practices, quizzes and the level
 * quiz; and the `lastupdated` of any translation of one of these rows. The admin stamps the owner of a link or order change
 * (src/business/touch-content.ts), so those show as the owner's `updated_at`. This is plain JavaScript on purpose: the importer runs
 * under `node` with no TypeScript loader, so it cannot load src/business/curriculum-tree-state.ts. It reads only the columns it needs,
 * with one-condition queries.
 *
 * Time zones: every time is an epoch value computed in SQL, so the MySQL session's time zone cannot move it. The audit columns are
 * TIMESTAMP (a stored instant): `UNIX_TIMESTAMP(col)` is that instant whatever the session zone. `contenttranslations.lastupdated`
 * and the marker's own columns are DATETIME(3) holding a UTC reading: `TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', col)` is
 * plain arithmetic on that reading, with no zone in it. The marker is written as a UTC reading, built from epoch milliseconds in node,
 * never as a Date handed to the driver (which would apply node's zone).
 */

const CHUNK = 500;

/** An epoch-millisecond value as MySQL returns it (a number, or a decimal string), 0 for null. */
const num = (value) => {
  if (value === null || value === undefined) return 0;
  const n = Number(value);
  return Number.isNaN(n) ? 0 : n;
};

/** Select expression: a TIMESTAMP column as epoch milliseconds, named as the column. */
const tsMs = (column) => `UNIX_TIMESTAMP(\`${column}\`) * 1000 AS \`${column}\``;
/** Select expression: a DATETIME(3) column that holds a UTC reading, as epoch milliseconds, named as the column. */
const utcMs = (column) => `TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', \`${column}\`) DIV 1000 AS \`${column}\``;
/** A UTC reading, for a DATETIME(3) column, from epoch milliseconds. */
const utcReading = (ms) => new Date(ms).toISOString().replace("T", " ").replace("Z", "");

const AUDIT = ["created_at", "updated_at", "deleted_at"];
const AUDIT_MS = AUDIT.map(tsMs);
/** `questions` and `documents` also carry a `lastupdated`; both are DATETIME columns holding a UTC reading. */
const AUDIT_DATETIME_MS = [...AUDIT_MS, utcMs("lastupdated")];

const rowTime = (row) => Math.max(num(row.created_at), num(row.updated_at), num(row.deleted_at), num(row.lastupdated));

/** Rows of `table` whose `column` is one of `ids`, in chunks; `columns` are the select expressions to read. */
async function rowsIn(conn, table, column, ids, columns) {
  const out = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const [rows] = await conn.execute(`SELECT ${columns.join(", ")} FROM \`${table}\` WHERE \`${column}\` IN (${part.map(() => "?").join(", ")})`, part);
    out.push(...rows);
  }
  return out;
}

const unique = (list) => [...new Set(list)];

/** Thrown when the database has no `contenttranslations` table (the migration has not run). `code` is "NO_TRANSLATIONS_TABLE". */
class TranslationsTableMissing extends Error {
  constructor() {
    super("this database has no contenttranslations table; run the migrations first");
    this.code = "NO_TRANSLATIONS_TABLE";
  }
}

/** True for MySQL's "no such table" error that names `contenttranslations` (and no other table). */
const isTranslationsTableMissing = (err) =>
  Boolean(err) && err.code === "ER_NO_SUCH_TABLE" && /Table '(?:[^']*\.)?contenttranslations' doesn't exist/.test(String(err.message));

/**
 * The module's latest edit time as a Date, or null when nothing in it holds a time. Read-only.
 * Throws TranslationsTableMissing when the translations statement finds no `contenttranslations` table; every other error is thrown as it is.
 */
async function latestEditTime(conn, levelid) {
  let latest = 0;
  const take = (rows) => {
    for (const r of rows) latest = Math.max(latest, rowTime(r));
  };
  const translated = new Map(); // tablename -> row ids

  const [levels] = await conn.execute(`SELECT levelid, ${AUDIT_MS.join(", ")} FROM \`levels\` WHERE \`levelid\` = ?`, [levelid]);
  take(levels);
  translated.set("levels", [levelid]);

  // every lesson of the level, whatever its switch or deleted flag
  const [lessons] = await conn.execute(`SELECT lessonid, ${AUDIT_MS.join(", ")} FROM \`lessons\` WHERE \`levelid\` = ?`, [levelid]);
  take(lessons);
  const lessonids = lessons.map((r) => r.lessonid);
  translated.set("lessons", lessonids);

  const items = {};
  const documentids = [];
  for (const [table, pk, key, hasDocument] of [
    ["lessonlearnings", "lessonlearningid", "learnings", true],
    ["lessonplans", "lessonplanid", "plans", true],
    ["lessonpractices", "lessonpracticeid", "practices", false],
    ["lessonquizzes", "lessonquizid", "quizzes", false],
  ]) {
    const rows = await rowsIn(conn, table, "lessonid", lessonids, [pk, ...(hasDocument ? ["documentid"] : []), ...AUDIT_MS]);
    take(rows);
    items[key] = rows.map((r) => r[pk]);
    if (hasDocument) documentids.push(...rows.map((r) => r.documentid).filter((d) => d !== null && d !== undefined));
    translated.set(table, items[key]);
  }

  // the extra documents of a learning item (renditions, assets)
  const extraDocuments = await rowsIn(conn, "lessonlearningdocuments", "lessonlearningid", items.learnings, ["documentid"]);
  documentids.push(...extraDocuments.map((r) => r.documentid));
  // the documents the items point at: a replaced or edited file is an edit of the module
  take(await rowsIn(conn, "documents", "documentid", unique(documentids), ["documentid", ...AUDIT_DATETIME_MS]));

  // the bank questions the practices, the quizzes and the level quiz link, active or not
  const links = [
    ...(await rowsIn(conn, "lessonpracticequestions", "lessonpracticeid", items.practices, ["questionid"])),
    ...(await rowsIn(conn, "lessonquizquestions", "lessonquizid", items.quizzes, ["questionid"])),
    ...(await rowsIn(conn, "levelquizquestions", "levelid", [levelid], ["questionid"])),
  ];
  const questionids = unique(links.map((r) => r.questionid));
  take(await rowsIn(conn, "questions", "questionid", questionids, ["questionid", ...AUDIT_DATETIME_MS]));
  translated.set("questions", questionids);

  for (const [tablename, ids] of translated) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const part = ids.slice(i, i + CHUNK);
      let rows;
      try {
        [rows] = await conn.execute(
          `SELECT ${utcMs("lastupdated")} FROM \`contenttranslations\` WHERE \`tablename\` = ? AND \`rowid\` IN (${part.map(() => "?").join(", ")})`,
          [tablename, ...part],
        );
      } catch (err) {
        if (isTranslationsTableMissing(err)) throw new TranslationsTableMissing();
        throw err;
      }
      take(rows);
    }
  }
  return latest === 0 ? null : new Date(latest);
}

const shown = (date) => (date === null ? "an unknown time" : date.toISOString());

/** Thrown when the database has no `contentimports` table (the migration has not run). `code` is "NO_MARKER_TABLE". */
class MarkerTableMissing extends Error {
  constructor() {
    super("this database has no contentimports table; run the migrations first");
    this.code = "NO_MARKER_TABLE";
  }
}

/**
 * Checks, once, that the marker table is there, before anything is written and whatever the modules are (a new module reads no marker, so
 * without this it would find out only when the marker is written). Only a missing `contentimports` counts: any other failure, a missing
 * table that is not this one included, is thrown as it is.
 */
async function assertMarkerTable(conn) {
  try {
    await conn.execute("SELECT levelid FROM `contentimports` WHERE `levelid` = ?", ["-"]);
  } catch (err) {
    if (err && err.code === "ER_NO_SUCH_TABLE" && /contentimports/.test(String(err.message))) throw new MarkerTableMissing();
    throw err;
  }
}

/**
 * Looks at each module (`{ levelid, name }`) the run would write. Read-only. Returns `{ edited, legacy, fresh }`:
 * `edited` is `[{ levelid, name, editedAt, importedAt }]` (refuse the run), `legacy` modules that exist with no marker, `fresh` modules with no level yet.
 * Throws MarkerTableMissing when the marker table is missing, and TranslationsTableMissing when a module's translations are read and that table is missing.
 */
async function checkModules(conn, modules) {
  await assertMarkerTable(conn);
  const edited = [];
  const legacy = [];
  const fresh = [];
  for (const { levelid, name: fileName } of modules) {
    const [levels] = await conn.execute("SELECT levelid, levelname FROM `levels` WHERE `levelid` = ?", [levelid]);
    if (levels.length === 0) {
      fresh.push({ levelid, name: fileName ?? levelid });
      continue;
    }
    const name = levels[0].levelname ?? levelid;
    const [markers] = await conn.execute(`SELECT ${utcMs("importedat")}, ${utcMs("markeredit")} FROM \`contentimports\` WHERE \`levelid\` = ?`, [levelid]);
    if (markers.length === 0) {
      legacy.push({ levelid, name });
      continue;
    }
    const latest = await latestEditTime(conn, levelid);
    const markeredit = num(markers[0].markeredit);
    if (latest !== null && latest.getTime() > markeredit) {
      edited.push({ levelid, name, editedAt: latest, importedAt: new Date(num(markers[0].importedat)) });
    }
  }
  return { edited, legacy, fresh };
}

/** The refusal, one line per edited module and then what it means for the operator. */
function refusalText(edited) {
  return [
    ...edited.map((m) => `The module "${m.name}" was edited in the admin at ${shown(m.editedAt)}, after its last import at ${shown(m.importedAt)}.`),
    "Nothing was imported. Importing again could replace or hide those edits, and this import has no option to override that. Review the module in the admin first.",
  ].join("\n");
}

/** What the run says about a module that has no marker, or is new. */
const legacyText = (m) =>
  `notice: the module "${m.name}" has no import marker (it was loaded before markers existed), so edits made in the admin since cannot be told apart; the import goes ahead and records a marker afterwards.`;
const freshText = (m) => `notice: the module "${m.name}" is new; the import records a marker for it afterwards.`;

/** Before any write: refuses (returns the text) or lets the run go on (returns null). Prints a notice for each legacy or new module. */
async function guardModules(conn, modules, log = console.log) {
  const { edited, legacy, fresh } = await checkModules(conn, modules);
  if (edited.length > 0) return refusalText(edited);
  for (const m of legacy) log(legacyText(m));
  for (const m of fresh) log(freshText(m));
  return null;
}

/**
 * Records `levelid`'s marker on `conn`: the module's latest edit time as read back now, and the import time (`now`), both as UTC
 * readings. `overwrite` false (the marking script) inserts only: a marker that is there is never replaced. Returns the edit time.
 */
async function writeMarker(conn, levelid, now, { overwrite }) {
  const markeredit = await latestEditTime(conn, levelid);
  const at = utcReading(now.getTime());
  const edit = markeredit === null ? null : utcReading(markeredit.getTime());
  const [existing] = await conn.execute("SELECT levelid FROM `contentimports` WHERE `levelid` = ?", [levelid]);
  if (existing.length === 0) {
    await conn.execute("INSERT INTO `contentimports` (levelid, importedat, markeredit, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [levelid, at, edit, at, at]);
  } else if (overwrite) {
    await conn.execute("UPDATE `contentimports` SET importedat = ?, markeredit = ?, updated_at = ? WHERE `levelid` = ?", [at, edit, at, levelid]);
  } else {
    throw new Error(`the module ${levelid} already has a marker; it is never overwritten here`);
  }
  return markeredit;
}

/** The importer's marker write: upserts. Called inside the import's transaction, just before the commit. */
const recordImport = (conn, levelid, now = new Date()) => writeMarker(conn, levelid, now, { overwrite: true });

/** The `beforeCommit` hook for `applyPlan`: records the module's marker on the transaction's connection. A throw rolls the import back. */
const markerHook = (levelid, now) => (conn) => recordImport(conn, levelid, now);

class MarkRefused extends Error {
  constructor(problems) {
    super(problems.join("\n"));
    this.problems = problems;
  }
}

/**
 * How far `findImportedLevels` looks for module numbers. A level's id is a hash of its module number, so a module number cannot be read
 * back from an id; the only way to tell whether an id came from the importer is to compute the id of each number. The importer takes any
 * whole number from 1, so no fixed range is complete: this one is large, and a level under the importer's grade that no number in it
 * explains is reported rather than silently skipped.
 */
const MODULE_SCAN_LIMIT = 5000;

/**
 * The levels `--all-unmarked` considers: those under the importer's grade (`gradeid`; the importer writes every level there) whose id is
 * the id of a module number from 1 to `limit` (`levelIdOf(n)`). Returns `{ levelids, unexplained, scanned }`, where `unexplained` holds the
 * levels under that grade no scanned number explains. Read-only.
 */
async function findImportedLevels(conn, { gradeid, levelIdOf, limit = MODULE_SCAN_LIMIT }) {
  const [rows] = await conn.execute("SELECT levelid FROM `levels` WHERE `gradeid` = ?", [gradeid]);
  const present = new Set(rows.map((r) => r.levelid));
  const levelids = [];
  for (let n = 1; n <= limit && levelids.length < present.size; n++) {
    const id = levelIdOf(n);
    if (present.has(id)) levelids.push(id);
  }
  const explained = new Set(levelids);
  return { levelids, unexplained: [...present].filter((id) => !explained.has(id)), scanned: limit };
}

/**
 * The marking script's work, for modules loaded before markers existed: records a marker from each module's current latest edit time.
 * `levelids` names the levels, or `null` for every level the importer could have written that exists and has no marker (`candidates`).
 * It never overwrites a marker: a named level that has one refuses the whole run, and nothing is written. With `dryRun` nothing is written
 * either. Returns `[{ levelid, name, markeredit }]` (the time it recorded, or would record). Throws MarkRefused, MarkerTableMissing or TranslationsTableMissing.
 */
async function markModules(conn, { levelids, candidates = [], dryRun = false, now = new Date() }) {
  await assertMarkerTable(conn);
  const problems = [];
  const targets = [];
  for (const levelid of levelids ?? candidates) {
    const [levels] = await conn.execute("SELECT levelid, levelname FROM `levels` WHERE `levelid` = ?", [levelid]);
    if (levels.length === 0) {
      if (levelids) problems.push(`there is no module with the level id ${levelid}`);
      continue;
    }
    const [markers] = await conn.execute("SELECT levelid FROM `contentimports` WHERE `levelid` = ?", [levelid]);
    if (markers.length > 0) {
      if (levelids) problems.push(`the module "${levels[0].levelname ?? levelid}" already has an import marker; it is never overwritten`);
      continue;
    }
    targets.push({ levelid, name: levels[0].levelname ?? levelid });
  }
  if (problems.length > 0) throw new MarkRefused([...problems, "Nothing was marked."]);
  const done = [];
  if (dryRun) {
    for (const t of targets) done.push({ ...t, markeredit: await latestEditTime(conn, t.levelid) });
    return done;
  }
  await conn.beginTransaction();
  try {
    for (const t of targets) done.push({ ...t, markeredit: await writeMarker(conn, t.levelid, now, { overwrite: false }) });
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  }
  return done;
}

module.exports = {
  latestEditTime,
  checkModules,
  guardModules,
  refusalText,
  legacyText,
  freshText,
  recordImport,
  markerHook,
  assertMarkerTable,
  MarkerTableMissing,
  TranslationsTableMissing,
  markModules,
  MarkRefused,
  MODULE_SCAN_LIMIT,
  findImportedLevels,
  tsMs,
  utcMs,
  utcReading,
};
