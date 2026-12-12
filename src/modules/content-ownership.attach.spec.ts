import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { Config, Logger } from "src/config";
import { ORGANISATION_ADMIN_PERMISSIONS_20261002 } from "src/db/frozen/organisation-admin-20261002";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { schools } from "src/models/data-models/school";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { ContentFake, ContentTable } from "src/test-support/content-fake";
import { BaselinequestionController } from "./baselinequestion/baselinequestion.controller";
import { CurriculumBaseLineController } from "./curriculumbaseline/curriculumbaseline.controller";
import { CurriculumController } from "./curriculum/curriculum.controller";
import { DocumentController } from "./document/document.controller";
import { GradeController } from "./grade/grade.controller";
import { LessonController } from "./lesson/lesson.controller";
import { LessonLearningController } from "./lesson/lesson.learning.controller";
import { LessonPlanController } from "./lesson/lesson.plan.controller";
import { LessonPracticeController } from "./lesson/lesson.practice.controller";
import { LessonPracticeQuestionController } from "./lesson/lesson.practice.questions.controller";
import { LessonQuizController } from "./lesson/lesson.quiz.controller";
import { LessonQuizQuestionController } from "./lesson/lesson.quiz.questions.controller";
import { LevelController } from "./level/level.controller";
import { LevelQuizQuestionController } from "./level/level.quiz.questions.controller";
import { QuestionController } from "./question/question.controller";
import { StudentController } from "./students/student.controller";

/**
 * Attaching refuses a link between two owners that differ. For every attach path,
 * with a parent and an attached thing owned by X, Y or nobody: the same owner is
 * allowed; two different owners are refused (400, the same message, nothing
 * written); when either side has no owner yet it is allowed (until the owner
 * column is made required). A refusal that must have written nothing is checked
 * against a snapshot of every table taken just before the request, so an update
 * that was let through shows. Driven over real HTTP through the real strategy,
 * guards, controllers, validators and business classes; the models are an
 * in-memory copy of the content tables.
 */
const tokenExists = jest.fn();
jest.mock("src/business/token.business", () => ({
  ...jest.requireActual("src/business/token.business"),
  TokenBusiness: jest.fn().mockImplementation(() => ({
    tokenExists,
    validateStaffAccessToken: (...args: unknown[]) => tokenExists(...args),
  })),
}));

// A learning's points are recomputed after it is added; that is not under test.
jest.mock("src/business/lesson.business", () => {
  const actual = jest.requireActual("src/business/lesson.business");
  return {
    ...actual,
    LessonBusiness: jest.fn().mockImplementation(() => {
      const real = new actual.LessonBusiness();
      real.updatelearningpracticequiz = jest.fn();
      return real;
    }),
  };
});

const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Y = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MESSAGE = "These belong to different organisations, so one can't be attached to the other.";
const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };

let counter = 0;
const uid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

type Fx = ReturnType<typeof makeFixture>;
const makeFixture = (owner: string | null) => {
  const tag = owner === X ? "tagx" : owner === Y ? "tagy" : "tagu";
  const f = {
    owner,
    curriculum: uid(), grade: uid(), level: uid(), lesson: uid(), practice: uid(), quiz: uid(), baseline: uid(),
    question: uid(), document: uid(), subject: uid(), learning: uid(), plan: uid(), school: uid(), standard: uid(),
    qtag: `q${tag}`, dtag: `d${tag}`,
  };
  db.add("curriculums", { curriculumid: f.curriculum, curriculumname: `c-${tag}`, curriculumstatus: true, organisationid: owner, subjectid: f.subject });
  db.publish(f.curriculum, owner);
  db.add("subjects", { subjectid: f.subject, subjectname: `s-${tag}`, subjectstatus: true, organisationid: owner });
  db.add("grades", { gradeid: f.grade, curriculumid: f.curriculum });
  db.add("levels", { levelid: f.level, gradeid: f.grade });
  db.add("lessons", { lessonid: f.lesson, levelid: f.level });
  db.add("lessonpractices", { lessonpracticeid: f.practice, lessonid: f.lesson });
  db.add("lessonquizzes", { lessonquizid: f.quiz, lessonid: f.lesson });
  db.add("lessonlearnings", { lessonlearningid: f.learning, lessonid: f.lesson, documentid: f.document });
  db.add("lessonplans", { lessonplanid: f.plan, lessonid: f.lesson, documentid: f.document });
  db.add("curriculumbaseline", { curriculumbaselineid: f.baseline, curriculumid: f.curriculum, baselinetype: 1, baselinestatus: true });
  db.add("questions", { questionid: f.question, questionidentifier: `qi-${tag}`, organisationid: owner, questiontags: [] });
  db.add("documents", { documentid: f.document, documentname: `doc-${tag}`, documenttypeid: 2, organisationid: owner, documenttags: [] });
  db.add("questiontags", { questiontagid: uid(), questiontagname: f.qtag, organisationid: owner });
  db.add("documenttags", { documenttagid: uid(), documenttagname: f.dtag, organisationid: owner });
  db.add("schools", { schoolid: f.school, schoolname: `school-${tag}`, organisationid: owner, curriculums: [] });
  // a class of the school: `students.standard` is a foreign key, so the import names a class that is there
  db.add("standards", { standardid: f.standard, standardname: `class-${tag}`, schoolid: f.school, isdeleted: false });
  return f;
};

