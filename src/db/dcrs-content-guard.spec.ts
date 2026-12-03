/**
 * The content importer's guard (scripts/lib/dcrs-content-guard.js): before it writes anything, `seed:dcrs -- --content` refuses a
 * module that has been edited in the admin since its last import, and says which. These specs run the guard and the marker on an
 * in-memory stand-in for the connection that evaluates the queries' WHERE clauses (one condition per column, ANDed), so a query
 * that leaves out a row (a deleted lesson, a link to a switched-off question) is seen leaving it out. The stand-in also models the MySQL
 * session's time zone, the two kinds of time column and a transaction that rolls back. Fixture names are invented.
 */
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

/* eslint-disable @typescript-eslint/no-var-requires */
const { latestEditTime, guardModules, recordImport, markerHook, markModules, MarkRefused, TranslationsTableMissing, findImportedLevels, MODULE_SCAN_LIMIT } = require("../../scripts/lib/dcrs-content-guard");
const { applyPlan } = require("../../scripts/lib/dcrs-content-apply");
/* eslint-enable @typescript-eslint/no-var-requires */

type Row = Record<string, unknown>;
type Store = Record<string, Row[]>;

const COLUMNS: Record<string, string[]> = {
  organisations: ["organisationid", "contentlanguage"],
  levels: ["levelid", "gradeid", "levelname", "created_at", "updated_at", "deleted_at"],
  lessons: ["lessonid", "levelid", "lessonname", "lessonorder", "isdeleted", "created_at", "updated_at", "deleted_at"],
  lessonlearnings: ["lessonlearningid", "lessonid", "documentid", "lessonlearningname", "created_at", "updated_at", "deleted_at"],
  lessonplans: ["lessonplanid", "lessonid", "documentid", "lessonplanname", "created_at", "updated_at", "deleted_at"],
  lessonpractices: ["lessonpracticeid", "lessonid", "lessonpracticename", "created_at", "updated_at", "deleted_at"],
  lessonquizzes: ["lessonquizid", "lessonid", "lessonquizname", "created_at", "updated_at", "deleted_at"],
  lessonlearningdocuments: ["lessonlearningid", "documentid"],
  documents: ["documentid", "documentname", "created_at", "updated_at", "deleted_at", "lastupdated"],
  lessonpracticequestions: ["lessonpracticeid", "questionid", "lessonpracticequestionstatus"],
  lessonquizquestions: ["lessonquizid", "questionid", "lessonquizquestionstatus"],
  levelquizquestions: ["levelid", "questionid", "levelquizquestionstatus"],
  questions: ["questionid", "questiontext", "isdeleted", "created_at", "updated_at", "deleted_at", "lastupdated"],
  contenttranslations: ["tablename", "rowid", "text", "lastupdated"],
  contentimports: ["levelid", "importedat", "markeredit", "created_at", "updated_at"],
};

/**
 * The columns that are DATETIME holding a UTC reading (stored in `Row`s as a Date whose instant is that reading). Every other time column is a
 * TIMESTAMP: a stored instant that MySQL shows in the session's time zone.
 */
const DATETIME_COLUMNS: Record<string, string[]> = {
  contenttranslations: ["lastupdated"],
  documents: ["lastupdated"],
  questions: ["lastupdated"],
  contentimports: ["importedat", "markeredit", "created_at", "updated_at"],
};
const isDatetime = (table: string, column: string) => DATETIME_COLUMNS[table]?.includes(column) ?? false;
const isTime = (table: string, column: string) => isDatetime(table, column) || ["created_at", "updated_at", "deleted_at"].includes(column);

