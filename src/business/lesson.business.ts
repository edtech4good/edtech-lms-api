import { reorderChildren } from "./reorder-children";
import { assertPassMarkWithinTotal } from "src/validators/lesson-points";
import { ApiError } from "src/models/ApiError";
import { ErrorCode } from "src/models/enums/errorcode.enum";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { col, fn, Op, WhereOptions } from "sequelize";
import { IPaging } from "src/models/IPaging";
import { LmsUserToken } from "src/models/token.model";
import { LessonAllBase } from "src/modules/lesson/models/LessonGetAllResponse";
import { v4 as uuidv4 } from "uuid";
import {
  lessonlearnings,
  lessonpractices,
  lessonquizzes,
  lessons,
  lessonsAttributes,
  levels,
} from "../models/data-models/init-models";
import { buildWhere } from "../services/util.service";
import { LessonLearningBusiness } from "./lessonlearning.business";
import { LessonPracticeBusiness } from "./lessonpractice.business";
import { LessonQuizBusiness } from "./lessonquiz.business";
import { LevelBusiness } from "./level.business";
import { assertGradeKeepsPoints } from "./grade-points-guard";
import { OrgContext } from "src/decorators/org.decorator";
import { andScope, findOwnedLesson, findOwnedLevel } from "./content-scope";
import { ownersOfLevels } from "./row-owner";
import { touchRow } from "./touch-content";
import { assertPassMarkReachable, keepStepOn, lessonPassMark, reachablePoints, sharePoints } from "./lesson-reach";

/**
 * Built with the caller's context, every read and write here is limited to the lessons in scope (a lesson of another
 * organisation is reported exactly as an absent one); built without one it is unscoped (the sync payloads, and the
 * recompute of a lesson's points, which only ever runs on a lesson that was found in scope).
 */
export class LessonBusiness {
  constructor(private readonly org?: OrgContext) {}

