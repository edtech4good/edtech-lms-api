/* eslint-disable @typescript-eslint/no-explicit-any */
import { reorderChildren } from "./reorder-children";
import { Op, WhereOptions } from 'sequelize';
import { LessonPracticeBase } from 'src/modules/lesson/models/LessonPracticesResponse';
import { v4 as uuidv4 } from 'uuid';
import { lessonpracticequestions, lessonpractices, lessonpracticesAttributes, lessons } from '../models/data-models/init-models';
import { ValidationException } from "src/models/ValidationException";
import { LessonBusiness } from './lesson.business';
import { OrgContext } from "src/decorators/org.decorator";
import { touchRow } from "./touch-content";
import { andScope, findOwnedPractice, findOwnedLesson } from "./content-scope";

/**
 * Built with the caller's context, every read and write here is limited to the rows in scope (a row of another
 * organisation is reported exactly as an absent one); built without one it is unscoped (the sync payloads, and
 * the recompute of a lesson's points, which only ever runs on a lesson that was found in scope).
 */
export class LessonPracticeBusiness {
    constructor(private readonly org?: OrgContext) {}

    createLessonPractice = async (lessonpractice: lessonpracticesAttributes, user: any) => {
        lessonpractice.lessonpracticeid = uuidv4();
        lessonpractice.lessonpracticestatus = true;
        lessonpractice.created_by = user?.lmsuserid;
        const lsp = await lessonpractices.create(lessonpractice);
        const lessonbusiness = new LessonBusiness();
        await lessonbusiness.updatelearningpracticequiz(lessonpractice.lessonid);
        // the row as the re-split left it (its points are its share)
        return (await lsp.reload()) ?? lsp;
    };
    getLessonPracticebyid = async (lessonpracticeid: string) => {
        if (this.org) {
            await findOwnedPractice(this.org, lessonpracticeid);
        }
        lessons.belongsTo(lessonpractices, {
            foreignKey: 'lessonid',
        });
        lessonpractices.hasOne(lessons, {
            foreignKey: 'lessonid',
            sourceKey: 'lessonid',
        });

        const data = await lessonpractices.findOne({
            where: { lessonpracticeid },
            include: [
                {
                    model: lessons,
                },
            ],
        });
        return data
            ? <LessonPracticeBase>{
                lessonpracticeid: data.lessonpracticeid,
                lessonpracticename: data.lessonpracticename,
                lessonpracticedescription: data.lessonpracticedescription,
                lessonid: data.lessonid,
                lessonpracticestatus: data.lessonpracticestatus,
                lessonpracticeorder: data.lessonpracticeorder,
                lessonname: data.lesson.lessonname,
                lessondescription: data.lesson.lessondescription,
                points: data.points,
            }
            : null;
    };
    getLessonPracticebyLessonid = async (lessonid: string) => {
        if (this.org) {
            await findOwnedLesson(this.org, lessonid);
        }
        lessons.belongsTo(lessonpractices, {
            foreignKey: 'lessonid',
        });
        lessonpractices.hasOne(lessons, {
            foreignKey: 'lessonid',
            sourceKey: 'lessonid',
        });

        const data = await lessonpractices.findAll({
            where: await andScope(this.org, "practice", { lessonid }),
            include: [
                {
                    model: lessons,
                },
            ],
            order: ['lessonpracticeorder'],
        });
        return data
            ? data.map(
                x =>
                    <LessonPracticeBase>{
                        lessonpracticeid: x.lessonpracticeid,
                        lessonpracticename: x.lessonpracticename,
                        lessonpracticedescription: x.lessonpracticedescription,
                        lessonid: x.lessonid,
                        lessonpracticestatus: x.lessonpracticestatus,
                        lessonpracticeorder: x.lessonpracticeorder,
                        lessonname: x.lesson.lessonname,
                        lessondescription: x.lesson.lessondescription,
                        points: x.points,
                    }
            )
            : null;
    };
    getLessonPracticeid = async (lessonpracticeid: string) =>
        this.org
            ? findOwnedPractice(this.org, lessonpracticeid)
            : lessonpractices.findOne({
            where: { lessonpracticeid },
        });

    getLessonPractices = async () => {
        const where: WhereOptions<lessonpracticesAttributes> = {};
        const order = ['lessonpracticeorder'];

        return await lessonpractices.findAll({ where: await andScope(this.org, "practice", where), order });
    };

    deleteLessonPractice = async (lessonpracticeid: string) => {
        const tempdt = await this.getLessonPracticeid(lessonpracticeid);
        if (tempdt) {
            // a practice that still has questions is not deleted (they are removed first): refused before anything is written
            const held = await lessonpracticequestions.count({ where: { lessonpracticeid: tempdt.lessonpracticeid } });
            if (held > 0) {
                throw new ValidationException([
                    { field: "lessonpracticeid", message: `${tempdt.lessonpracticename} still has ${held} ${held === 1 ? "question" : "questions"}. Remove ${held === 1 ? "it" : "them"} first.` },
                ]);
            }
            // removing the last switched-on row learners can earn from would leave the pass mark unreachable: refused before anything is deleted
            if (tempdt.lessonpracticestatus) await new LessonBusiness().assertRemoveKeepsPassMark(tempdt.lessonid, { kind: "practice", id: tempdt.lessonpracticeid }, "lessonpracticeid", "practice");
            await tempdt.destroy();
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            const lessonbusiness = new LessonBusiness();
            await lessonbusiness.updatelearningpracticequiz(tempdt.lessonid);
            return true;
        } else {
            return false;
        }
    };

