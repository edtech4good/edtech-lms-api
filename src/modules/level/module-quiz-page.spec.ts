import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { Config, Logger } from "src/config";
import { ORGANISATION_ADMIN_PERMISSIONS_20261002 } from "src/db/frozen/organisation-admin-20261002";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { lessons } from "src/models/data-models/lessons";
import { levelquizquestions } from "src/models/data-models/levelquizquestions";
import { questions } from "src/models/data-models/questions";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { ContentFake } from "src/test-support/content-fake";
import { LevelModule } from "./level.module";

/**
 * What the module quiz page needs of central: one read that returns a module with its quiz questions (each with what the question
 * says about itself and the lesson it is tied to) and the lessons a question can be tied to; and a tie that can be cleared and
 * that may only name a lesson of the same module. Driven over real HTTP through the real guards, validators and business
 * classes; only the models, the token lookup and the cloud are replaced.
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

const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Y = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MISSING = id(999);
const [C, G, V, V2] = [id(1), id(2), id(3), id(4)];
const [L1, L2, L3, L4, LB] = [id(11), id(12), id(13), id(14), id(15)];
const [Q1, Q2, Q3] = [id(21), id(22), id(23)];
const [LQ1, LQ2, LQ3] = [id(31), id(32), id(33)];
// another organisation's tree
const [CY, GY, VY, LY, QY, LQY] = [id(51), id(52), id(53), id(54), id(55), id(56)];

const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };

const seed = () => {
  db.add("organisations", { organisationid: X, brandingconfig: null });
  db.add("organisations", { organisationid: Y, brandingconfig: null });
  db.add("curriculums", { curriculumid: C, curriculumname: "ភាសាខ្មែរ", organisationid: X, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: G, curriculumid: C, gradename: "ថ្នាក់ ក", gradeorder: 1, gradestatus: true, isdeleted: false, points: 130 });
  db.add("levels", { levelid: V, gradeid: G, levelname: "កម្រិត ក", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 30, passing_points: 10, points: 130 });
  db.add("levels", { levelid: V2, gradeid: G, levelname: "កម្រិត ខ", levelorder: 2, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 100 });
  // the module's lessons: L2 comes before L1 in order; L3 is deleted (two ways), L4 is switched off
  db.add("lessons", { lessonid: L1, levelid: V, lessonname: "មេរៀន ក", lessonorder: 2, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  db.add("lessons", { lessonid: L2, levelid: V, lessonname: "Lesson two", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  db.add("lessons", { lessonid: L3, levelid: V, lessonname: "Deleted lesson", lessonorder: 3, lessonstatus: true, isdeleted: true, total_points: 100, passing_points: 0 });
  db.add("lessons", { lessonid: L4, levelid: V, lessonname: "មេរៀន ឃ", lessonorder: 4, lessonstatus: false, isdeleted: false, total_points: 100, passing_points: 0 });
  // a lesson of the other module of the same curriculum
  db.add("lessons", { lessonid: LB, levelid: V2, lessonname: "Lesson of the other module", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  db.add("questions", { questionid: Q1, organisationid: X, questionidentifier: "សំណួរ-001", questiontext: "តើអ្វីជាមួយ?", templatetypeid: 1, questionstatus: true });
  db.add("questions", { questionid: Q2, organisationid: X, questionidentifier: "q-002", questiontext: "Two?", templatetypeid: 2, questionstatus: false });
  db.add("questions", { questionid: Q3, organisationid: X, questionidentifier: "q-003", questiontext: "Three?", templatetypeid: 1, questionstatus: true, isdeleted: true });
  // the links are added out of order: the read puts them in order
  db.add("levelquizquestions", { levelquizquestionid: LQ1, levelid: V, questionid: Q1, levelquizquestionorder: 2, levelquizquestionstatus: true, lessonid: L1 });
  db.add("levelquizquestions", { levelquizquestionid: LQ3, levelid: V, questionid: Q3, levelquizquestionorder: 3, levelquizquestionstatus: true, lessonid: null });
  db.add("levelquizquestions", { levelquizquestionid: LQ2, levelid: V, questionid: Q2, levelquizquestionorder: 1, levelquizquestionstatus: false, lessonid: null });
  // another organisation's tree, with one link
  db.add("curriculums", { curriculumid: CY, curriculumname: "Other curriculum", organisationid: Y, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: GY, curriculumid: CY, gradename: "Other grade", gradeorder: 1, gradestatus: true, isdeleted: false, points: 0 });
  db.add("levels", { levelid: VY, gradeid: GY, levelname: "Other module", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 0 });
  db.add("lessons", { lessonid: LY, levelid: VY, lessonname: "Other lesson", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  db.add("questions", { questionid: QY, organisationid: Y, questionidentifier: "other-q", questiontext: "Other organisation text", templatetypeid: 1, questionstatus: true });
  db.add("levelquizquestions", { levelquizquestionid: LQY, levelid: VY, questionid: QY, levelquizquestionorder: 1, levelquizquestionstatus: true, lessonid: LY });
};

const linkOf = (linkid: string) => db.tables.levelquizquestions.find((r) => r.levelquizquestionid === linkid)!;
/** A response without what differs between two calls (the error reference and the log id). */
const said = (res: { status: number; body: Record<string, unknown> }) => {
  const { reference: _r, logid: _l, ...rest } = res.body;
  return { status: res.status, body: rest };
};

