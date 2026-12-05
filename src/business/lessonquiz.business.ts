/* eslint-disable @typescript-eslint/no-explicit-any */
import { reorderChildren } from "./reorder-children";
import { Op, WhereOptions } from 'sequelize';
import { LessonQuizBase } from 'src/modules/lesson/models/LessonQuizResponse';
import { v4 as uuidv4 } from 'uuid';
import { lessonquizquestions, lessonquizzes, lessonquizzesAttributes, lessons } from '../models/data-models/init-models';
import { ValidationException } from "src/models/ValidationException";
import { LessonBusiness } from './lesson.business';
import { OrgContext } from "src/decorators/org.decorator";
import { touchRow } from "./touch-content";
import { andScope, findOwnedQuiz, findOwnedLesson } from "./content-scope";

/**
 * Built with the caller's context, every read and write here is limited to the rows in scope (a row of another
 * organisation is reported exactly as an absent one); built without one it is unscoped (the sync payloads, and
 * the recompute of a lesson's points, which only ever runs on a lesson that was found in scope).
 */
export class LessonQuizBusiness {
    constructor(private readonly org?: OrgContext) {}

    createLessonQuiz = async (lessonquiz: lessonquizzesAttributes, user: any) => {
        lessonquiz.lessonquizid = uuidv4();
        lessonquiz.lessonquizstatus = true;
        lessonquiz.created_by = user?.lmsuserid;
        const lsq = await lessonquizzes.create(lessonquiz);
        const lessonbusiness = new LessonBusiness();
        await lessonbusiness.updatelearningpracticequiz(lessonquiz.lessonid);
        // the row as the re-split left it (its points are its share)
        return (await lsq.reload()) ?? lsq;
    };
    getLessonQuizbyid = async (lessonquizid: string) => {
        if (this.org) {
            await findOwnedQuiz(this.org, lessonquizid);
        }
        lessons.belongsTo(lessonquizzes, {
            foreignKey: 'lessonid',
        });
        lessonquizzes.hasOne(lessons, {
            foreignKey: 'lessonid',
            sourceKey: 'lessonid',
        });

        const data = await lessonquizzes.findOne({
            where: { lessonquizid },
            include: [
                {
                    model: lessons,
                },
            ],
        });
        return data
            ? <LessonQuizBase>{
                lessonquizid: data.lessonquizid,
                lessonquizname: data.lessonquizname,
                lessonquizdescription: data.lessonquizdescription,
                lessonid: data.lessonid,
                lessonquizstatus: data.lessonquizstatus,
                lessonquizorder: data.lessonquizorder,
                lessonname: data.lesson.lessonname,
                lessondescription: data.lesson.lessondescription,
                points: data.points,
            }
            : null;
    };
    getLessonQuizbyLessonid = async (lessonid: string) => {
        if (this.org) {
            await findOwnedLesson(this.org, lessonid);
        }
        lessons.belongsTo(lessonquizzes, {
            foreignKey: 'lessonid',
        });
        lessonquizzes.hasOne(lessons, {
            foreignKey: 'lessonid',
            sourceKey: 'lessonid',
        });

        const data = await lessonquizzes.findAll({
            where: await andScope(this.org, "quiz", { lessonid }),
            include: [
                {
                    model: lessons,
                },
            ],
            order: ['lessonquizorder'],
        });
        return data
            ? data.map(
                x =>
                    <LessonQuizBase>{
                        lessonquizid: x.lessonquizid,
                        lessonquizname: x.lessonquizname,
                        lessonquizdescription: x.lessonquizdescription,
                        lessonid: x.lessonid,
                        lessonquizstatus: x.lessonquizstatus,
                        lessonquizorder: x.lessonquizorder,
                        lessonname: x.lesson.lessonname,
                        lessondescription: x.lesson.lessondescription,
                        points: x.points,
                    }
            )
            : null;
    };
    getLessonQuizid = async (lessonquizid: string) =>
        this.org
            ? findOwnedQuiz(this.org, lessonquizid)
            : lessonquizzes.findOne({
            where: { lessonquizid },
        });

    getLessonQuizzes = async () => {
        const where: WhereOptions<lessonquizzesAttributes> = {};
        const order = ['lessonquizorder'];

        return await lessonquizzes.findAll({ where: await andScope(this.org, "quiz", where), order });
    };

    deleteLessonQuiz = async (lessonquizid: string) => {
        const tempdt = await this.getLessonQuizid(lessonquizid);
        if (tempdt) {
            // a quiz that still has questions is not deleted (they are removed first): refused before anything is written
            const held = await lessonquizquestions.count({ where: { lessonquizid: tempdt.lessonquizid } });
            if (held > 0) {
                throw new ValidationException([
                    { field: "lessonquizid", message: `${tempdt.lessonquizname} still has ${held} ${held === 1 ? "question" : "questions"}. Remove ${held === 1 ? "it" : "them"} first.` },
                ]);
            }
            await tempdt.destroy();
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            const lessonbusiness = new LessonBusiness();
            await lessonbusiness.updatelearningpracticequiz(tempdt.lessonid);
            return true;
        } else {
            return false;
        }
    };

