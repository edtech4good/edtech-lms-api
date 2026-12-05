import { OrgContext } from "src/decorators/org.decorator";
import { organisations } from "src/models/data-models/organisations";
import { questions } from "src/models/data-models/questions";
import { documents } from "src/models/data-models/documents";
import { contenttranslations } from "src/models/data-models/contenttranslations";
import { lessonplans } from "src/models/data-models/lessonplan";
import { lessonlearningdocuments } from "src/models/data-models/lessonlearningdocuments";
import { curriculumbaseline } from "src/models/data-models/curriculumbaseline";
import { Permission } from "src/models/enums/permissions.enum";
import { deleteTranslations } from "./content-translations";
import { BaselineQuestionBusiness } from "./baslinequestion.business";
import { CurriculumBaseLineBusiness } from "./curriculumbaseline.business";
import { LessonBusiness } from "./lesson.business";
import { lessonpracticequestions } from "src/models/data-models/lessonpracticequestions";
import { lessonquizquestions } from "src/models/data-models/lessonquizquestions";
import { levelquizquestions } from "src/models/data-models/levelquizquestions";
import { ContentFake } from "src/test-support/content-fake";
import { buildCurriculumTree } from "./curriculum-tree";
import { GradeBusiness } from "./grade.business";
import { LessonLearningBusiness } from "./lessonlearning.business";
import { LessonPracticeBusiness } from "./lessonpractice.business";
import { LessonPracticeQuestionBusiness } from "./lessonpracticequestion.business";
import { LessonQuizQuestionBusiness } from "./lessonquizquestion.business";
import { LevelQuizQuestionBusiness } from "./levelquizquestion.business";

/**
 * What the tree adds for the curricula workspace: the counts of a lesson's contents, the level quiz, the grades in their
 * order, the labels of the curriculum's organisation, and the state of every node (`published`, `changed`, `never`) from
 * edit times against the time of the current publication, rolled up. No database: the content tables are in memory.
 */
const db = new ContentFake();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
// a fresh context for each test: the ids in scope are read once per context, and these tests add rows
let org: OrgContext = { organisationid: X, isplatform: false, permissions: [] };

const C1 = id(1), C2 = id(2), C3 = id(3);
const G1 = id(11), G2 = id(12), G3 = id(13);
const V1 = id(21), V2 = id(22), V3 = id(23);
const L1 = id(31), L2 = id(32), L3 = id(33), L4 = id(34);
const LN1 = id(41), PL1 = id(42), PR1 = id(43), QZ1 = id(44);
const Q1 = id(51), Q2 = id(52), Q3 = id(53), D1 = id(61), BL1 = id(82), BQ1 = id(83);
const Y = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const BEFORE = new Date("2026-10-01T08:00:00.000Z");
const PUBLISHED = new Date("2026-11-01T10:00:00.250Z");
const AFTER = new Date("2026-11-02T08:00:00.000Z");
const stamp = (at: Date = BEFORE) => ({ created_at: at, updated_at: at });

