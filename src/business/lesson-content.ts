import { Op } from "sequelize";
import { OrgContext } from "src/decorators/org.decorator";
import { documents } from "src/models/data-models/documents";
import { lessonlearnings } from "src/models/data-models/lessonlearnings";
import { lessonplans } from "src/models/data-models/lessonplan";
import { lessonpracticequestions } from "src/models/data-models/lessonpracticequestions";
import { lessonpractices } from "src/models/data-models/lessonpractices";
import { lessonquizquestions } from "src/models/data-models/lessonquizquestions";
import { lessonquizzes } from "src/models/data-models/lessonquizzes";
import { levels } from "src/models/data-models/levels";
import { questions } from "src/models/data-models/questions";
import { andScope, findOwnedLesson } from "./content-scope";

/** A question as a practice or a quiz lists it: the link, then what the question says about itself. */
export interface LessonContentQuestion {
  /** The id of the link row (the practice's or the quiz's own id for this question). */
  id: string;
  questionid: string;
  status: boolean;
  order: number;
  /** Null for a link whose question row is gone. */
  questionidentifier: string | null;
  questiontext: string | null;
  templatetypeid: number | null;
  questionstatus: boolean | null;
  isdeleted: boolean | null;
}

export interface LessonContentLearning {
  lessonlearningid: string;
  lessonlearningname: string;
  lessonlearningdescription: string;
  lessonlearningstatus: boolean;
  lessonlearningorder: number;
  lessonlearningtype: string;
  points: number | null;
  documentid: string | null;
  documentname: string | null;
  documenttitle: string | null;
  documenttypeid: number | null;
}

export interface LessonContentPractice {
  lessonpracticeid: string;
  lessonpracticename: string;
  lessonpracticedescription: string;
  lessonpracticestatus: boolean;
  lessonpracticeorder: number;
  points: number | null;
  questions: LessonContentQuestion[];
}

export interface LessonContentQuiz {
  lessonquizid: string;
  lessonquizname: string;
  lessonquizdescription: string;
  lessonquizstatus: boolean;
  lessonquizorder: number;
  points: number | null;
  questions: LessonContentQuestion[];
}

export interface LessonContentPlan {
  lessonplanid: string;
  lessonplanname: string;
  lessonplandescription: string;
  lessonplanstatus: boolean;
  lessonplanorder: number;
  documentid: string | null;
  documentname: string | null;
  documenttitle: string | null;
  documenttypeid: number | null;
}

export interface LessonContent {
  lessonid: string;
  levelid: string;
  levelname: string | null;
  lessonname: string;
  lessondescription: string | null;
  lessonorder: number;
  lessonstatus: boolean;
  total_points: number;
  passing_points: number;
  learning_points: number | null;
  practices_points: number | null;
  quizzes_points: number | null;
  learnings: LessonContentLearning[];
  practices: LessonContentPractice[];
  quizzes: LessonContentQuiz[];
  plans: LessonContentPlan[];
}

// the order a list is shown in: its own order column, then the id (so two rows with one order never swap between reads)
const byOrder = <T>(order: (x: T) => number, id: (x: T) => string) => (a: T, b: T) =>
  (order(a) ?? 0) - (order(b) ?? 0) || id(a).localeCompare(id(b));

/**
 * Everything the lesson page shows, in one read: the lesson, and in their own order its learning items, practices, quizzes (each
 * with its questions) and plans. Rows that are deleted are left out; rows that are switched off are listed with their status.
 * The lesson is the caller's, or the 404 a lesson that is not there gets (nothing else is read before that is decided). Each
 * kind of row is read once, and the documents and the questions once for the whole lesson, never row by row.
 */
