import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { Config, Logger } from "src/config";
import { ORGANISATION_ADMIN_PERMISSIONS_20261002 } from "src/db/frozen/organisation-admin-20261002";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { questions } from "src/models/data-models/questions";
import { lessonlearnings } from "src/models/data-models/lessonlearnings";
import { lessonpractices } from "src/models/data-models/lessonpractices";
import { lessonquizzes } from "src/models/data-models/lessonquizzes";
import { documents } from "src/models/data-models/documents";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { pngBytes } from "src/test-support/synthetic-media";
import { ContentFake } from "src/test-support/content-fake";
import { DocumentController } from "../document/document.controller";
import { QuestionController } from "../question/question.controller";
import { LessonModule } from "./lesson.module";

/**
 * What the lesson page needs of central: a lesson's points are shared out again only when its structure or its total
 * changes; the create routes answer with the row they made; a learning item, practice, quiz and plan take a partial edit that
 * never touches points; a plan is switched on and off as a plan; a practice or quiz that still has questions is not deleted;
 * and one read returns the lesson with everything it holds. Driven over real HTTP through the real guards, validators and
 * business classes, with the real points recompute; only the models, the token lookup, the file store and the cloud are replaced.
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
const uploadS3 = jest.fn();
jest.mock("src/services/aws.service", () => ({
  AWSService: { uploadS3: (...a: unknown[]) => uploadS3(...a), uploadS3InFolder: jest.fn() },
}));

const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Y = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const MISSING = id(999);
const [C, G, V, L1, L2] = [id(1), id(2), id(3), id(4), id(5)];
const [LN1, LN2, PR1, PR2, QZ1, QZ2, PL1, PL2] = [id(11), id(12), id(13), id(14), id(15), id(16), id(17), id(18)];
const [D1, D2, D3, D4] = [id(21), id(22), id(23), id(24)];
const [Q1, Q2, Q3] = [id(31), id(32), id(33)];
const [PQ1, PQ2, QQ1] = [id(41), id(42), id(43)];
// another organisation's tree
const [CY, GY, VY, LY, LNY, PRY, QZY, PLY] = [id(51), id(52), id(53), id(54), id(55), id(56), id(57), id(58)];

const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };

const seed = () => {
  db.add("organisations", { organisationid: X, brandingconfig: null });
  db.add("organisations", { organisationid: Y, brandingconfig: null });
  db.add("curriculums", { curriculumid: C, curriculumname: "ភាសាខ្មែរ", organisationid: X, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: G, curriculumid: C, gradename: "ថ្នាក់ ក", gradeorder: 1, gradestatus: true, isdeleted: false, points: 0 });
  db.add("levels", { levelid: V, gradeid: G, levelname: "កម្រិត ក", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 0 });
  // a lesson as the importer leaves it: 100 points shared 20 / 40 / 40 over a learning item, a practice and a quiz
  db.add("lessons", { lessonid: L1, levelid: V, lessonname: "មេរៀន ក", lessondescription: "ពិពណ៌នា", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0, learning_points: 20, practices_points: 40, quizzes_points: 40, brick_points: 33 });
  db.add("lessons", { lessonid: L2, levelid: V, lessonname: "មេរៀន ខ", lessonorder: 2, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  db.add("documents", { documentid: D1, documentname: "d1.mp4", documenttitle: "វីដេអូ", documenttypeid: 2, organisationid: X, documenttags: [] });
  db.add("documents", { documentid: D2, documentname: "d2.mp4", documenttitle: null, documenttypeid: 2, organisationid: X, documenttags: [] });
  db.add("documents", { documentid: D3, documentname: "d3.pdf", documenttitle: "ផែនការ", documenttypeid: 1, organisationid: X, documenttags: [] });
  db.add("documents", { documentid: D4, documentname: "d4.pdf", documenttitle: "ផែនការ ២", documenttypeid: 1, organisationid: X, documenttags: [] });
  // the importer leaves the descriptions empty
  db.add("lessonlearnings", { lessonlearningid: LN1, lessonid: L1, lessonlearningname: "ការរៀន ១", lessonlearningdescription: "", lessonlearningorder: 1, lessonlearningstatus: true, lessonlearningtype: "video", documentid: D1, points: 20 });
  db.add("lessonlearnings", { lessonlearningid: LN2, lessonid: L1, lessonlearningname: "ការរៀន ២ (off)", lessonlearningdescription: "d", lessonlearningorder: 2, lessonlearningstatus: false, lessonlearningtype: "video", documentid: D2, points: 20 });
  db.add("lessonpractices", { lessonpracticeid: PR1, lessonid: L1, lessonpracticename: "ការអនុវត្ត ១", lessonpracticedescription: "", lessonpracticeorder: 1, lessonpracticestatus: true, points: 40 });
  db.add("lessonpractices", { lessonpracticeid: PR2, lessonid: L1, lessonpracticename: "ការអនុវត្ត ២", lessonpracticedescription: "d", lessonpracticeorder: 2, lessonpracticestatus: true, points: 40 });
  db.add("lessonquizzes", { lessonquizid: QZ1, lessonid: L1, lessonquizname: "សំណួរ ១", lessonquizdescription: "", lessonquizorder: 1, lessonquizstatus: true, points: 40 });
  db.add("lessonquizzes", { lessonquizid: QZ2, lessonid: L1, lessonquizname: "សំណួរ ២", lessonquizdescription: "d", lessonquizorder: 2, lessonquizstatus: false, points: 40 });
  db.add("lessonplans", { lessonplanid: PL1, lessonid: L1, lessonplanname: "ផែនការ ១", lessonplandescription: "", lessonplanorder: 1, lessonplanstatus: true, documentid: D3 });
  db.add("lessonplans", { lessonplanid: PL2, lessonid: L1, lessonplanname: "ផែនការ ២", lessonplandescription: "d", lessonplanorder: 2, lessonplanstatus: false, documentid: D4 });
  db.add("questions", { questionid: Q1, organisationid: X, questionidentifier: "សំណួរ-001", questiontext: "តើអ្វីជាមួយ?", templatetypeid: 1, questionstatus: true });
  db.add("questions", { questionid: Q2, organisationid: X, questionidentifier: "q-002", questiontext: "Two?", templatetypeid: 2, questionstatus: false });
  db.add("questions", { questionid: Q3, organisationid: X, questionidentifier: "q-003", questiontext: "Three?", templatetypeid: 1, questionstatus: true, isdeleted: true });
  db.add("lessonpracticequestions", { lessonpracticequestionid: PQ2, lessonpracticeid: PR1, questionid: Q2, lessonpracticequestionorder: 2, lessonpracticequestionstatus: false });
  db.add("lessonpracticequestions", { lessonpracticequestionid: PQ1, lessonpracticeid: PR1, questionid: Q1, lessonpracticequestionorder: 1, lessonpracticequestionstatus: true });
  db.add("lessonquizquestions", { lessonquizquestionid: QQ1, lessonquizid: QZ1, questionid: Q3, lessonquizquestionorder: 1, lessonquizquestionstatus: true });
  // another organisation's lesson, with one of each
  db.add("curriculums", { curriculumid: CY, curriculumname: "Other", organisationid: Y, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: GY, curriculumid: CY, gradename: "Other", gradeorder: 1, gradestatus: true, isdeleted: false, points: 0 });
  db.add("levels", { levelid: VY, gradeid: GY, levelname: "Other", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 0 });
  db.add("lessons", { lessonid: LY, levelid: VY, lessonname: "Other lesson", lessonorder: 1, lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 });
  db.add("lessonlearnings", { lessonlearningid: LNY, lessonid: LY, lessonlearningname: "Other item", lessonlearningdescription: "d", lessonlearningorder: 1, lessonlearningstatus: true, lessonlearningtype: "video", documentid: null, points: 100 });
  db.add("lessonpractices", { lessonpracticeid: PRY, lessonid: LY, lessonpracticename: "Other practice", lessonpracticedescription: "d", lessonpracticeorder: 1, lessonpracticestatus: true, points: 10 });
  db.add("lessonquizzes", { lessonquizid: QZY, lessonid: LY, lessonquizname: "Other quiz", lessonquizdescription: "d", lessonquizorder: 1, lessonquizstatus: true, points: 10 });
  db.add("lessonplans", { lessonplanid: PLY, lessonid: LY, lessonplanname: "Other plan", lessonplandescription: "d", lessonplanorder: 1, lessonplanstatus: true, documentid: D3 });
};

const rowOf = (table: "lessons" | "lessonlearnings" | "lessonpractices" | "lessonquizzes" | "lessonplans" | "lessonpracticequestions", key: string, rowid: string) =>
  db.tables[table].find((r) => r[key] === rowid)!;
const pointsOf = () => ({
  learning: [rowOf("lessonlearnings", "lessonlearningid", LN1).points, rowOf("lessonlearnings", "lessonlearningid", LN2).points],
  practice: [rowOf("lessonpractices", "lessonpracticeid", PR1).points, rowOf("lessonpractices", "lessonpracticeid", PR2).points],
  quiz: [rowOf("lessonquizzes", "lessonquizid", QZ1).points, rowOf("lessonquizzes", "lessonquizid", QZ2).points],
});
const IMPORTED = { learning: [20, 20], practice: [40, 40], quiz: [40, 40] };
/** Every row of the lesson that holds points, as a sorted list (which of two quizzes takes a remainder is not what is judged here). */
const allPoints = () =>
  [...db.tables.lessonlearnings, ...db.tables.lessonpractices, ...db.tables.lessonquizzes]
    .filter((r) => r.lessonid === L1)
    .map((r) => r.points as number)
    .sort((a, b) => a - b);
