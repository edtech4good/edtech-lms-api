import { reorderList } from "src/validators/reorder-list";
import joi from 'joi';
import { patchOf } from 'src/validators/patch-body';
import { RequestValidator } from '../../models/RequestValidator';

export const createlessonplan: RequestValidator = {
  params: joi.object().keys({
    lessonid: joi.string().required().uuid().label('Lesson ID'),
  }),
  body: joi.object().keys({
    documentid: joi.string().required().uuid().label('Document ID'),
    lessonplanname: joi.string().required().min(3).max(100).label('Lesson Plan Name'),
    lessonplandescription: joi.string().required().label('Lesson Plan Description'),
    lessonplanorder: joi.number().required().label('Lesson Plan order'),
  }),
};

export const getlessonplan: RequestValidator = {
  params: joi.object().keys({
    lessonid: joi.string().required().uuid().label('Lesson ID'),
    lessonplanid: joi.string().required().uuid().label('Lesson Plan ID'),
  }),
};

export const updatelessonplan: RequestValidator = {
  params: joi.object().keys({
    lessonplanid: joi.string().required().uuid().label('Lesson Plan ID'),
  }),
  body: joi.object().keys({
    lessonid: joi.string().required().uuid().label('Lesson ID'),
    documentid: joi.string().required().uuid().label('Document ID'),
    lessonplanname: joi.string().required().min(3).max(100).label('Lesson Plan Name'),
    // required as a key, but may be empty: the importer writes empty descriptions, and a saved row keeps its own
    lessonplandescription: joi.string().allow('').required().label('Lesson Plan Description'),
  }),
};

export const updatestatuslessonplan: RequestValidator = {
  params: joi.object().keys({
    lessonplanid: joi.string().required().uuid().label('Lesson Plan ID'),
  }),
};

export const updateorderlessonlearning: RequestValidator = {
  params: joi.object().keys({
    lessonlearningid: joi.string().required().uuid().label('Lesson Learning ID'),
    lessonlearningorder: joi.number().required().label('Lesson Learning order'),
  }),
};
export const reorderlessonplan: RequestValidator = reorderList("lessonid", "Lesson ID", "lessonplanids", "Lesson Plan IDs");

/** A partial edit of a plan: its name and its description (empty is allowed, as the importer writes it). Its document and order are not here. */
export const patchlessonplan: RequestValidator = patchOf(updatelessonplan, ['lessonplanname', 'lessonplandescription'], {
  lessonplandescription: joi.string().allow('').label('Lesson Plan Description'),
});
