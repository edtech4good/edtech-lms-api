import { OrgContext } from "src/decorators/org.decorator";
import { ValidationException } from "src/models/ValidationException";
import { ContentFake } from "src/test-support/content-fake";
import { LessonPracticeQuestionBusiness } from "./lessonpracticequestion.business";
import { LessonQuizQuestionBusiness } from "./lessonquizquestion.business";
import { LevelQuizQuestionBusiness } from "./levelquizquestion.business";
import { BaselineQuestionBusiness } from "./baslinequestion.business";
import { QuestionBusiness } from "./question.business";

/**
 * A library question that is still used (an active link in a practice, a lesson quiz, a module quiz or a baseline, under a
 * container that is not deleted) cannot be deleted or switched off; both are refused on `questionid` before anything is written.
 * In-memory tables (ContentFake), no database.
 */
const db = new ContentFake();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const O1 = id(901), O2 = id(902);
const C1 = id(1), G1 = id(2), L1 = id(3), S1 = id(4), PR1 = id(5), QZ1 = id(6), BL1 = id(7);
const C2 = id(11), G2 = id(12), L2 = id(13), S2 = id(14), PR2 = id(15);
const Q = id(50);
const user = { lmsuserid: id(99) } as never;
const CURRICULUM = "កម្មវិធីសិក្សាភាសាខ្មែរ", MODULE = "ម៉ូឌុលទីមួយ", LESSON = "មេរៀនអាន";
const org = (organisationid: string): OrgContext => ({ organisationid, isplatform: false, permissions: [] });

const row = (table: string, key: string, value: string) => db.tables[table].find((r) => r[key] === value)!;
const msg = (places: string) => `This question is used in ${places}. Remove it there first.`;

type Kind = "practice" | "quiz" | "levelquiz" | "baseline";
const LABEL: Record<Kind, string> = {
  practice: `the practice of ${LESSON}`,
  quiz: `the quiz of ${LESSON}`,
  levelquiz: `the quiz of ${MODULE}`,
  baseline: `the baseline of ${CURRICULUM}`,
};

/** A curriculum "C1" of organisation 1 with one grade, module, lesson with a practice and a quiz, a baseline, and the library question. */
const build = () => {
  jest.restoreAllMocks();
  db.install();
  db.add("curriculums", { curriculumid: C1, curriculumname: CURRICULUM, organisationid: O1 });
  db.add("grades", { gradeid: G1, curriculumid: C1, gradename: "ថ្នាក់ទីមួយ", gradestatus: true });
  db.add("levels", { levelid: L1, gradeid: G1, levelname: MODULE, levelstatus: true });
  db.add("lessons", { lessonid: S1, levelid: L1, lessonname: LESSON, lessonstatus: true });
  db.add("lessonpractices", { lessonpracticeid: PR1, lessonid: S1, lessonpracticestatus: true });
  db.add("lessonquizzes", { lessonquizid: QZ1, lessonid: S1 });
  db.add("curriculumbaseline", { curriculumbaselineid: BL1, curriculumid: C1, baselinestatus: true });
  db.add("questions", { questionid: Q, questionidentifier: "q-1", questiontext: "សួស្តី", templatetypeid: 1, organisationid: O1, questionstatus: true, lastupdated: new Date("2026-01-01") });
};

/** One link of the given kind, with its own id, to the question. */
const link = (kind: Kind, n = 1, over: Record<string, unknown> = {}, questionid = Q) => {
  const lid = id(200 + n);
  if (kind === "practice") db.add("lessonpracticequestions", { lessonpracticequestionid: lid, lessonpracticeid: PR1, questionid, lessonpracticequestionorder: n, lessonpracticequestionstatus: true, ...over });
  if (kind === "quiz") db.add("lessonquizquestions", { lessonquizquestionid: lid, lessonquizid: QZ1, questionid, lessonquizquestionorder: n, lessonquizquestionstatus: true, ...over });
  if (kind === "levelquiz") db.add("levelquizquestions", { levelquizquestionid: lid, levelid: L1, questionid, levelquizquestionorder: n, levelquizquestionstatus: true, ...over });
  if (kind === "baseline") db.add("baselinequestion", { baselinequestionid: lid, curriculumbaselineid: BL1, questionid, baselinequestionorder: n, baselinequestionstatus: true, ...over });
  return lid;
};

