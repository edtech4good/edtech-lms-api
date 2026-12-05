import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { Config, Logger } from "src/config";
import { ORGANISATION_ADMIN_PERMISSIONS_20261002 } from "src/db/frozen/organisation-admin-20261002";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { ContentFake } from "src/test-support/content-fake";
import { LessonModule } from "./lesson.module";

/**
 * A lesson's pass mark stays reachable. A learner earns the stored points of each switched-on learning item, practice and quiz;
 * switched-off rows hold none of the lesson's total. The even split counts only switched-on rows; a switched-off row that comes
 * back with no points shares the total again; and a switch-off, a delete or a raised pass mark that would leave a switched-on
 * lesson with a pass mark learners cannot reach is refused. Driven over real HTTP through the real guards, validators and business
 * classes, with the real points recompute; only the models, the token lookup and the cloud are replaced.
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
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [C, G, V, L1] = [id(1), id(2), id(3), id(4)];
const [LN1, PR1, PR2, QZ1, QZ2] = [id(11), id(13), id(14), id(15), id(16)];

const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };

type Table = "lessons" | "lessonlearnings" | "lessonpractices" | "lessonquizzes";
const KEYS = { lessons: "lessonid", lessonlearnings: "lessonlearningid", lessonpractices: "lessonpracticeid", lessonquizzes: "lessonquizid" } as const;
const STATUS = { lessonlearnings: "lessonlearningstatus", lessonpractices: "lessonpracticestatus", lessonquizzes: "lessonquizstatus" } as const;

/** A lesson as the importer leaves it: 100 points shared 20 / 40 / 40 over one learning item, one practice and one quiz, all on. */
const seed = () => {
  db.add("organisations", { organisationid: X, brandingconfig: null });
  db.add("curriculums", { curriculumid: C, curriculumname: "ភាសាខ្មែរ", organisationid: X, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: G, curriculumid: C, gradename: "ថ្នាក់ ក", gradeorder: 1, gradestatus: true, isdeleted: false, points: 0 });
  db.add("levels", { levelid: V, gradeid: G, levelname: "កម្រិត ក", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 0 });
  db.add("lessons", { lessonid: L1, levelid: V, lessonname: "មេរៀន ក", lessondescription: "ពិពណ៌នា", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0, learning_points: 20, practices_points: 40, quizzes_points: 40, brick_points: 33 });
  db.add("lessonlearnings", { lessonlearningid: LN1, lessonid: L1, lessonlearningname: "ការរៀន ១", lessonlearningdescription: "d", lessonlearningorder: 1, lessonlearningstatus: true, lessonlearningtype: "video", documentid: null, points: 20 });
  db.add("lessonpractices", { lessonpracticeid: PR1, lessonid: L1, lessonpracticename: "ការអនុវត្ត ១", lessonpracticedescription: "d", lessonpracticeorder: 1, lessonpracticestatus: true, points: 40 });
  db.add("lessonquizzes", { lessonquizid: QZ1, lessonid: L1, lessonquizname: "សំណួរ ១", lessonquizdescription: "d", lessonquizorder: 1, lessonquizstatus: true, points: 40 });
};
const rowOf = (table: Table, rowid: string) => db.tables[table].find((r) => r[KEYS[table]] === rowid)!;
const setLesson = (over: Record<string, unknown>) => Object.assign(rowOf("lessons", L1), over);
const setStatus = (table: Exclude<Table, "lessons">, rowid: string, on: boolean) => {
  rowOf(table, rowid)[STATUS[table]] = on;
};
const addRow = (table: Exclude<Table, "lessons">, rowid: string, on: boolean, points: number, order: number) => {
  if (table === "lessonlearnings") db.add(table, { lessonlearningid: rowid, lessonid: L1, lessonlearningname: `ការរៀន ${order}`, lessonlearningdescription: "d", lessonlearningorder: order, lessonlearningstatus: on, lessonlearningtype: "video", documentid: null, points });
  if (table === "lessonpractices") db.add(table, { lessonpracticeid: rowid, lessonid: L1, lessonpracticename: `ការអនុវត្ត ${order}`, lessonpracticedescription: "d", lessonpracticeorder: order, lessonpracticestatus: on, points });
  if (table === "lessonquizzes") db.add(table, { lessonquizid: rowid, lessonid: L1, lessonquizname: `សំណួរ ${order}`, lessonquizdescription: "d", lessonquizorder: order, lessonquizstatus: on, points });
};
const points = (ids: Array<[Table, string]>) => ids.map(([t, i]) => rowOf(t, i).points);