const names = (list: string): string[] => list.split(",").map((c) => c.trim().replace(/`/g, ""));
const splitTop = (list: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
};
const clone = <T>(v: T): T => {
  if (v instanceof Date) return new Date(v.getTime()) as unknown as T;
  if (Array.isArray(v)) return v.map(clone) as unknown as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) as T;
  return v;
};

type FakeOptions = {
  /** The MySQL session's zone as an offset from UTC, in ms: what a TIMESTAMP is shown in when read as a plain column. */
  offsetMs?: number;
  /** Tables that do not exist. */
  missing?: string[];
  /** A statement that fails when its text matches. */
  failOn?: RegExp;
  /** The time the plan's own writes stamp rows with. */
  writeAt?: Date;
};

/**
 * A connection that answers exactly the statements the guard and the applier send, against `store`; any other statement, table or column
 * throws. It models what matters here: TIMESTAMP columns are instants, DATETIME columns are UTC readings, `UNIX_TIMESTAMP` and
 * `TIMESTAMPDIFF` give epoch values whatever the session zone, a plain read of a TIMESTAMP is shifted by the session zone, a DATETIME is
 * written only from a string reading (never a Date, which a driver would shift by its own zone), and a transaction rolls back.
 */
const fakeConn = (store: Store, opts: FakeOptions = {}) => {
  const log: string[] = [];
  let snapshot: Store | null = null;
  const offset = opts.offsetMs ?? 0;
  const need = (table: string, cols: string[]) => {
    if (opts.missing?.includes(table)) throw Object.assign(new Error(`Table 'db.${table}' doesn't exist`), { code: "ER_NO_SUCH_TABLE" });
    if (!COLUMNS[table]) throw new Error(`fake: no table ${table}`);
    for (const c of cols) if (!COLUMNS[table].includes(c)) throw new Error(`fake: no column ${table}.${c}`);
  };
  const matches = (row: Row, where: string, params: unknown[]): boolean => {
    let next = 0;
    return where.split(" AND ").every((cond) => {
      let m = /^`(\w+)` = \?$/.exec(cond.trim());
      if (m) return row[m[1]] === params[next++];
      m = /^`(\w+)` = (\d+)$/.exec(cond.trim());
      if (m) return Number(row[m[1]]) === Number(m[2]);
      m = /^`(\w+)` IN \(([?, ]+)\)$/.exec(cond.trim());
      if (m) {
        const n = m[2].split(",").length;
        const set = params.slice(next, next + n);
        next += n;
        return set.includes(row[m[1]]);
      }
      throw new Error(`fake: cannot read condition ${cond}`);
    });
  };
  const reading = (value: unknown): Date | null => {
    if (value === null) return null;
    if (typeof value === "string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{1,3})?$/.test(value)) return new Date(`${value.replace(" ", "T")}Z`);
    throw new Error(`fake: a DATETIME column is written only from a UTC reading string, not ${String(value)}`);
  };
  /** One select-list item: its output name and how to read it from a row. */
  const item = (table: string, expr: string): [string, (row: Row) => unknown] => {
    let m = /^UNIX_TIMESTAMP\(`(\w+)`\) \* 1000 AS `(\w+)`$/.exec(expr);
    if (m) {
      need(table, [m[1]]);
      if (isDatetime(table, m[1])) throw new Error(`fake: UNIX_TIMESTAMP of the DATETIME column ${m[1]} depends on the session zone`);
      return [m[2], (r) => (r[m![1]] === null || r[m![1]] === undefined ? null : (r[m![1]] as Date).getTime())];
    }
    m = /^TIMESTAMPDIFF\(MICROSECOND, '1970-01-01 00:00:00', `(\w+)`\) DIV 1000 AS `(\w+)`$/.exec(expr);
    if (m) {
      need(table, [m[1]]);
      if (!isDatetime(table, m[1])) throw new Error(`fake: TIMESTAMPDIFF of the TIMESTAMP column ${m[1]} depends on the session zone`);
      return [m[2], (r) => (r[m![1]] === null || r[m![1]] === undefined ? null : (r[m![1]] as Date).getTime())];
    }
    const col = expr.replace(/`/g, "");
    need(table, [col]);
    return [
      col,
      (r) => {
        const v = r[col];
        // a plain read of a time column: a TIMESTAMP is shown in the session zone, a DATETIME as it is
        if (isTime(table, col) && v instanceof Date && !isDatetime(table, col)) return new Date(v.getTime() + offset);
        return v;
      },
    ];
  };
  const hit = (sql: string) => {
    if (opts.failOn && opts.failOn.test(sql)) throw new Error("fake: injected failure");
  };
  const conn = {
    log,
    async beginTransaction() {
      snapshot = clone(store);
      log.push("begin");
    },
    async commit() {
      snapshot = null;
      log.push("commit");
    },
    async rollback() {
      if (snapshot) {
        for (const k of Object.keys(store)) delete store[k];
        Object.assign(store, snapshot);
      }
      snapshot = null;
      log.push("rollback");
    },
    async execute(sql: string, params: unknown[] = []): Promise<[Row[] | Row, unknown]> {
      log.push(sql);
      hit(sql);
      // the applier's own statements
      if (/^SELECT contentlanguage FROM organisations WHERE organisationid = \? FOR UPDATE$/.test(sql)) return [(store.organisations ?? []).filter((o) => o.organisationid === params[0]).map((o) => ({ contentlanguage: o.contentlanguage })), undefined];
      if (/^UPDATE organisations SET contentlanguage = \? WHERE organisationid = \? AND contentlanguage IS NULL$/.test(sql)) {
        const rows = (store.organisations ?? []).filter((o) => o.organisationid === params[1] && o.contentlanguage === null);
        rows.forEach((o) => (o.contentlanguage = params[0]));
        return [{ affectedRows: rows.length }, undefined];
      }
      if (/^SELECT COUNT\(\*\) AS n FROM organisations WHERE organisationid = \? AND contentlanguage = \?$/.test(sql)) {
        return [[{ n: (store.organisations ?? []).filter((o) => o.organisationid === params[0] && o.contentlanguage === params[1]).length }], undefined];
      }
      let m = /^UPDATE `lessons` SET `isdeleted` = \? WHERE `lessonid` IN \(([?, ]+)\)$/.exec(sql);
      if (m) {
        const rows = store.lessons.filter((r) => params.slice(1).includes(r.lessonid) && r.isdeleted !== params[0]);
        rows.forEach((r) => Object.assign(r, { isdeleted: params[0], updated_at: opts.writeAt ?? r.updated_at }));
        return [{ affectedRows: rows.length }, undefined];
      }
      m = /^SELECT COUNT\(\*\) AS n FROM `lessons` WHERE `lessonid` IN \(([?, ]+)\)( AND `isdeleted` = \?)?$/.exec(sql);
      if (m) {
        const n = m[2] ? params.length - 1 : params.length;
        const ids = params.slice(0, n);
        return [[{ n: store.lessons.filter((r) => ids.includes(r.lessonid) && (!m![2] || r.isdeleted === params[n])).length }], undefined];
      }
      const select = /^SELECT (.+?) FROM `(\w+)` WHERE (.+)$/.exec(sql);
      if (select) {
        const table = select[2];
        need(table, []);
        const items = splitTop(select[1]).map((e) => item(table, e));
        const conds = select[3].split(" AND ").map((c) => /`(\w+)`/.exec(c)![1]);
        need(table, conds);
        return [(store[table] ?? []).filter((r) => matches(r, select[3], params)).map((r) => Object.fromEntries(items.map(([name, read]) => [name, read(r)]))), undefined];
      }
      const insert = /^INSERT INTO `contentimports` \(([^)]*)\) VALUES \(([?, ]+)\)$/.exec(sql);
      if (insert) {
        const cols = names(insert[1]);
        need("contentimports", cols);
        (store.contentimports ??= []).push(Object.fromEntries(cols.map((c, i) => [c, c === "levelid" ? params[i] : reading(params[i])])));
        return [[], undefined];
      }
      const update = /^UPDATE `contentimports` SET (.+) WHERE `levelid` = \?$/.exec(sql);
      if (update) {
        const cols = update[1].split(",").map((c) => c.split("=")[0].trim());
        need("contentimports", cols);
        const row = store.contentimports.find((r) => r.levelid === params[cols.length])!;
        cols.forEach((c, i) => (row[c] = reading(params[i])));
        return [[], undefined];
      }
      throw new Error(`fake: cannot read statement ${sql}`);
    },
  };
  return conn;
};

// ---- the fixture: a module of two lessons, each with one of every item, documents, linked questions, and some Khmer translations ----

const sec = (n: number) => new Date(Date.UTC(2026, 10, 1, 0, 0, 0) + n * 1000);
const audit = (t: Date) => ({ created_at: t, updated_at: t, deleted_at: null });
const LEVEL = "level-a";
const LEVEL_NAME = "ម៉ូឌុលសាកល្បង ក";
const OTHER = "level-b";
const OTHER_NAME = "ម៉ូឌុលសាកល្បង ខ";
const NAMES: Record<string, string> = { [LEVEL]: LEVEL_NAME, [OTHER]: OTHER_NAME };

const moduleRows = (levelid: string, name: string, tag: string, t: Date): Store => ({
  levels: [{ levelid, levelname: name, ...audit(t) }],
  lessons: [1, 2].map((n) => ({ lessonid: `${tag}-lesson${n}`, levelid, lessonname: `lesson ${n}`, lessonorder: n, isdeleted: 0, ...audit(t) })),
  lessonlearnings: [1, 2].map((n) => ({ lessonlearningid: `${tag}-learning${n}`, lessonid: `${tag}-lesson${n}`, documentid: `${tag}-doc${n}`, lessonlearningname: `learning ${n}`, ...audit(t) })),
  lessonplans: [1, 2].map((n) => ({ lessonplanid: `${tag}-plan${n}`, lessonid: `${tag}-lesson${n}`, documentid: `${tag}-pdoc${n}`, lessonplanname: `plan ${n}`, ...audit(t) })),
  lessonpractices: [1, 2].map((n) => ({ lessonpracticeid: `${tag}-practice${n}`, lessonid: `${tag}-lesson${n}`, lessonpracticename: `practice ${n}`, ...audit(t) })),
  lessonquizzes: [1, 2].map((n) => ({ lessonquizid: `${tag}-quiz${n}`, lessonid: `${tag}-lesson${n}`, lessonquizname: `quiz ${n}`, ...audit(t) })),
  lessonlearningdocuments: [{ lessonlearningid: `${tag}-learning1`, documentid: `${tag}-xdoc1` }],
  documents: [`${tag}-doc1`, `${tag}-doc2`, `${tag}-pdoc1`, `${tag}-pdoc2`, `${tag}-xdoc1`].map((documentid) => ({ documentid, documentname: `file ${documentid}`, ...audit(t) })),
  lessonpracticequestions: [{ lessonpracticeid: `${tag}-practice1`, questionid: `${tag}-q1`, lessonpracticequestionstatus: 1 }],
  lessonquizquestions: [
    { lessonquizid: `${tag}-quiz1`, questionid: `${tag}-q2`, lessonquizquestionstatus: 1 },
    { lessonquizid: `${tag}-quiz2`, questionid: `${tag}-q3`, lessonquizquestionstatus: 0 },
  ],
  levelquizquestions: [{ levelid, questionid: `${tag}-q4`, levelquizquestionstatus: 1 }],
  questions: [1, 2, 3, 4].map((n) => ({ questionid: `${tag}-q${n}`, questiontext: `question ${n}`, isdeleted: 0, ...audit(t) })),
  contenttranslations: [{ tablename: "lessons", rowid: `${tag}-lesson1`, text: "មេរៀនទី១", lastupdated: t }],
});

const merge = (...stores: Store[]): Store => {
  const out: Store = {};
  for (const s of stores) for (const [k, v] of Object.entries(s)) (out[k] ??= []).push(...v);
  out.contentimports ??= [];
  return out;
};

const snapshot = (store: Store): string => JSON.stringify(store);

/**
 * What the script does for a module, in the script's order: the guard before any write; then the run's own writes (`write` stamps the
 * rows it touches with `at`, in the same whole second as the marker); then the marker read back. Returns the refusal text, or null.
 */
const runImport = async (store: Store, modules: string[], write: (at: Date) => void, at: Date, opts: FakeOptions = {}) => {
  const conn = fakeConn(store, opts);
  const notices: string[] = [];
  const refusal: string | null = await guardModules(conn, modules.map((levelid) => ({ levelid, name: NAMES[levelid] })), (m: string) => notices.push(m));
  if (refusal !== null) return { refusal, notices };
  write(at);
  for (const levelid of modules) await recordImport(conn, levelid, at);
  return { refusal: null, notices };
};

/** The importer's own writes: every lesson row, a translation, a question, all stamped at `at`. */
const importerWrites = (store: Store) => (at: Date) => {
  for (const r of store.lessons) r.updated_at = at;
  for (const r of store.questions) r.updated_at = at;
  store.contenttranslations.push({ tablename: "lessons", rowid: "level-a-lesson2", text: "មេរៀនទី២", lastupdated: new Date(at.getTime() + 500) });
};

const marker = (store: Store, levelid = LEVEL): Row => store.contentimports.find((r) => r.levelid === levelid)!;
const refusalFor = (name: string, edited: Date, imported: Date) =>
  [
    `The module "${name}" was edited in the admin at ${edited.toISOString()}, after its last import at ${imported.toISOString()}.`,
    "Nothing was imported. Importing again could replace or hide those edits, and this import has no option to override that. Review the module in the admin first.",
  ].join("\n");

describe("the importer's guard: a module edited in the admin since its last import is refused", () => {
  it("lets a first import of a new module go ahead, names the module in the notice, and writes the marker from the read-back edit time", async () => {
    const store = merge({ contentimports: [] });
    const writes = (at: Date) => {
      Object.assign(store, merge(store, moduleRows(LEVEL, LEVEL_NAME, "level-a", at)));
    };
    const run = await runImport(store, [LEVEL], writes, sec(100));
    expect(run.refusal).toBeNull();
    expect(run.notices).toEqual([`notice: the module "${LEVEL_NAME}" is new; the import records a marker for it afterwards.`]);
    expect(marker(store)).toMatchObject({ levelid: LEVEL, importedat: sec(100), markeredit: sec(100) });
  });

  it("stores the module's latest edit time as read back, not the time of the import", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    // the rows' latest time is a translation at +30 s; the import's clock is a day later
    store.contenttranslations.push({ tablename: "lessonquizzes", rowid: "level-a-quiz2", text: "សំណួរ", lastupdated: sec(30) });
    const run = await runImport(store, [LEVEL], () => undefined, sec(86400));
    expect(run.refusal).toBeNull();
    expect(marker(store).importedat).toEqual(sec(86400));
    expect(marker(store).markeredit).toEqual(sec(30));
  });

  it("allows an immediate re-import with no admin edit, even when the import's writes and the marker are in the same second, twice over", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    const first = await runImport(store, [LEVEL], importerWrites(store), sec(100));
    expect(first.refusal).toBeNull();
    const second = await runImport(store, [LEVEL], importerWrites(store), sec(100));
    expect(second.refusal).toBeNull();
    const third = await runImport(store, [LEVEL], importerWrites(store), sec(101));
    expect(third.refusal).toBeNull();
    expect(marker(store).markeredit).toEqual(new Date(sec(101).getTime() + 500));
    expect(store.contentimports).toHaveLength(1);
  });

  it("allows a module with no marker (loaded before markers existed), says so, and writes the marker afterwards", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    const run = await runImport(store, [LEVEL], importerWrites(store), sec(100));
    expect(run.refusal).toBeNull();
    expect(run.notices).toEqual([
      `notice: the module "${LEVEL_NAME}" has no import marker (it was loaded before markers existed), so edits made in the admin since cannot be told apart; the import goes ahead and records a marker afterwards.`,
    ]);
    expect(marker(store)).toMatchObject({ importedat: sec(100), markeredit: new Date(sec(100).getTime() + 500) });
  });

  const editedInTheAdmin: Array<[string, (s: Store, at: Date) => void]> = [
    ["the module renamed", (s, at) => Object.assign(s.levels[0], { levelname: "ឈ្មោះថ្មី", updated_at: at })],
    ["a lesson renamed", (s, at) => Object.assign(s.lessons[0], { lessonname: "renamed", updated_at: at })],
    ["a lesson added", (s, at) => s.lessons.push({ lessonid: "level-a-lesson9", levelid: LEVEL, lessonname: "added", lessonorder: 3, isdeleted: 0, ...audit(at) })],
    ["a lesson reordered", (s, at) => Object.assign(s.lessons[1], { lessonorder: 1, updated_at: at })],
    ["a lesson deleted", (s, at) => Object.assign(s.lessons[1], { isdeleted: 1, deleted_at: at })],
    ["a learning item edited", (s, at) => Object.assign(s.lessonlearnings[1], { lessonlearningname: "edited", updated_at: at })],
    ["a plan edited", (s, at) => Object.assign(s.lessonplans[0], { lessonplanname: "edited", updated_at: at })],
    ["a practice edited", (s, at) => Object.assign(s.lessonpractices[1], { lessonpracticename: "edited", updated_at: at })],
    ["a quiz edited", (s, at) => Object.assign(s.lessonquizzes[0], { lessonquizname: "edited", updated_at: at })],
    ["a question linked from a practice edited", (s, at) => Object.assign(s.questions[0], { questiontext: "edited", updated_at: at })],
    ["a question linked from a quiz edited", (s, at) => Object.assign(s.questions[1], { questiontext: "edited", updated_at: at })],
    ["a question linked from a switched-off quiz link edited", (s, at) => Object.assign(s.questions[2], { questiontext: "edited", updated_at: at })],
    ["a question linked from the level quiz edited", (s, at) => Object.assign(s.questions[3], { questiontext: "edited", updated_at: at })],
    ["a translation added to a lesson", (s, at) => s.contenttranslations.push({ tablename: "lessons", rowid: "level-a-lesson2", text: "ការបកប្រែ", lastupdated: at })],
    ["a translation added to a question", (s, at) => s.contenttranslations.push({ tablename: "questions", rowid: "level-a-q1", text: "ការបកប្រែ", lastupdated: at })],
    ["the document of a learning item edited", (s, at) => Object.assign(s.documents.find((d) => d.documentid === "level-a-doc2")!, { documentname: "edited", updated_at: at })],
    ["the document of a plan edited", (s, at) => Object.assign(s.documents.find((d) => d.documentid === "level-a-pdoc1")!, { documentname: "edited", updated_at: at })],
    ["an extra document of a learning item edited", (s, at) => Object.assign(s.documents.find((d) => d.documentid === "level-a-xdoc1")!, { documentname: "edited", updated_at: at })],
    ["a question's lastupdated moved (its audit columns untouched)", (s, at) => Object.assign(s.questions[0], { lastupdated: at })],
    ["a document's lastupdated moved (its audit columns untouched)", (s, at) => Object.assign(s.documents.find((d) => d.documentid === "level-a-doc2")!, { lastupdated: at })],
    ["the document of a learning item deleted", (s, at) => Object.assign(s.documents.find((d) => d.documentid === "level-a-doc1")!, { deleted_at: at })],
  ];

  it.each(editedInTheAdmin)("refuses with nothing written after %s", async (_what, edit) => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    expect((await runImport(store, [LEVEL], importerWrites(store), sec(100))).refusal).toBeNull();
    edit(store, sec(500));
    const before = snapshot(store);
    const run = await runImport(store, [LEVEL], importerWrites(store), sec(900));
    expect(run.refusal).toBe(refusalFor(String(store.levels[0].levelname), sec(500), sec(100)));
    expect(snapshot(store)).toBe(before);
  });

  it("an edit to a module under a deleted lesson is seen: the lesson's items count after it is deleted", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    await runImport(store, [LEVEL], () => undefined, sec(100));
    Object.assign(store.lessons[1], { isdeleted: 1, deleted_at: sec(300), updated_at: sec(300) });
    await runImport(store, [LEVEL], () => undefined, sec(400)); // the module's own time now includes the deletion: allowed again
    Object.assign(store.lessonquizzes[1], { lessonquizname: "edited later", updated_at: sec(500) });
    const before = snapshot(store);
    const run = await runImport(store, [LEVEL], () => undefined, sec(600));
    expect(run.refusal).toContain(`The module "${LEVEL_NAME}" was edited in the admin at ${sec(500).toISOString()}`);
    expect(snapshot(store)).toBe(before);
  });

  it("with two modules, one edited, refuses the whole run, names only the edited one and writes nothing", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)), moduleRows(OTHER, OTHER_NAME, "level-b", sec(10)));
    expect((await runImport(store, [LEVEL, OTHER], () => undefined, sec(100))).refusal).toBeNull();
    store.lessons.find((l) => l.lessonid === "level-b-lesson1")!.updated_at = sec(500);
    const before = snapshot(store);
    const run = await runImport(store, [LEVEL, OTHER], importerWrites(store), sec(900));
    expect(run.refusal).toContain(`The module "${OTHER_NAME}" was edited in the admin at ${sec(500).toISOString()}`);
    expect(run.refusal).not.toContain(LEVEL_NAME);
    expect(snapshot(store)).toBe(before);
  });

  it("two edited modules are both named", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)), moduleRows(OTHER, OTHER_NAME, "level-b", sec(10)));
    await runImport(store, [LEVEL, OTHER], () => undefined, sec(100));
    store.lessons[0].updated_at = sec(500);
    store.lessons.find((l) => l.lessonid === "level-b-lesson2")!.updated_at = sec(600);
    const run = await runImport(store, [LEVEL, OTHER], () => undefined, sec(900));
    expect(run.refusal).toContain(LEVEL_NAME);
    expect(run.refusal).toContain(OTHER_NAME);
  });

  it("an edit to another module does not stop this one", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)), moduleRows(OTHER, OTHER_NAME, "level-b", sec(10)));
    await runImport(store, [LEVEL, OTHER], () => undefined, sec(100));
    store.lessons.find((l) => l.lessonid === "level-b-lesson1")!.updated_at = sec(500);
    expect((await runImport(store, [LEVEL], () => undefined, sec(900))).refusal).toBeNull();
  });

  it("latestEditTime is null for a level whose rows hold no time", async () => {
    const store = merge({ levels: [{ levelid: LEVEL, levelname: "x", created_at: null, updated_at: null, deleted_at: null }] });
    expect(await latestEditTime(fakeConn(store), LEVEL)).toBeNull();
  });
});

describe("the marker table is checked once, before anything is written", () => {
  it("refuses a new module when the marker table is missing, after one query and before any other", async () => {
    const store = merge({});
    const conn = fakeConn(store, { missing: ["contentimports"] });
    await expect(guardModules(conn, [{ levelid: LEVEL, name: LEVEL_NAME }], () => undefined)).rejects.toMatchObject({ code: "NO_MARKER_TABLE" });
    expect(conn.log).toHaveLength(1);
  });

  it("refuses an existing module when the marker table is missing", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    await expect(guardModules(fakeConn(store, { missing: ["contentimports"] }), [{ levelid: LEVEL }], () => undefined)).rejects.toMatchObject({ code: "NO_MARKER_TABLE" });
  });

  it("does not call another missing table the marker table", async () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    const err = await guardModules(fakeConn(store, { missing: ["levels"] }), [{ levelid: LEVEL }], () => undefined).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "ER_NO_SUCH_TABLE" });
    expect((err as Error).message).toContain("levels");
  });

  it("does not take a missing table that is not the marker table, reported by the check itself, for the marker table missing", async () => {
    const conn = { execute: async () => Promise.reject(Object.assign(new Error("Table 'db.levels' doesn't exist"), { code: "ER_NO_SUCH_TABLE" })) };
    const err = await guardModules(conn, [{ levelid: LEVEL }], () => undefined).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "ER_NO_SUCH_TABLE" });
  });
});

describe("a missing translations table is a refusal that says what to do", () => {
  const MESSAGE = "this database has no contenttranslations table; run the migrations first";
  const withMarker = () => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    store.contentimports = [{ levelid: LEVEL, importedat: sec(100), markeredit: sec(100), created_at: sec(100), updated_at: sec(100) }];
    return store;
  };
  const noTable = (table: string, db = "db") => Object.assign(new Error(`Table '${db}.${table}' doesn't exist`), { code: "ER_NO_SUCH_TABLE" });
  /** The fake, except that the statement that reads the translations fails with `error`. */
  const failingTranslations = (store: Store, error: Error) => {
    const conn = fakeConn(store);
    const real = conn.execute.bind(conn);
    return { ...conn, log: conn.log, execute: async (sql: string, params: unknown[] = []) => (/FROM `contenttranslations`/.test(sql) ? Promise.reject(error) : real(sql, params)) };
  };

  it("latestEditTime refuses with the table named and the migrations to run, as its own error type", async () => {
    const err = await latestEditTime(fakeConn(withMarker(), { missing: ["contenttranslations"] }), LEVEL).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TranslationsTableMissing);
    expect(err).toMatchObject({ code: "NO_TRANSLATIONS_TABLE", message: MESSAGE });
  });

  it("the guard passes it on for an existing module with a marker, and it is not the marker table's error", async () => {
    const err = await guardModules(fakeConn(withMarker(), { missing: ["contenttranslations"] }), [{ levelid: LEVEL }], () => undefined).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "NO_TRANSLATIONS_TABLE", message: MESSAGE });
    expect((err as Error).message).not.toContain("contentimports");
  });

  it("still throws any other missing table as MySQL reported it, from the translations statement too", async () => {
    for (const table of ["levels", "lessons", "documents"]) {
      // eslint-disable-next-line no-await-in-loop
      const err = await latestEditTime(fakeConn(withMarker(), { missing: [table] }), LEVEL).catch((e: unknown) => e);
      expect(err).toMatchObject({ code: "ER_NO_SUCH_TABLE", message: `Table 'db.${table}' doesn't exist` });
      expect(err).not.toBeInstanceOf(TranslationsTableMissing);
    }
    // the translations statement itself failing for another table, or for a database whose name contains the table's
    for (const error of [noTable("levels"), noTable("levels", "contenttranslations"), noTable("contenttranslations_old")]) {
      // eslint-disable-next-line no-await-in-loop
      const err = await latestEditTime(failingTranslations(withMarker(), error), LEVEL).catch((e: unknown) => e);
      expect(err).toBe(error);
    }
  });

  it("still throws an unrelated error from the translations statement as it is", async () => {
    for (const error of [Object.assign(new Error("Unknown column 'x'"), { code: "ER_BAD_FIELD_ERROR" }), new Error("connection lost"), Object.assign(new Error("Table 'db.contenttranslations' doesn't exist"), { code: "ER_BAD_TABLE_ERROR" })]) {
      // eslint-disable-next-line no-await-in-loop
      const err = await latestEditTime(failingTranslations(withMarker(), error), LEVEL).catch((e: unknown) => e);
      expect(err).toBe(error);
    }
    const injected = await latestEditTime(fakeConn(withMarker(), { failOn: /FROM `contenttranslations`/ }), LEVEL).catch((e: unknown) => e);
    expect(injected).toMatchObject({ message: "fake: injected failure" });
  });

  it("marks nothing and says so, without a stack trace, when the marking script meets it (a dry run and a write)", async () => {
    const { run } = require(path.join(__dirname, "..", "..", "scripts", "dcrs-mark-imported.js")); // eslint-disable-line @typescript-eslint/no-var-requires
    for (const argv of [[LEVEL], [LEVEL, "--yes"]]) {
      const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
      const before = snapshot(store);
      const out: string[] = [];
      const err: string[] = [];
      const conn = fakeConn(store, { missing: ["contenttranslations"] });
      // eslint-disable-next-line no-await-in-loop
      const code = await run({
        argv,
        env: { DB_USER: "u", DB_PASSWORD: "p", DB_HOST: "db.example.test", DB_NAME: "some_db" },
        connect: async () => ({ ...conn, end: async () => undefined }),
        log: (m: string) => out.push(m),
        error: (m: string) => err.push(m),
      });
      expect(code).toBe(1);
      expect(err).toEqual([`Refusing to run: ${MESSAGE}. Nothing was marked.`]);
      expect(err.join("\n")).not.toMatch(/\n\s+at /);
      expect(snapshot(store)).toBe(before);
      expect(out.some((l) => /recorded|would record/.test(l))).toBe(false);
    }
  });

  it("the importer's guard call turns it into a refusal that says nothing was imported, and exits 1", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "..", "scripts", "seed-dcrs-content.js"), "utf8");
    const guard = source.indexOf("await guardModules(conn");
    const firstWrite = source.indexOf("INSERT IGNORE INTO countries");
    expect(guard).toBeGreaterThan(-1);
    const branch = source.slice(guard, firstWrite);
    expect(branch).toMatch(
      /err\.code === "NO_TRANSLATIONS_TABLE"\) \{\s*console\.error\("Refusing to run: this database has no contenttranslations table; run the migrations first\. Nothing was imported\."\);\s*process\.exit\(1\);\s*\}\s*throw err;/,
    );
  });
});