const routes = {
  delete: (b = new QuestionBusiness()) => b.deletequestion(Q, user),
  deactivate: (b = new QuestionBusiness()) => b.deactivatequestion(Q),
};
const refusal = async (p: Promise<unknown>) => {
  const error = (await p.catch((e) => e)) as ValidationException;
  expect(error).toBeInstanceOf(ValidationException);
  expect(error.getStatus()).toBe(400);
  return error.fields;
};

const KINDS: Kind[] = ["practice", "quiz", "levelquiz", "baseline"];

describe.each(Object.keys(routes) as Array<keyof typeof routes>)("%s a library question", (route) => {
  const act = routes[route];

  describe.each(KINDS)("used by %s", (kind) => {
    it("is refused on questionid, naming the place, and nothing is written (flags and edit times)", async () => {
      build();
      link(kind);
      const before = db.snapshot();
      expect(await refusal(act())).toEqual([{ field: "questionid", message: msg(LABEL[kind]) }]);
      expect(db.snapshot()).toEqual(before);
    });

    it("is allowed when the link is switched off", async () => {
      build();
      link(kind, 1, { lessonpracticequestionstatus: false, lessonquizquestionstatus: false, levelquizquestionstatus: false, baselinequestionstatus: false });
      await expect(act()).resolves.toBe(true);
    });

    it("is refused when the container above it is only switched off", async () => {
      build();
      link(kind);
      row("lessons", "lessonid", S1).lessonstatus = false;
      row("levels", "levelid", L1).levelstatus = false;
      row("grades", "gradeid", G1).gradestatus = false;
      row("lessonpractices", "lessonpracticeid", PR1).lessonpracticestatus = false;
      row("curriculumbaseline", "curriculumbaselineid", BL1).baselinestatus = false;
      expect(await refusal(act())).toEqual([{ field: "questionid", message: msg(LABEL[kind]) }]);
    });

    it("is allowed when the curriculum above it is deleted", async () => {
      build();
      link(kind);
      row("curriculums", "curriculumid", C1).isdeleted = true;
      await expect(act()).resolves.toBe(true);
    });

    it("is allowed when the grade above it is deleted", async () => {
      build();
      link(kind);
      row("grades", "gradeid", G1).isdeleted = true;
      // a baseline hangs under the curriculum, not a grade
      if (kind === "baseline") await expect(act()).rejects.toBeInstanceOf(ValidationException);
      else await expect(act()).resolves.toBe(true);
    });

    it("is allowed when the module above it is deleted", async () => {
      build();
      link(kind);
      row("levels", "levelid", L1).isdeleted = true;
      if (kind === "baseline") await expect(act()).rejects.toBeInstanceOf(ValidationException);
      else await expect(act()).resolves.toBe(true);
    });

    it("is allowed when the lesson above it is deleted", async () => {
      build();
      link(kind);
      row("lessons", "lessonid", S1).isdeleted = true;
      if (kind === "practice" || kind === "quiz") await expect(act()).resolves.toBe(true);
      else await expect(act()).rejects.toBeInstanceOf(ValidationException);
    });

    it("is allowed when the baseline above it is deleted", async () => {
      build();
      link(kind);
      row("curriculumbaseline", "curriculumbaselineid", BL1).isdeleted = true;
      if (kind === "baseline") await expect(act()).resolves.toBe(true);
      else await expect(act()).rejects.toBeInstanceOf(ValidationException);
    });

    it("works again after the link is removed from its place (the way out)", async () => {
      build();
      const lid = link(kind);
      const before = db.snapshot();
      await refusal(act());
      if (kind === "practice") await new LessonPracticeQuestionBusiness().deleteLessonPracticeQuestion(lid);
      if (kind === "quiz") await new LessonQuizQuestionBusiness().deleteLessonQuizQuestion(lid);
      if (kind === "levelquiz") await new LevelQuizQuestionBusiness().deleteLevelQuizQuestion(lid);
      if (kind === "baseline") await new BaselineQuestionBusiness().deleteBaselineQuestion(lid, user);
      expect(db.snapshot()).not.toEqual(before);
      await expect(act()).resolves.toBe(true);
      expect(row("questions", "questionid", Q)[route === "delete" ? "isdeleted" : "questionstatus"]).toBe(route === "delete");
    });
  });

  it("is allowed when the only link is a deleted baseline link (baseline links are soft-deleted)", async () => {
    build();
    link("baseline", 1, { isdeleted: true });
    await expect(act()).resolves.toBe(true);
  });

  it("works as before for a question that is not used", async () => {
    build();
    link("practice", 1, {}, id(51)); // another question is used, this one is not
    await expect(act()).resolves.toBe(true);
    expect(row("questions", "questionid", Q)[route === "delete" ? "isdeleted" : "questionstatus"]).toBe(route === "delete");
  });

  it("names every kind of place, once each, and at most three, then 'and <n> more'", async () => {
    build();
    link("practice", 1);
    link("quiz", 2);
    link("levelquiz", 3);
    expect(await refusal(act())).toEqual([{ field: "questionid", message: msg(`${LABEL.practice}, ${LABEL.quiz} and ${LABEL.levelquiz}`) }]);
    link("baseline", 4);
    expect(await refusal(act())).toEqual([{ field: "questionid", message: msg(`${LABEL.practice}, ${LABEL.quiz}, ${LABEL.levelquiz} and 1 more`) }]);
  });

  it("names six places as three and '3 more'", async () => {
    build();
    link("practice", 1);
    link("quiz", 2);
    link("levelquiz", 3);
    link("baseline", 4);
    db.add("lessons", { lessonid: S2, levelid: L1, lessonname: "មេរៀនសរសេរ", lessonstatus: true });
    db.add("lessonpractices", { lessonpracticeid: PR2, lessonid: S2, lessonpracticestatus: true });
    db.add("lessonpracticequestions", { lessonpracticequestionid: id(210), lessonpracticeid: PR2, questionid: Q, lessonpracticequestionorder: 1, lessonpracticequestionstatus: true });
    db.add("levels", { levelid: L2, gradeid: G1, levelname: "ម៉ូឌុលទីពីរ", levelstatus: true });
    db.add("levelquizquestions", { levelquizquestionid: id(211), levelid: L2, questionid: Q, levelquizquestionorder: 1, levelquizquestionstatus: true });
    expect(await refusal(act())).toEqual([{ field: "questionid", message: msg(`the practice of មេរៀនសរសេរ, ${LABEL.practice}, ${LABEL.quiz} and 3 more`) }]);
  });

  it("names a place once when the question is twice in the same quiz", async () => {
    build();
    link("quiz", 1);
    link("quiz", 2);
    expect(await refusal(act())).toEqual([{ field: "questionid", message: msg(LABEL.quiz) }]);
  });

  it("names a module once when the question is twice in the same module quiz", async () => {
    build();
    link("levelquiz", 1);
    link("levelquiz", 2);
    expect(await refusal(act())).toEqual([{ field: "questionid", message: msg(LABEL.levelquiz) }]);
  });

  describe("places outside the caller's organisation", () => {
    /** Organisation 2's curriculum also uses the question (a link that no organisation-1 caller may be told about). */
    const otherOrganisationUses = () => {
      db.add("curriculums", { curriculumid: C2, curriculumname: "កម្មវិធីសិក្សាផ្សេង", organisationid: O2 });
      db.add("grades", { gradeid: G2, curriculumid: C2, gradename: "ថ្នាក់ផ្សេង", gradestatus: true });
      db.add("levels", { levelid: L2, gradeid: G2, levelname: "ម៉ូឌុលផ្សេង", levelstatus: true });
      db.add("lessons", { lessonid: S2, levelid: L2, lessonname: "មេរៀនផ្សេង", lessonstatus: true });
      db.add("lessonpractices", { lessonpracticeid: PR2, lessonid: S2, lessonpracticestatus: true });
      db.add("lessonpracticequestions", { lessonpracticequestionid: id(220), lessonpracticeid: PR2, questionid: Q, lessonpracticequestionorder: 1, lessonpracticequestionstatus: true });
    };

    it("is counted but never named", async () => {
      build();
      link("quiz");
      otherOrganisationUses();
      const fields = await refusal(act(new QuestionBusiness(org(O1))));
      expect(fields).toEqual([{ field: "questionid", message: msg(`${LABEL.quiz} and 1 more`) }]);
      expect(JSON.stringify(fields)).not.toContain("មេរៀនផ្សេង");
    });

    it("is reported as content of another organisation when it is the only one", async () => {
      build();
      otherOrganisationUses();
      expect(await refusal(act(new QuestionBusiness(org(O1))))).toEqual([{ field: "questionid", message: msg("content of another organisation") }]);
    });

    it("is named for the platform, which sees every organisation", async () => {
      build();
      otherOrganisationUses();
      const platform: OrgContext = { organisationid: null, isplatform: true, permissions: [] };
      expect(await refusal(act(new QuestionBusiness(platform)))).toEqual([{ field: "questionid", message: msg("the practice of មេរៀនផ្សេង") }]);
    });

    it("a question of another organisation answers exactly as an absent one (not found), not as in use", async () => {
      build();
      link("quiz");
      const foreign = (await (act(new QuestionBusiness(org(O2))) as Promise<unknown>).catch((e) => e)) as Error;
      const absent = (await (new QuestionBusiness(org(O2)).deletequestion(id(77), user) as Promise<unknown>).catch((e) => e)) as Error;
      expect(foreign).not.toBeInstanceOf(ValidationException);
      expect(foreign).toBeInstanceOf(Error);
      expect(foreign.constructor).toBe(absent.constructor);
      expect(foreign.message).toBe(absent.message);
    });
  });

});

