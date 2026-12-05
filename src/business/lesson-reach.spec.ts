import { ValidationException } from "../models/ValidationException";
import { assertPassMarkReachable, keepStepOn, lessonPassMark, reachablePoints, sharePoints } from "./lesson-reach";

describe("the pass mark of a lesson", () => {
  it("is its own pass mark when that is above 0", () => {
    expect(lessonPassMark({ passing_points: 50, total_points: 100 })).toBe(50);
  });
  it("is 80% of the total when the pass mark is 0, null or absent", () => {
    expect(lessonPassMark({ passing_points: 0, total_points: 100 })).toBe(80);
    expect(lessonPassMark({ passing_points: null, total_points: 100 })).toBe(80);
    expect(lessonPassMark({ total_points: 100 })).toBe(80);
  });
  it("rounds the 80% up, as the student API does", () => {
    expect(lessonPassMark({ passing_points: 0, total_points: 51 })).toBe(41); // 40.8
    expect(lessonPassMark({ passing_points: 0, total_points: 7 })).toBe(6); // 5.6
    expect(lessonPassMark({ passing_points: 0, total_points: 10 })).toBe(8);
    expect(lessonPassMark({ passing_points: 0, total_points: 1 })).toBe(1);
  });
  it("can never be reached when there is neither a pass mark nor a total", () => {
    expect(lessonPassMark({ passing_points: 0, total_points: 0 })).toBe(Number.POSITIVE_INFINITY);
    expect(lessonPassMark({})).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("the points a learner can reach", () => {
  it("are the stored points of the switched-on rows added up", () => {
    expect(reachablePoints([20, 40, 40], 100)).toBe(100);
    expect(reachablePoints([20, 40], 100)).toBe(60);
  });
  it("never exceed the lesson's total", () => {
    expect(reachablePoints([60, 60], 100)).toBe(100);
  });
  it("are 0 for no rows, and a missing or negative points value counts as 0", () => {
    expect(reachablePoints([], 100)).toBe(0);
    expect(reachablePoints([null, undefined, -5, 10], 100)).toBe(10);
    expect(reachablePoints([10], 0)).toBe(0);
    expect(reachablePoints([10], null)).toBe(0);
  });
});

describe("the even share of a lesson's total", () => {
  it("is the total over the switched-on rows, floored", () => {
    expect(sharePoints(100, { learnings: 1, practices: 1, quizzes: 1 })).toEqual({ points: 33, left: 1, leftTo: "quiz" });
  });
  it("sends what is left to the last quiz, else the last practice, else the last learning item", () => {
    expect(sharePoints(50, { learnings: 2, practices: 2, quizzes: 2 })).toEqual({ points: 8, left: 2, leftTo: "quiz" });
    expect(sharePoints(10, { learnings: 2, practices: 1, quizzes: 0 })).toEqual({ points: 3, left: 1, leftTo: "practice" });
    expect(sharePoints(10, { learnings: 3, practices: 0, quizzes: 0 })).toEqual({ points: 3, left: 1, leftTo: "learning" });
  });
  it("leaves nothing over when it divides evenly", () => {
    expect(sharePoints(100, { learnings: 2, practices: 2, quizzes: 1 })).toEqual({ points: 20, left: 0, leftTo: "quiz" });
  });
  it("shares nothing when no row is switched on, or the total is 0 or missing", () => {
    expect(sharePoints(100, { learnings: 0, practices: 0, quizzes: 0 })).toEqual({ points: 0, left: 0, leftTo: null });
    expect(sharePoints(0, { learnings: 1, practices: 0, quizzes: 0 })).toEqual({ points: 0, left: 0, leftTo: "learning" });
    expect(sharePoints(undefined, { learnings: 1, practices: 1, quizzes: 0 })).toEqual({ points: 0, left: 0, leftTo: "practice" });
  });
});

describe("the check that a pass mark stays reachable", () => {
  const lesson = { lessonname: "មេរៀន ក", lessonstatus: true, isdeleted: false, total_points: 100, passing_points: 0 };
  const refusal = (fn: () => void) => {
    try {
      fn();
    } catch (e) {
      return e as ValidationException;
    }
    return null;
  };

  it("passes when the reachable points meet the pass mark exactly", () => {
    expect(refusal(() => assertPassMarkReachable(lesson, 80, "lessonquizid", keepStepOn("quiz")))).toBeNull();
    expect(refusal(() => assertPassMarkReachable({ ...lesson, passing_points: 60 }, 60, "lessonquizid", keepStepOn("quiz")))).toBeNull();
  });
  it("refuses, on the field named, when they fall short, with the lesson's name (Khmer intact) and both numbers", () => {
    const e = refusal(() => assertPassMarkReachable(lesson, 60, "lessonpracticeid", keepStepOn("practice")));
    expect(e).toBeInstanceOf(ValidationException);
    expect(e!.fields).toEqual([
      { field: "lessonpracticeid", message: "មេរៀន ក would only give learners 60 points, below its pass mark of 80. Lower the pass mark first, or keep this practice on." },
    ]);
  });
  it("uses the lesson's own pass mark when it has one", () => {
    expect(refusal(() => assertPassMarkReachable({ ...lesson, passing_points: 30 }, 29, "lessonlearningid", keepStepOn("learning item")))!.fields[0].message).toContain("pass mark of 30. Lower the pass mark first, or keep this learning item on.");
  });
  it("never refuses a lesson that is switched off or deleted", () => {
    expect(refusal(() => assertPassMarkReachable({ ...lesson, lessonstatus: false }, 0, "lessonquizid", keepStepOn("quiz")))).toBeNull();
    expect(refusal(() => assertPassMarkReachable({ ...lesson, isdeleted: true }, 0, "lessonquizid", keepStepOn("quiz")))).toBeNull();
  });
  it("never refuses a lesson with no usable pass mark (no total, no pass mark)", () => {
    expect(refusal(() => assertPassMarkReachable({ ...lesson, total_points: 0 }, 0, "lessonquizid", keepStepOn("quiz")))).toBeNull();
  });
});
