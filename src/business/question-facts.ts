import { Op } from "sequelize";
import { OrgContext } from "src/decorators/org.decorator";
import { questions } from "src/models/data-models/questions";
import { andScope } from "./content-scope";

/** What a question says about itself, as a page that lists a question link shows it. All null for a question that is not readable. */
export interface QuestionFacts {
  questionid: string;
  questionidentifier: string | null;
  questiontext: string | null;
  templatetypeid: number | null;
  questionstatus: boolean | null;
  isdeleted: boolean | null;
}

/**
 * Reads the questions a list of links names, once for the whole list, and returns the lookup the rows use. A question of another
 * organisation (or an unowned one) is read as one that is not there: its link is still listed, with every fact null. The same
 * lookup serves a lesson's practices and quizzes and a module's quiz, so the three read a question identically.
 */
export const readQuestionFacts = async (org: OrgContext, questionIds: string[]): Promise<(questionid: string) => QuestionFacts> => {
  const ids = [...new Set(questionIds)];
  const rows =
    ids.length > 0
      ? await questions.findAll({
          where: await andScope(org, "question", { questionid: { [Op.in]: ids } }),
          attributes: ["questionid", "questionidentifier", "questiontext", "templatetypeid", "questionstatus", "isdeleted"],
        })
      : [];
  const byId = new Map(rows.map((q) => [q.questionid, q]));
  return (questionid: string) => {
    const q = byId.get(questionid);
    return {
      questionid,
      questionidentifier: q?.questionidentifier ?? null,
      questiontext: q?.questiontext ?? null,
      templatetypeid: q?.templatetypeid ?? null,
      questionstatus: q?.questionstatus ?? null,
      isdeleted: q?.isdeleted ?? null,
    };
  };
};
