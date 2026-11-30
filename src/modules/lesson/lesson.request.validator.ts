import { patchOf, patchPoints } from "src/validators/patch-body";
import { reorderList } from "src/validators/reorder-list";
import joi, { SchemaMap } from "joi";
import { IPaging } from "src/models/IPaging";
import { emptyString } from "src/validators/custom.validator";
import { ValidationException } from "../../models/ValidationException";
import { RequestValidator } from "../../models/RequestValidator";

export const createlesson: RequestValidator = {
  body: joi.object().keys({
    lessonname: joi
      .string()
      .required()
      .max(50)
      .min(3)
      .custom(emptyString("Lesson Name"))
      .label("Lesson Name"),
    lessondescription: joi
      .string()
      .max(500)
      .min(3)
      .custom(emptyString("Lesson description"))
      .label("Lesson description")
      .allow(null, ""),
    lessonorder: joi.number().integer().required().min(0).label("Lesson order"),
    // optional: a create without it uses 100, an update without it keeps the stored value (a lesson's total is at least 1)
    total_points: joi.number().strict().integer().min(1).max(100000).label("Total Points"),
    levelid: joi.string().required().uuid().label("level ID"),
    // optional: a create without it uses 0, an update without it keeps the stored value; never more than the total (checked once both are known)
    passing_points: joi.number().strict().integer().min(0).max(100000).label('Lesson Lesson Passing Points'),
  }),
};

export const updatelesson: RequestValidator = {
  body: joi.object().keys({
    lessonname: joi
      .string()
      .required()
      .max(50)
      .min(3)
      .custom(emptyString("Lesson Name"))
      .label("Lesson Name"),
    lessondescription: joi
      .string()
      .max(500)
      .min(3)
      .custom(emptyString("Lesson description"))
      .label("Lesson description")
      .allow(null, ""),
    lessonorder: joi.number().integer().required().min(0).label("Lesson order"),
    // optional: a create without it uses 100, an update without it keeps the stored value (a lesson's total is at least 1)
    total_points: joi.number().strict().integer().min(1).max(100000).label("Total Points"),
    levelid: joi.string().required().uuid().label("level ID"),
    // optional: a create without it uses 0, an update without it keeps the stored value; never more than the total (checked once both are known)
    passing_points: joi.number().strict().integer().min(0).max(100000).label('Lesson Lesson Passing Points'),
  }),
  params: joi.object().keys({
    lessonid: joi.string().required().uuid().label("Lesson ID"),
  }),
};

export const deletelesson: RequestValidator = {
  params: joi.object().keys({
    lessonid: joi.string().required().uuid().label("Lesson ID"),
  }),
};

export const showlesson: RequestValidator = {
  params: joi.object().keys({
    lessonid: joi.string().required().uuid().label("Lesson ID"),
  }),
};

export const showalllesson: RequestValidator = {
  body: joi.object().keys(<SchemaMap<IPaging>>{
    pageindex: joi.number().min(0).message("Invalid page index"),
    pagesize: joi.number().max(200).min(0).message("Invalid page size"),
    filter: joi
      .array()
      .items({
        key: joi.string().valid("lessonname", "lessondescription").required(),
        value: joi.string().required(),
      })
      .max(5)
      .message("Invalid filter"),
  }),
};
export const reorderlesson: RequestValidator = reorderList("levelid", "Level ID", "lessonids", "Lesson IDs");

/** A partial edit: the `PUT`'s rules for the name and the description; the total points are a whole number from 1 to 100000 and the pass mark from 0 to 100000 (stricter than the `PUT`'s own rules). Not the level, not the order. */
export const patchlesson: RequestValidator = patchOf(updatelesson, ["lessonname", "lessondescription", "total_points", "passing_points"], {
  // a total of 0 can bring the grade's total to 0
  total_points: patchPoints("Total Points").min(1),
  passing_points: patchPoints("Lesson Lesson Passing Points"),
});

/** The rule over a lesson's merged partial edit: the pass mark cannot be more than the total points (the stored value stands in for one the request leaves out). */
export const passMarkWithinTotal = (merged: Record<string, unknown>): void => {
  const total = merged.total_points;
  const pass = merged.passing_points;
  if (typeof total === "number" && typeof pass === "number" && pass > total) {
    throw new ValidationException([{ field: "passing_points", message: "The pass mark can't be more than the lesson's total points." }]);
  }
};
