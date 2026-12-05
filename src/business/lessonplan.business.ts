/* eslint-disable @typescript-eslint/no-explicit-any */
import { Op, WhereOptions } from "sequelize";
import { v4 as uuidv4 } from "uuid";
import {
  documents,
  lessonlearnings,
  lessons,
} from "../models/data-models/init-models";
import { lessonplans, lessonplansAttributes } from "src/models/data-models/lessonplan";
import { LessonPlanBase } from "src/modules/lesson/models/LessonPlansResponse";
import { OrgContext } from "src/decorators/org.decorator";
import { touchRow } from "./touch-content";
import { andScope, findOwnedPlan, findOwnedLesson } from "./content-scope";
import { reorderChildren } from "./reorder-children";

/**
 * Built with the caller's context, every read and write here is limited to the rows in scope (a row of another
 * organisation is reported exactly as an absent one); built without one it is unscoped (the sync payloads, and
 * the recompute of a lesson's points, which only ever runs on a lesson that was found in scope).
 */
export class LessonPlanBusiness {
  constructor(private readonly org?: OrgContext) {}

  createLessonPlan = async (lessonplan: lessonplansAttributes) => {
    lessonplan.lessonplanid = uuidv4();
    lessonplan.lessonplanstatus = true;
    const ln = await lessonplans.create(lessonplan);
    return ln;
  };
  getLessonPlanbyid = async (lessonplanid: string) => {
    if (this.org) {
      await findOwnedPlan(this.org, lessonplanid);
    }
    lessons.belongsTo(lessonplans, {
      foreignKey: "lessonid",
    });
    lessonplans.hasOne(lessons, {
      foreignKey: "lessonid",
      sourceKey: "lessonid",
    });

    documents.belongsTo(lessonplans, {
      foreignKey: "documentid",
    });
    lessonplans.hasOne(documents, {
      foreignKey: "documentid",
      sourceKey: "documentid",
    });

    const data = await lessonplans.findOne({
      where: { lessonplanid },
      include: [
        {
          model: documents,
        },
        {
          model: lessons,
        },
      ],
    });
    return data
      ? <LessonPlanBase>{
          lessonplanid: data.lessonplanid,
          lessonplanname: data.lessonplanname,
          lessonplandescription: data.lessonplandescription,
          lessonid: data.lessonid,
          documentid: data.documentid,
          lessonplanstatus: data.lessonplanstatus,
          lessonplanorder: data.lessonplanorder,
          lessonname: data.lesson.lessonname,
          lessondescription: data.lesson.lessondescription,
          documentname: data.document.documentname,
          documenttitle: data.document.documenttitle ?? null,
          documenttypeid: data.document.documenttypeid,
        }
      : null;
  };
  getLessonPlanbyLessonid = async (lessonid: string) => {
    if (this.org) {
      await findOwnedLesson(this.org, lessonid);
    }
    lessons.belongsTo(lessonplans, {
      foreignKey: "lessonid",
    });
    lessonplans.hasOne(lessons, {
      foreignKey: "lessonid",
      sourceKey: "lessonid",
    });

    documents.belongsTo(lessonplans, {
      foreignKey: "documentid",
    });
    lessonplans.hasOne(documents, {
      foreignKey: "documentid",
      sourceKey: "documentid",
    });

    const data = await lessonplans.findAll({
      where: await andScope(this.org, "plan", { lessonid }),
      include: [
        {
          model: documents,
        },
        {
          model: lessons,
        },
      ],
      order: ["lessonplanorder"],
    });
    return data
      ? data.map(
          (x) =>
            <LessonPlanBase>{
              lessonplanid: x.lessonplanid,
              lessonplanname: x.lessonplanname,
              lessonplandescription: x.lessonplandescription,
              lessonid: x.lessonid,
              documentid: x.documentid,
              lessonplanstatus: x.lessonplanstatus,
              lessonplanorder: x.lessonplanorder,
              lessonname: x.lesson.lessonname,
              lessondescription: x.lesson.lessondescription,
              documentname: x.document.documentname,
              documenttitle: x.document.documenttitle ?? null,
              documenttypeid: x.document.documenttypeid,
            }
        )
      : null;
  };
  getLessonLearningid = async (lessonlearningid: string) =>
    lessonlearnings.findOne({
      where: { lessonlearningid },
    });

  getLessonPlanid = async (lessonplanid: string) =>
    this.org
      ? findOwnedPlan(this.org, lessonplanid)
      : lessonplans.findOne({
      where: { lessonplanid },
    });

  getLessonPlans = async () => {
    const where: WhereOptions<lessonplansAttributes> = {};
    const order = ["lessonplanorder"];

    return await lessonplans.findAll({ where: await andScope(this.org, "plan", where), order });
  };

  deleteLessonPlan = async (lessonplanid: string) => {
    const tempdt = await this.getLessonPlanid(lessonplanid);
    if (tempdt) {
      await tempdt.destroy();
      await touchRow(lessons, { lessonid: tempdt.lessonid });
      return true;
    } else {
      return false;
    }
  };

