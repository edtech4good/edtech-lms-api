/* eslint-disable @typescript-eslint/no-explicit-any */
import { reorderChildren } from "./reorder-children";
import { Op, WhereOptions } from "sequelize";
import { IPaging } from "src/models/IPaging";
import { LmsUserToken } from "src/models/token.model";
import { GradeAllBase } from "src/modules/grade/models/GradeGetAllResponse";
import { v4 as uuidv4 } from "uuid";
import {
  curriculums,
  grades,
  gradesAttributes,
  levels,
  students,
} from "../models/data-models/init-models";
import { ValidationException } from "src/models/ValidationException";
import { buildWhere } from "../services/util.service";
import { OrgContext } from "src/decorators/org.decorator";
import { andScope, findOwnedCurriculum, findOwnedGrade } from "./content-scope";
import { andOrganisation, extractOrganisationFilter } from "./row-owner";
import { touchRow } from "./touch-content";
import { andInOwnedSchools } from "./school-scope";

/**
 * Built with the caller's context, every read and write here is limited to the grades in scope (a grade of another
 * organisation is reported exactly as an absent one); built without one it is unscoped (the sync payloads).
 */
export class GradeBusiness {
  constructor(private readonly org?: OrgContext) {}

  createGrade = async (grade: gradesAttributes, user: LmsUserToken) => {
    grade.gradeid = uuidv4();
    grade.isdeleted = false;
    grade.gradestatus = true;
    grade.created_by = user.lmsuserid;
    return await grades.create(grade);
  };
  getGradebyid = async (gradeid: string) => {
    if (this.org) {
      await findOwnedGrade(this.org, gradeid, { where: { isdeleted: false } });
    }
    curriculums.belongsTo(grades, {
      foreignKey: "curriculumid",
    });
    grades.hasOne(curriculums, {
      foreignKey: "curriculumid",
      sourceKey: "curriculumid",
    });
    const data = await grades.findOne({
      where: { gradeid, isdeleted: false },
      include: [
        {
          model: curriculums,
          attributes: {
            exclude: [`isdeleted`, "curriculumdescription", "curriculumstatus"],
          },
        },
      ],
    });
    return data
      ? <GradeAllBase>{
          curriculumid: data.curriculumid,
          gradedescription: data.gradedescription,
          isdeleted: data.isdeleted,
          gradeid: data.gradeid,
          gradename: data.gradename,
          gradeorder: data.gradeorder,
          gradestatus: data.gradestatus,
          curriculumname: data.curriculum.curriculumname,
          passing_points: data.passing_points,
          points: data.points,
        }
      : null;
  };
  getGradeid = (gradeid: string) =>
    this.org
      ? findOwnedGrade(this.org, gradeid, { where: { isdeleted: false } })
      : grades.findOne({
          where: { gradeid, isdeleted: false },
        });

