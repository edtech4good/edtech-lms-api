import { patchOf, pointsField } from "src/validators/patch-body";
import joi, { SchemaMap } from 'joi';
import { IPaging } from 'src/models/IPaging';
import { emptyString } from 'src/validators/custom.validator';
import { RequestValidator } from '../../models/RequestValidator';
import { filterValue } from "src/validators/organisation-filter";
import { reorderList } from "src/validators/reorder-list";

const creategrade: RequestValidator = ({
  body: joi.object().keys({
    gradename: joi.string().required().max(50).min(3).custom(emptyString("Grade Name")).label("Grade Name"),
    gradedescription: joi.string().max(500).min(3).custom(emptyString("Grade description")).label("Grade description").allow(null, ''),
    gradeorder: joi.number().integer().required().min(0).label("Grade order"),
    curriculumid: joi.string().required().uuid().label("Curriculum ID"),
    passing_points: joi.number().required().label('Lesson Grade Passing Points'),
  }),
});

const updategrade: RequestValidator = ({
  body: joi.object().keys({
    gradename: joi.string().required().max(50).min(3).custom(emptyString("Grade Name")).label("Grade Name"),
    gradedescription: joi.string().max(500).min(3).custom(emptyString("Grade description")).label("Grade description").allow(null, ''),
    gradeorder: joi.number().integer().required().min(0).label("Grade order"),
    curriculumid: joi.string().required().uuid().label("Curriculum ID"),
    passing_points: joi.number().required().label('Lesson Grade Passing Points'),
  }),
  params: joi.object().keys({
    gradeid: joi.string().required().uuid().label('Grade ID'),
  }),
});

const deletegrade: RequestValidator = ({
  params: joi.object().keys({
    gradeid: joi.string().required().uuid().label('Grade ID'),
  }),
});

const showgrade: RequestValidator = ({
  params: joi.object().keys({
    gradeid: joi.string().required().uuid().label('Grade ID'),
  }),
});

const showgradebycurriculum: RequestValidator = ({
  params: joi.object().keys({
    curriculumid: joi.string().required().uuid().label('Curriculum ID'),
  }),
});

const showallgrade: RequestValidator = ({
  body: joi.object().keys(<SchemaMap<IPaging>>{
    pageindex: joi.number().min(0).message("Invalid page index"),
    pagesize: joi.number().max(200).min(0).message("Invalid page size"),
    filter: joi.array().items({
      "key": joi.string().valid("gradename", "gradedescription", "organisationid").required(),
      "value": filterValue(
        joi.string().required()
      ),
    }).max(5).message("Invalid filter")
  }),
});

export { creategrade, updategrade, deletegrade, showgrade, showallgrade, showgradebycurriculum };
const reordergrade: RequestValidator = reorderList("curriculumid", "Curriculum ID", "gradeids", "Grade IDs");
export { reordergrade };

/** A partial edit: the `PUT`'s rules for the name and the description; the pass mark is a whole number from 0 to 100000 (the `PUT`'s own rule for it is looser). Not the curriculum, not the order. */
export const patchgrade: RequestValidator = patchOf(updategrade, ["gradename", "gradedescription", "passing_points"], {
  passing_points: pointsField("Lesson Grade Passing Points"),
});