const bearer = (claims: Record<string, unknown>) =>
  `Bearer ${sign({ jti: "test-jti", ...claims }, Config.fortyk.api.applicationsecret, { expiresIn: "5m" })}`;
const PERMS = [...ORGANISATION_ADMIN_PERMISSIONS_20261002];
// Enrolling learners is limited to the caller's own schools (people-scope.leak.spec.ts), so the owner matrix for learners runs
// as a platform user not acting as an organisation, who may use any school: only the owners of the school and the curriculum differ.
const asPlatform = bearer({ lmsuserid: "p", lmsuserroles: [Role.superadmin], permissions: ["superadmin", ...PERMS], organisationid: null, isplatform: true });
const asX = bearer({ lmsuserid: "oa", lmsuserroles: [Role.organisationadmin], permissions: PERMS, organisationid: X, isplatform: false });

type Case = [label: string, parent: string | null, other: string | null, allowed: boolean];
const OWNERS: Case[] = [
  ["the same owner (X, X)", X, X, true],
  ["different owners (X, Y)", X, Y, false],
  ["different owners (Y, X)", Y, X, false],
  ["the attached side has no owner (X, none)", X, null, true],
  ["the parent has no owner (none, Y)", null, Y, true],
  ["neither has an owner", null, null, true],
];

