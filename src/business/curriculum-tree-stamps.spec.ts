import { OrgContext } from "src/decorators/org.decorator";
import { dbinstance } from "src/services/dbservice";
import { ContentFake } from "src/test-support/content-fake";
import { CurriculumBusiness } from "./curriculum.business";
import { CurriculumBaseLineBusiness } from "./curriculumbaseline.business";
import { GradeBusiness } from "./grade.business";
import { LessonBusiness } from "./lesson.business";
import { LessonLearningBusiness } from "./lessonlearning.business";
import { LessonPlanBusiness } from "./lessonplan.business";
import { LessonPracticeBusiness } from "./lessonpractice.business";
import { LessonPracticeQuestionBusiness } from "./lessonpracticequestion.business";
import { LessonQuizBusiness } from "./lessonquiz.business";
import { LessonQuizQuestionBusiness } from "./lessonquizquestion.business";
import { LevelBusiness } from "./level.business";
import { LevelQuizQuestionBusiness } from "./levelquizquestion.business";

/**
 * Every write that changes what a curriculum publishes without changing a row's own text stamps the row that owns it
 * (its `updated_at`), so the curriculum tree can tell what changed since the publication. One table: each row runs the
 * writer and checks that the owner's `updated_at` moved to the time of the write and that no other column of the owner
 * changed, except the ones the write itself sets. No database: the content tables are in memory.
 */
const db = new ContentFake();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const org: OrgContext = { organisationid: X, isplatform: false, permissions: [] };

const [C1, G1, G2, V1, V2, L1, L2] = [id(1), id(11), id(12), id(21), id(22), id(31), id(32)];
const [LN1, LN2, PL1, PL2, PR1, PR2, QZ1, QZ2] = [id(41), id(42), id(43), id(44), id(45), id(46), id(47), id(48)];
const [Q1, Q2, Q3] = [id(51), id(52), id(53)];
const [PQ1, PQ2, QQ1, QQ2, LQ1, LQ2] = [id(61), id(62), id(63), id(64), id(65), id(66)];
const [C2, BL1, BL2] = [id(2), id(81), id(82)];
const user = { lmsuserid: id(99) } as never;

const BEFORE = new Date("2026-10-01T08:00:00.000Z");
const AFTER = new Date("2026-11-02T08:00:00.000Z");
const stamp = () => ({ created_at: BEFORE, updated_at: BEFORE });