  activateLessonLearning = async (lessonlearningid: string) => {
    const tempdt = await this.getLessonLearningid(lessonlearningid);
    if (tempdt) {
      tempdt.lessonlearningstatus = true;
      await tempdt.save({ fields: ["lessonlearningstatus"] });
      await touchRow(lessons, { lessonid: tempdt.lessonid });
      return true;
    } else {
      return false;
    }
  };

  updateorderLessonLearning = async (
    lessonlearningid: string,
    lessonlearningorder: number
  ) => {
    const tempdt = await this.getLessonLearningid(lessonlearningid);
    if (tempdt) {
      tempdt.lessonlearningorder = lessonlearningorder;
      await tempdt.save({ fields: ["lessonlearningorder"] });
      await touchRow(lessons, { lessonid: tempdt.lessonid });
      return true;
    } else {
      return false;
    }
  };

  updateLessonPlan = async (
    lessonplanid: string,
    lessonplan: lessonplansAttributes
  ) => {
    const tempdt = await this.getLessonPlanid(lessonplanid);
    if (tempdt) {
      tempdt.documentid = lessonplan.documentid;
      tempdt.lessonplandescription = lessonplan.lessonplandescription;
      tempdt.lessonplanname = lessonplan.lessonplanname;
      // the model keeps no automatic edit time, so it is set here: the curriculum tree reads "changed since the publication" from it
      tempdt.updated_at = new Date();
      await tempdt.save({
        fields: [
          "documentid",
          "lessonplandescription",
          "lessonplanname",
          "updated_at",
        ],
      });
      return true;
    } else {
      return false;
    }
  };

  /** Switches a plan on or off: the plan's own status (the lesson is stamped, as it is for any change to what the lesson holds). */
  private setLessonPlanStatus = async (lessonplanid: string, lessonplanstatus: boolean) => {
    const tempdt = await this.getLessonPlanid(lessonplanid);
    if (tempdt) {
      tempdt.lessonplanstatus = lessonplanstatus;
      await tempdt.save({ fields: ["lessonplanstatus"] });
      await touchRow(lessons, { lessonid: tempdt.lessonid });
      return true;
    } else {
      return false;
    }
  };

  activateLessonPlan = async (lessonplanid: string) => this.setLessonPlanStatus(lessonplanid, true);

  deactivateLessonPlan = async (lessonplanid: string) => this.setLessonPlanStatus(lessonplanid, false);

  deactivateLessonLearning = async (lessonlearningid: string) => {
    const tempdt = await this.getLessonLearningid(lessonlearningid);
    if (tempdt) {
      tempdt.lessonlearningstatus = false;
      await tempdt.save({ fields: ["lessonlearningstatus"] });
      await touchRow(lessons, { lessonid: tempdt.lessonid });
      return true;
    } else {
      return false;
    }
  };

  isexistsLessonPlanID = async (lessonplanid: string) => {
    const where: WhereOptions<lessonplansAttributes> = {
      lessonplanid,
    };
    const tempdt = await lessonplans.count({ where: await andScope(this.org, "plan", where) });
    return tempdt > 0;
  };

  isexistsLessonPlanAdded = async (
    lessonid: string,
    documentid: string,
    lessonplanid: string | null | undefined = ""
  ) => {
    let where: WhereOptions<lessonplansAttributes> = {
      lessonid,
      documentid,
    };

    if ((lessonplanid ?? "").trim().length > 0) {
      where = {
        ...where,
        lessonplanid: {
          [Op.not]: lessonplanid as string,
        },
      };
    }
    const tempdt = await lessonplans.count({ where: await andScope(this.org, "plan", where) });
    return tempdt > 0;
  };

  updatealllearningpoints = async (lessonid: string, points: number = 0) => {
    await lessonlearnings.update(
      { points },
      { where: { lessonid }}
    );
  }

  updatelearningleftpoints = async (lesson: lessons, points: number = 0) => {
    const lastlearning = await lessonlearnings.findOne(
      { 
        where: { lessonid: lesson.lessonid },
        order: [ [ 'lessonlearningorder', 'DESC' ]],
      },
    );
    if (lastlearning) {
      lastlearning.points += points;
      lastlearning.save({ fields: ["points"] });
      lesson.learning_points += points;
      lesson.save({ fields: ["learning_points"] });
    }
  }

  /**
   * Sets the order of a lesson's plans to 1..n in the order given, in one call. A plan is named by its own id
   * (`lessonplanid`). The lesson in the path is the caller's, or the 404 an absent one gets; the list must hold every
   * plan of the lesson once each (reorder-children.ts). Each plan and the lesson are stamped.
   */
  reorderLessonPlans = async (lessonid: string, lessonplanids: string[]) => {
    if (this.org) {
      await findOwnedLesson(this.org, lessonid);
    }
    return reorderChildren(
      this.org,
      {
        kind: "plan",
        model: lessonplans,
        idColumn: "lessonplanid",
        parentColumn: "lessonid",
        orderColumn: "lessonplanorder",
        field: "lessonplanids",
        noun: "plan",
        parentNoun: "lesson",
        softDelete: false,
        owner: { model: lessons, idColumn: "lessonid" },
      },
      lessonid,
      lessonplanids,
    );
  };
}