  createLesson = async (lesson: lessonsAttributes, user: any) => {
    lesson.lessonid = uuidv4();
    // the points the author sent, or the defaults when none were
    lesson.total_points = lesson.total_points ?? 100;
    lesson.passing_points = lesson.passing_points ?? 0;
    assertPassMarkWithinTotal(lesson.total_points, lesson.passing_points);
    lesson.isdeleted = false;
    lesson.lessonstatus = true;
    lesson.created_at = new Date();
    lesson.created_by = user?.lmsuserid;
    const ls = await lessons.create(lesson);
    // the level's points are out of its lessons
    await this.updatePoints(undefined, ls.levelid);
    return ls;
  };
  getLessonbyid = async (lessonid: string) => {
    if (this.org) {
      await findOwnedLesson(this.org, lessonid, { where: { isdeleted: false } });
    }
    levels.belongsTo(lessons, {
      foreignKey: "levelid",
    });
    lessons.hasOne(levels, {
      foreignKey: "levelid",
      sourceKey: "levelid",
    });
    const data = await lessons.findOne({
      where: { lessonid, isdeleted: false },
      include: [
        {
          model: levels,
          attributes: {
            exclude: [`isdeleted`, "leveldescription", "levelstatus"],
          },
        },
      ],
    });
    return data
      ? <LessonAllBase>{
          levelid: data.levelid,
          lessondescription: data.lessondescription,
          isdeleted: data.isdeleted,
          lessonid: data.lessonid,
          lessonname: data.lessonname,
          lessonorder: data.lessonorder,
          lessonstatus: data.lessonstatus,
          levelname: data.level.levelname,
          total_points: data.total_points,
          learning_points: data.learning_points,
          passing_points: data.passing_points,
        }
      : null;
  };
  getLessonid = async (lessonid: string) =>
    this.org
      ? findOwnedLesson(this.org, lessonid, { where: { isdeleted: false } })
      : lessons.findOne({
          where: { lessonid, isdeleted: false },
        });
  getLessonByLevelID = async (levels: Array<string>) =>
    lessons.findAll({
      where: await andScope(this.org, "lesson", {
        levelid: {
          [Op.in]: levels,
        },
        isdeleted: false,
      }),
    });
  getLessonall = async (paging: IPaging) => {
    levels.belongsTo(lessons, {
      foreignKey: "levelid",
    });
    lessons.hasOne(levels, {
      foreignKey: "levelid",
      sourceKey: "levelid",
    });
    let where: WhereOptions<lessonsAttributes> = {
      isdeleted: false,
    };
    const order = ["levelid", "lessonorder"];
    const limit = paging.pagesize || 20;
    let offset = 0;
    if ((paging.pageindex || 1) > 1) {
      offset = limit * ((paging.pageindex || 1) - 1);
    }
    where = { ...buildWhere<lessonsAttributes>(paging, where) };
    where = await andScope(this.org, "lesson", where);
    const data = await lessons.findAndCountAll({
      where,
      order,
      limit,
      offset,
      include: [
        {
          model: levels,
          attributes: {
            exclude: [
              `isdeleted`,
              "levelid",
              "leveldescription",
              "levelstatus",
              "levelorder",
              "gradeid",
            ],
          },
        },
      ],
    });
    const owners = await ownersOfLevels(data.rows.map((x) => x.levelid));
    return {
      count: data.count,
      rows: data.rows.map(
        (x) =>
          <LessonAllBase>{
            organisationid: owners.get(x.levelid) ?? null,
            levelid: x.levelid,
            lessondescription: x.lessondescription,
            isdeleted: x.isdeleted,
            lessonid: x.lessonid,
            lessonname: x.lessonname,
            lessonorder: x.lessonorder,
            lessonstatus: x.lessonstatus,
            levelname: x.level.levelname,
            total_points: x.total_points,
            learning_points: x.learning_points,
            passing_points: x.passing_points,
          }
      ),
    };
  };
  getLessons = async () => {
    const where: WhereOptions<lessonsAttributes> = {
      //isdeleted: false,
    };
    const order = ["lessonname"];

    return await lessons.findAll({ where: await andScope(this.org, "lesson", where), order });
  };
  getLessonsWithFilter = async (levelid: string, lessonname: string) => {
    const where: WhereOptions<lessonsAttributes> = {
      isdeleted: false,
      lessonstatus: true,
      lessonname: {
        [Op.like]: `%${lessonname.trim()}%`
      }
    };
    if(levelid){
      where.levelid = levelid;
    }  
    const order = ["lessonname"];

    return await lessons.findAll({ where: await andScope(this.org, "lesson", where), order });
  };