describe("the comparison does not depend on the MySQL session's time zone", () => {
  const HOUR = 3600 * 1000;
  describe.each([
    ["UTC", 0],
    ["seven hours ahead", 7 * HOUR],
    ["five hours behind", -5 * HOUR],
  ])("with the session %s", (_zone, offsetMs) => {
    it("reads the same instant held by a TIMESTAMP column and by a translation as the same time", async () => {
      const onlyTimestamp = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
      onlyTimestamp.contenttranslations = [];
      onlyTimestamp.lessons[0].updated_at = sec(300);
      const onlyTranslation = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
      onlyTranslation.contenttranslations = [{ tablename: "lessons", rowid: "level-a-lesson1", text: "មេរៀន", lastupdated: sec(300) }];
      const a = await latestEditTime(fakeConn(onlyTimestamp, { offsetMs }), LEVEL);
      const b = await latestEditTime(fakeConn(onlyTranslation, { offsetMs }), LEVEL);
      expect(a).toEqual(sec(300));
      expect(b).toEqual(sec(300));
    });

    it("stores a marker that a later run compares equal to itself, and sees an edit made an hour later", async () => {
      const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
      expect((await runImport(store, [LEVEL], importerWrites(store), sec(100), { offsetMs })).refusal).toBeNull();
      expect(marker(store).markeredit).toEqual(new Date(sec(100).getTime() + 500));
      expect((await runImport(store, [LEVEL], () => undefined, sec(120), { offsetMs })).refusal).toBeNull();
      store.contenttranslations.push({ tablename: "lessons", rowid: "level-a-lesson2", text: "ការបកប្រែ", lastupdated: sec(100 + 3600) });
      const before = snapshot(store);
      const run = await runImport(store, [LEVEL], () => undefined, sec(9000), { offsetMs });
      expect(run.refusal).toBe(refusalFor(LEVEL_NAME, sec(100 + 3600), sec(120)));
      expect(snapshot(store)).toBe(before);
    });

    it("sees a TIMESTAMP edit made an hour after the import", async () => {
      const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
      await runImport(store, [LEVEL], () => undefined, sec(100), { offsetMs });
      store.lessons[0].updated_at = sec(100 + 3600);
      const run = await runImport(store, [LEVEL], () => undefined, sec(9000), { offsetMs });
      expect(run.refusal).toBe(refusalFor(LEVEL_NAME, sec(100 + 3600), sec(100)));
    });
  });
});

