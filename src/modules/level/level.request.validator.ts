import { patchOf, patchPoints } from "src/validators/patch-body";
import { reorderList } from "src/validators/reorder-list";
import joi, { SchemaMap } from 'joi';
import { IPaging } from 'src/models/IPaging';
import { emptyString } from 'src/validators/custom.validator';
import { RequestValidator } from '../../models/RequestValidator';
import { filterValue } from "src/validators/organisation-filter";

export const createlevel: RequestValidator = ({
  body: joi.object().keys({
    levelname: joi.string().required().max(50).min(3).custom(emptyString("Level Name")).label("Level Name"),
    leveldescription: joi.string().max(500).min(3).custom(emptyString("Level description")).label("Level description").allow(null, ''),
    levelorder: joi.number().integer().required().min(0).label("Level order"),
    gradeid: joi.string().required().uuid().label("Grade ID"),
    // optional: a create without it uses 100, an update without it keeps the stored value
    quiz_points: joi.number().strict().integer().min(0).max(100000).label('Lesson Level-Quiz Points'),
    passing_points: joi.number().strict().integer().min(0).max(100000).label('Lesson Level Passing Points'),
  }),
});

export const updatelevel: RequestValidator = ({
  body: joi.object().keys({
    levelname: joi.string().required().max(50).min(3).custom(emptyString("Level Name")).label("Level Name"),
    leveldescription: joi.string().max(500).min(3).custom(emptyString("Level description")).label("Level description").allow(null, ''),
    levelorder: joi.number().integer().required().min(0).label("Level order"),
    gradeid: joi.string().required().uuid().label("Grade ID"),
    // optional: a create without it uses 100, an update without it keeps the stored value
    quiz_points: joi.number().strict().integer().min(0).max(100000).label('Lesson Level-Quiz Points'),
    passing_points: joi.number().strict().integer().min(0).max(100000).label('Lesson Level Passing Points'),
  }),
  params: joi.object().keys({
    levelid: joi.string().required().uuid().label('Level ID'),
  }),
});

export const deletelevel: RequestValidator = ({
  params: joi.object().keys({
    levelid: joi.string().required().uuid().label('Level ID'),
  }),
});

export const showlevel: RequestValidator = ({
  params: joi.object().keys({
    levelid: joi.string().required().uuid().label('Level ID'),
  }),
});

export const showalllevel: RequestValidator = ({
  body: joi.object().keys(<SchemaMap<IPaging>>{
    pageindex: joi.number().min(0).message("Invalid page index"),
    pagesize: joi.number().max(200).min(0).message("Invalid page size"),
    filter: joi.array().items({
      "key": joi.string().valid("levelname", "leveldescription", "organisationid").required(),
      "value": filterValue(
        joi.string().required()
      ),
    }).max(5).message("Invalid filter")
  }),
});
export const reorderlevel: RequestValidator = reorderList("gradeid", "Grade ID", "levelids", "Level IDs");

/** A partial edit: the `PUT`'s rules for the name and the description; the quiz points and the pass mark are whole numbers from 0 to 100000 (stricter than the `PUT`'s own rules). Not the grade, not the order. */
export const patchlevel: RequestValidator = patchOf(updatelevel, ["levelname", "leveldescription", "quiz_points", "passing_points"], {
  quiz_points: patchPoints("Lesson Level-Quiz Points"),
  passing_points: patchPoints("Lesson Level Passing Points"),
});