  getLessonname = (lessonname: string) =>
    lessons.findOne({
      where: { lessonname, isdeleted: false },
    });
  updateLesson = async (lesson: lessonsAttributes, user: any) => {
    const tempdt = await this.getLessonid(lesson.lessonid);
    if (tempdt) {
      const previousLevelid = tempdt.levelid;
      // a points field that is not sent keeps the stored value; the pass mark is checked against the combined pair, before anything is set
      const totalPoints = lesson.total_points ?? tempdt.total_points;
      const passingPoints = lesson.passing_points ?? tempdt.passing_points;
      assertPassMarkWithinTotal(totalPoints, passingPoints);
      // the points are shared out over the lesson's rows again only when the total itself changes: a save of the name, the
      // description, the pass mark, the order or the level keeps every row's stored points
      const totalChanged = +totalPoints !== +tempdt.total_points;
      // a pass mark raised above what learners can reach is refused (a lesson learners do not see is not judged); a changed total shares
      // the whole total out over the switched-on rows again, so with any of them on it is all reachable
      // (the mark that counts is the effective one: a pass mark of 0 means 80% of the total, so setting 0 can raise it)
      if (lessonPassMark({ passing_points: passingPoints, total_points: totalPoints }) > lessonPassMark(tempdt) && tempdt.lessonstatus) {
        const rows = await this.switchedOnRows(tempdt.lessonid);
        const on = rows.learnings.length + rows.practices.length + rows.quizzes.length;
        const stored = reachablePoints([...rows.learnings, ...rows.practices, ...rows.quizzes].map((r) => r.points), totalPoints);
        const reachable = totalChanged ? reachablePoints([totalPoints], totalPoints) : stored;
        // a lesson with no switched-on row cannot be completed whatever its pass mark, so nothing is judged until it has one
        if (on > 0) assertPassMarkReachable(
          { lessonname: lesson.lessonname ?? tempdt.lessonname, lessonstatus: tempdt.lessonstatus, isdeleted: tempdt.isdeleted, total_points: totalPoints, passing_points: passingPoints },
          reachable,
          "passing_points",
          "Lower the pass mark, or switch on more of its content.",
        );
      }
      // a grade a learner can see keeps more than 0 points: refused before anything is written (judged on the grade that is left)
      if (tempdt.lessonstatus) await this.assertLessonEditKeepsGradePoints(tempdt, lesson.levelid, totalPoints);
      tempdt.lessonname = lesson.lessonname;
      tempdt.lessondescription = lesson.lessondescription;
      tempdt.lessonorder = lesson.lessonorder;
      tempdt.levelid = lesson.levelid;
      tempdt.total_points = totalPoints;
      tempdt.passing_points = passingPoints;
      tempdt.updated_at = new Date();
      tempdt.updated_by = user?.lmsuserid;
      await tempdt.save({
        fields: [
          "lessonname",
          "lessondescription",
          "lessonorder",
          "levelid",
          "total_points",
          "passing_points",
          "updated_at",
          "updated_by",
        ],
      });
      //await tempdt.reload();
      if (totalChanged) {
        await this.updatelearningpracticequiz(tempdt.lessonid);
      } else {
        // the rows keep their points; the level (and so the grade) is still worked out again, as the lesson may have moved into it
        await this.updatePoints(undefined, tempdt.levelid);
      }
      // a lesson moved to another level leaves the first level's points (the new level's were recomputed above)
      if (previousLevelid !== tempdt.levelid) {
        await this.updatePoints(undefined, previousLevelid);
        // the level it left has lost a lesson that no edit time of its own shows (the curriculum tree reads "changed since the publication" from edit times)
        await touchRow(levels, { levelid: previousLevelid }, undefined, user?.lmsuserid);
      }
      return tempdt;
    } else {
      return null;
    }
  };
  deleteLesson = async (lessonid: string, user: LmsUserToken) => {
    const tempdt = await this.getLessonid(lessonid);
    if (tempdt) {
      if (tempdt.lessonstatus) await this.assertLessonLeavingKeepsGradePoints(tempdt);
      tempdt.isdeleted = true;
      tempdt.deleted_at = new Date();
      tempdt.deleted_by = user.lmsuserid;
      await tempdt.save({ fields: ["isdeleted", 'deleted_at', 'deleted_by'] });
      // a deleted lesson is no longer in its level's points
      await this.updatePoints(undefined, tempdt.levelid);
      return true;
    } else {
      return false;
    }
  };

  activateLesson = async (lessonid: string) => {
    const tempdt = await this.getLessonid(lessonid);
    if (tempdt) {
      // a lesson goes live only when learners can reach its pass mark: refused before anything is written
      if (!tempdt.lessonstatus) {
        const rows = await this.switchedOnRows(tempdt.lessonid);
        const reachable = reachablePoints([...rows.learnings, ...rows.practices, ...rows.quizzes].map((r) => r.points), tempdt.total_points);
        // a lesson with no switched-on row cannot be completed whatever its pass mark, so nothing is judged until it has one
        if (rows.learnings.length + rows.practices.length + rows.quizzes.length > 0) assertPassMarkReachable({ lessonname: tempdt.lessonname, lessonstatus: true, isdeleted: tempdt.isdeleted, total_points: tempdt.total_points, passing_points: tempdt.passing_points }, reachable, "lessonid", "Lower the pass mark or switch on more of its content first.");
      }
      tempdt.lessonstatus = true;
      tempdt.updated_at = new Date();
      await tempdt.save({ fields: ["lessonstatus", "updated_at"] });
      // a lesson that is switched on is in its level's points
      await this.updatePoints(undefined, tempdt.levelid);
      return true;
    } else {
      return false;
    }
  };