const seed = () => {
  db.add("organisations", { organisationid: X, brandingconfig: { labelPreset: "company", logourl: "https://example.org/a.png" } });
  db.add("curriculums", { curriculumid: C1, curriculumname: "ភាសាខ្មែរ", organisationid: X, curriculumstatus: true, ...stamp() });
  db.add("curriculums", { curriculumid: C2, curriculumname: "Never published", organisationid: X, curriculumstatus: true, ...stamp() });
  db.add("curriculums", { curriculumid: C3, curriculumname: "Retired", organisationid: X, curriculumstatus: true, ...stamp() });
  // grades listed by name here but ordered by gradeorder: G2 (order 1), G1 (order 2), G3 (order 3, switched off)
  db.add("grades", { gradeid: G1, curriculumid: C1, gradename: "ថ្នាក់ ខ", gradeorder: 2, gradestatus: true, points: 90, passing_points: 70, ...stamp() });
  db.add("grades", { gradeid: G2, curriculumid: C1, gradename: "ថ្នាក់ ក", gradeorder: 1, gradestatus: true, points: 10, ...stamp() });
  db.add("grades", { gradeid: G3, curriculumid: C1, gradename: "Off grade", gradeorder: 3, gradestatus: false, ...stamp() });
  db.add("levels", { levelid: V1, gradeid: G1, levelname: "មេរៀន ១", levelorder: 1, levelstatus: true, points: 50, quiz_points: 20, passing_points: 40, ...stamp() });
  db.add("levels", { levelid: V2, gradeid: G1, levelname: "Level two", levelorder: 2, levelstatus: false, ...stamp() });
  db.add("levels", { levelid: V3, gradeid: G2, levelname: "Other grade level", levelorder: 1, levelstatus: true, ...stamp() });
  db.add("lessons", { lessonid: L1, levelid: V1, lessonname: "មេរៀន ក", lessonorder: 1, lessonstatus: true, total_points: 30, passing_points: 24, ...stamp() });
  db.add("lessons", { lessonid: L2, levelid: V1, lessonname: "Lesson two", lessonorder: 2, lessonstatus: false, ...stamp() });
  db.add("lessons", { lessonid: L3, levelid: V3, lessonname: "Lesson in the other grade", lessonorder: 1, lessonstatus: true, ...stamp() });
  db.add("lessons", { lessonid: L4, levelid: V1, lessonname: "Gone lesson", lessonorder: 3, lessonstatus: true, isdeleted: true, ...stamp() });
  // L1 holds a learning item (with a document), a plan, a practice with two question links (one switched off), a quiz with one link
  db.add("documents", { documentid: D1, organisationid: X, documenttitle: "Doc", lastupdated: BEFORE, ...stamp() });
  db.add("lessonlearnings", { lessonlearningid: LN1, lessonid: L1, lessonlearningname: "វីដេអូ", lessonlearningorder: 1, lessonlearningstatus: true, documentid: D1, ...stamp() });
  db.add("lessonplans", { lessonplanid: PL1, lessonid: L1, lessonplanorder: 1, lessonplanstatus: true, ...stamp() });
  db.add("lessonpractices", { lessonpracticeid: PR1, lessonid: L1, lessonpracticename: "Practice", lessonpracticeorder: 1, lessonpracticestatus: true, ...stamp() });
  db.add("lessonquizzes", { lessonquizid: QZ1, lessonid: L1, lessonquizname: "Quiz", lessonquizorder: 1, lessonquizstatus: true, ...stamp() });
  for (const q of [Q1, Q2, Q3]) db.add("questions", { questionid: q, organisationid: X, questionidentifier: `q-${q.slice(-2)}`, lastupdated: BEFORE, ...stamp() });
  db.add("lessonpracticequestions", { lessonpracticequestionid: id(71), lessonpracticeid: PR1, questionid: Q1, lessonpracticequestionstatus: true, lessonpracticequestionorder: 1 });
  db.add("lessonpracticequestions", { lessonpracticequestionid: id(72), lessonpracticeid: PR1, questionid: Q2, lessonpracticequestionstatus: false, lessonpracticequestionorder: 2 });
  db.add("lessonquizquestions", { lessonquizquestionid: id(73), lessonquizid: QZ1, questionid: Q2, lessonquizquestionstatus: true, lessonquizquestionorder: 1 });
  // V1's own quiz: two question links, one switched off
  db.add("levelquizquestions", { levelquizquestionid: id(74), levelid: V1, questionid: Q3, levelquizquestionstatus: true, levelquizquestionorder: 1 });
  db.add("levelquizquestions", { levelquizquestionid: id(75), levelid: V1, questionid: Q1, levelquizquestionstatus: false, levelquizquestionorder: 2 });
  // a baseline of C1 with one question (they are in the publication)
  db.add("curriculumbaseline", { curriculumbaselineid: BL1, curriculumid: C1, baselineid: id(81), baselinename: "ការវាស់វែង", isdeleted: false, ...stamp() });
  db.add("baselinequestion", { baselinequestionid: BQ1, curriculumbaselineid: BL1, questionid: Q1, baselinequestionstatus: true, baselinequestionorder: 1, isdeleted: false, ...stamp() });
  db.publish(C1, X, "published", PUBLISHED);
  db.publish(C3, X, "published", new Date("2026-10-15T00:00:00Z"));
  db.publish(C3, X, "withdrawn", new Date("2026-10-16T00:00:00Z"));
};

