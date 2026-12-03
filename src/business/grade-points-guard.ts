import { col, fn, Op } from "sequelize";
import { ValidationException } from "src/models/ValidationException";
import { grades, lessons, levelquizquestions, levels } from "../models/data-models/init-models";

/**
 * A grade a learner can see must stay worth more than 0 points: a learner's progress (`points * 100 / grade.points`, on the student
 * API) divides by it. This file holds the one place that works a grade's points out as they WOULD be after a write, by the same rules
 * as LevelBusiness.updateLevelPoints / updateGradePoints, so a write that would leave a grade at 0 can be refused before anything is written.
 */

/** What a level's points would be if one thing changed. Nothing set means the level as it is. */
export interface LevelWhatIf {
  /** The `quiz_points` the level would have. */
  quizPoints?: number;
  /** A lesson of the level counted at these points instead of its own (null: not counted, as if switched off, deleted or moved out). */
  lessons?: Record<string, number | null>;
  /** Points of a lesson that would be moved in. */
  addedLessonPoints?: number;
  /** A level-quiz question that would not count (switched off or deleted). */
  quizQuestionLeaving?: string;
}

type LevelLike = { levelid: string; quiz_points?: number | null; gradeid?: string };

/**
 * A level's points: the `total_points` of its lessons that a learner can reach (not deleted, switched on), plus its `quiz_points`
 * ONLY WHEN it has at least one active level-quiz question.
 */
export const computeLevelPoints = async (level: LevelLike, what: LevelWhatIf = {}): Promise<number> => {
  const rows = await lessons.findAll({ where: { levelid: level.levelid, isdeleted: false, lessonstatus: true } });
  let lessonPoints = what.addedLessonPoints ?? 0;
  for (const row of rows) {
    const changed = what.lessons && row.lessonid in what.lessons ? what.lessons[row.lessonid] : undefined;
    lessonPoints += changed === undefined ? +(row.total_points ?? 0) : +(changed ?? 0);
  }
  const quizRows = await levelquizquestions.count({
    where: {
      levelid: level.levelid,
      levelquizquestionstatus: true,
      ...(what.quizQuestionLeaving ? { levelquizquestionid: { [Op.ne]: what.quizQuestionLeaving } } : {}),
    },
  });
  const quiz = what.quizPoints ?? level.quiz_points ?? 0;
  return lessonPoints + (quizRows > 0 ? +quiz : 0);
};

/** The points of a grade's levels that are switched on and not deleted, other than the ones named: the part of the grade's total a write to those does not touch. */
export const sumOtherLevelPoints = async (gradeid: string, excludeLevelIds: string[]): Promise<number> => {
  const others = await levels.findAll({
    where: { gradeid, isdeleted: false, levelstatus: true, [Op.and]: excludeLevelIds.map((levelid) => ({ levelid: { [Op.ne]: levelid } })) },
    attributes: [[fn("sum", col("points")), "points"]],
  });
  return +(others[0]?.points ?? 0);
};

export interface LevelChange {
  level: { levelid: string; quiz_points?: number | null; levelstatus?: boolean; isdeleted?: boolean };
  /** The level leaves the grade (deleted, or moved to another grade). */
  removed?: boolean;
  what?: LevelWhatIf;
}

/** A grade's points as they would be with these level changes made (the other levels' stored points are taken as they are). */
export const projectedGradePoints = async (gradeid: string, changes: LevelChange[]): Promise<number> => {
  let total = await sumOtherLevelPoints(gradeid, changes.map((c) => c.level.levelid));
  for (const change of changes) {
    if (change.removed || !change.level.levelstatus || change.level.isdeleted) continue;
    total += await computeLevelPoints(change.level, change.what);
  }
  return total;
};

/**
 * Refuses (a ValidationException: 400, on `field`) a write that would take a grade from above 0 points to 0. Call it BEFORE anything is
 * written. A grade that is switched off, deleted or already at 0 is never refused: that is the way out (switch it off, then empty it).
 */
export const assertGradeKeepsPoints = async (gradeid: string | undefined, changes: LevelChange[], field: string): Promise<void> => {
  if (!gradeid) return;
  const grade = await grades.findOne({ where: { gradeid } });
  if (!grade || !grade.gradestatus || grade.isdeleted) return;
  if (+(grade.points ?? 0) <= 0) return;
  // an edit inside a module that is switched off or deleted (the first change is the level written) cannot lower a grade: its points are not in it
  if (changes[0] && (!changes[0].level.levelstatus || changes[0].level.isdeleted)) return;
  if ((await projectedGradePoints(gradeid, changes)) > 0) return;
  throw new ValidationException([
    {
      field,
      message: `${grade.gradename} would be worth 0 points. Add another lesson or module with points first, or switch the grade off.`,
    },
  ]);
};