  deavtivateLesson = async (lessonid: string) => {
    const tempdt = await this.getLessonid(lessonid);
    if (tempdt) {
      if (tempdt.lessonstatus) await this.assertLessonLeavingKeepsGradePoints(tempdt);
      tempdt.lessonstatus = false;
      tempdt.updated_at = new Date();
      await tempdt.save({ fields: ["lessonstatus", "updated_at"] });
      // a lesson that is switched off is not (a learner reaches none)
      await this.updatePoints(undefined, tempdt.levelid);
      return true;
    } else {
      return false;
    }
  };

  /** Switching a lesson off or deleting it takes its points out of its level, and so out of its grade. Refused (400, on `lessonid`) when that would leave the grade at 0. */
  private assertLessonLeavingKeepsGradePoints = async (lesson: lessons) => {
    const level = await levels.findOne({ where: { levelid: lesson.levelid } });
    if (!level) return;
    await assertGradeKeepsPoints(level.gradeid, [{ level, what: { lessons: { [lesson.lessonid]: null } } }], "lessonid");
  };

  /**
   * An edit of a lesson that is switched on: moving it out of its level (the field is `levelid`) or setting its `total_points` lower
   * can leave the grade at 0 points. A move to another level of the same grade is judged with the points arriving there.
   */
  private assertLessonEditKeepsGradePoints = async (lesson: lessons, newLevelid: string, newTotal: number) => {
    const level = await levels.findOne({ where: { levelid: lesson.levelid } });
    if (!level) return;
    if (newLevelid === lesson.levelid) {
      if (+newTotal !== +lesson.total_points) {
        await assertGradeKeepsPoints(level.gradeid, [{ level, what: { lessons: { [lesson.lessonid]: +newTotal } } }], "total_points");
      }
      return;
    }
    const changes: Parameters<typeof assertGradeKeepsPoints>[1] = [{ level, what: { lessons: { [lesson.lessonid]: null } } }];
    const target = await levels.findOne({ where: { levelid: newLevelid } });
    if (target && target.gradeid === level.gradeid) changes.push({ level: target, what: { addedLessonPoints: +newTotal } });
    await assertGradeKeepsPoints(level.gradeid, changes, "levelid");
  };
  isexistsLessonName = async (lesson: lessonsAttributes) => {
    let where: WhereOptions<lessonsAttributes> = {
      lessonname: lesson.lessonname,
      isdeleted: false,
      levelid: lesson.levelid,
    };
    if ((lesson.lessonid ?? "").trim().length > 0) {
      where = {
        ...where,
        lessonid: {
          [Op.not]: lesson.lessonid,
        },
      };
    }
    const tempdt = await lessons.count({ where: await andScope(this.org, "lesson", where) });
    return tempdt > 0;
  };

  isexistsLessonID = async (lessonid: string) => {
    const where: WhereOptions<lessonsAttributes> = {
      lessonid,
      isdeleted: false,
    };
    const tempdt = await lessons.count({ where: await andScope(this.org, "lesson", where) });
    return tempdt > 0;
  };

  updatePoints = async (lessonid?: string, levelid?: string) => {
    if (lessonid) {
      const practicespoints = await lessonpractices.findAll({
        where: {
          lessonid,
        },
        attributes: [[fn("sum", col("points")), "points"]],
      });
      const quizzespoints = await lessonquizzes.findAll({
        where: {
          lessonid,
        },
        attributes: [[fn("sum", col("points")), "points"]],
      });
      const lesson = await lessons.findOne({ where: { lessonid } });
      if (lesson) {
        lesson.practices_points = practicespoints[0]?.points;
        lesson.quizzes_points = quizzespoints[0]?.points;
        await lesson?.save({ fields: ["practices_points", "quizzes_points"] });
        const level = await lesson.getLevel();
        await new LevelBusiness().updateLevelPoints(level);
      }
    } else if (levelid) {
      const level = await levels.findOne({ where: { levelid } });
      if (level) {
        await new LevelBusiness().updateLevelPoints(level);
      }
    }
  };