export const readLessonContent = async (org: OrgContext, lessonid: string): Promise<LessonContent> => {
  const lesson = await findOwnedLesson(org, lessonid, { where: { isdeleted: false } });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const live: any = { lessonid, deleted_at: { [Op.is]: null } };
  const [level, learningRows, practiceRows, quizRows, planRows] = await Promise.all([
    levels.findOne({ where: { levelid: lesson.levelid }, attributes: ["levelid", "levelname"] }),
    lessonlearnings.findAll({ where: live }),
    lessonpractices.findAll({ where: live }),
    lessonquizzes.findAll({ where: live }),
    lessonplans.findAll({ where: live }),
  ]);

  const practiceIds = practiceRows.map((p) => p.lessonpracticeid);
  const quizIds = quizRows.map((q) => q.lessonquizid);
  const [practiceLinks, quizLinks] = await Promise.all([
    practiceIds.length > 0 ? lessonpracticequestions.findAll({ where: { lessonpracticeid: { [Op.in]: practiceIds } } }) : [],
    quizIds.length > 0 ? lessonquizquestions.findAll({ where: { lessonquizid: { [Op.in]: quizIds } } }) : [],
  ]);
  const questionIds = [...new Set([...practiceLinks, ...quizLinks].map((l) => l.questionid))];
  const documentIds = [...new Set([...learningRows, ...planRows].map((r) => r.documentid).filter((d): d is string => typeof d === "string"))];
  const [questionRows, documentRows] = await Promise.all([
    questionIds.length > 0
      ? questions.findAll({
          // a question of another organisation (or an unowned one) is read as one that is not there: its link is still listed
          where: await andScope(org, "question", { questionid: { [Op.in]: questionIds } }),
          attributes: ["questionid", "questionidentifier", "questiontext", "templatetypeid", "questionstatus", "isdeleted"],
        })
      : [],
    documentIds.length > 0
      ? documents.findAll({ where: await andScope(org, "document", { documentid: { [Op.in]: documentIds } }), attributes: ["documentid", "documentname", "documenttitle", "documenttypeid"] })
      : [],
  ]);
  const questionById = new Map(questionRows.map((q) => [q.questionid, q]));
  const documentById = new Map(documentRows.map((d) => [d.documentid, d]));
  const documentOf = (documentid: string | null | undefined) => {
    const doc = typeof documentid === "string" ? documentById.get(documentid) : undefined;
    return {
      documentid: documentid ?? null,
      documentname: doc?.documentname ?? null,
      documenttitle: doc?.documenttitle ?? null,
      documenttypeid: doc?.documenttypeid ?? null,
    };
  };
  const questionOf = (link: { questionid: string }) => {
    const q = questionById.get(link.questionid);
    return {
      questionid: link.questionid,
      questionidentifier: q?.questionidentifier ?? null,
      questiontext: q?.questiontext ?? null,
      templatetypeid: q?.templatetypeid ?? null,
      questionstatus: q?.questionstatus ?? null,
      isdeleted: q?.isdeleted ?? null,
    };
  };

  return {
    lessonid: lesson.lessonid,
    levelid: lesson.levelid,
    levelname: level?.levelname ?? null,
    lessonname: lesson.lessonname,
    lessondescription: lesson.lessondescription ?? null,
    lessonorder: lesson.lessonorder,
    lessonstatus: lesson.lessonstatus,
    total_points: lesson.total_points,
    passing_points: lesson.passing_points,
    learning_points: lesson.learning_points ?? null,
    practices_points: lesson.practices_points ?? null,
    quizzes_points: lesson.quizzes_points ?? null,
    learnings: [...learningRows]
      .sort(byOrder((r) => r.lessonlearningorder, (r) => r.lessonlearningid))
      .map((r) => ({
        lessonlearningid: r.lessonlearningid,
        lessonlearningname: r.lessonlearningname,
        lessonlearningdescription: r.lessonlearningdescription,
        lessonlearningstatus: r.lessonlearningstatus,
        lessonlearningorder: r.lessonlearningorder,
        lessonlearningtype: r.lessonlearningtype ?? "video",
        points: r.points ?? null,
        ...documentOf(r.documentid),
      })),
    practices: [...practiceRows]
      .sort(byOrder((r) => r.lessonpracticeorder, (r) => r.lessonpracticeid))
      .map((r) => ({
        lessonpracticeid: r.lessonpracticeid,
        lessonpracticename: r.lessonpracticename,
        lessonpracticedescription: r.lessonpracticedescription,
        lessonpracticestatus: r.lessonpracticestatus,
        lessonpracticeorder: r.lessonpracticeorder,
        points: r.points ?? null,
        questions: practiceLinks
          .filter((l) => l.lessonpracticeid === r.lessonpracticeid)
          .sort(byOrder((l) => l.lessonpracticequestionorder, (l) => l.lessonpracticequestionid))
          .map((l) => ({
            id: l.lessonpracticequestionid,
            status: l.lessonpracticequestionstatus,
            order: l.lessonpracticequestionorder,
            ...questionOf(l),
          })),
      })),
    quizzes: [...quizRows]
      .sort(byOrder((r) => r.lessonquizorder, (r) => r.lessonquizid))
      .map((r) => ({
        lessonquizid: r.lessonquizid,
        lessonquizname: r.lessonquizname,
        lessonquizdescription: r.lessonquizdescription,
        lessonquizstatus: r.lessonquizstatus,
        lessonquizorder: r.lessonquizorder,
        points: r.points ?? null,
        questions: quizLinks
          .filter((l) => l.lessonquizid === r.lessonquizid)
          .sort(byOrder((l) => l.lessonquizquestionorder, (l) => l.lessonquizquestionid))
          .map((l) => ({
            id: l.lessonquizquestionid,
            status: l.lessonquizquestionstatus,
            order: l.lessonquizquestionorder,
            ...questionOf(l),
          })),
      })),
    plans: [...planRows]
      .sort(byOrder((r) => r.lessonplanorder, (r) => r.lessonplanid))
      .map((r) => ({
        lessonplanid: r.lessonplanid,
        lessonplanname: r.lessonplanname,
        lessonplandescription: r.lessonplandescription,
        lessonplanstatus: r.lessonplanstatus,
        lessonplanorder: r.lessonplanorder,
        ...documentOf(r.documentid),
      })),
  };
};