    activateLessonPractice = async (lessonpracticeid: string) => {
        const tempdt = await this.getLessonPracticeid(lessonpracticeid);
        if (tempdt) {
            // a switched-off row that comes back with no points of its own is in effect added back: the points are shared out again (a row that still holds points keeps them)
            const heldNone = !tempdt.points && !tempdt.lessonpracticestatus;
            tempdt.lessonpracticestatus = true;
            await tempdt.save({ fields: ['lessonpracticestatus'] });
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            if (heldNone) await new LessonBusiness().updatelearningpracticequiz(tempdt.lessonid);
            return true;
        } else {
            return false;
        }
    };

    updateorderLessonPractice = async (lessonpracticeid: string, lessonpracticeorder: number) => {
        const tempdt = await this.getLessonPracticeid(lessonpracticeid);
        if (tempdt) {
            tempdt.lessonpracticeorder = lessonpracticeorder;
            await tempdt.save({ fields: ['lessonpracticeorder'] });
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            return true;
        } else {
            return false;
        }
    };

    deactivateLessonPractice = async (lessonpracticeid: string) => {
        const tempdt = await this.getLessonPracticeid(lessonpracticeid);
        if (tempdt) {
            // a row that learners earn from stays on when switching it off would leave the pass mark unreachable: refused before anything is written
            if (tempdt.lessonpracticestatus) await new LessonBusiness().assertSwitchOffKeepsPassMark(tempdt.lessonid, { kind: "practice", id: tempdt.lessonpracticeid }, "lessonpracticeid", "practice");
            tempdt.lessonpracticestatus = false;
            await tempdt.save({ fields: ['lessonpracticestatus'] });
            await touchRow(lessons, { lessonid: tempdt.lessonid });
            return true;
        } else {
            return false;
        }
    };

    isexistsLessonPracticeID = async (lessonpracticeid: string) => {
        const where: WhereOptions<lessonpracticesAttributes> = {
            lessonpracticeid,
        };
        const tempdt = await lessonpractices.count({ where: await andScope(this.org, "practice", where) });
        return tempdt > 0;
    };

    isexistsLessonPracticeAdded = async (lessonid: string, lessonpracticename: string, lessonpracticeid: string | null | undefined = "") => {
        let where: WhereOptions<lessonpracticesAttributes> = {
            lessonid,
            lessonpracticename,
        };
        if ((lessonpracticeid ?? "").trim().length > 0) {
            where = {
                ...where,
                lessonpracticeid: {
                    [Op.not]: lessonpracticeid as string
                }
            }
        }
        const tempdt = await lessonpractices.count({ where: await andScope(this.org, "practice", where) });
        return tempdt > 0;
    };

    updateLessonPractice = async (lessonpracticeid: string, lessonpractice: lessonpracticesAttributes, user: any) => {
        const tempdt = await this.getLessonPracticeid(lessonpracticeid);
        if (tempdt) {
            // fewer points on a switched-on row that would leave the pass mark unreachable are refused before anything is set
            if (lessonpractice.points !== undefined && tempdt.lessonpracticestatus && (lessonpractice.points ?? 10) < (tempdt.points ?? 0)) await new LessonBusiness().assertPointsChangeKeepsPassMark(tempdt.lessonid, { kind: "practice", id: tempdt.lessonpracticeid }, lessonpractice.points ?? 10, "lessonpracticeid", "practice");
            tempdt.lessonid = lessonpractice.lessonid;
            tempdt.lessonpracticename = lessonpractice.lessonpracticename;
            tempdt.lessonpracticedescription = lessonpractice.lessonpracticedescription;
            // the points change only when the request names them: a request that leaves them out keeps the stored points
            const fields: Array<keyof lessonpracticesAttributes> = ['lessonid', 'lessonpracticename', 'lessonpracticedescription', 'updated_at', 'updated_by'];
            if (lessonpractice.points !== undefined) {
                tempdt.points = lessonpractice.points ?? 10;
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

    updateallpracticespoints = async (lessonid: string, points: number = 0) => {
        // the switched-on practices hold the share; a switched-off practice holds none
        await lessonpractices.update({ points }, { where: { lessonid, lessonpracticestatus: true } });
        await lessonpractices.update({ points: 0 }, { where: { lessonid, lessonpracticestatus: false } });
      }

    updatepracticeleftpoints = async (lesson: lessons, points: number = 0) => {
        const lastpractice = await lessonpractices.findOne(
          { 
            where: { lessonid: lesson.lessonid, lessonpracticestatus: true, deleted_at: { [Op.is]: null as any } },
            order: [ [ 'lessonpracticeorder', 'DESC' ]],
          },
        );
        if (lastpractice) {
            lastpractice.points += points;
            await lastpractice.save({ fields: ["points"] });
            lesson.practices_points += points;
            lesson.save({ fields: ["practices_points"] });
        }
      }

  /**
   * Sets the order of a lesson's practices to 1..n in the order given, in one call. The lesson in the path is the caller's,
   * or the 404 an absent one gets; the list must hold every one of its practices once each (reorder-children.ts).
   */
  reorderLessonPractices = async (lessonid: string, lessonpracticeids: string[]) => {
    if (this.org) {
      await findOwnedLesson(this.org, lessonid);
    }
    return reorderChildren(
      this.org,
      {
        kind: "practice",
        model: lessonpractices,
        idColumn: "lessonpracticeid",
        parentColumn: "lessonid",
        orderColumn: "lessonpracticeorder",
        field: "lessonpracticeids",
        noun: "practice",
        parentNoun: "lesson",
        softDelete: false,
      },
      lessonid,
      lessonpracticeids,
    );
  };
}
