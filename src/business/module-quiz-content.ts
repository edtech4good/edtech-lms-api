import { Op } from "sequelize";
import { OrgContext } from "src/decorators/org.decorator";
import { curriculums } from "src/models/data-models/curriculums";
import { grades } from "src/models/data-models/grades";
import { lessons } from "src/models/data-models/lessons";
import { levelquizquestions } from "src/models/data-models/levelquizquestions";
import { andScope, findOwnedLevel } from "./content-scope";
import { QuestionFacts, readQuestionFacts } from "./question-facts";

/** A question in a module's quiz: the link, then what the question says about itself, then the lesson it is tied to (if any). */
export interface ModuleQuizContentQuestion extends QuestionFacts {
  /** The id of the link row (`levelquizquestionid`). */
  id: string;
  status: boolean;
  order: number;
  lesson: { lessonid: string; lessonname: string } | null;
}

export interface ModuleQuizContentLesson {
  lessonid: string;
  lessonname: string;
  lessonorder: number;
  lessonstatus: boolean;
}

export interface ModuleQuizContent {
  levelid: string;
  levelname: string;
  levelstatus: boolean;
  quiz_points: number;
  passing_points: number;
  points: number;
  gradeid: string;
  gradename: string | null;
  curriculumid: string | null;
  curriculumname: string | null;
  questions: ModuleQuizContentQuestion[];
  /** The module's lessons that are not deleted, in order: what a question can be tied to. */
  lessons: ModuleQuizContentLesson[];
}

// the order a list is shown in: its own order column, then the id (so two rows with one order never swap between reads)
const byOrder = <T>(order: (x: T) => number, id: (x: T) => string) => (a: T, b: T) =>
  (order(a) ?? 0) - (order(b) ?? 0) || id(a).localeCompare(id(b));

/**
 * Everything the module quiz page shows, in one read: the module (a level) with the grade and curriculum it counts toward, its
 * quiz questions in order, and the lessons a question can be tied to. A module has no quiz row: its quiz is its question links.
 * The level is the caller's, or the 404 a level that is not there gets (nothing else is read before that is decided). A switched-off
 * link is listed with its status; a question of another organisation is listed with its facts null (as the lesson page does).
 * Each kind of row is read once for the whole module, never row by row.
 */
export const readModuleQuizContent = async (org: OrgContext, levelid: string): Promise<ModuleQuizContent> => {
  const level = await findOwnedLevel(org, levelid, { where: { isdeleted: false } });
  const [grade, links, lessonRows] = await Promise.all([
    grades.findOne({ where: { gradeid: level.gradeid }, attributes: ["gradeid", "gradename", "curriculumid"] }),
    levelquizquestions.findAll({ where: await andScope(org, "levelquizquestion", { levelid }) }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    lessons.findAll({ where: await andScope(org, "lesson", { levelid, isdeleted: false, deleted_at: { [Op.is]: null } } as any) }),
  ]);
  const tiedIds = [...new Set(links.map((l) => l.lessonid).filter((i): i is string => typeof i === "string" && i.length > 0))];
  const [curriculum, questionOf, tiedRows] = await Promise.all([
    grade ? curriculums.findOne({ where: { curriculumid: grade.curriculumid }, attributes: ["curriculumid", "curriculumname"] }) : null,
    readQuestionFacts(org, links.map((l) => l.questionid)),
    // a tie to a lesson of another module is still named; one of another organisation is read as a lesson that is not there
    // An existing tie can point outside `lessons[]` (a deleted lesson, or one of another module): it is named here, not filtered, and
    // the admin shows it as the current value. A new tie may only name a lesson of `lessons[]` (setlesson refuses the rest).
    tiedIds.length > 0
      ? lessons.findAll({ where: await andScope(org, "lesson", { lessonid: { [Op.in]: tiedIds } }), attributes: ["lessonid", "lessonname"] })
      : [],
  ]);
  const tiedById = new Map(tiedRows.map((l) => [l.lessonid, l]));

  return {
    levelid: level.levelid,
    levelname: level.levelname,
    levelstatus: level.levelstatus,
    quiz_points: level.quiz_points,
    passing_points: level.passing_points,
    points: level.points,
    gradeid: level.gradeid,
    gradename: grade?.gradename ?? null,
    curriculumid: curriculum?.curriculumid ?? null,
    curriculumname: curriculum?.curriculumname ?? null,
    questions: [...links]
      .sort(byOrder((l) => l.levelquizquestionorder, (l) => l.levelquizquestionid))
      .map((l) => {
        const tied = typeof l.lessonid === "string" ? tiedById.get(l.lessonid) : undefined;
        return {
          id: l.levelquizquestionid,
          status: l.levelquizquestionstatus,
          order: l.levelquizquestionorder,
          ...questionOf(l.questionid),
          lesson: tied ? { lessonid: tied.lessonid, lessonname: tied.lessonname } : null,
        };
      }),
    lessons: [...lessonRows]
      .sort(byOrder((r) => r.lessonorder, (r) => r.lessonid))
      .map((r) => ({ lessonid: r.lessonid, lessonname: r.lessonname, lessonorder: r.lessonorder, lessonstatus: r.lessonstatus })),
  };
};