it("switching off a question that is already off is not refused", async () => {
  build();
  link("practice");
  row("questions", "questionid", Q).questionstatus = false;
  await expect(new QuestionBusiness().deactivatequestion(Q)).resolves.toBe(true);
});

describe("a question in use stays on, and can be switched on and edited", () => {
  it("switching it on and editing its text are not refused", async () => {
    build();
    link("practice");
    row("questions", "questionid", Q).questionstatus = false;
    await expect(new QuestionBusiness().activatequestion(Q)).resolves.toBe(true);
    const question = { questionid: Q, questionidentifier: "q-1", questiontext: "សួស្តីពិភពលោក", templatetypeid: 1 } as never;
    await expect(new QuestionBusiness().updatequestion(question, user)).resolves.toBeDefined();
    expect(row("questions", "questionid", Q).questionstatus).toBe(true);
  });

  it("the update cannot store questionstatus or isdeleted: a body that carries them changes neither", async () => {
    build();
    link("practice");
    const question = { questionid: Q, questionidentifier: "q-1", questiontext: "សួស្តី", templatetypeid: 1, questionstatus: false, isdeleted: true } as never;
    await new QuestionBusiness().updatequestion(question, user);
    expect(row("questions", "questionid", Q).questionstatus).toBe(true);
    expect(row("questions", "questionid", Q).isdeleted).toBe(false);
  });
});

