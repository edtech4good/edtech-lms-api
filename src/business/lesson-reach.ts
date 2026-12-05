import { ValidationException } from "../models/ValidationException";

/**
 * What a learner can earn in a lesson, and the check that an author's change leaves the pass mark reachable.
 * Pure: no models. A learner earns the stored points of each switched-on learning, practice and quiz row; a
 * switched-off row is hidden from learners but its share stays inside the lesson's total.
 */

/** The share of a lesson's total at which it completes when it has no pass mark of its own (a percentage of the total). */
export const COMPLETED_PERCENTAGE = 80;

/**
 * The points a lesson completes at, the same rule as the student API's lesson completion: its own pass mark when that is
 * above 0, else 80% of the total rounded up, else (no usable total either) a mark that can never be reached.
 */
export const lessonPassMark = (lesson: { passing_points?: number | null; total_points?: number | null }): number => {
  if (typeof lesson.passing_points === "number" && lesson.passing_points > 0) return lesson.passing_points;
  if (typeof lesson.total_points === "number" && lesson.total_points > 0) return Math.ceil((lesson.total_points * COMPLETED_PERCENTAGE) / 100);
  return Number.POSITIVE_INFINITY;
};

/** The most a learner can earn: the stored points of the switched-on rows added up, never more than the lesson's total. */
export const reachablePoints = (switchedOnPoints: ReadonlyArray<number | null | undefined>, total: number | null | undefined): number => {
  const sum = switchedOnPoints.reduce<number>((acc, p) => acc + (typeof p === "number" && p > 0 ? p : 0), 0);
  const cap = typeof total === "number" && total > 0 ? total : 0;
  return Math.min(sum, cap);
};

/** How many rows of each kind are switched on (and not deleted); these are the rows that share a lesson's total. */
export type SwitchedOnCounts = { learnings: number; practices: number; quizzes: number };

/**
 * The even share of a lesson's total over its switched-on rows. Each gets `points`; what is left over (`left`) goes to the
 * last switched-on quiz, else the last switched-on practice, else the last switched-on learning item. With no switched-on
 * row nothing is shared.
 */
export const sharePoints = (total: number | null | undefined, counts: SwitchedOnCounts): { points: number; left: number; leftTo: "quiz" | "practice" | "learning" | null } => {
  const rows = counts.learnings + counts.practices + counts.quizzes;
  const whole = typeof total === "number" && total > 0 ? total : 0;
  if (rows === 0) return { points: 0, left: 0, leftTo: null };
  const points = Math.floor(whole / rows);
  const left = whole - points * rows;
  const leftTo = counts.quizzes > 0 ? "quiz" : counts.practices > 0 ? "practice" : "learning";
  return { points, left, leftTo };
};

/**
 * Refuses (400 on `field`) a change that leaves a switched-on lesson with a pass mark learners cannot reach. A lesson that is
 * switched off or deleted is not seen by learners and is never refused; nor is one with no usable pass mark at all (no total,
 * no pass mark: it can never be completed, whatever the author does).
 */
export const assertPassMarkReachable = (
  lesson: { lessonname: string; lessonstatus?: boolean | null; isdeleted?: boolean | null; total_points?: number | null; passing_points?: number | null },
  reachable: number,
  field: string,
  advice: string,
): void => {
  if (lesson.isdeleted || lesson.lessonstatus === false) return;
  const pass = lessonPassMark(lesson);
  if (!Number.isFinite(pass) || reachable >= pass) return;
  throw new ValidationException([
    { field, message: `${lesson.lessonname} would only give learners ${reachable} points, below its pass mark of ${pass}. ${advice}` },
  ]);
};

/** The advice that goes with a refused switch-off or delete of a row: lower the pass mark first, or keep the row on. */
export const keepStepOn = (step: "learning item" | "practice" | "quiz"): string => `Lower the pass mark first, or keep this ${step} on.`;
