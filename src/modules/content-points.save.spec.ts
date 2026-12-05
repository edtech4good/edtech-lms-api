import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { Config, Logger } from "src/config";
import { ORGANISATION_ADMIN_PERMISSIONS_20261002 } from "src/db/frozen/organisation-admin-20261002";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { ContentFake } from "src/test-support/content-fake";
import { LessonController } from "./lesson/lesson.controller";
import { LevelController } from "./level/level.controller";

/**
 * The create and update of a lesson and of a level save the points the author sends. A points field that is absent is the
 * default on a create and the stored value on an update; each is a whole number from 0 to 100000, a lesson's total is at least 1,
 * and a lesson's pass mark is never more than its total (the stored value stands in for one that is not sent). Driven over real
 * HTTP through the real guards, controllers, validators and business classes over an in-memory copy of the content tables.
 */
const tokenExists = jest.fn();
jest.mock("src/business/token.business", () => ({
  ...jest.requireActual("src/business/token.business"),
  TokenBusiness: jest.fn().mockImplementation(() => ({
    tokenExists,
    validateStaffAccessToken: (...args: unknown[]) => tokenExists(...args),
  })),
}));

const PASS_MARK_MESSAGE = "The pass mark can't be more than the lesson's total points.";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CURRICULUM = id(1), GRADE = id(2), LEVEL = id(3), LESSON = id(4);
const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };
const token = `Bearer ${sign(
  { jti: "test-jti", lmsuserid: "p", lmsuserroles: [Role.superadmin], permissions: ["superadmin", ...ORGANISATION_ADMIN_PERMISSIONS_20261002], organisationid: null, isplatform: true },
  Config.fortyk.api.applicationsecret,
  { expiresIn: "5m" },
)}`;