describe("how the places are named", () => {
  const act = () => new QuestionBusiness().deletequestion(Q, user);
  const said = async () => ((await refusal(act())) as Array<{ message: string }>)[0].message;
  const practiceOf = (practiceid: string, lessonid: string, name: string | undefined, n: number) => {
    db.add("lessonpractices", { lessonpracticeid: practiceid, lessonid, lessonpracticestatus: true, ...(name === undefined ? {} : { lessonpracticename: name }) });
    db.add("lessonpracticequestions", { lessonpracticequestionid: id(300 + n), lessonpracticeid: practiceid, questionid: Q, lessonpracticequestionorder: n, lessonpracticequestionstatus: true });
  };

  it("two practices of one lesson are told apart by their names", async () => {
    build();
    practiceOf(id(31), S1, "លំហាត់ទីមួយ", 1);
    practiceOf(id(32), S1, "លំហាត់ទីពីរ", 2);
    expect(await said()).toBe(msg(`the practice លំហាត់ទីពីរ of ${LESSON} and the practice លំហាត់ទីមួយ of ${LESSON}`));
  });

  it("a quiz is named with its own name", async () => {
    build();
    row("lessonquizzes", "lessonquizid", QZ1).lessonquizname = "ការប្រលងចុងមេរៀន";
    link("quiz");
    expect(await said()).toBe(msg(`the quiz ការប្រលងចុងមេរៀន of ${LESSON}`));
  });

  it("a baseline and a midline of one curriculum are told apart by their names", async () => {
    build();
    row("curriculumbaseline", "curriculumbaselineid", BL1).baselinename = "ការវាយតម្លៃដើមគ្រា";
    db.add("curriculumbaseline", { curriculumbaselineid: id(8), curriculumid: C1, baselinestatus: true, baselinename: "ការវាយតម្លៃពាក់កណ្ដាល" });
    link("baseline", 1);
    db.add("baselinequestion", { baselinequestionid: id(310), curriculumbaselineid: id(8), questionid: Q, baselinequestionorder: 1, baselinequestionstatus: true });
    expect(await said()).toBe(msg(`the baseline ការវាយតម្លៃដើមគ្រា of ${CURRICULUM} and the baseline ការវាយតម្លៃពាក់កណ្ដាល of ${CURRICULUM}`));
  });

  it("a container with an empty or blank name keeps the plain form", async () => {
    build();
    practiceOf(id(31), S1, "", 1);
    practiceOf(id(32), S1, "   ", 2);
    practiceOf(id(33), S1, undefined, 3);
    expect(await said()).toBe(msg(`the practice of ${LESSON}`));
  });

  it("a module quiz stays 'the quiz of <module>'", async () => {
    build();
    link("levelquiz");
    expect(await said()).toBe(msg(LABEL.levelquiz));
  });

  it("places that read the same are named once, and '<n> more' counts the different texts left", async () => {
    build();
    // the same lesson name in two modules
    db.add("levels", { levelid: L2, gradeid: G1, levelname: "ម៉ូឌុលទីពីរ", levelstatus: true });
    db.add("lessons", { lessonid: S2, levelid: L2, lessonname: LESSON, lessonstatus: true });
    practiceOf(id(31), S1, "លំហាត់", 1);
    practiceOf(id(32), S2, "លំហាត់", 2);
    expect(await said()).toBe(msg(`the practice លំហាត់ of ${LESSON}`));
    // plus three other texts: three are named, one is left (not the folded copy)
    link("quiz", 3);
    link("levelquiz", 4);
    link("baseline", 5);
    expect(await said()).toBe(msg(`the practice លំហាត់ of ${LESSON}, the quiz of ${LESSON}, ${LABEL.levelquiz} and 1 more`));
  });

  it("the same places are named each time, whatever order the rows come back in", async () => {
    const names = ["ក", "ខ", "គ", "ឃ", "ង"];
    const texts: string[] = [];
    for (const reversed of [false, true]) {
      build();
      names.forEach((name, i) => practiceOf(id(40 + i), S1, `លំហាត់${name}`, i + 1));
      if (reversed) {
        db.tables.lessonpractices.reverse();
        db.tables.lessonpracticequestions.reverse();
      }
      texts.push(await said());
    }
    expect(texts[0]).toBe(texts[1]);
    expect(texts[0]).toBe(msg(`the practice លំហាត់ក of ${LESSON}, the practice លំហាត់ខ of ${LESSON}, the practice លំហាត់គ of ${LESSON} and 2 more`));
  });

  it("a name that is only the lesson's or the curriculum's own name keeps the plain form (spaces around it do not matter)", async () => {
    build();
    practiceOf(id(31), S1, LESSON, 1);
    row("lessonquizzes", "lessonquizid", QZ1).lessonquizname = `  ${LESSON} `;
    link("quiz");
    row("curriculumbaseline", "curriculumbaselineid", BL1).baselinename = CURRICULUM;
    link("baseline", 3);
    expect(await said()).toBe(msg(`${LABEL.practice}, ${LABEL.quiz} and ${LABEL.baseline}`));
  });

  it("several places in other organisations are each counted: two hidden plus visible ones", async () => {
    build();
    link("practice", 1);
    link("quiz", 2);
    // two places of organisation 2, which an organisation 1 caller is never told about
    db.add("curriculums", { curriculumid: C2, curriculumname: "កម្មវិធីសិក្សាផ្សេង", organisationid: O2 });
    db.add("grades", { gradeid: G2, curriculumid: C2, gradename: "ថ្នាក់ផ្សេង", gradestatus: true });
    db.add("levels", { levelid: L2, gradeid: G2, levelname: "ម៉ូឌុលផ្សេង", levelstatus: true });
    db.add("lessons", { lessonid: S2, levelid: L2, lessonname: "មេរៀនផ្សេង", lessonstatus: true });
    db.add("lessonpractices", { lessonpracticeid: PR2, lessonid: S2, lessonpracticestatus: true });
    db.add("lessonpracticequestions", { lessonpracticequestionid: id(320), lessonpracticeid: PR2, questionid: Q, lessonpracticequestionorder: 1, lessonpracticequestionstatus: true });
    db.add("levelquizquestions", { levelquizquestionid: id(321), levelid: L2, questionid: Q, levelquizquestionorder: 1, levelquizquestionstatus: true });
    const fields = await refusal(new QuestionBusiness(org(O1)).deletequestion(Q, user));
    expect(fields).toEqual([{ field: "questionid", message: msg(`${LABEL.practice}, ${LABEL.quiz} and 2 more`) }]);
    expect(JSON.stringify(fields)).not.toContain("ផ្សេង");
  });
});
