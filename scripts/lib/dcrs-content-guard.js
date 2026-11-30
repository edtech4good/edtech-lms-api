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
 * "The module's latest edit time" is the latest audit time (created, updated, deleted) over: the level; its lessons, switched off or
 * deleted ones too; their learning items, plans, practices and quizzes; the bank questions linked from the practices, quizzes and
 * the level quiz; and the `lastupdated` of any translation of one of these rows. The admin stamps the owner of a link or order change
 * (src/business/touch-content.ts), so those show as the owner's `updated_at`. This is plain JavaScript on purpose: the importer runs
 * under `node` with no TypeScript loader, so it cannot load src/business/curriculum-tree-state.ts. It reads only the columns it needs,
 * with one-condition queries, and compares times in the same units it stores them (the read-back value, never the wall clock).
 */

const CHUNK = 500;

const msOf = (value) => {
  if (value === null || value === undefined) return 0;
  const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
};

const rowTime = (row) => Math.max(msOf(row.created_at), msOf(row.updated_at), msOf(row.deleted_at), msOf(row.lastupdated));

/** Rows of `table` whose `column` is one of `ids`, in chunks; `columns` are the columns to read. */
async function rowsIn(conn, table, column, ids, columns) {
  const out = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    const [rows] = await conn.execute(`SELECT ${columns.join(", ")} FROM \`${table}\` WHERE \`${column}\` IN (${part.map(() => "?").join(", ")})`, part);
    out.push(...rows);
  }
  return out;
}

const AUDIT = ["created_at", "updated_at", "deleted_at"];
const unique = (list) => [...new Set(list)];

/** The module's latest edit time as a Date, or null when nothing in it holds a time. Read-only. */
async function latestEditTime(conn, levelid) {
  let latest = 0;
  const take = (rows) => {
    for (const r of rows) latest = Math.max(latest, rowTime(r));
  };
  const translated = new Map(); // tablename -> row ids

  const [levels] = await conn.execute(`SELECT levelid, ${AUDIT.join(", ")} FROM \`levels\` WHERE \`levelid\` = ?`, [levelid]);
  take(levels);
  translated.set("levels", [levelid]);

  // every lesson of the level, whatever its switch or deleted flag
  const [lessons] = await conn.execute(`SELECT lessonid, ${AUDIT.join(", ")} FROM \`lessons\` WHERE \`levelid\` = ?`, [levelid]);
  take(lessons);
  const lessonids = lessons.map((r) => r.lessonid);
  translated.set("lessons", lessonids);

  const items = {};
  for (const [table, pk, key] of [
    ["lessonlearnings", "lessonlearningid", "learnings"],
    ["lessonplans", "lessonplanid", "plans"],
    ["lessonpractices", "lessonpracticeid", "practices"],
    ["lessonquizzes", "lessonquizid", "quizzes"],
  ]) {
    const rows = await rowsIn(conn, table, "lessonid", lessonids, [pk, ...AUDIT]);
    take(rows);
    items[key] = rows.map((r) => r[pk]);
    translated.set(table, items[key]);
  }

  // the bank questions the practices, the quizzes and the level quiz link, active or not
  const links = [
    ...(await rowsIn(conn, "lessonpracticequestions", "lessonpracticeid", items.practices, ["questionid"])),
    ...(await rowsIn(conn, "lessonquizquestions", "lessonquizid", items.quizzes, ["questionid"])),
    ...(await rowsIn(conn, "levelquizquestions", "levelid", [levelid], ["questionid"])),
  ];
  const questionids = unique(links.map((r) => r.questionid));
  take(await rowsIn(conn, "questions", "questionid", questionids, ["questionid", ...AUDIT]));
  translated.set("questions", questionids);

  for (const [tablename, ids] of translated) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const part = ids.slice(i, i + CHUNK);
      const [rows] = await conn.execute(
        `SELECT lastupdated FROM \`contenttranslations\` WHERE \`tablename\` = ? AND \`rowid\` IN (${part.map(() => "?").join(", ")})`,
        [tablename, ...part],
      );
      take(rows);
    }
  }
  return latest === 0 ? null : new Date(latest);
}

const shown = (date) => (date === null ? "an unknown time" : date.toISOString());

/**
 * Looks at each module (`{ levelid }`) the run would write. Read-only. Returns `{ edited, legacy, fresh }`:
 * `edited` is `[{ levelid, name, editedAt, importedAt }]` (refuse the run), `legacy` modules that exist with no marker, `fresh` modules with no level yet.
 * Throws a ContentRefused-style Error (`.problems`) when the marker table is missing.
 */
async function checkModules(conn, modules) {
  const edited = [];
  const legacy = [];
  const fresh = [];
  for (const { levelid } of modules) {
    const [levels] = await conn.execute("SELECT levelid, levelname FROM `levels` WHERE `levelid` = ?", [levelid]);
    if (levels.length === 0) {
      fresh.push({ levelid });
      continue;
    }
    const name = levels[0].levelname ?? levelid;
    const [markers] = await conn.execute("SELECT importedat, markeredit FROM `contentimports` WHERE `levelid` = ?", [levelid]);
    if (markers.length === 0) {
      legacy.push({ levelid, name });
      continue;
    }
    const latest = await latestEditTime(conn, levelid);
    const markeredit = markers[0].markeredit === null ? 0 : msOf(markers[0].markeredit);
    if (latest !== null && latest.getTime() > markeredit) {
      edited.push({ levelid, name, editedAt: latest, importedAt: new Date(msOf(markers[0].importedat)) });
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
const freshText = () => "notice: the module is new; the import records a marker for it afterwards.";

/** Before any write: refuses (returns the text) or lets the run go on (returns null). Prints a notice for each legacy or new module. */
async function guardModules(conn, modules, log = console.log) {
  const { edited, legacy, fresh } = await checkModules(conn, modules);
  if (edited.length > 0) return refusalText(edited);
  for (const m of legacy) log(legacyText(m));
  for (const _m of fresh) log(freshText());
  return null;
}

/** After the module's writes have committed: reads its latest edit time back and records it (and the import time) as the marker. */
async function recordImport(conn, levelid, now = new Date()) {
  const markeredit = await latestEditTime(conn, levelid);
  const [existing] = await conn.execute("SELECT levelid FROM `contentimports` WHERE `levelid` = ?", [levelid]);
  if (existing.length === 0) {
    await conn.execute("INSERT INTO `contentimports` (levelid, importedat, markeredit, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", [levelid, now, markeredit, now, now]);
  } else {
    await conn.execute("UPDATE `contentimports` SET importedat = ?, markeredit = ?, updated_at = ? WHERE `levelid` = ?", [now, markeredit, now, levelid]);
  }
  return markeredit;
}

module.exports = { latestEditTime, checkModules, guardModules, refusalText, legacyText, recordImport };