describe("a lesson's pass mark stays reachable", () => {
  let app: INestApplication;
  const token = `Bearer ${sign({ jti: "test-jti", lmsuserid: "oa", lmsuserroles: [Role.organisationadmin], permissions: ORGANISATION_ADMIN_PERMISSIONS_20261002, organisationid: X, isplatform: false }, Config.fortyk.api.applicationsecret, { expiresIn: "5m" })}`;
  const call = (method: "post" | "put" | "patch" | "delete", path: string, body?: object) => request(app.getHttpServer())[method](path).set("Authorization", token).set("Connection", "close").send(body);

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

  describe("the even split counts only the switched-on rows", () => {
    it("a lesson with a switched-off practice shares its total over the switched-on rows alone", async () => {
      addRow("lessonpractices", PR2, false, 40, 2);
      expect((await call("patch", `/lesson/${L1}`, { total_points: 50 })).status).toBe(200);
      // three switched-on rows: 16 each, the remainder (2) goes to the quiz; the switched-off practice holds none
      expect(points([["lessonlearnings", LN1], ["lessonpractices", PR1], ["lessonpractices", PR2], ["lessonquizzes", QZ1]])).toEqual([16, 16, 0, 18]);
    });
    it("the remainder goes to a switched-on quiz, never to a switched-off one (which is first among the rows here)", async () => {
      addRow("lessonquizzes", QZ2, false, 40, 2);
      db.tables.lessonquizzes.reverse();
      expect((await call("patch", `/lesson/${L1}`, { total_points: 50 })).status).toBe(200);
      expect(points([["lessonquizzes", QZ1], ["lessonquizzes", QZ2]])).toEqual([18, 0]);
    });
    it("with no switched-on quiz the remainder goes to the last switched-on practice, then to the last switched-on learning item", async () => {
      setStatus("lessonquizzes", QZ1, false);
      expect((await call("patch", `/lesson/${L1}`, { total_points: 11 })).status).toBe(200);
      expect(points([["lessonlearnings", LN1], ["lessonpractices", PR1], ["lessonquizzes", QZ1]])).toEqual([5, 6, 0]);
      setStatus("lessonpractices", PR1, false);
      expect((await call("patch", `/lesson/${L1}`, { total_points: 12 })).status).toBe(200);
      expect(points([["lessonlearnings", LN1], ["lessonpractices", PR1], ["lessonquizzes", QZ1]])).toEqual([12, 0, 0]);
    });
    it("with no switched-on row nothing is shared: every row holds 0", async () => {
      setStatus("lessonlearnings", LN1, false);
      setStatus("lessonpractices", PR1, false);
      setStatus("lessonquizzes", QZ1, false);
      expect((await call("patch", `/lesson/${L1}`, { total_points: 50 })).status).toBe(200);
      expect(points([["lessonlearnings", LN1], ["lessonpractices", PR1], ["lessonquizzes", QZ1]])).toEqual([0, 0, 0]);
      expect(rowOf("lessons", L1)).toMatchObject({ brick_points: 0, learning_points: 0, practices_points: 0, quizzes_points: 0 });
    });
    it("the points the lesson records for each kind are the switched-on rows' shares", async () => {
      addRow("lessonpractices", PR2, false, 40, 2);
      expect((await call("patch", `/lesson/${L1}`, { total_points: 50 })).status).toBe(200);
      expect(rowOf("lessons", L1)).toMatchObject({ brick_points: 16, learning_points: 16, practices_points: 16, quizzes_points: 18 });
    });
  });

  describe("switching a row on re-splits only when it holds no points", () => {
    it.each([
      ["lessonlearnings", "lessonlearningid", "/lesson/learning/activate/", id(21)],
      ["lessonpractices", "lessonpracticeid", "/lesson/practice/activate/", id(22)],
      ["lessonquizzes", "lessonquizid", "/lesson/quiz/activate/", id(23)],
    ] as const)("%s: a switched-off row with 0 points shares the total again when it comes back", async (table, _key, path, rowid) => {
      addRow(table, rowid, false, 0, 9);
      expect((await call("put", `${path}${rowid}`)).status).toBe(200);
      expect(rowOf(table, rowid)[STATUS[table]]).toBe(true);
      // four switched-on rows share 100: 25 each
      expect(points([["lessonlearnings", LN1], ["lessonpractices", PR1], ["lessonquizzes", QZ1], [table, rowid]])).toEqual([25, 25, 25, 25]);
    });
    it.each([
      ["lessonlearnings", "/lesson/learning/activate/", id(21)],
      ["lessonpractices", "/lesson/practice/activate/", id(22)],
      ["lessonquizzes", "/lesson/quiz/activate/", id(23)],
    ] as const)("%s: a switched-off row that still holds points keeps every row's points when it comes back", async (table, path, rowid) => {
      addRow(table, rowid, false, 30, 9);
      expect((await call("put", `${path}${rowid}`)).status).toBe(200);
      expect(rowOf("lessonlearnings", LN1).points).toBe(20);
      expect(rowOf("lessonpractices", PR1).points).toBe(40);
      expect(rowOf("lessonquizzes", QZ1).points).toBe(40);
      expect(rowOf(table, rowid).points).toBe(30);
    });
    it("switching a row on that is already on does not share the points again", async () => {
      rowOf("lessonpractices", PR1).points = 0;
      expect((await call("put", `/lesson/practice/activate/${PR1}`)).status).toBe(200);
      expect(rowOf("lessonpractices", PR1).points).toBe(0);
    });
    it("switching a row off keeps every row's points", async () => {
      addRow("lessonpractices", PR2, true, 40, 2);
      setLesson({ total_points: 140, passing_points: 50 });
      expect((await call("put", `/lesson/practice/deactivate/${PR2}`)).status).toBe(200);
      expect(points([["lessonlearnings", LN1], ["lessonpractices", PR1], ["lessonpractices", PR2], ["lessonquizzes", QZ1]])).toEqual([20, 40, 40, 40]);
    });
  });

  describe("a change that would leave the pass mark out of reach is refused", () => {
    const untouched = () => db.snapshot();

    describe("switching a row off", () => {
      it("a practice: refused on the practice id, with the lesson's name, what learners could still earn, the pass mark and what to do", async () => {
        const before = untouched();
        const res = await call("put", `/lesson/practice/deactivate/${PR1}`);
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "lessonpracticeid", message: "មេរៀន ក would only give learners 60 points, below its pass mark of 80. Lower the pass mark first, or keep this practice on." }]);
        expect(db.snapshot()).toEqual(before);
      });
      it("a quiz: refused on the quiz id", async () => {
        const res = await call("put", `/lesson/quiz/deactivate/${QZ1}`);
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "lessonquizid", message: "មេរៀន ក would only give learners 60 points, below its pass mark of 80. Lower the pass mark first, or keep this quiz on." }]);
        expect(rowOf("lessonquizzes", QZ1).lessonquizstatus).toBe(true);
      });
      it("a learning item: refused on the item id, against the lesson's own pass mark", async () => {
        setLesson({ passing_points: 90 });
        const res = await call("put", `/lesson/learning/deactivate/${LN1}`);
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "lessonlearningid", message: "មេរៀន ក would only give learners 80 points, below its pass mark of 90. Lower the pass mark first, or keep this learning item on." }]);
        expect(rowOf("lessonlearnings", LN1).lessonlearningstatus).toBe(true);
      });
      it("is allowed while what is left still meets the pass mark exactly", async () => {
        expect((await call("put", `/lesson/learning/deactivate/${LN1}`)).status).toBe(200);
        expect(rowOf("lessonlearnings", LN1).lessonlearningstatus).toBe(false);
      });
      it("is allowed once the pass mark is lowered first", async () => {
        expect((await call("put", `/lesson/practice/deactivate/${PR1}`)).status).toBe(400);
        expect((await call("patch", `/lesson/${L1}`, { passing_points: 60 })).status).toBe(200);
        expect((await call("put", `/lesson/practice/deactivate/${PR1}`)).status).toBe(200);
      });
      it("counts only the switched-on rows: a switched-off row's stored points are not reachable", async () => {
        addRow("lessonquizzes", QZ2, false, 40, 2);
        // learning 20 + practice 40 + quiz 40 on; the off quiz adds nothing, so switching the on quiz off leaves 60
        expect((await call("put", `/lesson/quiz/deactivate/${QZ1}`)).status).toBe(400);
      });
      it("is never refused for a lesson that is switched off", async () => {
        setLesson({ lessonstatus: false });
        expect((await call("put", `/lesson/practice/deactivate/${PR1}`)).status).toBe(200);
        expect(rowOf("lessonpractices", PR1).lessonpracticestatus).toBe(false);
      });
      it("is never refused for a row that is already off", async () => {
        setStatus("lessonpractices", PR1, false);
        expect((await call("put", `/lesson/practice/deactivate/${PR1}`)).status).toBe(200);
      });
    });

    describe("deleting a switched-on row", () => {
      it("is allowed while another switched-on row remains, because they share the whole total after the re-split", async () => {
        expect((await call("delete", `/lesson/practice/${PR1}`)).status).toBe(200);
        expect(db.tables.lessonpractices.some((r) => r.lessonpracticeid === PR1)).toBe(false);
        // two switched-on rows share 100: 50 each, so the pass mark of 80 is reachable
        expect(points([["lessonlearnings", LN1], ["lessonquizzes", QZ1]])).toEqual([50, 50]);
      });
      it("is refused when it is the last switched-on row, on the row's id, and nothing is deleted", async () => {
        setStatus("lessonlearnings", LN1, false);
        setStatus("lessonquizzes", QZ1, false);
        const before = untouched();
        const res = await call("delete", `/lesson/practice/${PR1}`);
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "lessonpracticeid", message: "មេរៀន ក would only give learners 0 points, below its pass mark of 80. Lower the pass mark first, or keep this practice." }]);
        expect(db.snapshot()).toEqual(before);
      });
      it.each([
        ["quiz", "lessonquizid", "/lesson/quiz/", QZ1, "lessonlearnings", LN1, "lessonpractices", PR1],
        ["learning item", "lessonlearningid", "/lesson/learning/", LN1, "lessonquizzes", QZ1, "lessonpractices", PR1],
      ] as const)("is refused for a last switched-on %s", async (step, field, path, rowid, t1, i1, t2, i2) => {
        setStatus(t1, i1, false);
        setStatus(t2, i2, false);
        const res = await call("delete", `${path}${rowid}`);
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field, message: `មេរៀន ក would only give learners 0 points, below its pass mark of 80. Lower the pass mark first, or keep this ${step}.` }]);
      });
      it("is allowed once the pass mark is not needed: a lesson that is switched off", async () => {
        setStatus("lessonlearnings", LN1, false);
        setStatus("lessonquizzes", QZ1, false);
        setLesson({ lessonstatus: false });
        expect((await call("delete", `/lesson/practice/${PR1}`)).status).toBe(200);
      });
      it("is never refused for a switched-off row", async () => {
        addRow("lessonpractices", PR2, false, 0, 2);
        expect((await call("delete", `/lesson/practice/${PR2}`)).status).toBe(200);
        // removing a row is a structure change: the three switched-on rows share 100 again (33, 33 and the remainder to the quiz)
        expect(points([["lessonlearnings", LN1], ["lessonpractices", PR1], ["lessonquizzes", QZ1]])).toEqual([33, 33, 34]);
      });
    });

    describe("switching a lesson back on", () => {
      it("is refused on lessonid when its pass mark is out of reach, and the lesson stays off", async () => {
        setLesson({ lessonstatus: false });
        expect((await call("put", `/lesson/quiz/deactivate/${QZ1}`)).status).toBe(200);
        const before = untouched();
        const res = await call("put", `/lesson/activate/${L1}`);
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "lessonid", message: "មេរៀន ក would only give learners 60 points, below its pass mark of 80. Lower the pass mark or switch on more of its content first." }]);
        expect(db.snapshot()).toEqual(before);
      });
      it("is allowed for a lesson with no switched-on row, whatever its pass mark", async () => {
        db.tables.lessonlearnings = [];
        db.tables.lessonpractices = [];
        db.tables.lessonquizzes = [];
        setLesson({ lessonstatus: false, passing_points: 90 });
        expect((await call("put", `/lesson/activate/${L1}`)).status).toBe(200);
        expect(rowOf("lessons", L1).lessonstatus).toBe(true);
      });
      it("is allowed when the pass mark can be reached, and when the lesson is already on", async () => {
        setLesson({ lessonstatus: false });
        expect((await call("put", `/lesson/activate/${L1}`)).status).toBe(200);
        expect(rowOf("lessons", L1).lessonstatus).toBe(true);
        setStatus("lessonquizzes", QZ1, false);
        expect((await call("put", `/lesson/activate/${L1}`)).status).toBe(200);
      });
    });

    describe("the old full save of a practice or quiz", () => {
      const body = (table: string, points: number) =>
        table === "practice"
          ? { lessonid: L1, lessonpracticename: "ការអនុវត្ត ១", lessonpracticedescription: "d", points }
          : { lessonid: L1, lessonquizname: "សំណួរ ១", lessonquizdescription: "d", points };
      it.each([["practice", PR1, "lessonpracticeid"], ["quiz", QZ1, "lessonquizid"]] as const)("a %s given fewer points that leave the pass mark out of reach is refused, and nothing changes", async (kind, rowid, field) => {
        const before = untouched();
        const res = await call("put", `/lesson/${kind}/${rowid}`, body(kind, 10));
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field, message: `មេរៀន ក would only give learners 70 points, below its pass mark of 80. Lower the pass mark first, or keep this ${kind}'s points.` }]);
        expect(db.snapshot()).toEqual(before);
      });
      it.each([["practice", PR1, "lessonpractices"], ["quiz", QZ1, "lessonquizzes"]] as const)("a %s may lose points while the mark stays reachable, and may gain any", async (kind, rowid, table) => {
        expect((await call("put", `/lesson/${kind}/${rowid}`, body(kind, 20))).status).toBe(200);
        expect(rowOf(table, rowid).points).toBe(20);
        expect((await call("put", `/lesson/${kind}/${rowid}`, body(kind, 90))).status).toBe(200);
      });
      it("a switched-off practice may lose points", async () => {
        setStatus("lessonpractices", PR1, false);
        expect((await call("put", `/lesson/practice/${PR1}`, body("practice", 0))).status).toBe(200);
      });
    });

    describe("raising the pass mark", () => {
      beforeEach(() => {
        // the practice is off: only 60 points can be earned
        setStatus("lessonpractices", PR1, false);
      });
      it("PATCH /lesson/:lessonid above what learners can reach is refused on passing_points, and nothing changes", async () => {
        setLesson({ passing_points: 50 });
        const before = untouched();
        const res = await call("patch", `/lesson/${L1}`, { passing_points: 70 });
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "passing_points", message: "មេរៀន ក would only give learners 60 points, below its pass mark of 70. Lower the pass mark, or switch on more of its content." }]);
        expect(db.snapshot()).toEqual(before);
      });
      it("PUT /lesson/:lessonid is refused the same way", async () => {
        setLesson({ passing_points: 50 });
        const res = await call("put", `/lesson/${L1}`, { lessonname: "មេរៀន ក", lessondescription: "ពិពណ៌នា", levelid: V, lessonorder: 1, total_points: 100, passing_points: 70 });
        expect(res.status).toBe(400);
        expect(res.body.fields[0]).toMatchObject({ field: "passing_points" });
      });
      it("is allowed up to exactly what learners can reach", async () => {
        setLesson({ passing_points: 50 });
        expect((await call("patch", `/lesson/${L1}`, { passing_points: 60 })).status).toBe(200);
        expect(rowOf("lessons", L1).passing_points).toBe(60);
      });
      it("lowering the pass mark is never refused, even when it stays out of reach", async () => {
        setLesson({ passing_points: 90 });
        expect((await call("patch", `/lesson/${L1}`, { passing_points: 80 })).status).toBe(200);
      });
      it("a save that does not touch the pass mark is not judged", async () => {
        expect((await call("patch", `/lesson/${L1}`, { lessonname: "មេរៀនថ្មី" })).status).toBe(200);
      });
      it("a lesson that is switched off is not judged", async () => {
        setLesson({ lessonstatus: false, passing_points: 50 });
        expect((await call("patch", `/lesson/${L1}`, { passing_points: 90 })).status).toBe(200);
      });
      it("a changed total with the pass mark is judged on the re-split: the switched-on rows will share the whole new total", async () => {
        expect((await call("patch", `/lesson/${L1}`, { total_points: 200, passing_points: 190 })).status).toBe(200);
        expect(points([["lessonlearnings", LN1], ["lessonquizzes", QZ1]])).toEqual([100, 100]);
      });
      it("a pass mark of 0 means 80% of the total, so setting 0 is judged on 80: refused when only 60 can be earned", async () => {
        // the shape of an imported lesson with a pass mark of 60 and one practice off
        setLesson({ passing_points: 60 });
        const before = untouched();
        const res = await call("patch", `/lesson/${L1}`, { passing_points: 0 });
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field: "passing_points", message: "មេរៀន ក would only give learners 60 points, below its pass mark of 80. Lower the pass mark, or switch on more of its content." }]);
        expect(db.snapshot()).toEqual(before);
      });
      it("setting 0 is allowed when 80% of the total can be earned", async () => {
        setLesson({ passing_points: 60 });
        setStatus("lessonpractices", PR1, true);
        expect((await call("patch", `/lesson/${L1}`, { passing_points: 0 })).status).toBe(200);
      });
      it("a raised total with a pass mark of 0 is judged on the re-split total and is allowed", async () => {
        expect((await call("patch", `/lesson/${L1}`, { total_points: 200 })).status).toBe(200);
      });
      it("a lesson with no switched-on row is not judged: nothing can be completed whatever the pass mark", async () => {
        setStatus("lessonlearnings", LN1, false);
        setStatus("lessonquizzes", QZ1, false);
        setLesson({ passing_points: 5 });
        expect((await call("patch", `/lesson/${L1}`, { passing_points: 10 })).status).toBe(200);
        expect(rowOf("lessons", L1).passing_points).toBe(10);
      });
      it("a new lesson with no rows takes a bigger total and a pass mark of 90", async () => {
        db.tables.lessonlearnings = [];
        db.tables.lessonpractices = [];
        db.tables.lessonquizzes = [];
        expect((await call("patch", `/lesson/${L1}`, { total_points: 120 })).status).toBe(200);
        expect((await call("patch", `/lesson/${L1}`, { passing_points: 90 })).status).toBe(200);
        expect(rowOf("lessons", L1)).toMatchObject({ total_points: 120, passing_points: 90 });
      });
    });
  });
});