beforeEach(() => {
  org = { organisationid: X, isplatform: false, permissions: [] };
  jest.restoreAllMocks();
  db.install();
  seed();
});

const row = (table: Parameters<ContentFake["add"]>[0], key: string, value: string) => db.tables[table].find((r) => r[key] === value)!;
const edit = (table: Parameters<ContentFake["add"]>[0], key: string, value: string, at: Date = AFTER) => {
  row(table, key, value).updated_at = at;
};

/** state of every node of C1, by a short name. */
const statesOf = async () => {
  const tree = (await buildCurriculumTree(org, C1))[0];
  const out: Record<string, string> = { C1: tree.state };
  for (const g of tree.grades) {
    out[g.gradeid === G1 ? "G1" : g.gradeid === G2 ? "G2" : "G3"] = g.state;
    for (const v of g.levels) {
      out[v.levelid === V1 ? "V1" : v.levelid === V2 ? "V2" : "V3"] = v.state;
      for (const l of v.lessons) out[l.lessonid === L1 ? "L1" : l.lessonid === L2 ? "L2" : l.lessonid === L3 ? "L3" : "L4"] = l.state;
    }
  }
  return out;
};
const ALL_PUBLISHED = { C1: "published", G1: "published", G2: "published", G3: "published", V1: "published", V2: "published", V3: "published", L1: "published", L2: "published", L3: "published", L4: "published" };

describe("the tree's new fields", () => {
  it("orders grades by their order column, not by name, and keeps a switched-off grade, level and lesson with its status", async () => {
    const tree = (await buildCurriculumTree(org, C1))[0];
    expect(tree.grades.map((g: any) => [g.gradeid, g.gradestatus])).toEqual([[G2, true], [G1, true], [G3, false]]);
    const g1 = tree.grades[1];
    expect(g1.levels.map((v: any) => [v.levelid, v.levelstatus])).toEqual([[V1, true], [V2, false]]);
    expect(g1.levels[0].lessons.map((l: any) => [l.lessonid, l.lessonstatus, l.isdeleted])).toEqual([[L1, true, false], [L2, false, false], [L4, true, true]]);
  });

  it("carries the points columns of every tier and the level quiz counts", async () => {
    const tree = (await buildCurriculumTree(org, C1))[0];
    const g1 = tree.grades[1];
    expect([g1.points, g1.passing_points]).toEqual([90, 70]);
    const v1 = g1.levels[0];
    expect([v1.points, v1.quiz_points, v1.passing_points]).toEqual([50, 20, 40]);
    expect(v1.levelquiz).toEqual({ questioncount: 2, activequestioncount: 1 });
    expect(g1.levels[1].levelquiz).toEqual({ questioncount: 0, activequestioncount: 0 });
    expect([v1.lessons[0].total_points, v1.lessons[0].passing_points]).toEqual([30, 24]);
  });

  it("counts a lesson's learning items, practices, quizzes, plans and both kinds of question links, on and off", async () => {
    const lesson = (await buildCurriculumTree(org, C1))[0].grades[1].levels[0].lessons[0];
    expect(lesson.childcount).toEqual({ learnings: 1, practices: 1, quizzes: 1, plans: 1, practicequestions: 2, quizquestions: 1 });
  });

  it("gives each curriculum the resolved labels of its organisation, the hidden-tier switch with them", async () => {
    const tree = await buildCurriculumTree(org);
    for (const c of tree) {
      expect(c.labels.labelsresolved.curriculum.en).toEqual({ one: "Programme", other: "Programmes" });
      expect(c.labels.labelsresolved.level.en).toEqual({ one: "Module", other: "Modules" });
      expect(c.labels.hideSingleItemTiers).toBe(false);
    }
    row("organisations", "organisationid", X).brandingconfig = { labelPreset: "company", hideSingleItemTiers: true, labels: { grade: { en: { one: "Track", other: "Tracks" }, km: "ផ្លូវ" } } };
    const next = (await buildCurriculumTree(org, C1))[0];
    expect(next.labels.hideSingleItemTiers).toBe(true);
    expect(next.labels.labelsresolved.grade).toEqual({ en: { one: "Track", other: "Tracks" }, km: "ផ្លូវ" });
  });

  it("reads the new fields in a fixed number of queries however many curricula there are", async () => {
    const calls = () => [questions, documents, contenttranslations, lessonplans, lessonpracticequestions, lessonquizquestions, levelquizquestions, organisations, curriculumbaseline].map((m) => (m.findAll as unknown as jest.Mock).mock.calls.length);
    jest.clearAllMocks();
    await buildCurriculumTree(org);
    const small = calls();
    for (let n = 0; n < 15; n += 1) {
      const c = id(1000 + n);
      db.add("curriculums", { curriculumid: c, curriculumname: `More ${n}`, organisationid: X, curriculumstatus: true, ...stamp() });
      db.add("grades", { gradeid: id(2000 + n), curriculumid: c, gradename: `G ${n}`, gradeorder: 1, gradestatus: true, ...stamp() });
      db.add("levels", { levelid: id(3000 + n), gradeid: id(2000 + n), levelname: `V ${n}`, levelorder: 1, levelstatus: true, ...stamp() });
      db.add("lessons", { lessonid: id(4000 + n), levelid: id(3000 + n), lessonname: `L ${n}`, lessonorder: 1, lessonstatus: true, ...stamp() });
      db.publish(c, X, "published", PUBLISHED);
    }
    jest.clearAllMocks();
    // a fresh context: the ids in scope are read once per context, and that read counts too
    org = { organisationid: X, isplatform: false, permissions: [] };
    await buildCurriculumTree(org);
    expect(calls()).toEqual(small);
    // one read of each table, and the baselines' ids read once more for the scope of the baseline questions
    expect(small).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2]);
  });

  it("reads no state tables when no shown curriculum is published", async () => {
    db.tables.curriculumpublications = [];
    jest.clearAllMocks();
    const tree = await buildCurriculumTree(org);
    expect(tree.every((c: any) => c.state === "never")).toBe(true);
    expect((questions.findAll as unknown as jest.Mock).mock.calls).toHaveLength(0);
    expect((contenttranslations.findAll as unknown as jest.Mock).mock.calls).toHaveLength(0);
  });
});

