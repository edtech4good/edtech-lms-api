/* eslint-disable @typescript-eslint/no-explicit-any */
import { Op, WhereOptions } from 'sequelize';
import { LevelQuizQuestionBase } from 'src/modules/level/models/LevelQuizQuestionBase';
import { v4 as uuidv4 } from 'uuid';
import { lessons, levelquizquestions, levelquizquestionsAttributes, levels, questions } from '../models/data-models/init-models';
import { OrgContext } from 'src/decorators/org.decorator';
import { touchRow } from './touch-content';
import { andScope, findOwnedLevel, findOwnedLevelQuizQuestion } from './content-scope';
import { reorderChildren } from "./reorder-children";
import { LevelBusiness } from './level.business';
import { assertGradeKeepsPoints } from './grade-points-guard';
import { ValidationException } from 'src/models/ValidationException';

/**
 * Built with the caller's context, every read and write here is limited to the rows in scope (a row of another
 * organisation is reported exactly as an absent one); built without one it is unscoped (the sync payloads).
 */
export class LevelQuizQuestionBusiness {
    constructor(private readonly org?: OrgContext) {}

    /**
     * A level is worth its `quiz_points` only while it has at least one active level-quiz question (LevelBusiness.updateLevelPoints),
     * so adding, switching on or off, or removing a question recomputes the level's points (and its grade's).
     */
    private recomputeLevelPoints = async (levelid: string) => {
        const level = await levels.findOne({ where: { levelid } });
        if (level) await new LevelBusiness().updateLevelPoints(level);
    };

    /**
     * Switching off or removing an ACTIVE question can take the level's `quiz_points` out of it (when it was the last active one), and so
     * out of its grade. Refused (400, on `levelquizquestionid`) when that would leave the grade at 0 points.
     */
    private assertQuestionLeavingKeepsGradePoints = async (question: levelquizquestions) => {
        if (!question.levelquizquestionstatus) return;
        const level = await levels.findOne({ where: { levelid: question.levelid } });
        if (!level) return;
        await assertGradeKeepsPoints(level.gradeid, [{ level, what: { quizQuestionLeaving: question.levelquizquestionid } }], 'levelquizquestionid');
    };

    createLevelQuizQuestion = async (levelquizquestion: levelquizquestionsAttributes) => {
        levelquizquestion.levelquizquestionid = uuidv4();
        levelquizquestion.levelquizquestionstatus = true;
        const created = await levelquizquestions.create(levelquizquestion);
        await touchRow(levels, { levelid: created.levelid });
        await this.recomputeLevelPoints(created.levelid);
        return created;
    };
    getLevelQuizQuestionbyid = async (levelquizquestionid: string) => {
        if (this.org) {
            await findOwnedLevelQuizQuestion(this.org, levelquizquestionid);
        }
        levels.belongsTo(levelquizquestions, {
            foreignKey: 'levelid',
        });
        levelquizquestions.hasOne(levels, {
            foreignKey: 'levelid',
            sourceKey: 'levelid',
        });

        questions.belongsTo(levelquizquestions, {
            foreignKey: 'questionid',
        });
        levelquizquestions.hasOne(questions, {
            foreignKey: 'questionid',
            sourceKey: 'questionid',
        });

        const data = await levelquizquestions.findOne({
            where: { levelquizquestionid },
            include: [
                {
                    model: levels,
                },
                {
                    model: questions,
                },
            ]

        });
        return data ? (<LevelQuizQuestionBase>{
            levelquizquestionid: data.levelquizquestionid,
            levelid: data.levelid,
            questionid: data.questionid,
            levelquizquestionstatus: data.levelquizquestionstatus,
            levelquizquestionorder: data.levelquizquestionorder,
            levelname: data.level.levelname,
            leveldescription: data.level.leveldescription,
            questionidentifier: data.question.questionidentifier,
            lesson: (data as any).lesson
        }) : null
    };
    getLevelQuizQuestionbyLevelid = async (levelid: string) => {
        if (this.org) {
            await findOwnedLevel(this.org, levelid);
        }
        levels.belongsTo(levelquizquestions, {
            foreignKey: 'levelid',
        });
        levelquizquestions.hasOne(levels, {
            foreignKey: 'levelid',
            sourceKey: 'levelid',
        });

        questions.belongsTo(levelquizquestions, {
            foreignKey: 'questionid',
        });
        levelquizquestions.hasOne(questions, {
            foreignKey: 'questionid',
            sourceKey: 'questionid',
        });

        lessons.belongsTo(levelquizquestions, {
            foreignKey: 'lessonid',
        });
        levelquizquestions.hasOne(lessons, {
            foreignKey: 'lessonid',
            sourceKey: 'lessonid',
        });

        const data = await levelquizquestions.findAll({
            where: await andScope(this.org, "levelquizquestion", { levelid }),
            include: [
                {
                    model: levels,
                },
                {
                    model: questions,
                },
                {
                    model: lessons,
                    attributes: ['lessonid', 'lessonname']
                },
            ],
            order: ['levelquizquestionorder']

        });
        return data ? data.map(x => (<LevelQuizQuestionBase>{
            levelquizquestionid: x.levelquizquestionid,
            levelid: x.levelid,
            questionid: x.questionid,
            levelquizquestionstatus: x.levelquizquestionstatus,
            levelquizquestionorder: x.levelquizquestionorder,
            levelname: x.level.levelname,
            leveldescription: x.level.leveldescription,
            questionidentifier: x.question.questionidentifier,
            lesson: (x as any).lesson
        })) : null
    };
    getLevelQuizQuestionid = async (levelquizquestionid: string) => this.org
        ? findOwnedLevelQuizQuestion(this.org, levelquizquestionid)
        : levelquizquestions.findOne({
            where: { levelquizquestionid }
        });

