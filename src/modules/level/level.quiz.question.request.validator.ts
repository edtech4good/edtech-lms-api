import { reorderList } from "src/validators/reorder-list";
import joi from 'joi';
import { RequestValidator } from '../../models/RequestValidator';


export const createlevelquizquestion: RequestValidator = ({
  params: joi.object().keys({
    levelid: joi.string().required().uuid().label('Level ID'),
    questionid: joi.string().required().uuid().label('Question ID'),
    levelquizquestionorder: joi.number().required().label('Question order'),
  }),
});

export const updatestatuslevelquizquestion: RequestValidator = ({
  params: joi.object().keys({
    levelquizquestionid: joi.string().required().uuid().label('Level Quiz Question ID'),
  }),
});

export const updateorderlevelquizquestion: RequestValidator = ({
  params: joi.object().keys({
    levelquizquestionid: joi.string().required().uuid().label('Level Quiz Question ID'),
    levelquizquestionorder: joi.number().required().label('Question order'),
  }),
});
export const reorderlevelquizquestion: RequestValidator = reorderList("levelid", "Level ID", "levelquizquestionids", "Level Quiz Question IDs");

// the lesson is a lesson id, or null to clear the tie; leaving it out is refused rather than read as a clear
export const setlessonlevelquizquestion: RequestValidator = ({
  params: joi.object().keys({
    levelquizquestionid: joi.string().required().uuid().label('Level Quiz Question ID'),
  }),
  body: joi.object().keys({
    lessonid: joi.string().uuid().allow(null).required().label('Lesson ID'),
  }),
});