describe("the state of each node", () => {
  it("is never for every node of a curriculum never published, and of one that was retired", async () => {
    for (const c of [C2, C3]) {
      const tree = (await buildCurriculumTree(org, c))[0];
      expect(tree.state).toBe("never");
    }
    const retired = (await buildCurriculumTree(org, C3))[0];
    expect(retired.publicationstatus).toBe("withdrawn");
    db.add("grades", { gradeid: id(90), curriculumid: C3, gradename: "g", gradeorder: 1, gradestatus: true, ...stamp() });
    expect((await buildCurriculumTree(org, C3))[0].grades.map((g: any) => g.state)).toEqual(["never"]);
  });

  it("is published for every node when nothing was written since the publication", async () => {
    expect(await statesOf()).toEqual(ALL_PUBLISHED);
  });

  it("marks a lesson edited after the publication, and every ancestor, and leaves an untouched sibling and other grade published", async () => {
    edit("lessons", "lessonid", L1);
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, L1: "changed", V1: "changed", G1: "changed", C1: "changed" });
  });

  it("marks a node created after the publication never, and its ancestors changed", async () => {
    db.add("lessons", { lessonid: id(35), levelid: V3, lessonname: "New", lessonorder: 2, lessonstatus: true, ...stamp(AFTER) });
    const tree = (await buildCurriculumTree(org, C1))[0];
    const v3 = tree.grades[0].levels[0];
    expect(v3.lessons.map((l: any) => l.state)).toEqual(["published", "never"]);
    expect([v3.state, tree.grades[0].state, tree.state, tree.grades[1].state]).toEqual(["changed", "changed", "changed", "published"]);
    db.add("grades", { gradeid: id(14), curriculumid: C1, gradename: "New grade", gradeorder: 4, gradestatus: true, ...stamp(AFTER) });
    const again = (await buildCurriculumTree(org, C1))[0];
    expect(again.grades[3].state).toBe("never");
  });

  it("rolls an edit deep in a lesson (a practice, a quiz, a plan, a learning item) up to the curriculum", async () => {
    for (const [table, key, value] of [["lessonpractices", "lessonpracticeid", PR1], ["lessonquizzes", "lessonquizid", QZ1], ["lessonplans", "lessonplanid", PL1], ["lessonlearnings", "lessonlearningid", LN1]] as const) {
      db.install();
      seed();
      edit(table, key, value);
      expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, L1: "changed", V1: "changed", G1: "changed", C1: "changed" });
    }
  });

  it("counts an edit to a switched-off lesson, and a lesson deleted after the publication", async () => {
    edit("lessons", "lessonid", L2);
    expect((await statesOf()).V1).toBe("changed");
    db.install();
    seed();
    row("lessons", "lessonid", L3).isdeleted = true;
    row("lessons", "lessonid", L3).deleted_at = AFTER;
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, L3: "changed", V3: "changed", G2: "changed", C1: "changed" });
  });

  it("marks the lessons that use a bank question edited after the publication, not the ones that do not", async () => {
    edit("questions", "questionid", Q1);
    // Q1 is a practice question of L1 and in V1's level quiz
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, L1: "changed", V1: "changed", G1: "changed", C1: "changed" });
    db.install();
    seed();
    // Q3 is only in V1's own quiz: the level changes, its lessons do not
    row("questions", "questionid", Q3).lastupdated = AFTER;
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, V1: "changed", G1: "changed", C1: "changed" });
  });

  it("marks the lesson whose bank document was edited after the publication", async () => {
    edit("documents", "documentid", D1);
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, L1: "changed", V1: "changed", G1: "changed", C1: "changed" });
  });

  it("counts a translation edited after the publication, of the node itself or of something below it", async () => {
    const t = (tablename: string, rowid: string, at: Date) =>
      db.add("contenttranslations", { translationid: id(900 + db.tables.contenttranslations.length), organisationid: X, tablename, rowid, field: "x", subkey: "", language: "km", text: "ខ្មែរ", sourcehash: "h", lastupdated: at });
    t("lessonlearnings", LN1, AFTER);
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, L1: "changed", V1: "changed", G1: "changed", C1: "changed" });
    db.install();
    seed();
    t("grades", G2, AFTER);
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, G2: "changed", C1: "changed" });
    db.install();
    seed();
    t("questions", Q2, AFTER);
    expect((await statesOf()).L1).toBe("changed");
    db.install();
    seed();
    // a translation written before the publication changes nothing
    t("lessonlearnings", LN1, BEFORE);
    expect(await statesOf()).toEqual(ALL_PUBLISHED);
  });

  it("reads a write in the same second as the publication as changed, and one a second before as published", async () => {
    edit("lessons", "lessonid", L3, new Date("2026-11-01T10:00:00.000Z"));
    expect((await statesOf()).L3).toBe("changed");
    edit("lessons", "lessonid", L3, new Date("2026-11-01T09:59:59.000Z"));
    expect((await statesOf()).L3).toBe("published");
  });

  it("does not let another curriculum's publication time stand in for this one's", async () => {
    // C1 published at PUBLISHED; a lesson of C1 written between the earlier retired publication of C3 and C1's: still published
    edit("lessons", "lessonid", L3, new Date("2026-10-20T00:00:00Z"));
    expect((await statesOf()).L3).toBe("published");
  });
});

