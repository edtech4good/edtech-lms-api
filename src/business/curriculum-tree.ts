import { orderBy } from "lodash";
import { Op } from "sequelize";
import { TRANSLATION_TABLES } from "src/constants/content-translations";
import { OrgContext } from "src/decorators/org.decorator";
import { contenttranslations } from "src/models/data-models/contenttranslations";
import { curriculumbaseline } from "src/models/data-models/curriculumbaseline";
import { baselinequestion } from "src/models/data-models/baselinequestion";
import { documents } from "src/models/data-models/documents";
import { lessonlearningdocuments } from "src/models/data-models/lessonlearningdocuments";
import { lessonlearnings } from "src/models/data-models/lessonlearnings";
import { lessonplans } from "src/models/data-models/lessonplan";
import { lessonpracticequestions } from "src/models/data-models/lessonpracticequestions";
import { lessonquizquestions } from "src/models/data-models/lessonquizquestions";
import { levelquizquestions } from "src/models/data-models/levelquizquestions";
import { organisations } from "src/models/data-models/organisations";
import { questions } from "src/models/data-models/questions";
import { students } from "src/models/data-models/students";
import { CurriculumBusiness } from "./curriculum.business";
import { publicationStates } from "./curriculum-publication";
import { NodeState, sinceFloor, treeStates, TreeRows } from "./curriculum-tree-state";
import { andScope } from "./content-scope";
import { GradeBusiness } from "./grade.business";
import { LessonBusiness } from "./lesson.business";
import { LessonPracticeBusiness } from "./lessonpractice.business";
import { LessonQuizBusiness } from "./lessonquiz.business";
import { LevelBusiness } from "./level.business";
import { andInOwnedSchools } from "./school-scope";
import { ResolvedLabels, resolveTierLabels } from "./tier-labels";

/** What a lesson holds directly, by kind (rows of a table with no `isdeleted`, switched on and off). */
export interface LessonChildCount {
  learnings: number;
  practices: number;
  quizzes: number;
  plans: number;
  /** Question links of all the lesson's practices. */
  practicequestions: number;
  /** Question links of all the lesson's quizzes. */
  quizquestions: number;
}

/** A level's own quiz: its question links (a link row is hard-deleted, never soft-deleted), all of them and the ones switched on. */
export interface LevelQuizCount {
  questioncount: number;
  activequestioncount: number;
}

type GroupedCount = Array<Record<string, unknown> & { count: number }>;

/** `rows` that are not deleted, counted by the value of `key` (a row of a table with no `isdeleted` is always live). */
const liveCountsBy = <T extends { isdeleted?: boolean }>(rows: T[], key: keyof T): Map<unknown, number> => {
  const counts = new Map<unknown, number>();
  for (const row of rows) {
    if (row.isdeleted === true) continue;
    counts.set(row[key], (counts.get(row[key]) ?? 0) + 1);
  }
  return counts;
};

const countBy = <T>(rows: T[], key: (row: T) => string): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return counts;
};

const STAMPS = ["created_at", "updated_at", "deleted_at"];

/**
 * The curriculum tree the admin reads (`GET /curriculum/tree` and `GET /curriculum/tree/:curriculumid`): the caller's
 * curriculums, each with its grades, their levels, their lessons, and a lesson's quizzes and practices. Grades, levels
 * and lessons are in their order columns (`gradeorder`, `levelorder`, `lessonorder`). Every row is the whole row, so
 * its points (`points`, `passing_points`, `quiz_points`, `total_points`) and its on/off column (`curriculumstatus`,
 * `gradestatus`, `levelstatus`, `lessonstatus`) are there. Switched-off rows are in the tree with their status;
 * soft-deleted rows are listed too, carrying `isdeleted: true` (the lists behind the tree have never left them out),
 * and a client that draws only live nodes filters on it.
 *
 * Every node also carries counts, so a client can show them without reading the children:
 *  - `childcount` on a curriculum, a grade and a level: the number of its direct children that are not deleted
 *    (grades, levels, lessons); on a lesson, `{ learnings, practices, quizzes, plans, practicequestions, quizquestions }`.
 *  - `levelquiz` on a level: `{ questioncount, activequestioncount }` of its level-quiz question links.
 *  - `enrolmentcount` on a curriculum: the number of non-deleted students of the caller's schools enrolled on it: it is in
 *    the learner's `curriculumids` list, or the learner has no list (NULL) and `curriculumid` is it.
 * The counts come from lists read once for the whole tree and grouped here: no query per node.
 *
 * Each curriculum also carries its publication state (curriculum-publication.ts), from one query that reads no payload:
 *  - `publicationstatus`: `never` (no publication), `published`, or `withdrawn` (retired);
 *  - `publishedat`: when it was last published; null when it never was, or has been withdrawn;
 *  - `labels`: `{ labelsresolved, hideSingleItemTiers }` of the curriculum's organisation (tier-labels.ts);
 * and every curriculum, grade, level and lesson carries `state` (`published`, `changed` or `never`: curriculum-tree-state.ts),
 * worked out from edit times against `publishedat` in a fixed number of queries (none when no shown curriculum is published).
 * Each of those reads is limited to what is shown: the translations to the organisations that own the curricula shown, the
 * document links to the learning items shown, the baselines to the curricula shown.
 * "Changed since publish" the exact way is NOT on the tree: working it out reads the organisation's whole question and
 * document bank, so it is read on demand from `GET /curriculum/publication/:curriculumid`.
 *
 * `only` limits the tree to one curriculum (the caller has already checked that it is in scope).
 */