const seed = () => {
  db.add("organisations", { organisationid: X, brandingconfig: null });
  db.add("curriculums", { curriculumid: C1, curriculumname: "ភាសាខ្មែរ", organisationid: X, curriculumstatus: true, isdeleted: false, ...stamp() });
  db.add("curriculums", { curriculumid: C2, curriculumname: "Second", organisationid: X, curriculumstatus: true, isdeleted: false, ...stamp() });
  db.add("curriculumbaseline", { curriculumbaselineid: BL1, curriculumid: C1, baselineid: id(83), baselinename: "ការវាស់វែង", baselinestatus: false, isdeleted: false, ...stamp() });
  db.add("curriculumbaseline", { curriculumbaselineid: BL2, curriculumid: C1, baselineid: id(84), baselinename: "Second baseline", baselinestatus: true, isdeleted: false, ...stamp() });
  db.add("grades", { gradeid: G1, curriculumid: C1, gradename: "ថ្នាក់ ក", gradeorder: 1, gradestatus: false, isdeleted: false, ...stamp() });
  db.add("grades", { gradeid: G2, curriculumid: C1, gradename: "ថ្នាក់ ខ", gradeorder: 2, gradestatus: true, isdeleted: false, ...stamp() });
  db.add("levels", { levelid: V1, gradeid: G1, levelname: "មេរៀន ១", levelorder: 1, levelstatus: true, isdeleted: false, points: 0, quiz_points: 0, ...stamp() });
  db.add("levels", { levelid: V2, gradeid: G1, levelname: "Level two", levelorder: 2, levelstatus: true, isdeleted: false, points: 0, quiz_points: 0, ...stamp() });
  db.add("lessons", { lessonid: L1, levelid: V1, lessonname: "មេរៀន ក", lessonorder: 1, lessonstatus: false, isdeleted: false, learning_points: null, brick_points: null, practices_points: null, quizzes_points: null, ...stamp() });
  db.add("lessons", { lessonid: L2, levelid: V1, lessonname: "Lesson two", lessonorder: 2, lessonstatus: true, isdeleted: false, learning_points: null, brick_points: null, practices_points: null, quizzes_points: null, ...stamp() });
  for (const [n, order, status] of [[LN1, 1, false], [LN2, 2, true]] as const) {
    db.add("lessonlearnings", { lessonlearningid: n, lessonid: L1, lessonlearningname: `Learning ${order}`, lessonlearningorder: order, lessonlearningstatus: status, ...stamp() });
  }
  for (const [n, order, status] of [[PL1, 1, false], [PL2, 2, true]] as const) {
    db.add("lessonplans", { lessonplanid: n, lessonid: L1, lessonplanorder: order, lessonplanstatus: status, lessonlearningstatus: status, lessonlearningorder: order, ...stamp() });
  }
  for (const [n, order, status] of [[PR1, 1, false], [PR2, 2, true]] as const) {
    db.add("lessonpractices", { lessonpracticeid: n, lessonid: L1, lessonpracticename: `Practice ${order}`, lessonpracticeorder: order, lessonpracticestatus: status, points: 0, ...stamp() });
  }
  for (const [n, order, status] of [[QZ1, 1, false], [QZ2, 2, true]] as const) {
    db.add("lessonquizzes", { lessonquizid: n, lessonid: L1, lessonquizname: `Quiz ${order}`, lessonquizorder: order, lessonquizstatus: status, points: 0, ...stamp() });
  }
  for (const q of [Q1, Q2, Q3]) db.add("questions", { questionid: q, organisationid: X, questionidentifier: `q-${q.slice(-2)}`, ...stamp() });
  db.add("lessonpracticequestions", { lessonpracticequestionid: PQ1, lessonpracticeid: PR1, questionid: Q1, lessonpracticequestionstatus: false, lessonpracticequestionorder: 1 });
  db.add("lessonpracticequestions", { lessonpracticequestionid: PQ2, lessonpracticeid: PR1, questionid: Q2, lessonpracticequestionstatus: true, lessonpracticequestionorder: 2 });
  db.add("lessonquizquestions", { lessonquizquestionid: QQ1, lessonquizid: QZ1, questionid: Q1, lessonquizquestionstatus: false, lessonquizquestionorder: 1 });
  db.add("lessonquizquestions", { lessonquizquestionid: QQ2, lessonquizid: QZ1, questionid: Q2, lessonquizquestionstatus: true, lessonquizquestionorder: 2 });
  db.add("levelquizquestions", { levelquizquestionid: LQ1, levelid: V1, questionid: Q1, lessonid: null, levelquizquestionstatus: false, levelquizquestionorder: 1 });
  db.add("levelquizquestions", { levelquizquestionid: LQ2, levelid: V1, questionid: Q2, lessonid: null, levelquizquestionstatus: true, levelquizquestionorder: 2 });
};

const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };
beforeEach(() => {
  jest.restoreAllMocks();
  db.install();
  seed();
  jest.spyOn(dbinstance.getdbinstance(), "transaction").mockResolvedValue(transaction as never);
});

type Table = Parameters<ContentFake["add"]>[0];
const find = (table: Table, key: string, value: string) => db.tables[table].find((r) => r[key] === value)!;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

interface Case {
  name: string;
  /** The row that owns what the write changes: its `updated_at` must move. */
  owner: [Table, string, string];
  run: () => Promise<unknown>;
  /** The columns of the owner the write sets itself (beside `updated_at`). */
  changes?: Record<string, unknown>;
}

