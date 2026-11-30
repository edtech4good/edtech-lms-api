/**
 * The content importer's guard (scripts/lib/dcrs-content-guard.js): before it writes anything, `seed:dcrs -- --content` refuses a
 * module that has been edited in the admin since its last import, and says which. These specs run the guard and the marker on an
 * in-memory stand-in for the connection that evaluates the queries' WHERE clauses (one condition per column, ANDed), so a query
 * that leaves out a row (a deleted lesson, a link to a switched-off question) is seen leaving it out. Fixture names are invented.
 */
import * as fs from "fs";
import * as path from "path";

/* eslint-disable @typescript-eslint/no-var-requires */
const { latestEditTime, guardModules, recordImport } = require("../../scripts/lib/dcrs-content-guard");
/* eslint-enable @typescript-eslint/no-var-requires */

type Row = Record<string, unknown>;
type Store = Record<string, Row[]>;

const COLUMNS: Record<string, string[]> = {
  levels: ["levelid", "levelname", "created_at", "updated_at", "deleted_at"],
  lessons: ["lessonid", "levelid", "lessonname", "lessonorder", "isdeleted", "created_at", "updated_at", "deleted_at"],
  lessonlearnings: ["lessonlearningid", "lessonid", "lessonlearningname", "created_at", "updated_at", "deleted_at"],
  lessonplans: ["lessonplanid", "lessonid", "lessonplanname", "created_at", "updated_at", "deleted_at"],
  lessonpractices: ["lessonpracticeid", "lessonid", "lessonpracticename", "created_at", "updated_at", "deleted_at"],
  lessonquizzes: ["lessonquizid", "lessonid", "lessonquizname", "created_at", "updated_at", "deleted_at"],
  lessonpracticequestions: ["lessonpracticeid", "questionid", "lessonpracticequestionstatus"],
  lessonquizquestions: ["lessonquizid", "questionid", "lessonquizquestionstatus"],
  levelquizquestions: ["levelid", "questionid", "levelquizquestionstatus"],
  questions: ["questionid", "questiontext", "isdeleted", "created_at", "updated_at", "deleted_at"],
  contenttranslations: ["tablename", "rowid", "text", "lastupdated"],
  contentimports: ["levelid", "importedat", "markeredit", "created_at", "updated_at"],
};