export const buildCurriculumTree = async (org: OrgContext, only?: string) => {
  const curriculums = await new CurriculumBusiness(org).getCurriculums();
  const grades = await new GradeBusiness(org).getGrades();
  const levels = await new LevelBusiness(org).getLevels();
  const lessons = await new LessonBusiness(org).getLessons();
  const lessonquizzes = await new LessonQuizBusiness(org).getLessonQuizzes();
  const lessonpractices = await new LessonPracticeBusiness(org).getLessonPractices();

  const shown = only === undefined ? curriculums : curriculums.filter((x) => x.curriculumid === only);

  const gradesIn = liveCountsBy(grades, "curriculumid");
  const levelsIn = liveCountsBy(levels, "gradeid");
  const lessonsIn = liveCountsBy(lessons, "levelid");
  const quizzesIn = liveCountsBy(lessonquizzes as Array<{ lessonid: string; isdeleted?: boolean }>, "lessonid");
  const practicesIn = liveCountsBy(lessonpractices as Array<{ lessonid: string; isdeleted?: boolean }>, "lessonid");

  // The rows under the curricula asked for (all of them for the whole tree), so the reads below take no more than they need.
  const gradeIds = new Set(grades.filter((g) => only === undefined || g.curriculumid === only).map((g) => g.gradeid));
  const levelIds = new Set(levels.filter((l) => gradeIds.has(l.gradeid)).map((l) => l.levelid));
  const lessonIdList = lessons.filter((l) => levelIds.has(l.levelid)).map((l) => l.lessonid);
  const lessonIds = new Set(lessonIdList);
  const practicesUnder = lessonpractices.filter((x) => lessonIds.has(x.lessonid));
  const quizzesUnder = lessonquizzes.filter((x) => lessonIds.has(x.lessonid));
  const levelIdList = [...levelIds];
  const inList = (column: string, ids: string[]) => (only === undefined ? {} : { [column]: { [Op.in]: ids } });

  // What a lesson holds that the tree does not list, and the link rows: each read once for the whole tree (none when there is nothing under it).
  const none = lessonIdList.length === 0;
  const learningRows = none
    ? []
    : await lessonlearnings.findAll({
        where: await andScope(org, "learning", inList("lessonid", lessonIdList)),
        attributes: ["lessonlearningid", "lessonid", "documentid", ...STAMPS],
      });
  const planRows = none
    ? []
    : await lessonplans.findAll({
        where: await andScope(org, "plan", inList("lessonid", lessonIdList)),
        attributes: ["lessonplanid", "lessonid", "documentid", ...STAMPS],
      });
  const practiceIds = practicesUnder.map((x) => x.lessonpracticeid);
  const quizIds = quizzesUnder.map((x) => x.lessonquizid);
  const practiceLinkRows =
    practiceIds.length === 0
      ? []
      : await lessonpracticequestions.findAll({
          where: await andScope(org, "practicequestion", inList("lessonpracticeid", practiceIds)),
          attributes: ["lessonpracticeid", "questionid", "lessonpracticequestionstatus"],
        });
  const quizLinkRows =
    quizIds.length === 0
      ? []
      : await lessonquizquestions.findAll({
          where: await andScope(org, "quizquestion", inList("lessonquizid", quizIds)),
          attributes: ["lessonquizid", "questionid", "lessonquizquestionstatus"],
        });
  const levelLinkRows =
    levelIdList.length === 0
      ? []
      : await levelquizquestions.findAll({
          where: await andScope(org, "levelquizquestion", inList("levelid", levelIdList)),
          attributes: ["levelid", "questionid", "levelquizquestionstatus"],
        });

  const lessonOfPractice = new Map(practicesUnder.map((x) => [x.lessonpracticeid, x.lessonid]));
  const lessonOfQuiz = new Map(quizzesUnder.map((x) => [x.lessonquizid, x.lessonid]));
  const learningsIn = countBy(learningRows, (r) => r.lessonid);
  const plansIn = countBy(planRows, (r) => r.lessonid);
  const practiceQuestionsIn = countBy(practiceLinkRows.filter((r) => lessonOfPractice.has(r.lessonpracticeid)), (r) => lessonOfPractice.get(r.lessonpracticeid) as string);
  const quizQuestionsIn = countBy(quizLinkRows.filter((r) => lessonOfQuiz.has(r.lessonquizid)), (r) => lessonOfQuiz.get(r.lessonquizid) as string);
  const levelQuestionsIn = countBy(levelLinkRows, (r) => r.levelid);
  const levelActiveIn = countBy(levelLinkRows.filter((r) => r.levelquizquestionstatus === true), (r) => r.levelid);

  // The enrolment of record is the learner's `curriculumids` list (a roster update writes only the list and leaves
  // `curriculumid` as it was); a learner with no list yet is on `curriculumid`. One grouped query returns the distinct
  // (curriculumid, curriculumids) pairs of the caller's live learners with how many have each; the tally is made here.
  const enrolledIn = new Map<unknown, number>();
  if (shown.length > 0) {
    const pairs = (await students.count({
      where: await andInOwnedSchools({ isdeleted: false }, org),
      group: ["curriculumid", "curriculumids"],
    })) as unknown as GroupedCount;
    for (const pair of pairs) {
      const listed = pair.curriculumids;
      const ids = new Set<unknown>(Array.isArray(listed) ? listed.filter((id) => typeof id === "string") : listed == null ? [pair.curriculumid] : []);
      for (const id of ids) {
        enrolledIn.set(id, (enrolledIn.get(id) ?? 0) + Number(pair.count));
      }
    }
  }

  const shownIds = shown.map((x) => x.curriculumid);
  const states = await publicationStates(shownIds);

  // The organisations' labels: one read for every organisation the shown curricula belong to.
  const ownerIds = [...new Set(shown.map((x) => x.organisationid).filter((id): id is string => typeof id === "string"))];
  const brandingOf = new Map<string, unknown>();
  if (ownerIds.length > 0) {
    const owners = await organisations.findAll({ where: { organisationid: { [Op.in]: ownerIds } }, attributes: ["organisationid", "brandingconfig"] });
    for (const owner of owners) brandingOf.set(owner.organisationid, owner.brandingconfig);
  }

  // Per-node state: from edit times against each curriculum's current publication (none of this is read when nothing shown is published).
  const publishedat = new Map<string, Date | null>(shown.map((c) => [c.curriculumid, states.get(c.curriculumid)?.publishedat ?? null]));
  const live = [...publishedat.values()].filter((d): d is Date => d !== null);
  let nodeStates: ReturnType<typeof treeStates> | undefined;
  if (live.length > 0) {
    const since = sinceFloor(new Date(Math.min(...live.map((d) => d.getTime()))));
    const writtenSince = (extra: string[]) => ({ [Op.or]: [...STAMPS, ...extra].map((column) => ({ [column]: { [Op.gte]: since } })) });
    const questionRows = await questions.findAll({
      where: await andScope(org, "question", writtenSince(["lastupdated"])),
      attributes: ["questionid", "lastupdated", ...STAMPS],
    });
    const documentRows = await documents.findAll({
      where: await andScope(org, "document", writtenSince(["lastupdated"])),
      attributes: ["documentid", "lastupdated", ...STAMPS],
    });
    // the document links of the learning items shown, and the translations of the organisations whose curricula are shown
    const learningDocumentRows =
      learningRows.length === 0
        ? []
        : await lessonlearningdocuments.findAll({
            where: await andScope(org, "learningdocument", { lessonlearningid: { [Op.in]: learningRows.map((r) => r.lessonlearningid) } }),
            attributes: ["lessonlearningid", "documentid"],
          });
    const translationRows =
      ownerIds.length === 0
        ? []
        : await contenttranslations.findAll({
            where: { organisationid: { [Op.in]: ownerIds }, tablename: { [Op.in]: TRANSLATION_TABLES }, lastupdated: { [Op.gte]: since } },
            attributes: ["tablename", "rowid", "lastupdated"],
          });
    // the baselines of the curricula shown (they are in the publication), and the questions of those baselines written since the earliest publication
    const baselineRows = await curriculumbaseline.findAll({
      where: await andScope(org, "baseline", { curriculumid: { [Op.in]: shownIds } }),
      attributes: ["curriculumbaselineid", "curriculumid", ...STAMPS],
    });
    const baselineQuestionRows =
      baselineRows.length === 0
        ? []
        : await baselinequestion.findAll({
            where: await andScope(org, "baselinequestion", { curriculumbaselineid: { [Op.in]: baselineRows.map((b) => b.curriculumbaselineid) }, ...writtenSince([]) }),
            attributes: ["curriculumbaselineid", ...STAMPS],
          });
    const rows: TreeRows = {
      curriculums: shown,
      grades,
      levels,
      lessons,
      learnings: learningRows,
      plans: planRows,
      practices: practicesUnder,
      quizzes: quizzesUnder,
      practicequestions: practiceLinkRows,
      quizquestions: quizLinkRows,
      levelquizquestions: levelLinkRows,
      learningdocuments: learningDocumentRows,
      questions: questionRows,
      documents: documentRows,
      translations: translationRows,
      baselines: baselineRows,
      baselinequestions: baselineQuestionRows,
    };
    nodeStates = treeStates(rows, publishedat);
  }
  const stateOf = (kind: "curriculums" | "grades" | "levels" | "lessons", id: string): NodeState => nodeStates?.[kind].get(id) ?? "never";

  return shown.map((curriculum) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tempc: any = { ...curriculum.toJSON() };
    tempc.grades = orderBy(
      grades
        .filter((x) => x.curriculumid === curriculum.curriculumid)
        .map((grade) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const tempg: any = { ...grade.toJSON() };
          tempg.levels = orderBy(
            levels
              .filter((x) => x.gradeid === grade.gradeid)
              .map((level) => {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const templev: any = { ...level.toJSON() };
                templev.lessons = orderBy(
                  lessons
                    .filter((x) => x.levelid === level.levelid)
                    .map((lesson) => ({
                      ...lesson.toJSON(),
                      quizzes: orderBy(
                        lessonquizzes.filter((x) => x.lessonid === lesson.lessonid).map((x) => x.toJSON()),
                        "lessonquizorder",
                      ),
                      practices: orderBy(
                        lessonpractices.filter((x) => x.lessonid === lesson.lessonid).map((x) => x.toJSON()),
                        "lessonpracticeorder",
                      ),
                      childcount: {
                        learnings: learningsIn.get(lesson.lessonid) ?? 0,
                        practices: practicesIn.get(lesson.lessonid) ?? 0,
                        quizzes: quizzesIn.get(lesson.lessonid) ?? 0,
                        plans: plansIn.get(lesson.lessonid) ?? 0,
                        practicequestions: practiceQuestionsIn.get(lesson.lessonid) ?? 0,
                        quizquestions: quizQuestionsIn.get(lesson.lessonid) ?? 0,
                      } as LessonChildCount,
                      state: stateOf("lessons", lesson.lessonid),
                    })),
                  "lessonorder",
                );
                templev.childcount = lessonsIn.get(level.levelid) ?? 0;
                templev.levelquiz = {
                  questioncount: levelQuestionsIn.get(level.levelid) ?? 0,
                  activequestioncount: levelActiveIn.get(level.levelid) ?? 0,
                } as LevelQuizCount;
                templev.state = stateOf("levels", level.levelid);
                return templev;
              }),
            "levelorder",
          );
          tempg.childcount = levelsIn.get(grade.gradeid) ?? 0;
          tempg.state = stateOf("grades", grade.gradeid);
          return tempg;
        }),
      "gradeorder",
    );
    tempc.childcount = gradesIn.get(curriculum.curriculumid) ?? 0;
    tempc.enrolmentcount = enrolledIn.get(curriculum.curriculumid) ?? 0;
    const state = states.get(curriculum.curriculumid);
    tempc.publishedat = state?.publishedat ?? null;
    tempc.publicationstatus = state?.publicationstatus ?? "never";
    tempc.state = stateOf("curriculums", curriculum.curriculumid);
    tempc.labels = resolveTierLabels(brandingOf.get(curriculum.organisationid)) as ResolvedLabels;
    return tempc;
  });
};