describe("the module quiz page's routes", () => {
  let app: INestApplication;
  const bearer = (organisationid: string, permissions: readonly string[] = ORGANISATION_ADMIN_PERMISSIONS_20261002) =>
    `Bearer ${sign({ jti: "test-jti", lmsuserid: "oa", lmsuserroles: [Role.organisationadmin], permissions, organisationid, isplatform: false }, Config.fortyk.api.applicationsecret, { expiresIn: "5m" })}`;
  const asX = bearer(X);
  const asY = bearer(Y);
  const call = (method: "get" | "put", path: string, body?: object, token = asX) =>
    request(app.getHttpServer())[method](path).set("Authorization", token).set("Connection", "close").send(body);

  beforeAll(async () => {
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    const moduleRef = await Test.createTestingModule({ imports: [LevelModule], providers: [JwtAccessStrategy] }).compile();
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

  describe("GET /level/quiz/content/:levelid", () => {
    it("GET /level/quiz/content/:levelid returns the module, the curriculum it counts toward, its questions in order and its lessons in order (Khmer text intact)", async () => {
      const res = await call("get", `/level/quiz/content/${V}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        error: false,
        data: {
          levelid: V,
          levelname: "កម្រិត ក",
          levelstatus: true,
          quiz_points: 30,
          passing_points: 10,
          points: 130,
          gradeid: G,
          gradename: "ថ្នាក់ ក",
          curriculumid: C,
          curriculumname: "ភាសាខ្មែរ",
          questions: [
            { id: LQ2, status: false, order: 1, questionid: Q2, questionidentifier: "q-002", questiontext: "Two?", templatetypeid: 2, questionstatus: false, isdeleted: false, lesson: null },
            { id: LQ1, status: true, order: 2, questionid: Q1, questionidentifier: "សំណួរ-001", questiontext: "តើអ្វីជាមួយ?", templatetypeid: 1, questionstatus: true, isdeleted: false, lesson: { lessonid: L1, lessonname: "មេរៀន ក" } },
            { id: LQ3, status: true, order: 3, questionid: Q3, questionidentifier: "q-003", questiontext: "Three?", templatetypeid: 1, questionstatus: true, isdeleted: true, lesson: null },
          ],
          lessons: [
            { lessonid: L2, lessonname: "Lesson two", lessonorder: 1, lessonstatus: true },
            { lessonid: L1, lessonname: "មេរៀន ក", lessonorder: 2, lessonstatus: true },
            { lessonid: L4, lessonname: "មេរៀន ឃ", lessonorder: 4, lessonstatus: false },
          ],
        },
      });
    });
    it("lists a switched-off link with its status, and a question deleted in the bank with its deleted flag", async () => {
      const data = (await call("get", `/level/quiz/content/${V}`)).body.data;
      expect(data.questions.find((q: { id: string }) => q.id === LQ2)).toMatchObject({ status: false });
      expect(data.questions.find((q: { id: string }) => q.id === LQ3)).toMatchObject({ isdeleted: true, questionid: Q3 });
    });
    it("leaves out a lesson that is deleted, by either mark, and a lesson of another module", async () => {
      db.tables.lessons.find((l) => l.lessonid === L2)!.deleted_at = new Date("2026-12-01T00:00:00.000Z");
      const data = (await call("get", `/level/quiz/content/${V}`)).body.data;
      expect(data.lessons.map((l: { lessonid: string }) => l.lessonid)).toEqual([L1, L4]);
    });
    it("names a tie to a lesson of another module, and reads a tie to another organisation's lesson as no lesson", async () => {
      linkOf(LQ2).lessonid = LB;
      linkOf(LQ3).lessonid = LY;
      const data = (await call("get", `/level/quiz/content/${V}`)).body.data;
      expect(data.questions.find((q: { id: string }) => q.id === LQ2).lesson).toEqual({ lessonid: LB, lessonname: "Lesson of the other module" });
      expect(data.questions.find((q: { id: string }) => q.id === LQ3).lesson).toBeNull();
      expect(JSON.stringify(data)).not.toMatch(/Other lesson/);
    });
    it("shows no text of a question another organisation owns, and still lists the link", async () => {
      linkOf(LQ3).questionid = QY;
      const res = await call("get", `/level/quiz/content/${V}`);
      expect(res.status).toBe(200);
      expect(res.body.data.questions[2]).toEqual({ id: LQ3, status: true, order: 3, questionid: QY, questionidentifier: null, questiontext: null, templatetypeid: null, questionstatus: null, isdeleted: null, lesson: null });
      expect(JSON.stringify(res.body)).not.toMatch(/Other organisation|other-q/);
    });
    it("reads the questions and the links once for the whole module, not once per row", async () => {
      jest.spyOn(questions, "findAll");
      jest.spyOn(levelquizquestions, "findAll");
      jest.spyOn(lessons, "findAll");
      const calls = async () => {
        (questions.findAll as unknown as jest.Mock).mockClear();
        (levelquizquestions.findAll as unknown as jest.Mock).mockClear();
        (lessons.findAll as unknown as jest.Mock).mockClear();
        expect((await call("get", `/level/quiz/content/${V}`)).status).toBe(200);
        return [(questions.findAll as unknown as jest.Mock).mock.calls.length, (levelquizquestions.findAll as unknown as jest.Mock).mock.calls.length, (lessons.findAll as unknown as jest.Mock).mock.calls.length];
      };
      const few = await calls();
      linkOf(LQ2).lessonid = L2;
      linkOf(LQ3).lessonid = L4;
      db.add("levelquizquestions", { levelquizquestionid: id(41), levelid: V, questionid: Q1, levelquizquestionorder: 9, levelquizquestionstatus: true, lessonid: L2 });
      expect(await calls()).toEqual(few);
      expect(few.slice(0, 2)).toEqual([1, 1]);
    });
    it("another organisation's level and a missing one are both 404 with the same body, and nothing of the other level is returned", async () => {
      const missing = await call("get", `/level/quiz/content/${MISSING}`);
      const other = await call("get", `/level/quiz/content/${VY}`);
      expect(missing.status).toBe(404);
      expect(other.status).toBe(404);
      expect(said(other)).toEqual(said(missing));
      expect(JSON.stringify(other.body)).not.toMatch(/Other/);
      // and it is the other organisation's own to read
      const own = await call("get", `/level/quiz/content/${VY}`, undefined, asY);
      expect(own.status).toBe(200);
      expect(own.body.data.questions.map((q: { id: string }) => q.id)).toEqual([LQY]);
    });
    it("a level that is deleted is 404, an id that is not an id is 400, and a caller without the view permission is 403", async () => {
      db.tables.levels.find((l) => l.levelid === V2)!.isdeleted = true;
      expect((await call("get", `/level/quiz/content/${V2}`)).status).toBe(404);
      expect((await call("get", "/level/quiz/content/not-an-id")).status).toBe(400);
      expect((await call("get", `/level/quiz/content/${V}`, undefined, bearer(X, ["view_lesson"]))).status).toBe(403);
    });
  });

  describe("PUT /level/quiz/question/setlesson/:levelquizquestionid", () => {
    const put = (linkid: string, lessonid: unknown, token = asX) => call("put", `/level/quiz/question/setlesson/${linkid}`, { lessonid }, token);

    it("clears a tie when the lesson is null", async () => {
      expect(linkOf(LQ1).lessonid).toBe(L1);
      const res = await put(LQ1, null);
      expect(res.status).toBe(200);
      expect(linkOf(LQ1).lessonid).toBeNull();
      expect((await call("get", `/level/quiz/content/${V}`)).body.data.questions.find((q: { id: string }) => q.id === LQ1).lesson).toBeNull();
    });
    it("accepts a lesson of the same module", async () => {
      const res = await put(LQ2, L2);
      expect(res.status).toBe(200);
      expect(linkOf(LQ2).lessonid).toBe(L2);
    });
    it("refuses a lesson of another module of the same curriculum, on lessonid, and writes nothing", async () => {
      const before = db.snapshot();
      const res = await put(LQ1, LB);
      expect(res.status).toBe(400);
      expect(res.body.fields).toEqual([{ field: "lessonid", message: "That lesson is not in this module." }]);
      expect(db.snapshot()).toEqual(before);
    });
    it("refuses a lesson of the same module that is deleted (isdeleted), on lessonid, and writes nothing", async () => {
      const before = db.snapshot();
      const res = await put(LQ1, L3);
      expect(res.status).toBe(400);
      expect(res.body.fields).toEqual([{ field: "lessonid", message: "That lesson has been deleted." }]);
      expect(db.snapshot()).toEqual(before);
    });
    it("refuses a lesson of the same module that is deleted (deleted_at), on lessonid, and writes nothing", async () => {
      db.tables.lessons.find((l) => l.lessonid === L2)!.deleted_at = new Date("2026-12-01T00:00:00.000Z");
      const before = db.snapshot();
      const res = await put(LQ1, L2);
      expect(res.status).toBe(400);
      expect(res.body.fields).toEqual([{ field: "lessonid", message: "That lesson has been deleted." }]);
      expect(db.snapshot()).toEqual(before);
    });
    it("a lesson that is left out of the body is 400, not a clear", async () => {
      const before = db.snapshot();
      const res = await call("put", `/level/quiz/question/setlesson/${LQ1}`, {});
      expect(res.status).toBe(400);
      expect(db.snapshot()).toEqual(before);
    });
    it("another organisation's link and another organisation's lesson are refused as an absent one is, and a clear needs the link to be the caller's", async () => {
      const before = db.snapshot();
      expect(said(await put(LQY, null))).toEqual(said(await put(MISSING, null)));
      expect((await put(LQY, null)).status).toBe(400);
      expect((await put(LQ1, LY)).status).toBe(404);
      expect(db.snapshot()).toEqual(before);
    });
  });
});