const names = (list: string): string[] => list.split(",").map((c) => c.trim().replace(/`/g, ""));

/** A connection that answers exactly the statements the guard sends, against `store`; any other statement, table or column throws. */
const fakeConn = (store: Store) => {
  const log: string[] = [];
  const need = (table: string, cols: string[]) => {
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
  return {
    log,
    async execute(sql: string, params: unknown[] = []): Promise<[Row[], unknown]> {
      log.push(sql);
      const select = /^SELECT (.+?) FROM `(\w+)` WHERE (.+)$/.exec(sql);
      if (select) {
        const cols = names(select[1]);
        need(select[2], cols);
        const conds = select[3].split(" AND ").map((c) => /`(\w+)`/.exec(c)![1]);
        need(select[2], conds);
        return [(store[select[2]] ?? []).filter((r) => matches(r, select[3], params)).map((r) => Object.fromEntries(cols.map((c) => [c, r[c]]))), undefined];
      }
      const insert = /^INSERT INTO `contentimports` \(([^)]*)\) VALUES \(([?, ]+)\)$/.exec(sql);
      if (insert) {
        const cols = names(insert[1]);
        need("contentimports", cols);
        (store.contentimports ??= []).push(Object.fromEntries(cols.map((c, i) => [c, params[i]])));
        return [[], undefined];
      }
      const update = /^UPDATE `contentimports` SET (.+) WHERE `levelid` = \?$/.exec(sql);
      if (update) {
        const cols = update[1].split(",").map((c) => c.split("=")[0].trim());
        need("contentimports", cols);
        const row = store.contentimports.find((r) => r.levelid === params[cols.length])!;
        cols.forEach((c, i) => (row[c] = params[i]));
        return [[], undefined];
      }
      throw new Error(`fake: cannot read statement ${sql}`);
    },
  };
};

// ---- the fixture: a module of two lessons, each with one of every item, linked questions, and some Khmer translations ----

const sec = (n: number) => new Date(Date.UTC(2026, 10, 1, 0, 0, 0) + n * 1000);
const audit = (t: Date) => ({ created_at: t, updated_at: t, deleted_at: null });
const LEVEL = "level-a";
const LEVEL_NAME = "ម៉ូឌុលសាកល្បង ក";
const OTHER = "level-b";
const OTHER_NAME = "ម៉ូឌុលសាកល្បង ខ";

const moduleRows = (levelid: string, name: string, tag: string, t: Date): Store => ({
  levels: [{ levelid, levelname: name, ...audit(t) }],
  lessons: [1, 2].map((n) => ({ lessonid: `${tag}-lesson${n}`, levelid, lessonname: `lesson ${n}`, lessonorder: n, isdeleted: 0, ...audit(t) })),
  lessonlearnings: [1, 2].map((n) => ({ lessonlearningid: `${tag}-learning${n}`, lessonid: `${tag}-lesson${n}`, lessonlearningname: `learning ${n}`, ...audit(t) })),
  lessonplans: [1, 2].map((n) => ({ lessonplanid: `${tag}-plan${n}`, lessonid: `${tag}-lesson${n}`, lessonplanname: `plan ${n}`, ...audit(t) })),
  lessonpractices: [1, 2].map((n) => ({ lessonpracticeid: `${tag}-practice${n}`, lessonid: `${tag}-lesson${n}`, lessonpracticename: `practice ${n}`, ...audit(t) })),
  lessonquizzes: [1, 2].map((n) => ({ lessonquizid: `${tag}-quiz${n}`, lessonid: `${tag}-lesson${n}`, lessonquizname: `quiz ${n}`, ...audit(t) })),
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
const runImport = async (store: Store, modules: string[], write: (at: Date) => void, at: Date) => {
  const conn = fakeConn(store);
  const notices: string[] = [];
  const refusal: string | null = await guardModules(conn, modules.map((levelid) => ({ levelid })), (m: string) => notices.push(m));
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

describe("the importer's guard: a module edited in the admin since its last import is refused", () => {
  it("lets a first import of a new module go ahead, says it is new, and writes the marker from the read-back edit time", async () => {
    const store = merge({ contentimports: [] });
    const writes = (at: Date) => {
      Object.assign(store, merge(store, moduleRows(LEVEL, LEVEL_NAME, "level-a", at)));
    };
    const run = await runImport(store, [LEVEL], writes, sec(100));
    expect(run.refusal).toBeNull();
    expect(run.notices).toEqual(["notice: the module is new; the import records a marker for it afterwards."]);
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
  ];

  it.each(editedInTheAdmin)("refuses with nothing written after %s", async (_what, edit) => {
    const store = merge(moduleRows(LEVEL, LEVEL_NAME, "level-a", sec(10)));
    expect((await runImport(store, [LEVEL], importerWrites(store), sec(100))).refusal).toBeNull();
    edit(store, sec(500));
    const before = snapshot(store);
    const run = await runImport(store, [LEVEL], importerWrites(store), sec(900));
    expect(run.refusal).toBe(
      [
        `The module "${store.levels[0].levelname}" was edited in the admin at ${sec(500).toISOString()}, after its last import at ${sec(100).toISOString()}.`,
        "Nothing was imported. Importing again could replace or hide those edits, and this import has no option to override that. Review the module in the admin first.",
      ].join("\n"),
    );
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

  it("records the marker after the content has committed and the owners are filled, the last write of the run", () => {
    const record = at("await recordImport(conn");
    expect(record).toBeGreaterThan(at("await applyPlan("));
    expect(record).toBeGreaterThan(at("await fillAndVerifyOwners("));
    expect(source.slice(record)).not.toMatch(/INSERT|UPDATE /);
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