  /** The lesson's switched-on, not-deleted rows of each kind; `leaving` is a row that is about to be switched off or removed. */
  private switchedOnRows = async (lessonid: string, leaving?: { kind: "learning" | "practice" | "quiz"; id: string }) => {
    const live = { lessonid, deleted_at: { [Op.is]: null as any } };
    const [learnings, practices, quizzes] = await Promise.all([
      lessonlearnings.findAll({ where: { ...live, lessonlearningstatus: true } }),
      lessonpractices.findAll({ where: { ...live, lessonpracticestatus: true } }),
      lessonquizzes.findAll({ where: { ...live, lessonquizstatus: true } }),
    ]);
    return {
      learnings: learnings.filter((r) => !(leaving?.kind === "learning" && r.lessonlearningid === leaving.id)),
      practices: practices.filter((r) => !(leaving?.kind === "practice" && r.lessonpracticeid === leaving.id)),
      quizzes: quizzes.filter((r) => !(leaving?.kind === "quiz" && r.lessonquizid === leaving.id)),
    };
  };

  /**
   * Refuses (400 on `field`) switching a row off when the points of the lesson's other switched-on rows would no longer reach
   * its pass mark. Nothing is refused for a lesson that is switched off or deleted.
   */
  assertSwitchOffKeepsPassMark = async (lessonid: string, leaving: { kind: "learning" | "practice" | "quiz"; id: string }, field: string, step: "learning item" | "practice" | "quiz") => {
    const ls = await this.getLessonid(lessonid);
    if (!ls) return;
    const rows = await this.switchedOnRows(lessonid, leaving);
    const reachable = reachablePoints([...rows.learnings, ...rows.practices, ...rows.quizzes].map((r) => r.points), ls.total_points);
    assertPassMarkReachable(ls, reachable, field, keepStepOn(step));
  };

  /**
   * Refuses (400 on `field`) removing a switched-on row when what is left could not reach the pass mark. The remaining
   * switched-on rows share the whole total after the re-split a removal causes, so this only refuses when the last one goes.
   */
  /** Refuses (400 on `field`) giving a switched-on row fewer points when what learners can earn would fall below the pass mark. */
  assertPointsChangeKeepsPassMark = async (lessonid: string, row: { kind: "learning" | "practice" | "quiz"; id: string }, newPoints: number, field: string, step: "practice" | "quiz") => {
    const ls = await this.getLessonid(lessonid);
    if (!ls) return;
    const rows = await this.switchedOnRows(lessonid, row);
    const reachable = reachablePoints([...rows.learnings, ...rows.practices, ...rows.quizzes].map((r) => r.points).concat([newPoints]), ls.total_points);
    assertPassMarkReachable(ls, reachable, field, `Lower the pass mark first, or keep this ${step}'s points.`);
  };

  assertRemoveKeepsPassMark = async (lessonid: string, leaving: { kind: "learning" | "practice" | "quiz"; id: string }, field: string, step: "learning item" | "practice" | "quiz") => {
    const ls = await this.getLessonid(lessonid);
    if (!ls) return;
    const rows = await this.switchedOnRows(lessonid, leaving);
    const remaining = rows.learnings.length + rows.practices.length + rows.quizzes.length;
    assertPassMarkReachable(ls, remaining > 0 ? reachablePoints([ls.total_points], ls.total_points) : 0, field, `Lower the pass mark first, or keep this ${step}.`);
  };