// a delete, and a switch-on of a row that holds no points, share the lesson's points out again over its switched-on rows; this lesson has no total, so each share is 0
const SHARED_AGAIN = { brick_points: 0, learning_points: 0, practices_points: 0, quizzes_points: 0 };
const CASES: Case[] = [
  // a switch on a tier
  { name: "curriculum on", owner: ["curriculums", "curriculumid", C1], run: () => new CurriculumBusiness().activateCurriculum(C1), changes: { curriculumstatus: true } },
  { name: "curriculum off", owner: ["curriculums", "curriculumid", C1], run: () => new CurriculumBusiness().deavtivateCurriculum(C1), changes: { curriculumstatus: false } },
  { name: "grade on", owner: ["grades", "gradeid", G1], run: () => new GradeBusiness().activateGrade(G1), changes: { gradestatus: true } },
  { name: "grade off", owner: ["grades", "gradeid", G2], run: () => new GradeBusiness().deavtivateGrade(G2), changes: { gradestatus: false } },
  { name: "lesson on", owner: ["lessons", "lessonid", L1], run: () => new LessonBusiness().activateLesson(L1), changes: { lessonstatus: true } },
  { name: "lesson off", owner: ["lessons", "lessonid", L2], run: () => new LessonBusiness().deavtivateLesson(L2), changes: { lessonstatus: false } },
  // a baseline's own on and off (its status is in the publication)
  { name: "baseline on", owner: ["curriculumbaseline", "curriculumbaselineid", BL1], run: () => new CurriculumBaseLineBusiness().activate(BL1), changes: { baselinestatus: true } },
  { name: "baseline off", owner: ["curriculumbaseline", "curriculumbaselineid", BL2], run: () => new CurriculumBaseLineBusiness().deactivate(BL2), changes: { baselinestatus: false } },
  { name: "baseline on, the other of the curriculum off", owner: ["curriculumbaseline", "curriculumbaselineid", BL1], run: () => new CurriculumBaseLineBusiness().activateByCurriculumid(BL1, C1), changes: { baselinestatus: true } },
  { name: "baseline on, the one it replaces is stamped", owner: ["curriculumbaseline", "curriculumbaselineid", BL2], run: () => new CurriculumBaseLineBusiness().activateByCurriculumid(BL1, C1), changes: { baselinestatus: false } },
  // what a lesson holds: its learning items
  { name: "learning item on", owner: ["lessons", "lessonid", L1], run: () => new LessonLearningBusiness().activateLessonLearning(LN1), changes: SHARED_AGAIN },
  { name: "learning item order", owner: ["lessons", "lessonid", L1], run: () => new LessonLearningBusiness().updateorderLessonLearning(LN1, 5) },
  { name: "learning item off", owner: ["lessons", "lessonid", L1], run: () => new LessonLearningBusiness().deactivateLessonLearning(LN2) },
  { name: "learning item update", owner: ["lessonlearnings", "lessonlearningid", LN1], run: () => new LessonLearningBusiness().updateLessonLearning(LN1, { lessonlearningname: "Renamed", lessonlearningdescription: "d" } as never), changes: { lessonlearningname: "Renamed", lessonlearningdescription: "d" } },
  // its plans (the plan routes' own on/order/off act on learning items through the learning business; the plan business's copies of them are stamped too)
  { name: "plan delete", owner: ["lessons", "lessonid", L1], run: () => new LessonPlanBusiness().deleteLessonPlan(PL1) },
  { name: "plan update", owner: ["lessonplans", "lessonplanid", PL1], run: () => new LessonPlanBusiness().updateLessonPlan(PL1, { lessonplanname: "ផែនការ", lessonplandescription: "d", documentid: null } as never), changes: { lessonplanname: "ផែនការ", lessonplandescription: "d", documentid: null } },
  { name: "plan on", owner: ["lessons", "lessonid", L1], run: () => new LessonPlanBusiness().activateLessonPlan(PL1) },
  { name: "plan off", owner: ["lessons", "lessonid", L1], run: () => new LessonPlanBusiness().deactivateLessonPlan(PL2) },
  { name: "plan business: item on", owner: ["lessons", "lessonid", L1], run: () => new LessonPlanBusiness().activateLessonLearning(LN1) },
  { name: "plan business: item order", owner: ["lessons", "lessonid", L1], run: () => new LessonPlanBusiness().updateorderLessonLearning(LN1, 5) },
  { name: "plan business: item off", owner: ["lessons", "lessonid", L1], run: () => new LessonPlanBusiness().deactivateLessonLearning(LN2) },
  // its practices
  { name: "practice delete", owner: ["lessons", "lessonid", L1], run: () => new LessonPracticeBusiness().deleteLessonPractice(PR2), changes: SHARED_AGAIN },
  { name: "practice on", owner: ["lessons", "lessonid", L1], run: () => new LessonPracticeBusiness().activateLessonPractice(PR1), changes: SHARED_AGAIN },
  { name: "practice order", owner: ["lessons", "lessonid", L1], run: () => new LessonPracticeBusiness().updateorderLessonPractice(PR1, 5) },
  { name: "practice off", owner: ["lessons", "lessonid", L1], run: () => new LessonPracticeBusiness().deactivateLessonPractice(PR2) },
  // its quizzes
  { name: "quiz delete", owner: ["lessons", "lessonid", L1], run: () => new LessonQuizBusiness().deleteLessonQuiz(QZ2), changes: SHARED_AGAIN },
  { name: "quiz on", owner: ["lessons", "lessonid", L1], run: () => new LessonQuizBusiness().activateLessonQuiz(QZ1), changes: SHARED_AGAIN },
  { name: "quiz order", owner: ["lessons", "lessonid", L1], run: () => new LessonQuizBusiness().updateorderLessonQuiz(QZ1, 5) },
  { name: "quiz off", owner: ["lessons", "lessonid", L1], run: () => new LessonQuizBusiness().deactivateLessonQuiz(QZ2) },
  // a practice's question links (no audit columns of their own: the practice is stamped)
  { name: "practice question create", owner: ["lessonpractices", "lessonpracticeid", PR1], run: () => new LessonPracticeQuestionBusiness().createLessonPracticeQuestion({ lessonpracticeid: PR1, questionid: Q3, lessonpracticequestionorder: 3 } as never) },
  { name: "practice question on", owner: ["lessonpractices", "lessonpracticeid", PR1], run: () => new LessonPracticeQuestionBusiness().activateLessonPracticeQuestion(PQ1) },
  { name: "practice question order", owner: ["lessonpractices", "lessonpracticeid", PR1], run: () => new LessonPracticeQuestionBusiness().updateorderLessonPracticeQuestion(PQ1, 5) },
  { name: "practice question off", owner: ["lessonpractices", "lessonpracticeid", PR1], run: () => new LessonPracticeQuestionBusiness().deactivateLessonPracticeQuestion(PQ2) },
  { name: "practice question delete", owner: ["lessonpractices", "lessonpracticeid", PR1], run: () => new LessonPracticeQuestionBusiness().deleteLessonPracticeQuestion(PQ1) },
  { name: "practice questions reorder in one call", owner: ["lessonpractices", "lessonpracticeid", PR1], run: () => new LessonPracticeQuestionBusiness(org).reorderLessonPracticeQuestions(PR1, [PQ2, PQ1]) },
  // a quiz's question links
  { name: "quiz question create", owner: ["lessonquizzes", "lessonquizid", QZ1], run: () => new LessonQuizQuestionBusiness().createLessonQuizQuestion({ lessonquizid: QZ1, questionid: Q3, lessonquizquestionorder: 3 } as never) },
  { name: "quiz question on", owner: ["lessonquizzes", "lessonquizid", QZ1], run: () => new LessonQuizQuestionBusiness().activateLessonQuizQuestion(QQ1) },
  { name: "quiz question order", owner: ["lessonquizzes", "lessonquizid", QZ1], run: () => new LessonQuizQuestionBusiness().updateorderLessonQuizQuestion(QQ1, 5) },
  { name: "quiz question off", owner: ["lessonquizzes", "lessonquizid", QZ1], run: () => new LessonQuizQuestionBusiness().deactivateLessonQuizQuestion(QQ2) },
  { name: "quiz question delete", owner: ["lessonquizzes", "lessonquizid", QZ1], run: () => new LessonQuizQuestionBusiness().deleteLessonQuizQuestion(QQ1) },
  { name: "quiz questions reorder in one call", owner: ["lessonquizzes", "lessonquizid", QZ1], run: () => new LessonQuizQuestionBusiness(org).reorderLessonQuizQuestions(QZ1, [QQ2, QQ1]) },
  // a level's own quiz (the level is stamped)
  { name: "level quiz question create", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness().createLevelQuizQuestion({ levelid: V1, questionid: Q3, levelquizquestionorder: 3 } as never) },
  { name: "level quiz question on", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness().activateLevelQuizQuestion(LQ1) },
  { name: "level quiz question order", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness().updateorderLevelQuizQuestion(LQ1, 5) },
  { name: "level quiz question off", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness().deactivateLevelQuizQuestion(LQ2) },
  { name: "level quiz question delete", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness().deleteLevelQuizQuestion(LQ1) },
  { name: "level quiz question set lesson", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness().setlesson(LQ1, L1) },
  { name: "level quiz question clear lesson", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness().setlesson(LQ1, null) },
  { name: "level quiz questions reorder in one call", owner: ["levels", "levelid", V1], run: () => new LevelQuizQuestionBusiness(org).reorderLevelQuizQuestions(V1, [LQ2, LQ1]) },
  // a lesson's plans in one call: each plan is stamped (below) and so is the lesson
  { name: "plans reorder in one call", owner: ["lessons", "lessonid", L1], run: () => new LessonPlanBusiness(org).reorderLessonPlans(L1, [PL2, PL1]) },
];