describe("the marker is written inside the import's transaction", () => {
  const ORG = "org-1";
  const plan = () => ({
    baseLanguage: "en",
    organisationid: ORG,
    owned: [],
    steps: [{ kind: "hide", table: "lessons", pk: "lessonid", ids: ["level-a-lesson2"], set: { isdeleted: 1 } }],
  });
  const fresh = () => merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)), { organisations: [{ organisationid: ORG, contentlanguage: null }] });
  /** The script's order for a module: the guard, then the plan with the marker hook. */
  const run = async (store: Store, at: Date, opts: FakeOptions = {}, hook = markerHook(LEVEL, at)) => {
    const conn = fakeConn(store, { writeAt: at, ...opts });
    const refusal: string | null = await guardModules(conn, [{ levelid: LEVEL, name: LEVEL_NAME }], () => undefined);
    if (refusal !== null) return { refusal, conn };
    await applyPlan(conn, plan(), { beforeCommit: hook });
    return { refusal: null, conn };
  };

  it("writes the marker before the commit, from the edit time read back after the plan's writes", async () => {
    const store = fresh();
    const { conn } = await run(store, sec(100));
    expect(store.lessons[1].isdeleted).toBe(1);
    expect(marker(store)).toMatchObject({ importedat: sec(100), markeredit: sec(100) });
    const insert = conn.log.findIndex((l) => l.startsWith("INSERT INTO `contentimports`"));
    expect(insert).toBeGreaterThan(conn.log.indexOf("begin"));
    expect(insert).toBeLessThan(conn.log.indexOf("commit"));
  });

  it("rolls back every content write, and writes no marker, when the hook throws", async () => {
    const store = fresh();
    const before = snapshot(store);
    const conn = fakeConn(store, { writeAt: sec(100) });
    const hook = async (c: unknown) => {
      await markerHook(LEVEL, sec(100))(c);
      throw new Error("the hook failed");
    };
    await expect(applyPlan(conn, plan(), { beforeCommit: hook })).rejects.toThrow("the hook failed");
    expect(snapshot(store)).toBe(before);
    expect(store.contentimports).toEqual([]);
    expect(conn.log).toContain("rollback");
    expect(conn.log).not.toContain("commit");
  });

  it("rolls back every content write when the marker itself cannot be written", async () => {
    const store = fresh();
    const before = snapshot(store);
    const conn = fakeConn(store, { writeAt: sec(100), failOn: /^INSERT INTO `contentimports`/ });
    await expect(applyPlan(conn, plan(), { beforeCommit: markerHook(LEVEL, sec(100)) })).rejects.toThrow("injected failure");
    expect(snapshot(store)).toBe(before);
    expect(conn.log).not.toContain("commit");
  });

  it("does not leave the module blocked after a failed run: a retry goes ahead and marks it", async () => {
    const store = fresh();
    const failing = fakeConn(store, { writeAt: sec(100), failOn: /^INSERT INTO `contentimports`/ });
    await expect(applyPlan(failing, plan(), { beforeCommit: markerHook(LEVEL, sec(100)) })).rejects.toThrow();
    const retry = await run(store, sec(200));
    expect(retry.refusal).toBeNull();
    expect(marker(store).markeredit).toEqual(sec(200));
  });

  it("allows a re-import right after an import", async () => {
    const store = fresh();
    expect((await run(store, sec(100))).refusal).toBeNull();
    expect((await run(store, sec(100))).refusal).toBeNull();
    expect((await run(store, sec(101))).refusal).toBeNull();
    expect(store.contentimports).toHaveLength(1);
  });

  it("refuses a re-import after an admin edit, writing nothing", async () => {
    const store = fresh();
    await run(store, sec(100));
    store.lessons[0].updated_at = sec(500);
    const before = snapshot(store);
    const second = await run(store, sec(900));
    expect(second.refusal).toBe(refusalFor(LEVEL_NAME, sec(500), sec(100)));
    expect(snapshot(store)).toBe(before);
    expect(second.conn.log.filter((l) => /^UPDATE `lessons`|begin/.test(l))).toEqual([]);
  });

  it("runs the plan without a hook as the student API does: committed, no marker", async () => {
    const store = fresh();
    const conn = fakeConn(store, { writeAt: sec(100) });
    await applyPlan(conn, plan());
    expect(store.lessons[1].isdeleted).toBe(1);
    expect(store.contentimports).toEqual([]);
    expect(conn.log[conn.log.length - 1]).toBe("commit");
  });
});