describe("attaching refuses a cross-owner link", () => {
  let app: INestApplication;
  const fx: Record<string, Fx> = {};
  const fixtureOf = (owner: string | null) => fx[String(owner)];

  beforeAll(async () => {
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot({ ttl: 60, limit: 1000 })],
      controllers: [
        LessonPracticeQuestionController, LessonQuizQuestionController, LevelQuizQuestionController, LessonLearningController, LessonPlanController,
        BaselinequestionController, CurriculumBaseLineController, CurriculumController, QuestionController, DocumentController,
        GradeController, LevelController, LessonController, LessonPracticeController, LessonQuizController, StudentController,
      ],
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
    counter = 0;
    // a second set per owner (the "other" side must be a different row from the parent)
    for (const owner of [X, Y, null]) fx[String(owner)] = makeFixture(owner);
  });

  /** Every table as it stood when the last request was sent (after the spec set its rows up). */
  let before: ReturnType<ContentFake["snapshot"]>;
  const call = (method: "post" | "put" | "get", path: string, body?: object, token = asPlatform) => {
    before = db.snapshot();
    const req = request(app.getHttpServer())[method](path).set("Authorization", token);
    return body ? req.send(body) : req;
  };

  /** The column an allowed update must have written: any update changes `updated_at`, so a changed snapshot alone proves nothing. */
  type Stored = { table: ContentTable; key: string; id: string; column: string; expected: unknown };
  const expectStored = ({ table, key, id, column, expected }: Stored) => {
    const row = db.tables[table].find((r) => r[key] === id);
    expect(row).toBeDefined();
    expect(row![column]).toEqual(expected);
  };

  /**
   * Runs one path over every owner combination. `table` is the table the attach writes to (checked after a refusal).
   * A path that updates a row (`created` false) names, in `stored`, the row and column the update sets and the value it must
   * hold afterwards, so an allowed update that dropped the new id fails.
   */
  const matrix = (
    name: string,
    table: ContentTable,
    send: (parent: Fx, other: Fx) => ReturnType<typeof call>,
    created = true,
    stored?: (parent: Fx, other: Fx) => Stored,
    /** The attached row must also be in the parent's own module: where the owners agree only by one being unowned, that refuses. */
    sameModuleOnly = false,
  ) =>
    describe(name, () => {
      it.each(OWNERS)("%s", async (_label, parentOwner, otherOwner, allowed) => {
        // distinct rows even for the same owner: use two fixtures of that owner
        const parent = fixtureOf(parentOwner);
        const other = parentOwner === otherOwner ? makeFixture(otherOwner) : fixtureOf(otherOwner);
        const res = await send(parent, other);
        if (allowed && sameModuleOnly && parentOwner !== other.owner) {
          // the owners do not clash, but the lesson is another module's (a lesson has the owner of its own module)
          expect(res.status).toBe(400);
          expect(res.body.fields).toEqual([{ field: "lessonid", message: "That lesson is not in this module." }]);
          expect(db.snapshot()).toEqual(before);
        } else if (allowed) {
          expect(res.status).toBe(200);
          if (created) expect(db.createdIn(table).length).toBeGreaterThan(0);
          else {
            expect(db.snapshot()).not.toEqual(before);
            expect(stored).toBeDefined();
            expectStored(stored!(parent, other));
          }
        } else {
          expect(res.status).toBe(400);
          expect(res.body.code).toBe("INVALID_INPUT");
          expect(res.body.errormessage).toBe(MESSAGE);
          expect(JSON.stringify(res.body)).not.toContain(X);
          expect(JSON.stringify(res.body)).not.toContain(Y);
          expect(db.createdIn(table)).toEqual([]);
          expect(db.snapshot()).toEqual(before);
        }
      });
    });

  describe("a question to a practice, a quiz, a level quiz and a baseline", () => {
    matrix("POST /lesson/practice/question/:practiceid/:questionid/:order", "lessonpracticequestions", (p, q) =>
      call("post", `/lesson/practice/question/${p.practice}/${q.question}/1`));
    matrix("POST /lesson/quiz/question/:quizid/:questionid/:order", "lessonquizquestions", (p, q) =>
      call("post", `/lesson/quiz/question/${p.quiz}/${q.question}/1`));
    matrix("POST /level/quiz/question/:levelid/:questionid/:order", "levelquizquestions", (p, q) =>
      call("post", `/level/quiz/question/${p.level}/${q.question}/1`));
    matrix("POST /baselinequestion/create", "baselinequestion", (p, q) =>
      call("post", "/baselinequestion/create", { curriculumbaselineid: p.baseline, questionid: q.question, baselinequestionorder: 1 }));
  });

  describe("a lesson set on a level quiz question: the lesson must have the owner of both ends of the row", () => {
    let row = "";
    matrix("PUT /level/quiz/question/setlesson/:id", "levelquizquestions", (rowOwner, lessonFx) => {
      row = uid();
      db.add("levelquizquestions", { levelquizquestionid: row, levelid: rowOwner.level, questionid: rowOwner.question });
      // a lesson can only be tied inside its own module: where the two owners are the same, the lesson is one of the row's module
      if (rowOwner.owner === lessonFx.owner) db.tables.lessons.find((l) => l.lessonid === lessonFx.lesson)!.levelid = rowOwner.level;
      return call("put", `/level/quiz/question/setlesson/${row}`, { lessonid: lessonFx.lesson });
    }, false, (_rowOwner, lessonFx) => ({ table: "levelquizquestions", key: "levelquizquestionid", id: row, column: "lessonid", expected: lessonFx.lesson }), true);

    it("a row whose own ends disagree is judged by both: a lesson of Y cannot be set on a row of X, whatever the question's owner", async () => {
      const row = uid();
      db.add("levelquizquestions", { levelquizquestionid: row, levelid: fx[X].level, questionid: fx.null.question });
      const refusedY = await call("put", `/level/quiz/question/setlesson/${row}`, { lessonid: fx[Y].lesson });
      expect(refusedY.status).toBe(400);
      // refused by the owner rule (not by the same-module rule that also refuses a lesson of another organisation)
      expect(refusedY.body.errormessage).toBe(MESSAGE);
      expect(db.snapshot()).toEqual(before);
      expect((await call("put", `/level/quiz/question/setlesson/${row}`, { lessonid: fx[X].lesson })).status).toBe(200);
      expect(db.snapshot()).not.toEqual(before);
    });

    it("...and by the question end alone, with the lesson of the row's own module: a row on X's level whose question is Y's takes no lesson", async () => {
      const row = uid();
      db.add("levelquizquestions", { levelquizquestionid: row, levelid: fx[X].level, questionid: fx[Y].question });
      const res = await call("put", `/level/quiz/question/setlesson/${row}`, { lessonid: fx[X].lesson });
      expect(res.status).toBe(400);
      expect(res.body.errormessage).toBe(MESSAGE);
      expect(db.snapshot()).toEqual(before);
    });

    it("...and by the question end alone: a row on an unowned level whose question is X's takes no lesson of Y", async () => {
      const row = uid();
      db.add("levelquizquestions", { levelquizquestionid: row, levelid: fx.null.level, questionid: fx[X].question });
      expect((await call("put", `/level/quiz/question/setlesson/${row}`, { lessonid: fx[Y].lesson })).status).toBe(400);
      expect(db.snapshot()).toEqual(before);
      // a lesson of the row's own (unowned) module is allowed whatever the question's owner; X's lesson is another module's
      const own = uid();
      db.add("lessons", { lessonid: own, levelid: fx.null.level });
      expect((await call("put", `/level/quiz/question/setlesson/${row}`, { lessonid: fx[X].lesson })).status).toBe(400);
      expect(db.snapshot()).toEqual(before);
      expect((await call("put", `/level/quiz/question/setlesson/${row}`, { lessonid: own })).status).toBe(200);
      expect(db.snapshot()).not.toEqual(before);
    });
  });

  describe("a document to a learning and to a plan", () => {
    const learning = (p: Fx, d: Fx) => ({ documentid: d.document, lessonlearningname: "ការរៀន", lessonlearningdescription: "ពិពណ៌នា", lessonlearningorder: 1 });
    const learningUpdate = (p: Fx, d: Fx) => ({ documentid: d.document, lessonid: p.lesson, lessonlearningname: "ការរៀន", lessonlearningdescription: "ពិពណ៌នា" });
    matrix("POST /lesson/learning/:lessonid", "lessonlearnings", (p, d) => call("post", `/lesson/learning/${p.lesson}`, learning(p, d)));
    matrix("PUT /lesson/learning/:id (re-pointing its document)", "lessonlearnings", (p, d) =>
      call("put", `/lesson/learning/${p.learning}`, learningUpdate(p, d)), false,
      (p, d) => ({ table: "lessonlearnings", key: "lessonlearningid", id: p.learning, column: "documentid", expected: d.document }));
    const plan = (d: Fx) => ({ documentid: d.document, lessonplanname: "ផែនការ", lessonplandescription: "ពិពណ៌នា", lessonplanorder: 1 });
    const planUpdate = (p: Fx, d: Fx) => ({ documentid: d.document, lessonid: p.lesson, lessonplanname: "ផែនការ", lessonplandescription: "ពិពណ៌នា" });
    matrix("POST /lesson/plan/:lessonid", "lessonplans", (p, d) => call("post", `/lesson/plan/${p.lesson}`, plan(d)));
    matrix("PUT /lesson/plan/:id (re-pointing its document)", "lessonplans", (p, d) =>
      call("put", `/lesson/plan/${p.plan}`, planUpdate(p, d)), false,
      (p, d) => ({ table: "lessonplans", key: "lessonplanid", id: p.plan, column: "documentid", expected: d.document }));
  });

  describe("a tag to a question and to a document (tags are stored by name)", () => {
    matrix("GET /question/tag/:questionid/:tag", "questions", (p, t) => call("get", `/question/tag/${p.question}/${t.qtag}`), false,
      (p, t) => ({ table: "questions", key: "questionid", id: p.question, column: "questiontags", expected: [t.qtag] }));
    matrix("GET /document/tag/:documentid/:tag", "documents", (p, t) => call("get", `/document/tag/${p.document}/${t.dtag}`), false,
      (p, t) => ({ table: "documents", key: "documentid", id: p.document, column: "documenttags", expected: [t.dtag] }));

    it("POST /question/create with tags: for X a tag name means X's own tag, and a name Y holds is a new name like any other (nothing tells X who holds it)", async () => {
      const body = (tags: string[]) => ({ questionidentifier: `new-${tags.join("-")}`, questiontext: "សួស្តី", templatetypeid: 1, questioncorrectvalue: 1, questiontags: tags });
      expect((await call("post", "/question/create", body([fx[X].qtag, "brandnew"]), asX)).status).toBe(200);
      const yName = await call("post", "/question/create", body([fx[Y].qtag]), asX);
      expect(yName.status).toBe(200);
      expect(db.createdIn("questions")).toHaveLength(2);
      expect(db.createdIn("questions")[1]).toMatchObject({ organisationid: X, questiontags: [fx[Y].qtag] });
    });
  });

  describe("a subject to a curriculum", () => {
    matrix("PUT /curriculum/:id (changing its subject)", "curriculums", (p, s) =>
      call("put", `/curriculum/${p.curriculum}`, { curriculumname: "Renamed", subjectid: s.subject, countryid: [] }), false,
      (p, s) => ({ table: "curriculums", key: "curriculumid", id: p.curriculum, column: "subjectid", expected: s.subject }));
  });

  describe("a baseline to its curriculum and its schools", () => {
    let named = 0;
    const body = (curriculum: Fx, schools: Fx[] = []) => ({
      baselineid: curriculum.curriculum, curriculumid: curriculum.curriculum, baselinename: `Baseline ${++named}`, baselinetype: 2,
      startdate: "2026-01-01", enddate: "2026-12-31", schoolid: schools.map((s) => s.school),
    });
    it("X's Organisation Admin may make a baseline for a curriculum of X, not for one of Y or an unowned one (400 as for one that is not there, nothing written)", async () => {
      expect((await call("post", "/curriculumbaseline/create", body(fx[X]), asX)).status).toBe(200);
      db.created.length = 0;
      for (const other of [fx[Y], fx.null]) {
        const refused = await call("post", "/curriculumbaseline/create", body(other), asX);
        expect(refused.status).toBe(400);
        expect(refused.body.fields).toEqual([{ field: "curriculumid", message: "That curriculum doesn't exist." }]);
      }
      expect(db.createdIn("curriculumbaseline")).toEqual([]);
      expect(db.snapshot()).toEqual(before);
    });

    it("a school of another owner than the curriculum cannot be attached; one of the same owner or none can", async () => {
      db.created.length = 0;
      expect((await call("post", "/curriculumbaseline/create", body(fx[X], [fx[Y]]))).status).toBe(400);
      expect(db.createdIn("curriculumbaseline")).toEqual([]);
      expect(db.snapshot()).toEqual(before);
      expect((await call("post", "/curriculumbaseline/create", body(fx[X], [fx[X], fx.null]))).status).toBe(200);
    });

    it("a platform user acting as X is judged as X; one not acting has no side to compare and is not refused", async () => {
      const acting = bearer({ lmsuserid: "p", lmsuserroles: [Role.superadmin], permissions: ["superadmin", ...PERMS], organisationid: X, isplatform: true });
      const notActing = bearer({ lmsuserid: "p", lmsuserroles: [Role.superadmin], permissions: ["superadmin", ...PERMS], organisationid: null, isplatform: true });
      const send = (token: string, curriculum: Fx) => request(app.getHttpServer()).post("/curriculumbaseline/create").set("Authorization", token).send(body(curriculum));
      expect((await send(acting, fx[Y])).status).toBe(400);
      expect((await send(acting, fx[X])).status).toBe(200);
      expect((await send(notActing, fx[Y])).status).toBe(200);
    });

    it("PUT /curriculumbaseline/update/:id: re-pointing it at a curriculum of another owner is refused (400)", async () => {
      const res = await call("put", `/curriculumbaseline/update/${fx[X].baseline}`, { ...body(fx[Y]), baselineid: fx[Y].curriculum });
      expect(res.status).toBe(400);
      expect(res.body.errormessage).toBe(MESSAGE);
      expect(db.snapshot()).toEqual(before);
    });

    const stored = (baseline: string) => db.tables.curriculumbaseline.find((r) => r.curriculumbaselineid === baseline)!;

    it("PUT /curriculumbaseline/update/:id: a baselineid of another owner in the body is not stored; the curriculum's own id is", async () => {
      const res = await call("put", `/curriculumbaseline/update/${fx[X].baseline}`, { ...body(fx[X]), baselineid: fx[Y].curriculum });
      expect(res.status).toBe(200);
      expect(stored(fx[X].baseline).curriculumid).toBe(fx[X].curriculum);
      expect(stored(fx[X].baseline).baselineid).toBe(fx[X].curriculum);
      expect(JSON.stringify(stored(fx[X].baseline))).not.toContain(fx[Y].curriculum);
    });

    it("PUT /curriculumbaseline/update/:id: the body is checked like create's: no curriculumid is a 400 (INVALID_INPUT) and nothing is written", async () => {
      const { curriculumid, ...withoutCurriculum } = body(fx[X]);
      expect(curriculumid).toBeDefined();
      const res = await call("put", `/curriculumbaseline/update/${fx[X].baseline}`, withoutCurriculum);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_INPUT");
      expect(db.snapshot()).toEqual(before);
    });
  });

  describe("a subtree moved to a new parent: it may only go to a parent of its own owner (the parent id is a body field of the update)", () => {
    const platformNotActing = bearer({ lmsuserid: "p", lmsuserroles: [Role.superadmin], permissions: ["superadmin", ...PERMS], organisationid: null, isplatform: true });
    const names = { gradename: "Grade A", levelname: "Level A", lessonname: "Lesson A", lessonpracticename: "Practice A", lessonquizname: "Quiz A" };
    // [route, the update sent for `own` (the subtree) with `newParent` as the parent id, the row and parent column that update sets]
    const routes: Array<[string, (own: Fx, newParent: Fx) => ReturnType<typeof call>, (own: Fx, newParent: Fx) => Stored]> = [
      ["PUT /grade/:id (curriculumid)", (own, np) =>
        call("put", `/grade/${own.grade}`, { gradename: names.gradename, gradeorder: 1, curriculumid: np.curriculum, passing_points: 8 }),
        (own, np) => ({ table: "grades", key: "gradeid", id: own.grade, column: "curriculumid", expected: np.curriculum })],
      ["PUT /level/:id (gradeid)", (own, np) =>
        call("put", `/level/${own.level}`, { levelname: names.levelname, levelorder: 1, gradeid: np.grade, quiz_points: 10, passing_points: 8 }),
        (own, np) => ({ table: "levels", key: "levelid", id: own.level, column: "gradeid", expected: np.grade })],
      ["PUT /lesson/:id (levelid)", (own, np) =>
        call("put", `/lesson/${own.lesson}`, { lessonname: names.lessonname, lessonorder: 1, levelid: np.level, total_points: 100, passing_points: 0 }),
        (own, np) => ({ table: "lessons", key: "lessonid", id: own.lesson, column: "levelid", expected: np.level })],
      ["PUT /lesson/practice/:id (lessonid)", (own, np) =>
        call("put", `/lesson/practice/${own.practice}`, { lessonid: np.lesson, lessonpracticename: names.lessonpracticename, lessonpracticedescription: "ពិពណ៌នា", points: 10 }),
        (own, np) => ({ table: "lessonpractices", key: "lessonpracticeid", id: own.practice, column: "lessonid", expected: np.lesson })],
      ["PUT /lesson/quiz/:id (lessonid)", (own, np) =>
        call("put", `/lesson/quiz/${own.quiz}`, { lessonid: np.lesson, lessonquizname: names.lessonquizname, lessonquizdescription: "ពិពណ៌នា", points: 10 }),
        (own, np) => ({ table: "lessonquizzes", key: "lessonquizid", id: own.quiz, column: "lessonid", expected: np.lesson })],
    ];
    for (const [name, send, stored] of routes) matrix(name, "grades", send, false, stored);

    // a baseline's own owner is its curriculum's. The caller check already judges the new curriculum, so the rows that
    // isolate the new rule are those where the caller is not acting (no side to compare) or is X with a baseline of Y.
    const baselineUpdate = (own: Fx, np: Fx, token = asX) =>
      call("put", `/curriculumbaseline/update/${own.baseline}`, {
        baselineid: np.curriculum, curriculumid: np.curriculum, baselinename: "Moved baseline", baselinetype: 2,
        startdate: "2026-01-01", enddate: "2026-12-31", schoolid: [],
      }, token);
    describe("PUT /curriculumbaseline/update/:id (curriculumid), by a platform user who is not acting", () => {
      it.each(OWNERS)("%s", async (_label, ownOwner, newOwner, allowed) => {
        const own = fixtureOf(ownOwner);
        const np = ownOwner === newOwner ? makeFixture(newOwner) : fixtureOf(newOwner);
        const res = await baselineUpdate(own, np, platformNotActing);
        if (allowed) {
          expect(res.status).toBe(200);
          expect(db.snapshot()).not.toEqual(before);
          expectStored({ table: "curriculumbaseline", key: "curriculumbaselineid", id: own.baseline, column: "curriculumid", expected: np.curriculum });
          expectStored({ table: "curriculumbaseline", key: "curriculumbaselineid", id: own.baseline, column: "baselineid", expected: np.curriculum });
        } else {
          expect(res.status).toBe(400);
          expect(res.body.errormessage).toBe(MESSAGE);
          expect(db.snapshot()).toEqual(before);
        }
      });
    });
    it("PUT /curriculumbaseline/update/:id: X's Organisation Admin cannot move a baseline of Y onto a curriculum of X: the baseline is not found (400, as one that is not there)", async () => {
      const res = await baselineUpdate(fx[Y], fx[X], asX);
      expect(res.status).toBe(400);
      expect(res.body.fields).toEqual([{ field: "curriculumbaselineid", message: "That midline curriculum doesn't exist." }]);
      expect(db.snapshot()).toEqual(before);
    });

    describe("a form that sends the stored parent id again is not refused", () => {
      const resend: Array<[string, (own: Fx) => ReturnType<typeof call>]> = [
        ...routes.map(([name, send]) => [name, (own: Fx) => send(own, own)] as [string, (own: Fx) => ReturnType<typeof call>]),
        ["PUT /curriculumbaseline/update/:id (curriculumid)", (own) => baselineUpdate(own, own)],
      ];
      it.each(resend)("%s: 200", async (_name, send) => {
        expect((await send(fx[X])).status).toBe(200);
        expect(db.snapshot()).not.toEqual(before);
      });
    });
  });

  describe("a learner enrolled on a curriculum: the school and the curriculum must have the same owner", () => {
    const row = (n: number) => ({
      city: "ភ្នំពេញ", country: "Cambodia", dateofjoin: "01-01-2026", studentfirstname: `សុខា${n}`, genderid: "1", state: "Phnom Penh",
      schoolusername: `learner${n}`, schooluserpasswordhash: "pass1234",
    });
    const importBody = (school: Fx, curriculums: Fx[]) => ({ curriculumid: curriculums.map((c) => c.curriculum), schoolid: school.school, standard: school.standard, students: [row(1)] });
    matrix("POST /student/create (the import)", "students", (school, curriculum) => call("post", "/student/create", importBody(school, [curriculum]), asPlatform));

    it("a second curriculum of another owner among the first stops the whole import (400), nothing is written", async () => {
      const refused = await call("post", "/student/create", importBody(fx[X], [fx[X], fx[Y]]), asPlatform);
      expect(refused.status).toBe(400);
      expect(refused.body.errormessage).toBe(MESSAGE);
      expect(db.createdIn("students")).toEqual([]);
      expect(db.createdIn("schoolusers")).toEqual([]);
      expect(db.snapshot()).toEqual(before);
    });

    describe("the CSV update (PUT /student/update), refused before any row is written", () => {
      const nameOf = (f: Fx) => String(db.tables.curriculums.find((c) => c.curriculumid === f.curriculum)!.curriculumname);
      const schoolNameOf = (f: Fx) => String(db.tables.schools.find((c) => c.schoolid === f.school)!.schoolname);
      // a learner in the school of `f`, and the CSV row that names a school and curriculums for it
      const learner = (f: Fx, n: number) => {
        const studentid = uid();
        const schooluserid = uid();
        db.add("students", { studentid, schooluserid, schoolid: f.school, schooluser: { schooluserid, schoolusername: `learner${n}` }, curriculumids: [] });
        db.add("schoolusers", { schooluserid, schoolusername: `learner${n}`, schoolid: f.school });
        return { studentid, schooluserid, n };
      };
      const csvRow = (l: { studentid: string; schooluserid: string; n: number }, school: Fx, curriculum: Fx) => ({
        studentid: l.studentid, schooluserid: l.schooluserid, schoolusername: `learner${l.n}`, schoolname: schoolNameOf(school), standard: "Class A",
        curriculums: nameOf(curriculum), studentfirstname: `សុខា${l.n}`, genderid: "1", city: "ភ្នំពេញ", country: "Cambodia", state: "Phnom Penh",
        dateofjoin: "01-01-2026", isactive: 1,
      });
      const update = (rows: object[]) => call("put", "/student/update", { students: rows }, asPlatform);
      const storedCurriculums = (l: { studentid: string }) => db.tables.students.find((r) => r.studentid === l.studentid)!.curriculumids;
      beforeEach(() => {
        // a class belongs to a school: the one the learners are in
        db.add("standards", { standardid: uid(), standardname: "Class A", schoolid: fx[X].school });
        // the school is found by its name through `WHERE TRIM(schoolname) = ?`, which the fake does not read
        jest.spyOn(schools, "findAll").mockImplementation((async (o: { where: { logic: string } }) =>
          db.tables.schools.filter((r) => String(r.schoolname).trim() === o.where.logic)) as never);
      });

      it("a curriculum of the school's owner is enrolled, and so is an unowned one", async () => {
        const own = learner(fx[X], 1);
        const unowned = learner(fx[X], 2);
        expect((await update([csvRow(own, fx[X], fx[X]), csvRow(unowned, fx[X], fx.null)])).status).toBe(200);
        expect(storedCurriculums(own)).toEqual([fx[X].curriculum]);
        expect(storedCurriculums(unowned)).toEqual([fx.null.curriculum]);
      });

      it("a curriculum of another owner is refused (400: a name means the school's owner's curriculum, so it is a name nobody holds), and the rows before it in the file are not written either", async () => {
        const first = learner(fx[X], 1);
        const second = learner(fx[X], 2);
        const res = await update([csvRow(first, fx[X], fx[X]), csvRow(second, fx[X], fx[Y])]);
                expect(res.status).toBe(400);
        expect(res.body.errormessage).toBe("One or more of those curriculums doesn't exist.");
        expect(db.snapshot()).toEqual(before);
        expect(storedCurriculums(first)).toEqual([]);
      });
    });
  });

  describe("a baseline clone: the clone is the target curriculum's, so the owners must agree and so must every question copied", () => {
    const clone = (source: Fx, target: Fx) => call("post", "/baselinequestion/clone", { curriculumbaselineid: source.baseline, clonecurriculumbaselineid: target.baseline });
    beforeEach(() => {
      // every fixture's baseline holds one question; the targets of a clone are fresh (empty) baselines
      for (const f of Object.values(fx)) db.add("baselinequestion", { baselinequestionid: uid(), curriculumbaselineid: f.baseline, questionid: f.question, baselinequestionorder: 1, baselinequestionstatus: true });
    });
    it("two baselines of one owner: allowed, and the copies are written", async () => {
      const second = makeFixture(X);
      expect((await clone(fx[X], second)).status).toBe(200);
      expect(db.createdIn("baselinequestion").length).toBeGreaterThan(0);
    });
    it("a baseline of X cannot be cloned onto one of Y, or the other way (400), nothing is written", async () => {
      expect((await clone(fx[X], makeFixture(Y))).status).toBe(400);
      expect(db.snapshot()).toEqual(before);
      expect((await clone(fx[Y], makeFixture(X))).status).toBe(400);
      expect(db.snapshot()).toEqual(before);
      expect(db.createdIn("baselinequestion")).toEqual([]);
    });
    it("a question that belongs to another owner than the target baseline stops the clone", async () => {
      const second = makeFixture(X);
      db.tables.baselinequestion.find((r) => r.curriculumbaselineid === fx[X].baseline)!.questionid = fx[Y].question;
      expect((await clone(fx[X], second)).status).toBe(400);
      expect(db.createdIn("baselinequestion")).toEqual([]);
      expect(db.snapshot()).toEqual(before);
    });
    it("...also when the source baseline is unowned: it takes no question of Y onto a baseline of X (the question is judged against the target)", async () => {
      db.tables.baselinequestion.find((r) => r.curriculumbaselineid === fx.null.baseline)!.questionid = fx[Y].question;
      expect((await clone(fx.null, makeFixture(X))).status).toBe(400);
      expect(db.createdIn("baselinequestion")).toEqual([]);
      expect(db.snapshot()).toEqual(before);
    });
    it("the two baselines' own owners are compared even when no copied question carries an owner", async () => {
      db.tables.questions.find((q) => q.questionid === fx[X].question)!.organisationid = null;
      expect((await clone(fx[X], makeFixture(Y))).status).toBe(400);
      expect(db.createdIn("baselinequestion")).toEqual([]);
      expect(db.snapshot()).toEqual(before);
    });
    it("unowned baselines clone onto an owned one (until the owners are assigned)", async () => {
      expect((await clone(fx.null, makeFixture(X))).status).toBe(200);
    });
  });
});
