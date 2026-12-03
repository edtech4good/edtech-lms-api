import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { LessonBusiness } from "src/business/lesson.business";
import { Config, Logger } from "src/config";
import { ORGANISATION_ADMIN_PERMISSIONS_20261002 } from "src/db/frozen/organisation-admin-20261002";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { ContentFake } from "src/test-support/content-fake";
import { LessonModule } from "./lesson.module";

/**
 * A partial edit of a lesson changes its total points and its pass mark, and the points that follow from them (the lesson's
 * components, its level's and its grade's) come out exactly as the update path computes them for the same values. Driven over
 * real HTTP through the real guards, validators and business classes, with the real recompute (the leak spec stubs it); only
 * the models, the token lookup and the cloud are replaced.
 */
const tokenExists = jest.fn();
jest.mock("src/business/token.business", () => ({
  ...jest.requireActual("src/business/token.business"),
  TokenBusiness: jest.fn().mockImplementation(() => ({
    tokenExists,
    validateStaffAccessToken: (...args: unknown[]) => tokenExists(...args),
  })),
}));
jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), put: jest.fn(), get: jest.fn() } }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const [C, G, V, L1, L2, LN, PR, QZ, Q, LQ] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8), id(9), id(10)];

const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };

const seed = () => {
  db.add("organisations", { organisationid: X, brandingconfig: null });
  db.add("curriculums", { curriculumid: C, curriculumname: "ភាសាខ្មែរ", organisationid: X, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: G, curriculumid: C, gradename: "ថ្នាក់ ក", gradeorder: 1, gradestatus: true, isdeleted: false, points: 0 });
  // the level has an active quiz question, so it is worth its quiz points on top of its lessons
  db.add("levels", { levelid: V, gradeid: G, levelname: "កម្រិត ក", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 100, passing_points: 0, points: 0 });
  db.add("lessons", { lessonid: L1, levelid: V, lessonname: "មេរៀន ក", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  db.add("lessons", { lessonid: L2, levelid: V, lessonname: "មេរៀន ខ", lessonorder: 2, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  // the first lesson has a learning item, a practice and a quiz: three components
  db.add("lessonlearnings", { lessonlearningid: LN, lessonid: L1, lessonlearningname: "Learning", lessonlearningorder: 1, lessonlearningstatus: true, points: 0 });
  db.add("lessonpractices", { lessonpracticeid: PR, lessonid: L1, lessonpracticename: "Practice", lessonpracticeorder: 1, lessonpracticestatus: true, points: 0 });
  db.add("lessonquizzes", { lessonquizid: QZ, lessonid: L1, lessonquizname: "Quiz", lessonquizorder: 1, lessonquizstatus: true, points: 0 });
  db.add("questions", { questionid: Q, organisationid: X, questionidentifier: "q-1" });
  db.add("levelquizquestions", { levelquizquestionid: LQ, levelid: V, questionid: Q, lessonid: null, levelquizquestionstatus: true, levelquizquestionorder: 1 });
};

const row = (table: "lessons" | "levels" | "grades" | "lessonlearnings" | "lessonpractices" | "lessonquizzes", key: string, rowid: string) => db.tables[table].find((r) => r[key] === rowid)!;
/** What the points computation leaves in the tables, without the edit stamps (those differ by who and when). */
const pointsOf = () => {
  const strip = (r: Record<string, unknown>) => {
    const { updated_at: _a, updated_by: _b, ...rest } = r;
    return rest;
  };
  return {
    lesson: strip(row("lessons", "lessonid", L1)),
    level: strip(row("levels", "levelid", V)),
    grade: strip(row("grades", "gradeid", G)),
    learning: strip(row("lessonlearnings", "lessonlearningid", LN)),
    practice: strip(row("lessonpractices", "lessonpracticeid", PR)),
    quiz: strip(row("lessonquizzes", "lessonquizid", QZ)),
  };
};

describe("PATCH /lesson/:lessonid recomputes the points it changes", () => {
  let app: INestApplication;
  const token = `Bearer ${sign({ jti: "test-jti", lmsuserid: "oa", lmsuserroles: [Role.organisationadmin], permissions: ORGANISATION_ADMIN_PERMISSIONS_20261002, organisationid: X, isplatform: false }, Config.fortyk.api.applicationsecret, { expiresIn: "5m" })}`;
  const patch = (lessonid: string, body: object) => request(app.getHttpServer()).patch(`/lesson/${lessonid}`).set("Authorization", token).set("Connection", "close").send(body);

  beforeAll(async () => {
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    const moduleRef = await Test.createTestingModule({ imports: [LessonModule], providers: [JwtAccessStrategy] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.listen(0);
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    tokenExists.mockResolvedValue(true);
    db.install();
    seed();
    jest.spyOn(dbinstance.getdbinstance(), "transaction").mockResolvedValue(transaction as never);
  });

  it("the total points and the pass mark are stored, and the components, the level and the grade follow", async () => {
    const res = await patch(L1, { total_points: 40, passing_points: 25 });
    expect(res.status).toBe(200);
    const patched = pointsOf();
    expect(patched.lesson).toMatchObject({ total_points: 40, passing_points: 25, lessonname: "មេរៀន ក" });
    // three components of 13 each, and the remainder (1) goes to the last quiz
    expect([patched.learning.points, patched.practice.points, patched.quiz.points]).toEqual([13, 13, 14]);
    // the level: this lesson's 40, the other lesson's 100 and the quiz points (an active level quiz question); the grade: its levels
    expect(patched.level.points).toBe(240);
    expect(patched.grade.points).toBe(240);
  });

  it("is the same as the update path computes for the same values", async () => {
    expect((await patch(L1, { total_points: 40, passing_points: 25 })).status).toBe(200);
    const viaPatch = pointsOf();
    db.install();
    seed();
    await new LessonBusiness().updateLesson({ lessonid: L1, lessonname: "មេរៀន ក", lessondescription: undefined, levelid: V, lessonorder: 1, total_points: 40, passing_points: 25 } as never, { lmsuserid: "oa" });
    expect(pointsOf()).toEqual(viaPatch);
  });

  it("an edit that names no points leaves the stored points, and everything computed from them, as they were", async () => {
    expect((await patch(L1, { total_points: 40 })).status).toBe(200);
    const before = pointsOf();
    const res = await patch(L1, { lessonname: "មេរៀនថ្មី" });
    expect(res.status).toBe(200);
    expect(pointsOf()).toEqual({ ...before, lesson: { ...before.lesson, lessonname: "មេរៀនថ្មី" } });
  });

  it("a total that is not a whole number, or is negative, is refused and nothing changes", async () => {
    const before = pointsOf();
    for (const bad of [{ total_points: 4.5 }, { total_points: -1 }, { total_points: "many" }]) {
      expect((await patch(L1, bad)).status).toBe(400);
    }
    expect(pointsOf()).toEqual(before);
  });
});