describe("marking modules imported before markers existed", () => {
  const marked = () => merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)), moduleRows(OTHER, OTHER_NAME, "level-b", sec(20)));

  it("records each named module's current latest edit time, and the module is then guarded", async () => {
    const store = marked();
    // before the marker, an admin edit is invisible: the module is allowed
    store.lessons[0].updated_at = sec(300);
    expect((await runImport(store, [LEVEL], () => undefined, sec(400))).refusal).toBeNull();
    store.contentimports = [];
    const done = await markModules(fakeConn(store), { levelids: [LEVEL], now: sec(500) });
    expect(done).toEqual([{ levelid: LEVEL, name: LEVEL_NAME, markeredit: sec(300) }]);
    expect(marker(store)).toMatchObject({ importedat: sec(500), markeredit: sec(300) });
    // after it, an edit is refused
    store.lessons[1].updated_at = sec(700);
    const before = snapshot(store);
    const run = await runImport(store, [LEVEL], importerWrites(store), sec(900));
    expect(run.refusal).toBe(refusalFor(LEVEL_NAME, sec(700), sec(500)));
    expect(snapshot(store)).toBe(before);
  });

  it("refuses a named module that already has a marker, never overwrites it, and writes nothing for any module", async () => {
    const store = marked();
    store.contentimports.push({ levelid: OTHER, importedat: sec(50), markeredit: sec(20), created_at: sec(50), updated_at: sec(50) });
    const before = snapshot(store);
    const err = await markModules(fakeConn(store), { levelids: [LEVEL, OTHER], now: sec(500) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MarkRefused);
    expect((err as { problems: string[] }).problems).toEqual([`the module "${OTHER_NAME}" already has an import marker; it is never overwritten`, "Nothing was marked."]);
    expect(snapshot(store)).toBe(before);
  });

  it("refuses a named level that is not there", async () => {
    const store = marked();
    const err = await markModules(fakeConn(store), { levelids: ["no-such-level"], now: sec(500) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MarkRefused);
    expect((err as { problems: string[] }).problems[0]).toBe("there is no module with the level id no-such-level");
  });

  it("writes nothing on a dry run, and reports the time it would record", async () => {
    const store = marked();
    const before = snapshot(store);
    const conn = fakeConn(store);
    const done = await markModules(conn, { levelids: [LEVEL, OTHER], dryRun: true, now: sec(500) });
    expect(done.map((m: Row) => [m.name, m.markeredit])).toEqual([[LEVEL_NAME, sec(10)], [OTHER_NAME, sec(20)]]);
    expect(snapshot(store)).toBe(before);
    expect(conn.log.filter((l) => /^INSERT|^UPDATE|begin|commit/.test(l))).toEqual([]);
  });

  it("with --all-unmarked marks the existing modules that have no marker and leaves a marked one as it is", async () => {
    const store = marked();
    store.contentimports.push({ levelid: OTHER, importedat: sec(50), markeredit: sec(20), created_at: sec(50), updated_at: sec(50) });
    const done = await markModules(fakeConn(store), { levelids: null, candidates: [LEVEL, OTHER, "level-c"], now: sec(500) });
    expect(done.map((m: Row) => m.levelid)).toEqual([LEVEL]);
    expect(store.contentimports.map((r) => r.levelid).sort()).toEqual([LEVEL, OTHER]);
    expect(marker(store, OTHER)).toMatchObject({ importedat: sec(50) });
  });

  it("does not replace a marker another run wrote after this one looked, and rolls back", async () => {
    const store = marked();
    const conn = fakeConn(store);
    let looks = 0;
    const racing = {
      ...conn,
      beginTransaction: conn.beginTransaction,
      commit: conn.commit,
      rollback: conn.rollback,
      execute: async (sql: string, params: unknown[] = []) => {
        if (sql === "SELECT levelid FROM `contentimports` WHERE `levelid` = ?" && params[0] === LEVEL && ++looks === 2) {
          store.contentimports.push({ levelid: LEVEL, importedat: sec(50), markeredit: sec(5), created_at: sec(50), updated_at: sec(50) });
        }
        return conn.execute(sql, params);
      },
    };
    await expect(markModules(racing, { levelids: [LEVEL], now: sec(500) })).rejects.toThrow("never overwritten");
    // no statement replaced the other run's marker (the fake's rollback restores its own start, which did not hold that row)
    expect(conn.log.filter((l) => /^UPDATE `contentimports`|^INSERT INTO `contentimports`/.test(l))).toEqual([]);
    expect(conn.log).toContain("rollback");
  });

  it("writes in one transaction: a failure on the second module leaves the first unmarked", async () => {
    const store = marked();
    const before = snapshot(store);
    const conn = fakeConn(store, { failOn: /^INSERT INTO `contentimports`/ });
    await expect(markModules(conn, { levelids: [LEVEL, OTHER], now: sec(500) })).rejects.toThrow("injected failure");
    expect(snapshot(store)).toBe(before);
    expect(conn.log).toContain("rollback");
  });
});