describe("writes that carry no edit time of their own stamp the row that owns them", () => {
  /** After a publication, run the write and read the tree: the owner (and so its ancestors) reads changed. */
  const afterWrite = async (write: () => Promise<unknown>) => {
    jest.useFakeTimers({ now: AFTER, doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask"] });
    try {
      await write();
    } finally {
      jest.useRealTimers();
    }
    return statesOf();
  };
  const L1_CHANGED = { ...ALL_PUBLISHED, L1: "changed", V1: "changed", G1: "changed", C1: "changed" };

  it("a practice question link added, switched, reordered and removed marks its lesson", async () => {
    expect(await afterWrite(() => new LessonPracticeQuestionBusiness().createLessonPracticeQuestion({ lessonpracticeid: PR1, questionid: Q3, lessonpracticequestionorder: 3 } as never))).toEqual(L1_CHANGED);
    for (const write of [
      (b: LessonPracticeQuestionBusiness) => b.deactivateLessonPracticeQuestion(id(71)),
      (b: LessonPracticeQuestionBusiness) => b.activateLessonPracticeQuestion(id(72)),
      (b: LessonPracticeQuestionBusiness) => b.updateorderLessonPracticeQuestion(id(71), 5),
      (b: LessonPracticeQuestionBusiness) => b.deleteLessonPracticeQuestion(id(71)),
    ]) {
      db.install();
      seed();
      expect(await afterWrite(() => write(new LessonPracticeQuestionBusiness()))).toEqual(L1_CHANGED);
    }
  });

  it("a quiz question link removed marks its lesson", async () => {
    expect(await afterWrite(() => new LessonQuizQuestionBusiness().deleteLessonQuizQuestion(id(73)))).toEqual(L1_CHANGED);
  });

  it("a level quiz question link removed marks its level and not its lessons", async () => {
    expect(await afterWrite(() => new LevelQuizQuestionBusiness().deleteLevelQuizQuestion(id(74)))).toEqual({ ...ALL_PUBLISHED, V1: "changed", G1: "changed", C1: "changed" });
  });

  it("a learning item or a practice deleted for good marks its lesson", async () => {
    expect(await afterWrite(() => new LessonLearningBusiness().deleteLessonLearning(LN1))).toEqual(L1_CHANGED);
    db.install();
    seed();
    // a practice that still has questions is not deleted: its questions are removed first
    db.tables.lessonpracticequestions = [];
    expect(await afterWrite(() => new LessonPracticeBusiness().deleteLessonPractice(PR1))).toEqual(L1_CHANGED);
  });

  it("switching a grade on or off marks it and the curriculum", async () => {
    expect(await afterWrite(() => new GradeBusiness().deavtivateGrade(G2))).toEqual({ ...ALL_PUBLISHED, G2: "changed", C1: "changed" });
  });
});

/** A second curriculum, published at its own time (C4: grade G4, level V4, lesson L5, with a learning item whose document is linked). */
const C4 = id(4), G4 = id(15), V4 = id(24), L5 = id(36);
const PUBLISHED_LATER = new Date("2026-11-05T10:00:00.000Z");
const MIDDLE = new Date("2026-11-03T08:00:00.000Z");
const addC4 = () => {
  db.add("curriculums", { curriculumid: C4, curriculumname: "វិទ្យាសាស្ត្រ", organisationid: X, curriculumstatus: true, ...stamp() });
  db.add("grades", { gradeid: G4, curriculumid: C4, gradename: "Grade four", gradeorder: 1, gradestatus: true, ...stamp() });
  db.add("levels", { levelid: V4, gradeid: G4, levelname: "Level four", levelorder: 1, levelstatus: true, ...stamp() });
  db.add("lessons", { lessonid: L5, levelid: V4, lessonname: "Lesson five", lessonorder: 1, lessonstatus: true, ...stamp() });
  db.publish(C4, X, "published", PUBLISHED_LATER);
};
const stateOfCurriculum = async (c: string) => (await buildCurriculumTree(org)).find((x: any) => x.curriculumid === c).state;

describe("two published curricula each compare against their own publication", () => {
  beforeEach(addC4);

  it("reads an edit made between the two publications as changed for the earlier one and published for the later one", async () => {
    edit("lessons", "lessonid", L1, MIDDLE);
    edit("lessons", "lessonid", L5, MIDDLE);
    expect(await stateOfCurriculum(C1)).toBe("changed");
    expect(await stateOfCurriculum(C4)).toBe("published");
    const c4 = (await buildCurriculumTree(org, C4))[0];
    expect([c4.state, c4.grades[0].state, c4.grades[0].levels[0].state, c4.grades[0].levels[0].lessons[0].state]).toEqual(["published", "published", "published", "published"]);
    // an edit after the later publication reads changed there too
    edit("lessons", "lessonid", L5, new Date("2026-11-06T00:00:00Z"));
    expect(await stateOfCurriculum(C4)).toBe("changed");
  });
});

describe("what the state reads is limited to what is shown", () => {
  it("does not let another organisation's translation, with the same row id, change a node", async () => {
    db.add("contenttranslations", { translationid: id(950), organisationid: Y, tablename: "lessons", rowid: L1, field: "lessonname", subkey: "", language: "km", text: "ខ្មែរ", sourcehash: "h", lastupdated: AFTER });
    expect(await statesOf()).toEqual(ALL_PUBLISHED);
    expect((contenttranslations.findAll as unknown as jest.Mock).mock.calls).toHaveLength(1);
    // the same row written by the shown curriculum's own organisation is read
    db.add("contenttranslations", { translationid: id(951), organisationid: X, tablename: "lessons", rowid: L1, field: "lessonname", subkey: "", language: "km", text: "ខ្មែរ", sourcehash: "h", lastupdated: AFTER });
    expect((await statesOf()).L1).toBe("changed");
  });

  it("reads the document links of the learning items shown only, in one query", async () => {
    addC4();
    const LN9 = id(49);
    db.add("lessonlearnings", { lessonlearningid: LN9, lessonid: L5, lessonlearningname: "Other curriculum's item", lessonlearningorder: 1, lessonlearningstatus: true, ...stamp() });
    db.add("lessonlearningdocuments", { lessonlearningdocumentid: id(960), lessonlearningid: LN1, documentid: D1 });
    db.add("lessonlearningdocuments", { lessonlearningdocumentid: id(961), lessonlearningid: LN9, documentid: D1 });
    jest.clearAllMocks();
    await buildCurriculumTree(org, C1);
    const findAll = lessonlearningdocuments.findAll as unknown as jest.Mock;
    expect(findAll.mock.calls).toHaveLength(1);
    const read = (await findAll.mock.results[0].value) as Array<{ lessonlearningid: string }>;
    expect(read.map((r) => r.lessonlearningid)).toEqual([LN1]);
  });
});

describe("a move leaves a change behind in the place it left", () => {
  beforeEach(addC4);
  // after the later curriculum's publication
  const atAfter = async (write: () => Promise<unknown>) => {
    jest.useFakeTimers({ now: new Date("2026-11-06T08:00:00.000Z"), doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask"] });
    try {
      await write();
    } finally {
      jest.useRealTimers();
    }
  };
  const user = { lmsuserid: id(7) } as never;

  it("a lesson moved to a level of another curriculum marks the level it left and, through it, the source curriculum", async () => {
    expect(await stateOfCurriculum(C4)).toBe("published");
    await atAfter(() => new LessonBusiness().updateLesson({ ...row("lessons", "lessonid", L5), lessonid: L5, levelid: V1 } as never, user));
    const c4 = (await buildCurriculumTree(org, C4))[0];
    expect([c4.state, c4.grades[0].state, c4.grades[0].levels[0].state]).toEqual(["changed", "changed", "changed"]);
    expect(row("levels", "levelid", V4).updated_by).toBe(id(7));
  });

  it("a grade moved to another curriculum marks the curriculum it left", async () => {
    expect(await stateOfCurriculum(C4)).toBe("published");
    await atAfter(() => new GradeBusiness().updateGrade({ ...row("grades", "gradeid", G4), gradeid: G4, curriculumid: C1 } as never, user));
    expect(await stateOfCurriculum(C4)).toBe("changed");
    expect(row("curriculums", "curriculumid", C4).updated_by).toBe(id(7));
  });
});

describe("a translation deleted for good marks the row that owned it", () => {
  const may: OrgContext = { organisationid: X, isplatform: false, permissions: [Permission.UPDATE_LESSON] };
  const atAfter = async (write: () => Promise<unknown>) => {
    jest.useFakeTimers({ now: AFTER, doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask"] });
    try {
      return await write();
    } finally {
      jest.useRealTimers();
    }
  };
  beforeEach(() => {
    db.add("contenttranslations", { translationid: id(970), organisationid: X, tablename: "lessons", rowid: L1, field: "lessonname", subkey: "", language: "km", text: "ខ្មែរ", sourcehash: "h", lastupdated: BEFORE });
  });

  it("the lesson and its ancestors read changed", async () => {
    expect(await statesOf()).toEqual(ALL_PUBLISHED);
    const result = (await atAfter(() => deleteTranslations(may, "lessons", L1, "km"))) as { deleted: number };
    expect(result.deleted).toBe(1);
    expect(await statesOf()).toEqual({ ...ALL_PUBLISHED, L1: "changed", V1: "changed", G1: "changed", C1: "changed" });
  });

  it("deleting a language that has none writes nothing", async () => {
    const result = (await atAfter(() => deleteTranslations(may, "lessons", L1, "fr"))) as { deleted: number };
    expect(result.deleted).toBe(0);
    expect(await statesOf()).toEqual(ALL_PUBLISHED);
  });
});

describe("a curriculum's baselines are part of its state", () => {
  const onlyCurriculumChanged = { ...ALL_PUBLISHED, C1: "changed" };

  it("are published when untouched", async () => {
    expect(await statesOf()).toEqual(ALL_PUBLISHED);
  });

  it("a baseline edited, a baseline question edited, a baseline question deleted and a baseline added each mark the curriculum and nothing below it", async () => {
    edit("curriculumbaseline", "curriculumbaselineid", BL1);
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
    db.install();
    seed();
    edit("baselinequestion", "baselinequestionid", BQ1);
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
    db.install();
    seed();
    row("baselinequestion", "baselinequestionid", BQ1).isdeleted = true;
    row("baselinequestion", "baselinequestionid", BQ1).deleted_at = AFTER;
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
    db.install();
    seed();
    db.add("curriculumbaseline", { curriculumbaselineid: id(84), curriculumid: C1, baselineid: id(85), baselinename: "New", isdeleted: false, ...stamp(AFTER) });
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
  });

  it("a baseline question switched off or reordered stamps itself, so the curriculum reads changed", async () => {
    jest.useFakeTimers({ now: AFTER, doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask"] });
    try {
      await new BaselineQuestionBusiness().deactivate(BQ1);
    } finally {
      jest.useRealTimers();
    }
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
    db.install();
    seed();
    jest.useFakeTimers({ now: AFTER, doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask"] });
    try {
      await new BaselineQuestionBusiness().updateorderBaselineQuizQuestion(BQ1, 4);
    } finally {
      jest.useRealTimers();
    }
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
  });

  it("a baseline switched on or off, or on by curriculum, or moved to another curriculum, reads changed on the curriculum it belongs to or left", async () => {
    const at = async (run: () => Promise<unknown>) => {
      jest.useFakeTimers({ now: AFTER, doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask"] });
      try {
        await run();
      } finally {
        jest.useRealTimers();
      }
    };
    await at(() => new CurriculumBaseLineBusiness().activate(BL1));
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
    db.install();
    seed();
    await at(() => new CurriculumBaseLineBusiness().deactivate(BL1));
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
    db.install();
    seed();
    await at(() => new CurriculumBaseLineBusiness().activateByCurriculumid(BL1, C1));
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
    // moved away: the curriculum it left reads changed (the baseline row itself is no longer one of its rows)
    db.install();
    seed();
    db.add("curriculums", { curriculumid: id(2), curriculumname: "Other", organisationid: X, curriculumstatus: true, isdeleted: false, ...stamp() });
    await at(() => new CurriculumBaseLineBusiness().updateCurriculumBaseLine({ curriculumbaselineid: BL1, curriculumid: id(2), baselineid: id(81), baselinename: "ការវាស់វែង" } as never, { lmsuserid: id(99) } as never));
    expect(await statesOf()).toEqual(onlyCurriculumChanged);
  });
});