/** A response without what differs between two calls (the error reference and the log id). */
const said = (res: { status: number; body: Record<string, unknown> }) => {
  const { reference: _r, logid: _l, ...rest } = res.body;
  return { status: res.status, body: rest };
};

describe("the lesson page's routes", () => {
  let app: INestApplication;
  const bearer = (organisationid: string) =>
    `Bearer ${sign({ jti: "test-jti", lmsuserid: "oa", lmsuserroles: [Role.organisationadmin], permissions: ORGANISATION_ADMIN_PERMISSIONS_20261002, organisationid, isplatform: false }, Config.fortyk.api.applicationsecret, { expiresIn: "5m" })}`;
  const asX = bearer(X);
  const asY = bearer(Y);
  const call = (method: "get" | "post" | "put" | "patch" | "delete", path: string, body?: object, token = asX) =>
    request(app.getHttpServer())[method](path).set("Authorization", token).set("Connection", "close").send(body);

  beforeAll(async () => {
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    const moduleRef = await Test.createTestingModule({ imports: [LessonModule], controllers: [QuestionController, DocumentController], providers: [JwtAccessStrategy] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.listen(0);
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    tokenExists.mockResolvedValue(true);
    uploadS3.mockReset().mockResolvedValue({ Key: "k" });
    db.install();
    seed();
    jest.spyOn(dbinstance.getdbinstance(), "transaction").mockResolvedValue(transaction as never);
  });

  describe("a lesson's points are shared out again only when its structure or its total changes", () => {
    const fullPut = (over: object = {}) => ({ lessonname: "មេរៀន ក", lessondescription: "ពិពណ៌នា", levelid: V, lessonorder: 1, total_points: 100, ...over });

    it("the fixture is as the importer leaves a lesson: 20 / 40 / 40", () => {
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("PATCH /lesson/:lessonid of the name keeps every row's points", async () => {
      expect((await call("patch", `/lesson/${L1}`, { lessonname: "មេរៀនថ្មី" })).status).toBe(200);
      expect(rowOf("lessons", "lessonid", L1).lessonname).toBe("មេរៀនថ្មី");
      expect(pointsOf()).toEqual(IMPORTED);
      expect(rowOf("lessons", "lessonid", L1)).toMatchObject({ learning_points: 20, practices_points: 40, quizzes_points: 40 });
    });
    it("PATCH /lesson/:lessonid of the description keeps every row's points", async () => {
      expect((await call("patch", `/lesson/${L1}`, { lessondescription: "ពិពណ៌នាថ្មី" })).status).toBe(200);
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("PATCH /lesson/:lessonid of the pass mark keeps every row's points", async () => {
      expect((await call("patch", `/lesson/${L1}`, { passing_points: 60 })).status).toBe(200);
      expect(rowOf("lessons", "lessonid", L1).passing_points).toBe(60);
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("PUT /lesson/:lessonid (the old full save) with the same total keeps every row's points", async () => {
      expect((await call("put", `/lesson/${L1}`, fullPut({ lessonname: "មេរៀន ក ២" }))).status).toBe(200);
      expect(rowOf("lessons", "lessonid", L1).lessonname).toBe("មេរៀន ក ២");
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("PUT /lesson/activate/:lessonid and PUT /lesson/deactivate/:lessonid keep every row's points", async () => {
      expect((await call("put", `/lesson/deactivate/${L1}`)).status).toBe(200);
      expect(pointsOf()).toEqual(IMPORTED);
      expect((await call("put", `/lesson/activate/${L1}`)).status).toBe(200);
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("a save that moves the lesson to another level keeps the points of its rows and works the new level out", async () => {
      const V2 = id(60);
      db.add("levels", { levelid: V2, gradeid: G, levelname: "កម្រិត ខ", levelorder: 2, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 0 });
      expect((await call("put", `/lesson/${L1}`, fullPut({ levelid: V2 }))).status).toBe(200);
      expect(pointsOf()).toEqual(IMPORTED);
      expect(db.tables.levels.find((r) => r.levelid === V2)!.points).toBe(100);
    });
    it("a change of the total shares the points out again over the rows", async () => {
      expect((await call("patch", `/lesson/${L1}`, { total_points: 50 })).status).toBe(200);
      // four switched-on rows: 12 each, and the remainder (2) goes to the switched-on quiz; the two switched-off rows hold none
      expect(allPoints()).toEqual([0, 0, 12, 12, 12, 14]);
    });
    it("the same change through the full save shares them out the same way", async () => {
      expect((await call("put", `/lesson/${L1}`, fullPut({ total_points: 50 }))).status).toBe(200);
      expect(allPoints()).toEqual([0, 0, 12, 12, 12, 14]);
    });
    it("POST /lesson/quiz/:lessonid (adding a row) shares the points out again", async () => {
      const res = await call("post", `/lesson/quiz/${L1}`, { lessonquizname: "សំណួរ ៣", lessonquizdescription: "d", lessonquizorder: 3, points: 10 });
      expect(res.status).toBe(200);
      // five switched-on rows: 20 each; the two switched-off rows hold none
      expect(allPoints()).toEqual([0, 0, 20, 20, 20, 20, 20]);
    });
    it("DELETE /lesson/practice/:lessonpracticeid (removing an empty row) shares the points out again", async () => {
      expect((await call("delete", `/lesson/practice/${PR2}`)).status).toBe(200);
      expect(db.tables.lessonpractices.some((r) => r.lessonpracticeid === PR2)).toBe(false);
      // three switched-on rows: 33 each, and the remainder (1) goes to the switched-on quiz; the two switched-off rows hold none
      expect(allPoints()).toEqual([0, 0, 33, 33, 34]);
    });
  });

  describe("a create answers with the row it made", () => {
    it("POST /lesson/learning/:lessonid returns the new item with its id", async () => {
      const D5 = id(25);
      db.add("documents", { documentid: D5, documentname: "d5.mp4", documenttypeid: 2, organisationid: X, documenttags: [] });
      const res = await call("post", `/lesson/learning/${L1}`, { documentid: D5, lessonlearningname: "ការរៀន ៣", lessonlearningdescription: "ពិពណ៌នា", lessonlearningorder: 3 });
      expect(res.status).toBe(200);
      expect(res.body.error).toBe(false);
      expect(res.body.data).toMatchObject({ lessonlearningname: "ការរៀន ៣", lessonid: L1 });
      expect(res.body.data.lessonlearningid).toMatch(/^[0-9a-f-]{36}$/);
      expect(db.createdIn("lessonlearnings")[0].lessonlearningid).toBe(res.body.data.lessonlearningid);
    });
    it("POST /lesson/practice/:lessonid returns the new practice with its id", async () => {
      const res = await call("post", `/lesson/practice/${L1}`, { lessonpracticename: "ការអនុវត្ត ៣", lessonpracticedescription: "d", lessonpracticeorder: 3, points: 10 });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ lessonpracticename: "ការអនុវត្ត ៣", lessonid: L1 });
      expect(db.createdIn("lessonpractices")[0].lessonpracticeid).toBe(res.body.data.lessonpracticeid);
    });
    it("POST /lesson/quiz/:lessonid returns the new quiz with its id", async () => {
      const res = await call("post", `/lesson/quiz/${L1}`, { lessonquizname: "សំណួរ ៣", lessonquizdescription: "d", lessonquizorder: 3, points: 10 });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ lessonquizname: "សំណួរ ៣", lessonid: L1 });
      expect(db.createdIn("lessonquizzes")[0].lessonquizid).toBe(res.body.data.lessonquizid);
    });
    it("POST /lesson/plan/:lessonid returns the new plan with its id", async () => {
      const D5 = id(25);
      db.add("documents", { documentid: D5, documentname: "d5.pdf", documenttypeid: 1, organisationid: X, documenttags: [] });
      const res = await call("post", `/lesson/plan/${L1}`, { documentid: D5, lessonplanname: "ផែនការ ៣", lessonplandescription: "d", lessonplanorder: 3 });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ lessonplanname: "ផែនការ ៣", lessonid: L1, documentid: D5 });
      expect(db.createdIn("lessonplans")[0].lessonplanid).toBe(res.body.data.lessonplanid);
    });
    it("a create answers with the row after the points were shared out: its points are its stored share", async () => {
      const practice = await call("post", `/lesson/practice/${L1}`, { lessonpracticename: "ការអនុវត្ត ៣", lessonpracticedescription: "d", lessonpracticeorder: 3, points: 10 });
      expect(practice.body.data.points).toBe(rowOf("lessonpractices", "lessonpracticeid", practice.body.data.lessonpracticeid).points);
      const quiz = await call("post", `/lesson/quiz/${L1}`, { lessonquizname: "សំណួរ ៣", lessonquizdescription: "d", lessonquizorder: 3, points: 10 });
      expect(quiz.body.data.points).toBe(rowOf("lessonquizzes", "lessonquizid", quiz.body.data.lessonquizid).points);
      const D6 = id(26);
      db.add("documents", { documentid: D6, documentname: "d6.mp4", documenttypeid: 2, organisationid: X, documenttags: [] });
      const learning = await call("post", `/lesson/learning/${L1}`, { documentid: D6, lessonlearningname: "ការរៀន ៣", lessonlearningdescription: "d", lessonlearningorder: 3 });
      expect(learning.body.data.points).toBe(rowOf("lessonlearnings", "lessonlearningid", learning.body.data.lessonlearningid).points);
      // none kept the posted 10: five switched-on rows share 100 points (20 each) when the practice is added, seven (14 each) when the item is
      expect([practice.body.data.points, learning.body.data.points]).toEqual([20, 14]);
    });
    it.each([
      ["practice", lessonpractices, "lessonpracticeid", `/lesson/practice/${L1}`, { lessonpracticename: "ការអនុវត្ត ៣", lessonpracticedescription: "d", lessonpracticeorder: 3, points: 10 }],
      ["quiz", lessonquizzes, "lessonquizid", `/lesson/quiz/${L1}`, { lessonquizname: "សំណួរ ៣", lessonquizdescription: "d", lessonquizorder: 3, points: 10 }],
      ["learning item", lessonlearnings, "lessonlearningid", `/lesson/learning/${L1}`, { documentid: id(27), lessonlearningname: "ការរៀន ៣", lessonlearningdescription: "d", lessonlearningorder: 3 }],
    ] as const)("a created %s that a model hands back as it was written (before the re-split) is read again before it is returned", async (_kind, model, key, path, body) => {
      db.add("documents", { documentid: id(27), documentname: "d7.mp4", documenttypeid: 2, organisationid: X, documenttags: [] });
      const table = ({ lessonpracticeid: "lessonpractices", lessonquizid: "lessonquizzes", lessonlearningid: "lessonlearnings" } as const)[key];
      const original = (model.create as unknown as jest.Mock).getMockImplementation() as (a: Record<string, unknown>) => Promise<unknown>;
      (model.create as unknown as jest.Mock).mockImplementation(async (attrs: Record<string, unknown>) => {
        await original(attrs);
        const stored = db.tables[table].find((r) => r[key] === attrs[key])!;
        const stale: Record<string, unknown> = {
          ...attrs,
          reload: async () => Object.assign(stale, stored),
          toJSON: () => ({ ...stale, reload: undefined, toJSON: undefined }),
        };
        return stale;
      });
      const res = await call("post", path, body);
      expect(res.status).toBe(200);
      const stored = db.tables[table].find((r) => r[key] === res.body.data[key])!;
      expect(res.body.data.points).toBe(stored.points);
      expect(res.body.data.points).not.toBe(10);
    });
    it("POST /question/create returns the new question with its id", async () => {
      const res = await call("post", "/question/create", { questionidentifier: "សំណួរ-101", questiontext: "សួស្តី", templatetypeid: 1, questioncorrectvalue: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ questionidentifier: "សំណួរ-101", organisationid: X });
      expect(res.body.data.questionid).toBe(db.createdIn("questions")[0].questionid);
    });
    it("POST /document/upload returns the new document with its id and none of the storage details", async () => {
      uploadS3.mockResolvedValue({ Key: "k", Location: "https://storage.example/k", Bucket: "b" });
      const res = await request(app.getHttpServer()).post("/document/upload").set("Authorization", asX).attach("file", pngBytes(), "sample_file.png");
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ documenttitle: "sample_file", documenttypeid: expect.any(Number), organisationid: X });
      expect(res.body.data.documentid).toBe(db.createdIn("documents")[0].documentid);
      expect(Object.keys(res.body.data)).not.toContain("documents3meta");
      expect(JSON.stringify(res.body)).not.toMatch(/storage\.example/);
    });
  });

  describe("a plan is switched on and off as a plan", () => {
    it("PUT /lesson/plan/deactivate/:lessonplanid and PUT /lesson/plan/activate/:lessonplanid change the plan, not a learning item", async () => {
      expect((await call("put", `/lesson/plan/deactivate/${PL1}`)).status).toBe(200);
      expect(rowOf("lessonplans", "lessonplanid", PL1).lessonplanstatus).toBe(false);
      expect((await call("put", `/lesson/plan/activate/${PL2}`)).status).toBe(200);
      expect(rowOf("lessonplans", "lessonplanid", PL2).lessonplanstatus).toBe(true);
      // the learning items are as they were, and a learning item's id names no plan
      expect(rowOf("lessonlearnings", "lessonlearningid", LN1).lessonlearningstatus).toBe(true);
      expect(rowOf("lessonlearnings", "lessonlearningid", LN2).lessonlearningstatus).toBe(false);
      expect((await call("put", `/lesson/plan/activate/${LN2}`)).status).toBe(404);
      expect(rowOf("lessonlearnings", "lessonlearningid", LN2).lessonlearningstatus).toBe(false);
    });
    it("another organisation's plan and a missing one are both 404, and nothing is written", async () => {
      const before = db.snapshot();
      for (const which of ["activate", "deactivate"]) {
        const foreign = await call("put", `/lesson/plan/${which}/${PLY}`);
        const missing = await call("put", `/lesson/plan/${which}/${MISSING}`);
        expect(foreign.status).toBe(404);
        expect(said(foreign)).toEqual(said(missing));
      }
      expect(db.snapshot()).toEqual(before);
    });
    it("POST /lesson/plan/:lessonid refuses a document that is already one of the lesson's plans, and allows one a learning item uses", async () => {
      const dup = await call("post", `/lesson/plan/${L1}`, { documentid: D3, lessonplanname: "ផែនការ ម្ដងទៀត", lessonplandescription: "d", lessonplanorder: 3 });
      expect(dup.status).toBe(409);
      expect(dup.body.errormessage).toBe("That plan document has already been added to this lesson.");
      db.nothingCreated();
      // D1 is the primary document of a learning item of this lesson: a plan may use it
      const ok = await call("post", `/lesson/plan/${L1}`, { documentid: D1, lessonplanname: "ផែនការ ថ្មី", lessonplandescription: "d", lessonplanorder: 3 });
      expect(ok.status).toBe(200);
    });
  });

  describe("a practice or quiz that still has questions is not deleted", () => {
    it("DELETE /lesson/practice/:lessonpracticeid with links is a 400 on the id field, and nothing changes", async () => {
      const before = db.snapshot();
      const res = await call("delete", `/lesson/practice/${PR1}`);
      expect(res.status).toBe(400);
      expect(res.body.fields).toEqual([{ field: "lessonpracticeid", message: "ការអនុវត្ត ១ still has 2 questions. Remove them first." }]);
      expect(db.snapshot()).toEqual(before);
    });
    it("DELETE /lesson/quiz/:lessonquizid with a link is a 400 on the id field (one question reads in the singular), and nothing changes", async () => {
      const before = db.snapshot();
      const res = await call("delete", `/lesson/quiz/${QZ1}`);
      expect(res.status).toBe(400);
      expect(res.body.fields).toEqual([{ field: "lessonquizid", message: "សំណួរ ១ still has 1 question. Remove it first." }]);
      expect(db.snapshot()).toEqual(before);
    });
    it("a practice whose questions were removed is deleted, and the points are shared out again", async () => {
      expect((await call("delete", `/lesson/practice/${PR1}`)).status).toBe(400);
      db.tables.lessonpracticequestions = [];
      expect((await call("delete", `/lesson/practice/${PR1}`)).status).toBe(200);
      expect(db.tables.lessonpractices.some((r) => r.lessonpracticeid === PR1)).toBe(false);
      // three switched-on rows: 33 each, and the remainder (1) goes to the switched-on quiz; the two switched-off rows hold none
      expect(allPoints()).toEqual([0, 0, 33, 33, 34]);
    });
    it("a quiz with no questions is deleted as before", async () => {
      expect((await call("delete", `/lesson/quiz/${QZ2}`)).status).toBe(200);
      expect(db.tables.lessonquizzes.some((r) => r.lessonquizid === QZ2)).toBe(false);
    });
  });

  describe("a partial edit changes the name and the description and nothing else", () => {
    const untouched = (table: "lessonlearnings" | "lessonpractices" | "lessonquizzes" | "lessonplans", key: string, rowid: string, changed: string[]) => {
      const row = { ...rowOf(table, key, rowid) };
      for (const c of changed) delete (row as Record<string, unknown>)[c];
      delete (row as Record<string, unknown>).updated_at;
      delete (row as Record<string, unknown>).updated_by;
      return row;
    };

    it("PATCH /lesson/learning/:lessonlearningid takes a name alone, and an item with an empty description is not refused", async () => {
      const before = untouched("lessonlearnings", "lessonlearningid", LN1, ["lessonlearningname"]);
      const res = await call("patch", `/lesson/learning/${LN1}`, { lessonlearningname: "ការរៀនថ្មី" });
      expect(res.status).toBe(200);
      expect(rowOf("lessonlearnings", "lessonlearningid", LN1)).toMatchObject({ lessonlearningname: "ការរៀនថ្មី", lessonlearningdescription: "", documentid: D1, points: 20, lessonlearningorder: 1, lessonlearningstatus: true, lessonlearningtype: "video" });
      expect(untouched("lessonlearnings", "lessonlearningid", LN1, ["lessonlearningname"])).toEqual(before);
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("PATCH /lesson/learning/:lessonlearningid takes a description, and an empty one", async () => {
      expect((await call("patch", `/lesson/learning/${LN2}`, { lessonlearningdescription: "ពិពណ៌នាថ្មី" })).status).toBe(200);
      expect(rowOf("lessonlearnings", "lessonlearningid", LN2).lessonlearningdescription).toBe("ពិពណ៌នាថ្មី");
      expect((await call("patch", `/lesson/learning/${LN2}`, { lessonlearningdescription: "" })).status).toBe(200);
      expect(rowOf("lessonlearnings", "lessonlearningid", LN2).lessonlearningdescription).toBe("");
    });
    it("PATCH /lesson/practice/:lessonpracticeid keeps the stored points, the order and the status", async () => {
      const before = untouched("lessonpractices", "lessonpracticeid", PR1, ["lessonpracticename", "lessonpracticedescription"]);
      const res = await call("patch", `/lesson/practice/${PR1}`, { lessonpracticename: "ការអនុវត្តថ្មី", lessonpracticedescription: "" });
      expect(res.status).toBe(200);
      expect(rowOf("lessonpractices", "lessonpracticeid", PR1)).toMatchObject({ lessonpracticename: "ការអនុវត្តថ្មី", points: 40, lessonpracticeorder: 1, lessonpracticestatus: true });
      expect(untouched("lessonpractices", "lessonpracticeid", PR1, ["lessonpracticename", "lessonpracticedescription"])).toEqual(before);
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("PATCH /lesson/practice/:lessonpracticeid leaves a practice that is switched off, off", async () => {
      rowOf("lessonpractices", "lessonpracticeid", PR2).lessonpracticestatus = false;
      expect((await call("patch", `/lesson/practice/${PR2}`, { lessonpracticename: "ការអនុវត្ត ២ ថ្មី" })).status).toBe(200);
      expect(rowOf("lessonpractices", "lessonpracticeid", PR2)).toMatchObject({ lessonpracticestatus: false, points: 40, lessonpracticeorder: 2 });
    });
    it("PATCH /lesson/quiz/:lessonquizid keeps the stored points, the order and the status", async () => {
      const before = untouched("lessonquizzes", "lessonquizid", QZ2, ["lessonquizname"]);
      const res = await call("patch", `/lesson/quiz/${QZ2}`, { lessonquizname: "សំណួរថ្មី" });
      expect(res.status).toBe(200);
      expect(rowOf("lessonquizzes", "lessonquizid", QZ2)).toMatchObject({ lessonquizname: "សំណួរថ្មី", points: 40, lessonquizorder: 2, lessonquizstatus: false });
      expect(untouched("lessonquizzes", "lessonquizid", QZ2, ["lessonquizname"])).toEqual(before);
      expect(pointsOf()).toEqual(IMPORTED);
    });
    it("PATCH /lesson/plan/:lessonplanid keeps the document, the order and the status, and an empty description is allowed", async () => {
      const before = untouched("lessonplans", "lessonplanid", PL2, ["lessonplanname", "lessonplandescription"]);
      const res = await call("patch", `/lesson/plan/${PL2}`, { lessonplanname: "ផែនការថ្មី", lessonplandescription: "" });
      expect(res.status).toBe(200);
      expect(rowOf("lessonplans", "lessonplanid", PL2)).toMatchObject({ lessonplanname: "ផែនការថ្មី", lessonplandescription: "", documentid: D4, lessonplanorder: 2, lessonplanstatus: false });
      expect(untouched("lessonplans", "lessonplanid", PL2, ["lessonplanname", "lessonplandescription"])).toEqual(before);
    });

    it("PUT /lesson/learning/:lessonlearningid saves a row whose description is empty (as the importer leaves it), keeping its order and points", async () => {
      const res = await call("put", `/lesson/learning/${LN1}`, { lessonid: L1, documentid: D1, lessonlearningname: "ការរៀន ១ ថ្មី", lessonlearningdescription: "" });
      expect(res.status).toBe(200);
      expect(rowOf("lessonlearnings", "lessonlearningid", LN1)).toMatchObject({ lessonlearningname: "ការរៀន ១ ថ្មី", lessonlearningdescription: "", documentid: D1, lessonlearningorder: 1, points: 20 });
    });
    it("PUT /lesson/plan/:lessonplanid saves a row whose description is empty, keeping its order", async () => {
      const res = await call("put", `/lesson/plan/${PL1}`, { lessonid: L1, documentid: D3, lessonplanname: "ផែនការ ១ ថ្មី", lessonplandescription: "" });
      expect(res.status).toBe(200);
      expect(rowOf("lessonplans", "lessonplanid", PL1)).toMatchObject({ lessonplanname: "ផែនការ ១ ថ្មី", lessonplandescription: "", documentid: D3, lessonplanorder: 1 });
    });
    it("PUT of a learning item or a plan still requires the description key, and the create routes still refuse an empty one", async () => {
      const before = db.snapshot();
      expect((await call("put", `/lesson/learning/${LN1}`, { lessonid: L1, documentid: D2, lessonlearningname: "ការរៀន ១ ថ្មី" })).status).toBe(400);
      expect((await call("put", `/lesson/plan/${PL1}`, { lessonid: L1, documentid: D4, lessonplanname: "ផែនការ ១ ថ្មី" })).status).toBe(400);
      expect((await call("post", `/lesson/learning/${L1}`, { documentid: D2, lessonlearningname: "ការរៀន ៣", lessonlearningdescription: "", lessonlearningorder: 3 })).status).toBe(400);
      expect((await call("post", `/lesson/plan/${L1}`, { documentid: D4, lessonplanname: "ផែនការ ៣", lessonplandescription: "", lessonplanorder: 3 })).status).toBe(400);
      expect(db.snapshot()).toEqual(before);
    });

    const patches = [
      ["PATCH /lesson/learning/:lessonlearningid", "learning", LN1, LNY, "lessonlearningname", ["points", "lessonlearningorder", "documentid", "lessonid", "lessonlearningstatus"]],
      ["PATCH /lesson/practice/:lessonpracticeid", "practice", PR1, PRY, "lessonpracticename", ["points", "lessonpracticeorder", "lessonid", "lessonpracticestatus"]],
      ["PATCH /lesson/quiz/:lessonquizid", "quiz", QZ1, QZY, "lessonquizname", ["points", "lessonquizorder", "lessonid", "lessonquizstatus"]],
      ["PATCH /lesson/plan/:lessonplanid", "plan", PL1, PLY, "lessonplanname", ["lessonplanorder", "documentid", "lessonid", "lessonplanstatus"]],
    ] as const;
    describe.each(patches)("%s", (title, kind, own, foreign, nameField, refused) => {
      const path = (rowid: string) => `/lesson/${kind}/${rowid}`;
      it(`${title}: an empty body, a field that cannot be patched and a name that is too short are 400 and nothing is written`, async () => {
        const before = db.snapshot();
        expect((await call("patch", path(own), {})).status).toBe(400);
        for (const field of refused) expect((await call("patch", path(own), { [field]: field.includes("order") || field === "points" ? 5 : id(77) })).status).toBe(400);
        expect((await call("patch", path(own), { [nameField]: "ab" })).status).toBe(400);
        expect(db.snapshot()).toEqual(before);
      });
      it(`${title}: another organisation's row and a missing one are both 404, and nothing is written`, async () => {
        const before = db.snapshot();
        const missing = await call("patch", path(MISSING), { [nameField]: "ឈ្មោះថ្មី" });
        const other = await call("patch", path(foreign), { [nameField]: "ឈ្មោះថ្មី" });
        expect(missing.status).toBe(404);
        expect(other.status).toBe(404);
        expect(said(other)).toEqual(said(missing));
        expect(db.snapshot()).toEqual(before);
      });
      it(`${title}: a prototype key in the body is refused`, async () => {
        const res = await call("patch", path(own), JSON.parse(`{"${nameField}":"ឈ្មោះ","__proto__":{"x":1}}`));
        expect(res.status).toBe(400);
      });
    });
    it("PATCH /lesson/practice/:lessonpracticeid refuses a name another practice of the lesson has", async () => {
      const res = await call("patch", `/lesson/practice/${PR1}`, { lessonpracticename: "ការអនុវត្ត ២" });
      expect(res.status).toBe(409);
      expect(rowOf("lessonpractices", "lessonpracticeid", PR1).lessonpracticename).toBe("ការអនុវត្ត ១");
    });
  });

  describe("GET /lesson/content/:lessonid", () => {
    it("returns the lesson with its learning items, practices, quizzes and plans, each in its own order", async () => {
      const res = await call("get", `/lesson/content/${L1}`);
      expect(res.status).toBe(200);
      const data = res.body.data;
      expect(data).toMatchObject({ lessonid: L1, lessonname: "មេរៀន ក", lessonstatus: true, total_points: 100, passing_points: 0, levelid: V, levelname: "កម្រិត ក" });
      expect(data.learnings.map((x: { lessonlearningid: string }) => x.lessonlearningid)).toEqual([LN1, LN2]);
      expect(data.practices.map((x: { lessonpracticeid: string }) => x.lessonpracticeid)).toEqual([PR1, PR2]);
      expect(data.quizzes.map((x: { lessonquizid: string }) => x.lessonquizid)).toEqual([QZ1, QZ2]);
      expect(data.plans.map((x: { lessonplanid: string }) => x.lessonplanid)).toEqual([PL1, PL2]);
    });
    it("GET /lesson/content/:lessonid lists a switched-off row with its status, and the points and documents of each", async () => {
      const data = (await call("get", `/lesson/content/${L1}`)).body.data;
      expect(data.learnings[1]).toMatchObject({ lessonlearningid: LN2, lessonlearningname: "ការរៀន ២ (off)", lessonlearningstatus: false, points: 20, documentid: D2, documentname: "d2.mp4", documenttitle: null, documenttypeid: 2 });
      expect(data.learnings[0]).toMatchObject({ lessonlearningdescription: "", documentid: D1, documentname: "d1.mp4", documenttitle: "វីដេអូ", lessonlearningtype: "video" });
      expect(data.quizzes[1]).toMatchObject({ lessonquizid: QZ2, lessonquizstatus: false, points: 40, questions: [] });
      expect(data.plans[1]).toMatchObject({ lessonplanid: PL2, lessonplanstatus: false, documentid: D4, documentname: "d4.pdf", documenttitle: "ផែនការ ២" });
    });
    it("GET /lesson/content/:lessonid gives each question link in order with the question's identifier, text, type, status and deleted flag (Khmer text intact)", async () => {
      const data = (await call("get", `/lesson/content/${L1}`)).body.data;
      expect(data.practices[0].questions).toEqual([
        { id: PQ1, questionid: Q1, status: true, order: 1, questionidentifier: "សំណួរ-001", questiontext: "តើអ្វីជាមួយ?", templatetypeid: 1, questionstatus: true, isdeleted: false },
        { id: PQ2, questionid: Q2, status: false, order: 2, questionidentifier: "q-002", questiontext: "Two?", templatetypeid: 2, questionstatus: false, isdeleted: false },
      ]);
      expect(data.quizzes[0].questions).toEqual([{ id: QQ1, questionid: Q3, status: true, order: 1, questionidentifier: "q-003", questiontext: "Three?", templatetypeid: 1, questionstatus: true, isdeleted: true }]);
      expect(data.practices[1].questions).toEqual([]);
    });
    it("GET /lesson/content/:lessonid leaves out the rows that are deleted", async () => {
      const stamp = new Date("2026-12-01T00:00:00.000Z");
      for (const [table, key, rowid] of [["lessonlearnings", "lessonlearningid", LN2], ["lessonpractices", "lessonpracticeid", PR2], ["lessonquizzes", "lessonquizid", QZ2], ["lessonplans", "lessonplanid", PL2]] as const) {
        rowOf(table, key, rowid).deleted_at = stamp;
      }
      const data = (await call("get", `/lesson/content/${L1}`)).body.data;
      expect([data.learnings.length, data.practices.length, data.quizzes.length, data.plans.length]).toEqual([1, 1, 1, 1]);
      expect(data.learnings[0].lessonlearningid).toBe(LN1);
    });
    it("GET /lesson/content/:lessonid reads each kind of row once for the whole lesson, not once per row", async () => {
      jest.spyOn(questions, "findAll");
      jest.spyOn(documents, "findAll");
      (questions.findAll as unknown as jest.Mock).mockClear();
      (documents.findAll as unknown as jest.Mock).mockClear();
      expect((await call("get", `/lesson/content/${L1}`)).status).toBe(200);
      expect((questions.findAll as unknown as jest.Mock).mock.calls).toHaveLength(1);
      expect((documents.findAll as unknown as jest.Mock).mock.calls).toHaveLength(1);
    });
    it("GET /lesson/content/:lessonid: another organisation's lesson and a missing one are both 404 with the same body, and nothing of the other lesson is returned", async () => {
      const missing = await call("get", `/lesson/content/${MISSING}`);
      const other = await call("get", `/lesson/content/${LY}`);
      expect(missing.status).toBe(404);
      expect(other.status).toBe(404);
      expect(said(other)).toEqual(said(missing));
      expect(JSON.stringify(other.body)).not.toMatch(/Other/);
      // and it is the other organisation's own to read
      const own = await call("get", `/lesson/content/${LY}`, undefined, asY);
      expect(own.status).toBe(200);
      expect(own.body.data.learnings.map((x: { lessonlearningid: string }) => x.lessonlearningid)).toEqual([LNY]);
    });
    it("GET /lesson/content/:lessonid shows no text or title of a question or document another organisation owns, and still lists the link", async () => {
      const QF = id(71);
      const DF = id(72);
      db.add("questions", { questionid: QF, organisationid: Y, questionidentifier: "foreign-q", questiontext: "Other organisation text", templatetypeid: 1, questionstatus: true });
      db.add("documents", { documentid: DF, documentname: "foreign.pdf", documenttitle: "Other organisation title", documenttypeid: 1, organisationid: Y, documenttags: [] });
      const LF = id(73);
      db.add("lessonpracticequestions", { lessonpracticequestionid: LF, lessonpracticeid: PR2, questionid: QF, lessonpracticequestionorder: 1, lessonpracticequestionstatus: true });
      rowOf("lessonplans", "lessonplanid", PL1).documentid = DF;
      const res = await call("get", `/lesson/content/${L1}`);
      expect(res.status).toBe(200);
      expect(res.body.data.practices[1].questions).toEqual([
        { id: LF, questionid: QF, status: true, order: 1, questionidentifier: null, questiontext: null, templatetypeid: null, questionstatus: null, isdeleted: null },
      ]);
      expect(res.body.data.plans[0]).toMatchObject({ lessonplanid: PL1, documentid: DF, documentname: null, documenttitle: null, documenttypeid: null });
      expect(JSON.stringify(res.body)).not.toMatch(/Other organisation|foreign/);
    });
    it("GET /lesson/content/:lessonid: a lesson that is deleted is 404, and an id that is not an id is 400", async () => {
      rowOf("lessons", "lessonid", L2).isdeleted = true;
      expect((await call("get", `/lesson/content/${L2}`)).status).toBe(404);
      expect((await call("get", "/lesson/content/not-an-id")).status).toBe(400);
    });
  });
});
