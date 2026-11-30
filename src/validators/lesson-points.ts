import { ValidationException } from "../models/ValidationException";

/** The rule over a lesson's points once the sent and the stored values are combined: the pass mark cannot be more than the total. */
export const assertPassMarkWithinTotal = (total: unknown, pass: unknown): void => {
  if (typeof total === "number" && typeof pass === "number" && pass > total) {
    throw new ValidationException([{ field: "passing_points", message: "The pass mark can't be more than the lesson's total points." }]);
  }
};