  getGradeByCurriculumid = async (curriculumid: string) => {
    const data = await grades.findAll({
      where: await andScope(this.org, "grade", { curriculumid, isdeleted: false }),
      include: [
        {
          model: curriculums,
          attributes: {
            exclude: [`isdeleted`, "curriculumdescription", "curriculumstatus"],
          },
          as: "curriculum"
        },
      ],
    });
    return data.map(
      (x) =>
        <GradeAllBase>{
          curriculumid: x.curriculumid,
          gradedescription: x.gradedescription,
          isdeleted: x.isdeleted,
          gradeid: x.gradeid,
          gradename: x.gradename,
          gradeorder: x.gradeorder,
          gradestatus: x.gradestatus,
          curriculumname: x.curriculum.curriculumname,
          passing_points: x.passing_points,
          points: x.points,
        }
    );
  }
  getGradeall = async (paging: IPaging) => {
    curriculums.belongsTo(grades, {
      foreignKey: "curriculumid",
    });
    grades.hasOne(curriculums, {
      foreignKey: "curriculumid",
      sourceKey: "curriculumid",
    });
    let where: WhereOptions<gradesAttributes> = {
      isdeleted: false,
    };
    const order = ["curriculumid", "gradeorder"];
    const limit = paging.pagesize || 20;
    let offset = 0;
    if ((paging.pageindex || 1) > 1) {
      offset = limit * ((paging.pageindex || 1) - 1);
    }
    const { organisationid, rest } = extractOrganisationFilter(paging.filter);
    where = { ...buildWhere<gradesAttributes>({ ...paging, filter: rest }, where) };
    where = await andScope(this.org, "grade", where);
    where = await andOrganisation(where, "grade", organisationid);
    const data = await grades.findAndCountAll({
      where,
      order,
      limit,
      offset,
      include: [
        {
          model: curriculums,
          attributes: {
            exclude: [
              `isdeleted`,
              "curriculumid",
              "curriculumdescription",
              "curriculumstatus",
            ],
          },
        },
      ],
    });
    return {
      count: data.count,
      rows: data.rows.map(
        (x) =>
          <GradeAllBase>{
            curriculumid: x.curriculumid,
            gradedescription: x.gradedescription,
            isdeleted: x.isdeleted,
            gradeid: x.gradeid,
            gradename: x.gradename,
            gradeorder: x.gradeorder,
            gradestatus: x.gradestatus,
            curriculumname: x.curriculum.curriculumname,
            passing_points: x.passing_points,
            points: x.points,
            organisationid: x.curriculum.organisationid ?? null,
          }
      ),
    };
  };
  getGradesWithFilter = async (gradename: string, curid: string, studentid: string, standardid: string, schoolid: string | undefined) => {
    const where: WhereOptions<gradesAttributes> = {
      isdeleted: false,
      gradestatus: true,
      gradename: {
        [Op.like]: `%${gradename.trim()}%`
      }
    };
    if(curid){
      where.curriculumid = curid;
    }
    if(!curid && (studentid || standardid)) {
      const wherestd: any = {};
      if(studentid) wherestd.studentid = studentid;
      if(standardid) wherestd.standard = standardid;
      if(schoolid) wherestd.schoolid = schoolid;
      const std = await students.findOne({
        // a learner of another organisation is not found, as an absent one is not
        where: this.org ? await andInOwnedSchools(wherestd, this.org) : wherestd, attributes: [],
        include: [
          {
            model: curriculums,
            as: 'curriculum',
            attributes: ['curriculumid']
          }
        ]
      });
      if(std) where.curriculumid = std.curriculum.curriculumid
    }
    const order = ["gradename"];

    return await grades.findAll({ where: await andScope(this.org, "grade", where), order });
  };
  getGrades = async () => {
    const where: WhereOptions<gradesAttributes> = {
      //isdeleted: false,
    };
    const order = ["gradename"];

    return await grades.findAll({ where: await andScope(this.org, "grade", where), order });
  };
  getGradename = (gradename: string) =>
    grades.findOne({
      where: { gradename, isdeleted: false },
    });
  updateGrade = async (grade: gradesAttributes, user: LmsUserToken) => {
    const tempdt = await this.getGradeid(grade.gradeid);
    if (tempdt) {
      const previousCurriculumid = tempdt.curriculumid;
      tempdt.gradename = grade.gradename;
      tempdt.gradedescription = grade.gradedescription;
      tempdt.gradeorder = grade.gradeorder;
      tempdt.passing_points = grade.passing_points ?? 8;
      tempdt.curriculumid = grade.curriculumid;
      tempdt.updated_at = new Date();
      tempdt.updated_by = user.lmsuserid;
      await tempdt.save({
        fields: ["gradename", "gradedescription", "gradeorder", "curriculumid", "passing_points", 'updated_at', 'updated_by'],
      });
      //await tempdt.reload();
      if (previousCurriculumid !== tempdt.curriculumid) {
        // the curriculum it left has lost a grade that no edit time of its own shows (the curriculum tree reads "changed since the publication" from edit times)
        await touchRow(curriculums, { curriculumid: previousCurriculumid }, undefined, user.lmsuserid);
      }
      return tempdt;
    } else {
      return null;
    }
  };
  /**
   * Soft-deletes a grade. A grade that still holds levels (switched-off ones too; deleted ones do not count) is refused
   * with a 400 that names it and counts them, and nothing is written: its levels are deleted or moved first.
   */
  deleteGrade = async (gradeid: string, user: LmsUserToken) => {
    const tempdt = await this.getGradeid(gradeid);
    if (tempdt) {
      const held = await levels.count({ where: { gradeid: tempdt.gradeid, isdeleted: false } });
      if (held > 0) {
        throw new ValidationException([
          { field: "gradeid", message: `${tempdt.gradename} still has ${held} ${held === 1 ? "level" : "levels"}. Delete or move ${held === 1 ? "it" : "them"} first.` },
        ]);
      }
      tempdt.isdeleted = true;
      tempdt.deleted_at = new Date();
      tempdt.deleted_by = user.lmsuserid;
      await tempdt.save({ fields: ["isdeleted", 'deleted_at', 'deleted_by'] });
      return true;
    } else {
      return false;
    }
  };

  activateGrade = async (gradeid: string) => {
    const tempdt = await this.getGradeid(gradeid);
    if (tempdt) {
      tempdt.gradestatus = true;
      tempdt.updated_at = new Date();
      await tempdt.save({ fields: ["gradestatus", "updated_at"] });
      return true;
    } else {
      return false;
    }
  };

  deavtivateGrade = async (gradeid: string) => {
    const tempdt = await this.getGradeid(gradeid);
    if (tempdt) {
      tempdt.gradestatus = false;
      tempdt.updated_at = new Date();
      await tempdt.save({ fields: ["gradestatus", "updated_at"] });
      return true;
    } else {
      return false;
    }
  };
  isexistsGradeName = async (grade: gradesAttributes) => {
    let where: WhereOptions<gradesAttributes> = {
      gradename: grade.gradename,
      isdeleted: false,
      curriculumid: grade.curriculumid,
    };
    if ((grade.gradeid ?? "").trim().length > 0) {
      where = {
        ...where,
        gradeid: {
          [Op.not]: grade.gradeid,
        },
      };
    }
    const tempdt = await grades.count({ where: await andScope(this.org, "grade", where) });
    return tempdt > 0;
  };

  isexistsGradeID = async (gradeid: string) => {
    const where: WhereOptions<gradesAttributes> = {
      gradeid,
      isdeleted: false,
    };
    const tempdt = await grades.count({ where: await andScope(this.org, "grade", where) });
    return tempdt > 0;
  };

  /**
   * Sets the order of a curriculum's grades to 1..n in the order given, in one call. The curriculum in the path is the caller's,
   * or the 404 an absent one gets; the list must hold every one of its grades once each (reorder-children.ts).
   */
  reorderGrades = async (curriculumid: string, gradeids: string[]) => {
    if (this.org) {
      await findOwnedCurriculum(this.org, curriculumid);
    }
    return reorderChildren(
      this.org,
      {
        kind: "grade",
        model: grades,
        idColumn: "gradeid",
        parentColumn: "curriculumid",
        orderColumn: "gradeorder",
        field: "gradeids",
        noun: "grade",
        parentNoun: "curriculum",
        softDelete: true,
      },
      curriculumid,
      gradeids,
    );
  };
}
