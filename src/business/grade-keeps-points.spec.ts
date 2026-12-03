import { ValidationException } from "src/models/ValidationException";
import { ContentFake } from "src/test-support/content-fake";
import { GradeBusiness } from "./grade.business";
import { LessonBusiness } from "./lesson.business";
import { LevelBusiness } from "./level.business";
import { LevelQuizQuestionBusiness } from "./levelquizquestion.business";

/**
 * A grade that is switched on and worth more than 0 points is not left worth 0 by a write: the write is refused (400) before anything is
 * written. A grade that is switched off, or is already at 0 (being built), is never refused. In-memory tables (ContentFake), no database.
 */
const db = new ContentFake();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const G1 = id(1), G2 = id(2);
const L1 = id(11), L2 = id(12), L9 = id(19);
const S1 = id(21), S2 = id(22);
const Q1 = id(41);
const user = { lmsuserid: id(99) } as never;
const GRADE_NAME = "ថ្នាក់ទីមួយ";
const MESSAGE = `${GRADE_NAME} would be worth 0 points. Add another lesson or module with points first, or switch the grade off.`;

const grade = (gradeid: string) => db.tables.grades.find((r) => r.gradeid === gradeid)!;
const level = (levelid: string) => db.tables.levels.find((r) => r.levelid === levelid)!;
const lesson = (lessonid: string) => db.tables.lessons.find((r) => r.lessonid === lessonid)!;

type Base = "lesson" | "quiz";

/** Grade One holds one module, "មេរៀនទីមួយ": worth a lesson of 100 points ("lesson"), or a level quiz of 50 and no lessons ("quiz"). */
const build = (base: Base) => {
  jest.restoreAllMocks();
  db.install();
  db.add("grades", { gradeid: G1, curriculumid: id(3), gradename: GRADE_NAME, gradeorder: 1, gradestatus: true, isdeleted: false, points: base === "lesson" ? 100 : 50 });
  db.add("grades", { gradeid: G2, curriculumid: id(3), gradename: "ថ្នាក់ទីពីរ", gradeorder: 2, gradestatus: true, isdeleted: false, points: 10 });
  db.add("levels", { levelid: L1, gradeid: G1, levelname: "មេរៀនទីមួយ", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: base === "quiz" ? 50 : 0, points: base === "lesson" ? 100 : 50, updated_at: new Date("2026-01-01") });
  db.add("levels", { levelid: L9, gradeid: G2, levelname: "មេរៀនក្នុងថ្នាក់ពីរ", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 0, points: 10 });
  db.add("lessons", { lessonid: id(29), levelid: L9, lessonname: "មេរៀនឆ្ងាយ", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 10 });
  if (base === "lesson") {
    db.add("lessons", { lessonid: S1, levelid: L1, lessonname: "មេរៀនរៀនអាន", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0, updated_at: new Date("2026-01-01") });
  } else {
    db.add("levelquizquestions", { levelquizquestionid: Q1, levelid: L1, questionid: id(51), levelquizquestionstatus: true, levelquizquestionorder: 1 });
  }
};

/** Another module that is on and has points, so the grade has points to stay at. */
const addOtherModule = () => {
  db.add("levels", { levelid: L2, gradeid: G1, levelname: "មេរៀនទីពីរ", levelorder: 2, levelstatus: true, isdeleted: false, quiz_points: 0, points: 40 });
  db.add("lessons", { lessonid: S2, levelid: L2, lessonname: "មេរៀនសរសេរ", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 40 });
  grade(G1).points = (grade(G1).points as number) + 40;
};

const levelAttrs = (over: Record<string, unknown>) => ({ levelid: L1, levelname: "មេរៀនទីមួយ", leveldescription: "", levelorder: 1, gradeid: G1, quiz_points: 50, passing_points: 0, ...over }) as never;
const lessonAttrs = (over: Record<string, unknown>) => ({ lessonid: S1, lessonname: "មេរៀនរៀនអាន", lessondescription: "", lessonorder: 1, levelid: L1, total_points: 100, passing_points: 0, ...over }) as never;

const paths: Array<{ name: string; base: Base; field: string; editsLevel?: true; act: () => Promise<unknown> }> = [
  { name: "a level's quiz_points set to 0 (PUT and PATCH both end here)", base: "quiz", editsLevel: true, field: "quiz_points", act: () => new LevelBusiness().updateLevel(levelAttrs({ quiz_points: 0 }), user) },
  { name: "a level moved out of the grade", base: "quiz", editsLevel: true, field: "gradeid", act: () => new LevelBusiness().updateLevel(levelAttrs({ gradeid: G2 }), user) },
  { name: "a level deleted", base: "quiz", editsLevel: true, field: "levelid", act: () => new LevelBusiness().deleteLevel(L1, user as never) },
  { name: "a lesson switched off", base: "lesson", field: "lessonid", act: () => new LessonBusiness().deavtivateLesson(S1) },
  { name: "a lesson deleted", base: "lesson", field: "lessonid", act: () => new LessonBusiness().deleteLesson(S1, user as never) },
  { name: "a lesson moved out of its level to another grade (PUT)", base: "lesson", field: "levelid", act: () => new LessonBusiness().updateLesson(lessonAttrs({ levelid: L9 }), user) },
  { name: "a lesson's total_points set to 0", base: "lesson", field: "total_points", act: () => new LessonBusiness().updateLesson(lessonAttrs({ total_points: 0 }), user) },
  { name: "the last active level-quiz question switched off", base: "quiz", field: "levelquizquestionid", act: () => new LevelQuizQuestionBusiness().deactivateLevelQuizQuestion(Q1) },
  { name: "the last active level-quiz question deleted", base: "quiz", field: "levelquizquestionid", act: () => new LevelQuizQuestionBusiness().deleteLevelQuizQuestion(Q1) },
];