describe("--all-unmarked finds the importer's levels without a fixed upper bound on module numbers", () => {
  const GRADE = "grade-x";
  const idOf = (n: number) => `module-${n}-level`;
  const withLevels = (ids: string[], gradeOf: (id: string) => string = () => GRADE): Store => ({
    levels: ids.map((levelid) => ({ levelid, gradeid: gradeOf(levelid), levelname: `name ${levelid}`, ...audit(sec(1)) })),
    contentimports: [],
  });

  it("finds a level made for a high module number, and lists a level under the grade that no scanned number explains", async () => {
    const store = withLevels([idOf(1), idOf(37), idOf(4999), "hand-made-level"]);
    const found = await findImportedLevels(fakeConn(store), { gradeid: GRADE, levelIdOf: idOf, limit: 5000 });
    expect(found.levelids).toEqual([idOf(1), idOf(37), idOf(4999)]);
    expect(found.unexplained).toEqual(["hand-made-level"]);
    expect(found.scanned).toBe(5000);
  });

  it("does not look at a level under another grade", async () => {
    const store = withLevels([idOf(2), "other-grade-level"], (id) => (id === idOf(2) ? GRADE : "grade-y"));
    const found = await findImportedLevels(fakeConn(store), { gradeid: GRADE, levelIdOf: idOf, limit: 100 });
    expect(found).toEqual({ levelids: [idOf(2)], unexplained: [], scanned: 100 });
  });

  it("reports a module number beyond the range as unexplained rather than skipping it silently", async () => {
    const store = withLevels([idOf(7), idOf(51)]);
    const found = await findImportedLevels(fakeConn(store), { gradeid: GRADE, levelIdOf: idOf, limit: 50 });
    expect(found.levelids).toEqual([idOf(7)]);
    expect(found.unexplained).toEqual([idOf(51)]);
  });

  it("the default range reaches well past module 50", () => {
    expect(MODULE_SCAN_LIMIT).toBeGreaterThanOrEqual(1000);
  });
});