const atAfter = async (run: () => Promise<unknown>) => {
  jest.useFakeTimers({ now: AFTER, doNotFake: ["nextTick", "setImmediate", "setTimeout", "setInterval", "clearTimeout", "clearInterval", "queueMicrotask"] });
  try {
    return await run();
  } finally {
    jest.useRealTimers();
  }
};

describe("a write that changes what a curriculum publishes stamps the row that owns it", () => {
  it.each(CASES.map((c) => [c.name, c] as const))("%s", async (_name, c) => {
    const [table, key, value] = c.owner;
    const before = copy(find(table, key, value));
    expect(new Date(before.updated_at as string).getTime()).toBe(BEFORE.getTime());
    await atAfter(c.run);
    const after = find(table, key, value);
    // the edit time moved to the time of the write...
    expect(new Date(after.updated_at as string).getTime()).toBe(AFTER.getTime());
    // ...and nothing else of the owner changed but what the write sets
    const { updated_at: _was, ...rest } = copy(before);
    const { updated_at: _is, ...now } = copy(after);
    expect(now).toEqual({ ...rest, ...(c.changes ?? {}) });
  });
});

describe("the one-call reorders stamp every row they renumber", () => {
  /** Runs the reorder and checks each child: its order is as given, its edit time moved, nothing else of it changed. */
  const reordered = async (table: Table, key: string, orderColumn: string, ids: string[], run: () => Promise<unknown>) => {
    const before = ids.map((i) => copy(find(table, key, i)));
    await atAfter(run);
    for (const [index, i] of ids.entries()) {
      const after = copy(find(table, key, i));
      expect(new Date(after.updated_at as string).getTime()).toBe(AFTER.getTime());
      const { updated_at: _was, ...rest } = before[index];
      const { updated_at: _is, ...now } = after;
      expect(now).toEqual({ ...rest, [orderColumn]: index + 1 });
    }
  };

  it("grades", () => reordered("grades", "gradeid", "gradeorder", [G2, G1], () => new GradeBusiness(org).reorderGrades(C1, [G2, G1])));
  it("levels", () => reordered("levels", "levelid", "levelorder", [V2, V1], () => new LevelBusiness(org).reorderLevels(G1, [V2, V1])));
  it("lessons", () => reordered("lessons", "lessonid", "lessonorder", [L2, L1], () => new LessonBusiness(org).reorderLessons(V1, [L2, L1])));
  it("learning items", () => reordered("lessonlearnings", "lessonlearningid", "lessonlearningorder", [LN2, LN1], () => new LessonLearningBusiness(org).reorderLessonLearnings(L1, [LN2, LN1])));
  it("practices", () => reordered("lessonpractices", "lessonpracticeid", "lessonpracticeorder", [PR2, PR1], () => new LessonPracticeBusiness(org).reorderLessonPractices(L1, [PR2, PR1])));
  it("quizzes", () => reordered("lessonquizzes", "lessonquizid", "lessonquizorder", [QZ2, QZ1], () => new LessonQuizBusiness(org).reorderLessonQuizzes(L1, [QZ2, QZ1])));
  it("plans", () => reordered("lessonplans", "lessonplanid", "lessonplanorder", [PL2, PL1], () => new LessonPlanBusiness(org).reorderLessonPlans(L1, [PL2, PL1])));
});