describe.each(paths)("$name", ({ base, field, act }) => {
  it("is refused on its field, with the grade, and nothing is written (points, rows, edit times)", async () => {
    build(base);
    const before = db.snapshot();
    const error = (await act().catch((e) => e)) as ValidationException;
    expect(error).toBeInstanceOf(ValidationException);
    expect(error.getStatus()).toBe(400);
    expect(error.fields).toEqual([{ field, message: MESSAGE }]);
    expect(db.snapshot()).toEqual(before);
  });

  it("is allowed when its module is switched off, even if the grade's stored total is out of date", async () => {
    build(base);
    level(L1).levelstatus = false;
    await expect(act()).resolves.not.toBeInstanceOf(Error);
  });

  it("is allowed while another module that is on has points", async () => {
    build(base);
    addOtherModule();
    await expect(act()).resolves.not.toBeInstanceOf(Error);
    expect(grade(G1).points).toBeGreaterThan(0);
  });

  it("is allowed when the grade is switched off", async () => {
    build(base);
    grade(G1).gradestatus = false;
    await expect(act()).resolves.not.toBeInstanceOf(Error);
  });

  it("is allowed when the grade is already worth 0 points (being built)", async () => {
    build(base);
    grade(G1).points = 0;
    level(L1).points = 0;
    await expect(act()).resolves.not.toBeInstanceOf(Error);
  });
});

// A deleted module cannot itself be edited, so the three paths that edit a level are left out here; every row that runs asserts.
describe.each(paths.filter((p) => !p.editsLevel))("$name", ({ base, act }) => {
  it("is allowed when its module is deleted, even if the grade's stored total is out of date", async () => {
    build(base);
    level(L1).isdeleted = true;
    await expect(act()).resolves.not.toBeInstanceOf(Error);
  });
});

describe("what is not refused", () => {
  it("a lesson moved to another level of the same grade keeps the grade's points, so it is allowed", async () => {
    build("lesson");
    db.add("levels", { levelid: L2, gradeid: G1, levelname: "មេរៀនទីពីរ", levelorder: 2, levelstatus: true, isdeleted: false, quiz_points: 0, points: 0 });
    await new LessonBusiness().updateLesson(lessonAttrs({ levelid: L2 }), user);
    expect(lesson(S1).levelid).toBe(L2);
    expect(grade(G1).points).toBe(100);
  });

  it("the last counted lesson moved to a switched-off level of the same grade is refused, nothing written", async () => {
    build("lesson");
    db.add("levels", { levelid: L2, gradeid: G1, levelname: "មេរៀនទីពីរ", levelorder: 2, levelstatus: false, isdeleted: false, quiz_points: 0, points: 0 });
    const before = db.snapshot();
    const error = (await new LessonBusiness().updateLesson(lessonAttrs({ levelid: L2 }), user).catch((e) => e)) as ValidationException;
    expect(error).toBeInstanceOf(ValidationException);
    expect(error.fields).toEqual([{ field: "levelid", message: MESSAGE }]);
    expect(db.snapshot()).toEqual(before);
  });

  it("a lesson that is already off can be deleted: it was not in the points", async () => {
    build("lesson");
    lesson(S1).lessonstatus = false;
    // the grade holds its points through another module
    addOtherModule();
    grade(G1).points = 40;
    level(L1).points = 0;
    expect(await new LessonBusiness().deleteLesson(S1, user as never)).toBe(true);
  });

  it("the second-to-last active question can be switched off: the level still has its quiz", async () => {
    build("quiz");
    db.add("levelquizquestions", { levelquizquestionid: id(42), levelid: L1, questionid: id(52), levelquizquestionstatus: true, levelquizquestionorder: 2 });
    expect(await new LevelQuizQuestionBusiness().deactivateLevelQuizQuestion(Q1)).toBe(true);
    expect(grade(G1).points).toBe(50);
  });

  it("a level's quiz_points set to a lower number above 0 is allowed", async () => {
    build("quiz");
    await new LevelBusiness().updateLevel(levelAttrs({ quiz_points: 10 }), user);
    expect(grade(G1).points).toBe(10);
  });
});

describe("the way out for a grade that has to be emptied", () => {
  it("switch the grade off, delete its last lesson, delete its module, then delete the grade", async () => {
    build("lesson");
    // while it is on, nothing can empty it
    expect(await new LessonBusiness().deleteLesson(S1, user as never).catch((e) => e)).toBeInstanceOf(ValidationException);
    await new GradeBusiness().deavtivateGrade(G1);
    expect(await new LessonBusiness().deleteLesson(S1, user as never)).toBe(true);
    expect(await new LevelBusiness().deleteLevel(L1, user as never)).toBe(true);
    expect(await new GradeBusiness().deleteGrade(G1, user as never)).toBe(true);
    expect(grade(G1).isdeleted).toBe(true);
  });
});