describe("the marking script: settings, where it writes, and the --yes gate", () => {
  const scriptPath = path.join(__dirname, "..", "..", "scripts", "dcrs-mark-imported.js");
  const scriptSource = fs.readFileSync(scriptPath, "utf8");
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { run } = require(scriptPath);

  const ENV = { DB_USER: "u", DB_PASSWORD: "p", DB_HOST: "db.example.test", DB_NAME: "some_db" };
  const twoModules = () => merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)), moduleRows(OTHER, OTHER_NAME, "level-b", sec(20)));
  const exec = async (store: Store, argv: string[]) => {
    const out: string[] = [];
    const err: string[] = [];
    const conn = fakeConn(store);
    const code = await run({
      argv,
      env: ENV,
      connect: async (cfg: Row) => {
        out.push(`connect:${String(cfg.host)}:${String(cfg.database)}`);
        return { ...conn, end: async () => undefined };
      },
      log: (m: string) => out.push(m),
      error: (m: string) => err.push(m),
    });
    return { code, out, err, conn };
  };

  it("loads .env before it reads any setting", () => {
    const load = scriptSource.indexOf("dotenv.config(");
    expect(load).toBeGreaterThan(-1);
    expect(load).toBeLessThan(scriptSource.indexOf("async function run("));
    expect(load).toBeLessThan(scriptSource.indexOf("env.DB_USER"));
  });

  it("takes its settings from .env alone and prints the host and database before it connects", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mark-env-"));
    try {
      spawnSync("cp", ["-R", path.join(__dirname, "..", "..", "scripts"), path.join(dir, "scripts")]);
      fs.symlinkSync(path.join(__dirname, "..", "..", "node_modules"), path.join(dir, "node_modules"));
      // a port nothing listens on: the connection is refused, which is how the run proves it got past the settings check
      fs.writeFileSync(path.join(dir, ".env"), "DB_HOST=127.0.0.1\nDB_PORT=1\nDB_USER=someone\nDB_PASSWORD=somesecret\nDB_NAME=invented_db\n");
      const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("DB_")));
      const res = spawnSync(process.execPath, [path.join(dir, "scripts", "dcrs-mark-imported.js"), "--all-unmarked", "--yes"], { env: clean, encoding: "utf8", cwd: dir, input: "" });
      expect(res.stderr).not.toContain("Missing DB_USER");
      expect(res.stdout.split("\n")[0]).toBe("Database: host 127.0.0.1:1, database invented_db");
      expect(res.stderr).toMatch(/ECONNREFUSED/);
      expect(res.status).not.toBe(0);
      expect(res.stdout + res.stderr).not.toContain("somesecret");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prints the host and database before it asks the database anything", async () => {
    const { out, conn } = await exec(twoModules(), [LEVEL, "--yes"]);
    expect(out[0]).toBe("Database: host db.example.test:3306, database some_db");
    expect(out.indexOf("connect:db.example.test:some_db")).toBeGreaterThan(0);
    expect(conn.log.length).toBeGreaterThan(0);
  });

  it("without --yes writes nothing and says it is a dry run", async () => {
    const store = twoModules();
    const before = snapshot(store);
    const { code, out, conn } = await exec(store, [LEVEL, OTHER]);
    expect(code).toBe(0);
    expect(out.some((l) => l.startsWith("No --yes given, so this is a dry run"))).toBe(true);
    expect(snapshot(store)).toBe(before);
    expect(conn.log.filter((l) => /^INSERT|^UPDATE|begin|commit/.test(l))).toEqual([]);
    expect(out.filter((l) => l.includes("would record"))).toHaveLength(3);
  });

  it("with --yes writes the markers", async () => {
    const store = twoModules();
    const { code, out } = await exec(store, [LEVEL, OTHER, "--yes"]);
    expect(code).toBe(0);
    expect(store.contentimports.map((r) => r.levelid).sort()).toEqual([LEVEL, OTHER]);
    expect(marker(store)).toMatchObject({ markeredit: sec(10) });
    expect(out.some((l) => l.includes("2 module(s) recorded."))).toBe(true);
  });

  it("--dry-run with --yes still writes nothing", async () => {
    const store = twoModules();
    const before = snapshot(store);
    const { code } = await exec(store, [LEVEL, "--yes", "--dry-run"]);
    expect(code).toBe(0);
    expect(snapshot(store)).toBe(before);
  });
});