    getLevelQuizQuestions = async () => {
        const option: any = {};
        const where: WhereOptions<levelquizquestionsAttributes> = {
        }
        const order = ["levelquizquestionorder"];
        option.where = await andScope(this.org, "levelquizquestion", where);
        option.order = order;
        return await levelquizquestions.findAll(option);
    };

    deleteLevelQuizQuestion = async (levelquizquestionid: string) => {
        const tempdt = await this.getLevelQuizQuestionid(levelquizquestionid);
        if (tempdt) {
            await this.assertQuestionLeavingKeepsGradePoints(tempdt);
            await tempdt.destroy();
            await touchRow(levels, { levelid: tempdt.levelid });
            await this.recomputeLevelPoints(tempdt.levelid);
            return true;
        } else {
            return false;
        }
    };

    activateLevelQuizQuestion = async (levelquizquestionid: string) => {
        const tempdt = await this.getLevelQuizQuestionid(levelquizquestionid);
        if (tempdt) {
            tempdt.levelquizquestionstatus = true;
            await tempdt.save({ fields: ['levelquizquestionstatus'] });
            await touchRow(levels, { levelid: tempdt.levelid });
            await this.recomputeLevelPoints(tempdt.levelid);
            return true;
        } else {
            return false;
        }
    };


    updateorderLevelQuizQuestion = async (levelquizquestionid: string, levelquizquestionorder: number) => {
        const tempdt = await this.getLevelQuizQuestionid(levelquizquestionid);
        if (tempdt) {
            tempdt.levelquizquestionorder = levelquizquestionorder;
            await tempdt.save({ fields: ['levelquizquestionorder'] });
            await touchRow(levels, { levelid: tempdt.levelid });
            return true;
        } else {
            return false;
        }
    };

    deactivateLevelQuizQuestion = async (levelquizquestionid: string) => {
        const tempdt = await this.getLevelQuizQuestionid(levelquizquestionid);
        if (tempdt) {
            await this.assertQuestionLeavingKeepsGradePoints(tempdt);
            tempdt.levelquizquestionstatus = false;
            await tempdt.save({ fields: ['levelquizquestionstatus'] });
            await touchRow(levels, { levelid: tempdt.levelid });
            await this.recomputeLevelPoints(tempdt.levelid);
            return true;
        } else {
            return false;
        }
    };

    isexistsLevelQuizQuestionID = async (levelquizquestionid: string) => {
        const where: WhereOptions<levelquizquestionsAttributes> = {
            levelquizquestionid,
        };
        const tempdt = await levelquizquestions.count({ where: await andScope(this.org, "levelquizquestion", where) });
        return tempdt > 0;
    };

    isexistsLevelQuizQuestionAdded = async (levelid: string, questionid: string, levelquizquestionid: string | null | undefined = "") => {
        let where: WhereOptions<levelquizquestionsAttributes> = {
            levelid, questionid
        };
        if ((levelquizquestionid ?? "").trim().length > 0) {
            where = {
                ...where,
                levelquizquestionid: {
                    [Op.not]: levelquizquestionid as string
                }
            }
        }
        const tempdt = await levelquizquestions.count({ where: await andScope(this.org, "levelquizquestion", where) });
        return tempdt > 0;
    };

    /**
     * Ties a module-quiz question to one of the module's lessons, or clears the tie (`null`). A lesson of another module, or one that is deleted, is refused
     * (400, on `lessonid`) before anything is written. The level is stamped: the link carries no edit time of its own.
     */
    setlesson = async (levelquizquestionid: string, lessonid: string | null) => {
        const tempdt = await this.getLevelQuizQuestionid(levelquizquestionid);
        if (!tempdt) return false;
        if (lessonid !== null) {
            const lesson = await lessons.findOne({ where: { lessonid }, attributes: ['lessonid', 'levelid', 'isdeleted', 'deleted_at'] });
            if (!lesson || lesson.levelid !== tempdt.levelid) {
                throw new ValidationException([{ field: 'lessonid', message: 'That lesson is not in this module.' }]);
            }
            if (lesson.isdeleted || lesson.deleted_at) {
                throw new ValidationException([{ field: 'lessonid', message: 'That lesson has been deleted.' }]);
            }
        }
        // a cleared tie is stored as NULL; the model types the column as optional, never null
        tempdt.lessonid = lessonid as unknown as string;
        await tempdt.save({ fields: ['lessonid'] });
        await touchRow(levels, { levelid: tempdt.levelid });
        return true;
    };

    /**
     * Sets the order of a level's quiz questions to 1..n in the order given, in one call. A question is named by its link
     * (`levelquizquestionid`). The level in the path is the caller's, or the 404 an absent one gets; the list must hold
     * every question link of the level once each (reorder-children.ts), switched-off ones too. The links carry no edit
     * time of their own: the level is stamped. The level's points do not change (the count of active questions does not).
     */
    reorderLevelQuizQuestions = async (levelid: string, levelquizquestionids: string[]) => {
        if (this.org) {
            await findOwnedLevel(this.org, levelid);
        }
        return reorderChildren(
            this.org,
            {
                kind: 'levelquizquestion',
                model: levelquizquestions,
                idColumn: 'levelquizquestionid',
                parentColumn: 'levelid',
                orderColumn: 'levelquizquestionorder',
                field: 'levelquizquestionids',
                noun: 'question',
                parentNoun: 'level',
                softDelete: false,
                noChildStamp: true,
                owner: { model: levels, idColumn: 'levelid' },
            },
            levelid,
            levelquizquestionids,
        );
    };
}