  getLearningPracticeQuizPoints = async (lessonid: string) => {
    const ls = await new LessonBusiness().getLessonid(lessonid);
    if(!ls) throw new ApiError(ErrorCode.NOT_FOUND, "That lesson doesn't exist.");
    // only the switched-on rows share the total: a switched-off row is hidden from learners and holds none of it
    const learnings = await lessonlearnings.count({
      where: { lessonid, lessonlearningstatus: true, deleted_at: { [Op.is]: null as any } },
    });
    const practices = await lessonpractices.count({
      where: { lessonid, lessonpracticestatus: true, deleted_at: { [Op.is]: null as any } },
    });
    const quizzes = await lessonquizzes.count({
      where: { lessonid, lessonquizstatus: true, deleted_at: { [Op.is]: null as any } },
    });
    return { ls, learnings, practices, quizzes}
  };

  getpoints = async (lessonid: string) => {
    const { ls, learnings, practices, quizzes} = await this.getLearningPracticeQuizPoints(lessonid);
    const numbercomponents = learnings + practices + quizzes;
    const { points } = sharePoints(ls.total_points, { learnings, practices, quizzes });
    return { ls, learnings, practices, quizzes, points, numbercomponents};
  }

  savepointstolesson = async (lesson: lessons, learnings: number, quizzes: number, practices: number, points: number) => {
    lesson.brick_points = points;
    lesson.learning_points = learnings * points;
    lesson.practices_points = practices * points;
    lesson.quizzes_points = quizzes * points;
    lesson.save({ fields: ["brick_points","learning_points", "practices_points", "quizzes_points"]});
  }

  updatelearningpracticequiz = async (lessonid: string) => {
    const { points , ls, learnings, quizzes, practices } = await this.getpoints(lessonid);
    await this.savepointstolesson(ls, learnings, quizzes, practices, points);
    await new LessonLearningBusiness().updatealllearningpoints(lessonid, points);
    await new LessonPracticeBusiness().updateallpracticespoints(lessonid, points);
    await new LessonQuizBusiness().updateallquizzespoints(lessonid, points);
    await this.updateLeftPoints(ls, learnings, quizzes, practices, points)
    const level = await ls.getLevel();
    await new LevelBusiness().updateLevelPoints(level);
  }

  updateLeftPoints = async (lesson: lessons, learnings: number, quizzes: number, practices: number, points: number) => {
    const numbercomponents = learnings + practices + quizzes;
    if(points*numbercomponents < lesson.total_points) {
      const leftpoints = lesson.total_points - (points*numbercomponents);
      if(quizzes > 0) {
        await new LessonQuizBusiness().updatequizleftpoints(lesson, leftpoints);
        return;
      }
      if(practices > 0) {
        await new LessonPracticeBusiness().updatepracticeleftpoints(lesson, leftpoints);
        return;
      }
      if(learnings > 0) {
        await new LessonLearningBusiness().updatelearningleftpoints(lesson, leftpoints);
      }
    }
  }

  autoupdatealllessonprogress = async (user: any) => {
    const alllessons = await lessons.findAll({
      where: { isdeleted: false, lessonstatus: true }
    })
    for await (const lesson of alllessons) {
      const tempdt = await this.getLessonid(lesson.lessonid);
      if (tempdt) {
        tempdt.total_points = 100;
        tempdt.passing_points = 0;
        tempdt.updated_at = new Date();
        tempdt.updated_by = user?.lmsuserid;
        await tempdt.save({
          fields: [
            "total_points",
            "passing_points",
            "updated_at",
            "updated_by",
          ],
        });
        //await tempdt.reload();
        await this.updatelearningpracticequiz(tempdt.lessonid);
      }
    }
    return true;
  };

  /**
   * Sets the order of a level's lessons to 1..n in the order given, in one call. The level in the path is the caller's,
   * or the 404 an absent one gets; the list must hold every one of its lessons once each (reorder-children.ts).
   */
  reorderLessons = async (levelid: string, lessonids: string[]) => {
    if (this.org) {
      await findOwnedLevel(this.org, levelid);
    }
    return reorderChildren(
      this.org,
      {
        kind: "lesson",
        model: lessons,
        idColumn: "lessonid",
        parentColumn: "levelid",
        orderColumn: "lessonorder",
        field: "lessonids",
        noun: "lesson",
        parentNoun: "level",
        softDelete: true,
      },
      levelid,
      lessonids,
    );
  };
}