describe("a baseline moved to another curriculum stamps the curriculum it left", () => {
  it("the source curriculum's edit time moves, and the destination is not stamped by the move", async () => {
    await atAfter(() => new CurriculumBaseLineBusiness(org).updateCurriculumBaseLine({ curriculumbaselineid: BL1, curriculumid: C2, baselineid: id(83), baselinename: "ការវាស់វែង" } as never, user));
    expect(new Date(find("curriculums", "curriculumid", C1).updated_at as string).getTime()).toBe(AFTER.getTime());
    expect(find("curriculumbaseline", "curriculumbaselineid", BL1).curriculumid).toBe(C2);
    expect(new Date(find("curriculumbaseline", "curriculumbaselineid", BL1).updated_at as string).getTime()).toBe(AFTER.getTime());
    expect(new Date(find("curriculums", "curriculumid", C2).updated_at as string).getTime()).toBe(BEFORE.getTime());
  });

  it("an edit that keeps the curriculum does not stamp it", async () => {
    await atAfter(() => new CurriculumBaseLineBusiness(org).updateCurriculumBaseLine({ curriculumbaselineid: BL1, curriculumid: C1, baselineid: id(83), baselinename: "Renamed" } as never, user));
    expect(new Date(find("curriculums", "curriculumid", C1).updated_at as string).getTime()).toBe(BEFORE.getTime());
  });
});