describe("the importer script", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "..", "scripts", "seed-dcrs-content.js"), "utf8");
  const at = (needle: string) => {
    const i = source.indexOf(needle);
    expect(i).toBeGreaterThan(-1);
    return i;
  };

  it("runs the guard before its first write, and exits non-zero on a refusal", () => {
    const guard = at("await guardModules(conn");
    expect(guard).toBeLessThan(at("INSERT IGNORE INTO countries"));
    expect(guard).toBeLessThan(at("await ensureOrganisation("));
    expect(guard).toBeLessThan(at("await applyPlan("));
    expect(source.slice(guard, at("INSERT IGNORE INTO countries"))).toMatch(/console\.error\(refusal\);\s*process\.exit\(1\);/);
  });

  it("makes no query, write or transaction call of any kind between the start of main and the guard", () => {
    const guard = at("await guardModules(conn");
    const defineQ = "const q = (sql, params = []) => conn.execute(sql, params);"; // defining the helper is not calling it
    expect(source).toContain(defineQ);
    const before = source.slice(at("async function main()"), guard).replace(defineQ, "");
    expect(before).not.toMatch(/\bq\(|\.execute\(|\.query\(|beginTransaction|ensureOrganisation\(|applyPlan\(/);
    // nor may the connection be handed to any helper (a write can hide in one): no call passes it as an argument before the guard's own call
    expect(before).not.toMatch(/\(\s*conn\b|\bconn\s*,/);
    // the connection is opened in that stretch, so the check is looking at the right code
    expect(before).toContain("createConnection");
  });

  it("writes the marker through applyPlan's hook, and nowhere after the commit", () => {
    const apply = at("await applyPlan(");
    expect(source.slice(apply, apply + 160)).toContain("beforeCommit: markerHook(");
    expect(source.slice(apply)).not.toMatch(/recordImport\(/);
  });
});

describe("the marker table stays out of everything that leaves central", () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const src = path.join(__dirname, "..");

  it("is named only by its model, the model list and its migration, outside specs", () => {
    const files = walk(src)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".spec.ts") && fs.readFileSync(f, "utf8").includes("contentimports"))
      .map((f) => path.relative(src, f))
      .sort();
    expect(files).toEqual(["db/migrations/20261130100000-create-contentimports.ts", "models/data-models/contentimports.ts", "models/data-models/init-models.ts"]);
  });
});