describe("the points a lesson or level is saved with", () => {
  let app: INestApplication;
  const send = (method: "post" | "put", path: string, body: object) => request(app.getHttpServer())[method](path).set("Authorization", token).send(body);
  const row = (table: "lessons" | "levels" | "grades", key: string, rowid: string) => db.tables[table].find((r) => r[key] === rowid)!;
  const lessonBody = (over: object = {}) => ({ lessonname: "មេរៀនទីមួយ", lessonorder: 1, levelid: LEVEL, ...over });
  const levelBody = (over: object = {}) => ({ levelname: "កម្រិតទីមួយ", levelorder: 1, gradeid: GRADE, ...over });

  beforeAll(async () => {
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot({ ttl: 60, limit: 1000 })],
      controllers: [LevelController, LessonController],
      providers: [JwtAccessStrategy],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
  });
  afterAll(async () => app.close());

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    tokenExists.mockResolvedValue(true);
    db.install();
    jest.spyOn(dbinstance.getdbinstance(), "transaction").mockResolvedValue(transaction as never);
    db.add("curriculums", { curriculumid: CURRICULUM, curriculumname: "c", curriculumstatus: true });
    db.add("grades", { gradeid: GRADE, curriculumid: CURRICULUM, gradename: "ថ្នាក់", gradeorder: 1, gradestatus: true, points: 100 });
    db.add("levels", { levelid: LEVEL, gradeid: GRADE, levelname: "កម្រិត", levelorder: 1, levelstatus: true, quiz_points: 30, passing_points: 12, points: 100 });
    db.add("lessons", { lessonid: LESSON, levelid: LEVEL, lessonname: "មេរៀន", lessonorder: 1, lessonstatus: true, total_points: 100, passing_points: 80 });
  });

  describe("a lesson update", () => {
    it("keeps the stored points when none are sent", async () => {
      const res = await send("put", `/lesson/${LESSON}`, lessonBody({ lessonname: "មេរៀនថ្មី" }));
      expect(res.status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ lessonname: "មេរៀនថ្មី", total_points: 100, passing_points: 80 });
    });

    it("keeps the stored value of a field that is not sent, and saves the one that is", async () => {
      expect((await send("put", `/lesson/${LESSON}`, lessonBody({ passing_points: 60 }))).status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ total_points: 100, passing_points: 60 });
      expect((await send("put", `/lesson/${LESSON}`, lessonBody({ total_points: 90 }))).status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ total_points: 90, passing_points: 60 });
    });

    it("saves the points sent and recomputes the level and the grade", async () => {
      const res = await send("put", `/lesson/${LESSON}`, lessonBody({ total_points: 40, passing_points: 20 }));
      expect(res.status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ total_points: 40, passing_points: 20 });
      expect(row("levels", "levelid", LEVEL).points).toBe(40);
      expect(row("grades", "gradeid", GRADE).points).toBe(40);
    });

    it("refuses a pass mark above the total, whichever of the two is sent, and writes nothing", async () => {
      const cases: [string, object][] = [
        ["both sent", { total_points: 50, passing_points: 60 }],
        ["only the total sent, below the stored pass mark", { total_points: 70 }],
        ["only the pass mark sent, above the stored total", { passing_points: 101 }],
      ];
      for (const [, over] of cases) {
        const before = db.snapshot();
        const res = await send("put", `/lesson/${LESSON}`, lessonBody(over));
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "passing_points", message: PASS_MARK_MESSAGE }]);
        expect(db.snapshot()).toEqual(before);
      }
    });

    it("refuses a pass mark over the largest even when the stored total is larger (the bound stands on its own, not only behind the total)", async () => {
      row("lessons", "lessonid", LESSON).total_points = 200000;
      const before = db.snapshot();
      const res = await send("put", `/lesson/${LESSON}`, lessonBody({ passing_points: 100001 }));
      expect(res.status).toBe(400);
      expect(db.snapshot()).toEqual(before);
    });

    it("allows a pass mark equal to the total", async () => {
      expect((await send("put", `/lesson/${LESSON}`, lessonBody({ total_points: 80 }))).status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ total_points: 80, passing_points: 80 });
    });

    it.each([
      ["a negative pass mark", { passing_points: -1 }],
      ["a fractional pass mark", { passing_points: 2.5 }],
      ["a pass mark over the largest", { passing_points: 100001 }],
      ["a negative total", { total_points: -1 }],
      ["a fractional total", { total_points: 2.5 }],
      ["a total over the largest", { total_points: 100001 }],
      ["a total of 0", { total_points: 0 }],
    ])("refuses %s", async (_label, over) => {
      const before = db.snapshot();
      const res = await send("put", `/lesson/${LESSON}`, lessonBody(over));
      expect(res.status).toBe(400);
      expect(db.snapshot()).toEqual(before);
    });
  });

  describe("a lesson create", () => {
    it("uses the points sent", async () => {
      const res = await send("post", "/lesson/create", lessonBody({ lessonname: "មេរៀនទីពីរ", lessonorder: 2, total_points: 60, passing_points: 20 }));
      expect(res.status).toBe(200);
      expect(db.createdIn("lessons").slice(-1)[0]).toMatchObject({ lessonname: "មេរៀនទីពីរ", total_points: 60, passing_points: 20 });
    });

    it("uses 100 and 0 when none are sent", async () => {
      const res = await send("post", "/lesson/create", lessonBody({ lessonname: "មេរៀនទីបី", lessonorder: 3 }));
      expect(res.status).toBe(200);
      expect(db.createdIn("lessons").slice(-1)[0]).toMatchObject({ total_points: 100, passing_points: 0 });
    });

    it("refuses a pass mark above the total, also when the total is the default, and writes nothing", async () => {
      for (const over of [{ total_points: 50, passing_points: 60 }, { passing_points: 101 }]) {
        const res = await send("post", "/lesson/create", lessonBody({ lessonname: "មេរៀនទីបួន", lessonorder: 4, ...over }));
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "passing_points", message: PASS_MARK_MESSAGE }]);
      }
      expect(db.createdIn("lessons")).toHaveLength(0);
    });

    it.each([
      ["a negative pass mark", { passing_points: -1 }],
      ["a fractional pass mark", { passing_points: 2.5 }],
      ["a pass mark over the largest", { passing_points: 100001 }],
      ["a total of 0", { total_points: 0 }],
      ["a fractional total", { total_points: 2.5 }],
      ["a total over the largest", { total_points: 100001 }],
    ])("refuses %s", async (_label, over) => {
      const res = await send("post", "/lesson/create", lessonBody({ lessonname: "មេរៀនទីប្រាំ", lessonorder: 5, ...over }));
      expect(res.status).toBe(400);
      expect(db.createdIn("lessons")).toHaveLength(0);
    });
  });

  describe("a level update", () => {
    it("keeps the stored points when none are sent", async () => {
      const res = await send("put", `/level/${LEVEL}`, levelBody({ levelname: "កម្រិតថ្មី" }));
      expect(res.status).toBe(200);
      expect(row("levels", "levelid", LEVEL)).toMatchObject({ levelname: "កម្រិតថ្មី", quiz_points: 30, passing_points: 12 });
    });

    it("saves the points sent, and the level and grade are recomputed", async () => {
      // the stored totals are stale, so a recompute shows
      row("levels", "levelid", LEVEL).points = 1;
      row("grades", "gradeid", GRADE).points = 1;
      const res = await send("put", `/level/${LEVEL}`, levelBody({ quiz_points: 25, passing_points: 5 }));
      expect(res.status).toBe(200);
      expect(row("levels", "levelid", LEVEL)).toMatchObject({ quiz_points: 25, passing_points: 5 });
      // the level quiz has no active question, so its points are not counted: the lesson's 100 stand
      expect(row("levels", "levelid", LEVEL).points).toBe(100);
      expect(row("grades", "gradeid", GRADE).points).toBe(100);
    });

    it("keeps the stored value of a field that is not sent", async () => {
      expect((await send("put", `/level/${LEVEL}`, levelBody({ passing_points: 0 }))).status).toBe(200);
      expect(row("levels", "levelid", LEVEL)).toMatchObject({ quiz_points: 30, passing_points: 0 });
    });

    it.each([
      ["a negative quiz points", { quiz_points: -1 }],
      ["a fractional quiz points", { quiz_points: 2.5 }],
      ["a quiz points over the largest", { quiz_points: 100001 }],
      ["a negative pass mark", { passing_points: -1 }],
      ["a fractional pass mark", { passing_points: 2.5 }],
      ["a pass mark over the largest", { passing_points: 100001 }],
    ])("refuses %s", async (_label, over) => {
      const before = db.snapshot();
      const res = await send("put", `/level/${LEVEL}`, levelBody(over));
      expect(res.status).toBe(400);
      expect(db.snapshot()).toEqual(before);
    });
  });

  describe("a level create", () => {
    it("uses the points sent", async () => {
      const res = await send("post", "/level/create", levelBody({ levelname: "កម្រិតទីពីរ", levelorder: 2, quiz_points: 25, passing_points: 5 }));
      expect(res.status).toBe(200);
      expect(db.createdIn("levels").slice(-1)[0]).toMatchObject({ quiz_points: 25, passing_points: 5 });
    });

    it("uses 100 and 0 when none are sent", async () => {
      const res = await send("post", "/level/create", levelBody({ levelname: "កម្រិតទីបី", levelorder: 3 }));
      expect(res.status).toBe(200);
      expect(db.createdIn("levels").slice(-1)[0]).toMatchObject({ quiz_points: 100, passing_points: 0 });
    });

    it.each([
      ["a negative quiz points", { quiz_points: -1 }],
      ["a fractional pass mark", { passing_points: 2.5 }],
      ["a quiz points over the largest", { quiz_points: 100001 }],
    ])("refuses %s", async (_label, over) => {
      const res = await send("post", "/level/create", levelBody({ levelname: "កម្រិតទីបួន", levelorder: 4, ...over }));
      expect(res.status).toBe(400);
      expect(db.createdIn("levels")).toHaveLength(0);
    });
  });

  describe("numbers sent as strings and the accepted edges", () => {
    it("refuses a points field sent as a string, on every route, and writes nothing", async () => {
      const lessonCases: object[] = [{ total_points: "50", passing_points: "80" }, { total_points: "50" }, { passing_points: "20" }];
      const levelCases: object[] = [{ quiz_points: "25" }, { passing_points: "5" }];
      for (const over of lessonCases) {
        const before = db.snapshot();
        expect((await send("put", `/lesson/${LESSON}`, lessonBody(over))).status).toBe(400);
        expect(db.snapshot()).toEqual(before);
        expect((await send("post", "/lesson/create", lessonBody({ lessonname: "មេរៀនទីប្រាំមួយ", lessonorder: 6, ...over }))).status).toBe(400);
        expect(db.createdIn("lessons")).toHaveLength(0);
      }
      for (const over of levelCases) {
        const before = db.snapshot();
        expect((await send("put", `/level/${LEVEL}`, levelBody(over))).status).toBe(400);
        expect(db.snapshot()).toEqual(before);
        expect((await send("post", "/level/create", levelBody({ levelname: "កម្រិតទីប្រាំ", levelorder: 5, ...over }))).status).toBe(400);
        expect(db.createdIn("levels")).toHaveLength(0);
      }
    });

    it.each([1, 100000])("saves a lesson total of %s", async (total) => {
      // a switched-on quiz shares the whole total, so a pass mark of 0 (80% of the total) is reachable
      db.add("lessonquizzes", { lessonquizid: "00000000-0000-4000-8000-0000000000e2", lessonid: LESSON, lessonquizname: "សំណួរ", lessonquizorder: 1, lessonquizstatus: true, points: 100 });
      expect((await send("put", `/lesson/${LESSON}`, lessonBody({ total_points: total, passing_points: 0 }))).status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ total_points: total, passing_points: 0 });
      const res = await send("post", "/lesson/create", lessonBody({ lessonname: "មេរៀនទីប្រាំពីរ", lessonorder: 7, total_points: total, passing_points: 0 }));
      expect(res.status).toBe(200);
      expect(db.createdIn("lessons").slice(-1)[0]).toMatchObject({ total_points: total, passing_points: 0 });
    });

    it("saves a lesson pass mark of 0 and a pass mark equal to the total", async () => {
      // a switched-on quiz shares the whole total, so the full total is reachable
      db.add("lessonquizzes", { lessonquizid: "00000000-0000-4000-8000-0000000000e1", lessonid: LESSON, lessonquizname: "សំណួរ", lessonquizorder: 1, lessonquizstatus: true, points: 100 });
      expect((await send("put", `/lesson/${LESSON}`, lessonBody({ total_points: 100, passing_points: 0 }))).status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ total_points: 100, passing_points: 0 });
      expect((await send("put", `/lesson/${LESSON}`, lessonBody({ total_points: 100000, passing_points: 100000 }))).status).toBe(200);
      expect(row("lessons", "lessonid", LESSON)).toMatchObject({ total_points: 100000, passing_points: 100000 });
    });

    it.each([0, 100000])("saves a level quiz points of %s", async (quiz) => {
      expect((await send("put", `/level/${LEVEL}`, levelBody({ quiz_points: quiz, passing_points: 0 }))).status).toBe(200);
      expect(row("levels", "levelid", LEVEL)).toMatchObject({ quiz_points: quiz, passing_points: 0 });
      const res = await send("post", "/level/create", levelBody({ levelname: "កម្រិតទីប្រាំមួយ", levelorder: 6, quiz_points: quiz, passing_points: 0 }));
      expect(res.status).toBe(200);
      expect(db.createdIn("levels").slice(-1)[0]).toMatchObject({ quiz_points: quiz, passing_points: 0 });
    });
  });
});