    activateLessonQuiz = async (lessonquizid: string) => {
        const tempdt = await this.getLessonQuizid(lessonquizid);
        if (tempdt) {
            tempdt.lessonquizstatus = true;
            await tempdt.save({ fields: ['lessonquizstatus'] });
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            return true;
        } else {
            return false;
        }
    };

    updateorderLessonQuiz = async (lessonquizid: string, lessonquizorder: number) => {
        const tempdt = await this.getLessonQuizid(lessonquizid);
        if (tempdt) {
            tempdt.lessonquizorder = lessonquizorder;
            await tempdt.save({ fields: ['lessonquizorder'] });
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            return true;
        } else {
            return false;
        }
    };

    deactivateLessonQuiz = async (lessonquizid: string) => {
        const tempdt = await this.getLessonQuizid(lessonquizid);
        if (tempdt) {
            tempdt.lessonquizstatus = false;
            await tempdt.save({ fields: ['lessonquizstatus'] });
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            return true;
        } else {
            return false;
        }
    };

    isexistsLessonQuizID = async (lessonquizid: string) => {
        const where: WhereOptions<lessonquizzesAttributes> = {
            lessonquizid,
        };
        const tempdt = await lessonquizzes.count({ where: await andScope(this.org, "quiz", where) });
        return tempdt > 0;
    };

    isexistsLessonQuizAdded = async (lessonid: string, lessonquizname: string, lessonquizid: string | null | undefined = "") => {
        let where: WhereOptions<lessonquizzesAttributes> = {
            lessonid,
            lessonquizname,
        };
        if ((lessonquizid ?? "").trim().length > 0) {
            where = {
                ...where,
                lessonquizid: {
                    [Op.not]: lessonquizid as string
                }
            }
        }
        const tempdt = await lessonquizzes.count({ where: await andScope(this.org, "quiz", where) });
        return tempdt > 0;
    };

    updateLessonQuiz = async (lessonquizid: string, lessonquiz: lessonquizzesAttributes, user: any) => {
        const tempdt = await this.getLessonQuizid(lessonquizid);
        if (tempdt) {
            tempdt.lessonid = lessonquiz.lessonid;
            tempdt.lessonquizname = lessonquiz.lessonquizname;
            tempdt.lessonquizdescription = lessonquiz.lessonquizdescription;
            // the points change only when the request names them: a request that leaves them out keeps the stored points
            const fields: Array<keyof lessonquizzesAttributes> = ['lessonid', 'lessonquizname', 'lessonquizdescription', 'updated_at', 'updated_by'];
            if (lessonquiz.points !== undefined) {
                tempdt.points = lessonquiz.points ?? 10;
                fields.push('points');
            }
            tempdt.updated_at = new Date();
            tempdt.updated_by = user?.lmsuserid;
            await tempdt.save({ fields });
            return true;
        } else {
            return false;
        }
    };

    updateallquizzespoints = async (lessonid: string, points: number = 0) => {
        // the switched-on quizzes hold the share; a switched-off quiz holds none
        await lessonquizzes.update({ points }, { where: { lessonid, lessonquizstatus: true } });
        await lessonquizzes.update({ points: 0 }, { where: { lessonid, lessonquizstatus: false } });
      }
    
    updatequizleftpoints = async (lesson: lessons, points: number = 0) => {
        const lastquiz = await lessonquizzes.findOne(
          { 
            where: { lessonid: lesson.lessonid, lessonquizstatus: true, deleted_at: { [Op.is]: null as any } },
            order: [ [ 'lessonquizorder', 'DESC' ]],
          },
        );
        if (lastquiz) {
            lastquiz.points += points;
            await lastquiz.save({ fields: ["points"] });
            lesson.quizzes_points += points;
            lesson.save({ fields: ["quizzes_points"] });
        }
      }

  /**
   * Sets the order of a lesson's quizzes to 1..n in the order given, in one call. The lesson in the path is the caller's,
   * or the 404 an absent one gets; the list must hold every one of its quizs once each (reorder-children.ts).
   */
  reorderLessonQuizzes = async (lessonid: string, lessonquizids: string[]) => {
    if (this.org) {
      await findOwnedLesson(this.org, lessonid);
    }
    return reorderChildren(
      this.org,
      {
        kind: "quiz",
        model: lessonquizzes,
        idColumn: "lessonquizid",
        parentColumn: "lessonid",
        orderColumn: "lessonquizorder",
        field: "lessonquizids",
        noun: "quiz",
        parentNoun: "lesson",
        softDelete: false,
      },
      lessonid,
      lessonquizids,
    );
  };
}
