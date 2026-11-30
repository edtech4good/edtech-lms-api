import { ApiError } from "src/models/ApiError";
import { ErrorCode } from "src/models/enums/errorcode.enum";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { uniq } from "lodash";
import { col, fn, Op, WhereOptions } from "sequelize";
import { IPaging } from "src/models/IPaging";
import { LmsUserToken } from "src/models/token.model";
import { v4 as uuidv4 } from "uuid";
import { QuestionBusiness } from ".";
import {
  countries,
  curriculumcountry,
  curriculumcountryCreationAttributes,
  curriculums,
  curriculumsAttributes,
  documents,
  grades,
  lessonlearningdocuments,
  lessons,
  levelquizquestions,
  levels,
  schools,
  students,
} from "../models/data-models/init-models";
import { buildWhere, rawfilenameextractor } from "./../services/util.service";
import { subjects } from "src/models/data-models/subjects";
import { OrgContext } from "src/decorators/org.decorator";
import { andScope, findOwnedCurriculum } from "./content-scope";
import { andOrganisation, extractOrganisationFilter } from "./row-owner";
import { andInOwnedSchools } from "./school-scope";
import { withdrawPublications } from "./publication-withdraw";
import { RECOGNITION_FIELDS } from "./curriculum-recognition";
import { dbinstance, rollbackQuietly } from "src/services/dbservice";

/**
 * Built with the caller's context, every read and write here is limited to the curriculums in scope (a curriculum
 * of another organisation is reported exactly as an absent one); built without one it is unscoped, as the sync
 * payloads and other server-side readers use it.
 */
export class CurriculumBusiness {
  constructor(private readonly org?: OrgContext) {}

  createCurriculum = async (curriculum: curriculumsAttributes, user: LmsUserToken) => {
    curriculum.curriculumid = uuidv4();
    curriculum.isdeleted = false;
    curriculum.curriculumstatus = true;
    curriculum.created_by = user.lmsuserid;
    return await curriculums.create(curriculum);
  };
  getCurriculumbyid = async (curriculumid: string) => {
    if (this.org) {
      // in scope or the 404 an absent curriculum gets, before anything about it is read
      await findOwnedCurriculum(this.org, curriculumid, { where: { isdeleted: false } });
    }
    const curriculumcountries = await curriculumcountry.findAll({
      attributes: ['countryid'],
      where: {
        curriculumid
      }
    })
    const curs = await curriculums.findOne({ where: { curriculumid, isdeleted: false } });
    const countryids = curriculumcountries.map(curt => curt.countryid);
    curs?.setDataValue('countryid', countryids);
    return curs
  }
  getCurriculumall = async (paging: IPaging) => {
    let where: WhereOptions<curriculumsAttributes> = {
      isdeleted: false,
    };
    const order = ["curriculumname"];
    const limit = paging.pagesize || 20;
    let offset = 0;
    if ((paging.pageindex || 1) > 1) {
      offset = limit * ((paging.pageindex || 1) - 1);
    }
    const { organisationid, rest } = extractOrganisationFilter(paging.filter);
    where = { ...buildWhere<curriculumsAttributes>({ ...paging, filter: rest }, where) };
    where = await andScope(this.org, "curriculum", where);
    where = await andOrganisation(where, "curriculum", organisationid);
    const curs = await curriculums.findAndCountAll({ where, order, limit, offset });
    const curcts = await curriculumcountry.findAll();
    for await (const cur of curs.rows) {
      const countryids = curcts.filter(curct => curct.curriculumid == cur.curriculumid);
      const cts = await Promise.all(countryids.map(async ct =>{
        const country = await countries.findOne({
          attributes: ['countryname'],
          where: { countryid: ct.countryid }
        })
        return country?.countryname ?? '';
      }));
      const subject = await subjects.findOne({
        where: {
          subjectid: cur.subjectid
        },
        attributes: ['subjectname']
      });

      cur.setDataValue('subjectid', subject?.subjectname ?? '')
      cur.setDataValue('countryid', cts)
    }
    return curs;
  };

  getCurriculums = async () => {
    const where: WhereOptions<curriculumsAttributes> = {
      //isdeleted: false,
    };
    const order = ["curriculumname"];

    return await curriculums.findAll({ where: await andScope(this.org, "curriculum", where), order });
  };
  getCurriculumsWithFilter = async (cur: string, studentid: string, standardid: string, schoolid: string | undefined) => {
    const where: WhereOptions<curriculumsAttributes> = {
      isdeleted: false,
      curriculumstatus: true,
      curriculumname: {
        [Op.like]: `%${cur.trim()}%`
      }
    };
    if(studentid || standardid) {
      const wherestd: any = {};
      if(studentid) wherestd.studentid = studentid;
      if(standardid) wherestd.standard = standardid;
      const std = await students.findOne({
        // a learner of another organisation is not found, as an absent one is not
        where: this.org ? await andInOwnedSchools(wherestd, this.org) : wherestd, attributes: ['studentid','curriculumids'],
      });
      if(std) where.curriculumid = {
        [Op.in]: std.curriculumids ?? []
      }
    }
    if(schoolid) {
      const school = await schools.findOne({
        where: { schoolid }
      });
      if(school) {
        where.curriculumid = {
          [Op.in]: Array.isArray(school.curriculums) ? (school.curriculums ?? []): JSON.parse(school.curriculums as unknown as string)
        }
      }
    }
    const order = ["curriculumname"];

    return await curriculums.findAll({ where: await andScope(this.org, "curriculum", where), order });
  };
  getCurriculumname = (curriculumname: string) =>
    curriculums.findOne({ where: { curriculumname, isdeleted: false } });
  updateCurriculum = async (curriculum: curriculumsAttributes, user: LmsUserToken) => {
    const tempdt = await this.getCurriculumbyid(curriculum.curriculumid);
    if (tempdt) {
      tempdt.curriculumname = curriculum.curriculumname;
      tempdt.curriculumdescription = curriculum.curriculumdescription;
      tempdt.updated_at = new Date();
      tempdt.updated_by = user.lmsuserid;
      tempdt.subjectid = curriculum.subjectid;
      // recognition: only the fields the caller names are written (a bad value was refused by the request schema)
      const changed = RECOGNITION_FIELDS.filter((f) => curriculum[f] !== undefined);
      for (const f of changed) (tempdt as any)[f] = curriculum[f];
      await tempdt.save({
        fields: ["curriculumname", "curriculumdescription", "subjectid", 'updated_at', 'updated_by', ...changed],
      });
      //await tempdt.reload();
      return tempdt;
    } else {
      return null;
    }
  };
  /**
   * Soft-deletes the curriculum and withdraws its publications in ONE transaction, so that a deleted curriculum is never
   * left `published` (a curriculum deleted after it was published stays out of the sync either way; this is the admin's
   * publish state, and what makes the push that follows send a set without it). `false` when there is no such live
   * curriculum. The caller pushes the published set afterwards (publish-push.ts `pushAfterDelete`), outside the transaction.
   *
   * The curriculum's `curriculumcountry` rows are KEPT (they were hard-deleted): every reader of them goes through the
   * curriculum, which is deleted, so they are inert, and a restore of the curriculum keeps its countries. A restored
   * curriculum is not served again until it is published again: the sync serves a curriculum only while its latest
   * publication is `published`, and this withdrew it.
   *
   * The row is read before the transaction opens (the lookup takes no `transaction`); inside it only the queries that take
   * one run, so the pool is not held.
   */
  deleteCurriculum = async (
    curriculumid: string,
    user: LmsUserToken,
  ): Promise<{ organisationid: string | null; withdrew: boolean } | false> => {
    const tempdt = await this.getCurriculumbyid(curriculumid);
    if (!tempdt) return false;
    const transaction = await dbinstance.getdbinstance().transaction();
    try {
      // the same lock order as publish and retire: the curriculum row first, then its publications
      await curriculums.findOne({ where: { curriculumid }, attributes: ["curriculumid"], lock: transaction.LOCK.UPDATE, transaction });
      tempdt.isdeleted = true;
      tempdt.deleted_at = new Date();
      tempdt.deleted_by = user.lmsuserid;
      await tempdt.save({ fields: ["isdeleted", "deleted_at", "deleted_by"], transaction });
      const withdrew = await withdrawPublications(curriculumid, transaction);
      await transaction.commit();
      return { organisationid: tempdt.organisationid ?? null, withdrew };
    } catch (e) {
      await rollbackQuietly(transaction);
      throw e;
    }
  };

  activateCurriculum = async (curriculumid: string) => {
    const tempdt = await this.getCurriculumbyid(curriculumid);
    if (tempdt) {
      tempdt.curriculumstatus = true;
      tempdt.updated_at = new Date();
      await tempdt.save({ fields: ["curriculumstatus", "updated_at"] });
      return true;
    } else {
      return false;
    }
  };

  deavtivateCurriculum = async (curriculumid: string) => {
    const tempdt = await this.getCurriculumbyid(curriculumid);
    if (tempdt) {
      tempdt.curriculumstatus = false;
      tempdt.updated_at = new Date();
      await tempdt.save({ fields: ["curriculumstatus", "updated_at"] });
      return true;
    } else {
      return false;
    }
  };
  isexistsCurriculumName = async (curriculum: Omit<curriculumsAttributes, "organisationid">) => {
    let where: WhereOptions<curriculumsAttributes> = {
      curriculumname: curriculum.curriculumname,
      isdeleted: false,
    };
    if ((curriculum.curriculumid ?? "").trim().length > 0) {
      where = {
        ...where,
        curriculumid: {
          [Op.not]: curriculum.curriculumid,
        },
      };
    }
    const tempdt = await curriculums.count({ where: await andScope(this.org, "curriculum", where) });
    return tempdt > 0;
  };

  isexistsCurriculumID = async (curriculumid: string) => {
    const where: WhereOptions<curriculumsAttributes> = {
      curriculumid,
      isdeleted: false,
    };
    const tempdt = await curriculums.count({ where: await andScope(this.org, "curriculum", where) });
    return tempdt > 0;
  };

  findcurriculumgrades = async (curriculumid: string) => {
    curriculums.hasMany(grades, {
      foreignKey: "curriculumid",
      sourceKey: "curriculumid",
    });
    grades.belongsTo(curriculums, {
      foreignKey: "curriculumid",
    });
    grades.hasMany(levels, {
      foreignKey: "gradeid",
      sourceKey: "gradeid",
    });
    levels.belongsTo(grades, {
      foreignKey: "gradeid",
    });

    levels.hasMany(lessons, {
      foreignKey: "levelid",
      sourceKey: "levelid",
    });
    lessons.belongsTo(levels, {
      foreignKey: "levelid",
    });

    const curriculumobject = await curriculums.findOne({
      where: { curriculumid, curriculumstatus: true, isdeleted: false },
      attributes: {
        exclude: [],
      },
      order: [[grades, levels, lessons, "lessonorder", "ASC"]],
      include: [
        {
          where: {
            gradeid: { [Op.ne]: null },
            gradestatus: true,
            isdeleted: false,
          },
          model: grades,
          include: [
            {
              where: {
                levelid: { [Op.ne]: null },
                levelstatus: true,
                isdeleted: false,
              },
              model: levels,
              include: [
                {
                  where: {
                    lessonid: { [Op.ne]: null },
                    lessonstatus: true,
                    isdeleted: false,
                  },
                  model: lessons,
                },
              ],
            },
          ],
        },
      ],
    });

    const levelquestioncountobject = await levelquizquestions.findAll({
      group: ["levelid"],
      attributes: [[fn("COUNT", col("levelid")), "levelquizcount"], "levelid"],
    });

    const levelquestioncountdata = levelquestioncountobject.map(
      (levelquestioncount) => levelquestioncount.get({ plain: true })
    );
    if (curriculumobject) {
      const temp: any = curriculumobject.get({ plain: true });
      temp.grades = temp.grades.map((grade: any) => {
        grade.levels = grade.levels.map((level: any & { hasquiz: boolean }) => {
          const levelquestioncount = levelquestioncountdata.find(
            (x) => x.levelid === level.levelid
          );

          // eslint-disable-next-line no-param-reassign
          return {
            ...level,
            hasquiz: levelquestioncount ? true : false,
            lessons: level.lessons.map((lesson: lessons) => {
              const number = lesson.lessonname.match(/[0-9]+/g);
              return {
                ...lesson,
                lessonheading:
                  number && number.length > 0 ? number[0] : lesson.lessonname,
              };
            }),
          };
        });
        return grade;
      });
      return temp;
    }
    return null;
  };

  async getDocuments(curriculumid: string) {
    const qb = new QuestionBusiness();
    const map: {
      grades: Array<{
        levels: Array<{
          lessons: Array<any>;
        }>;
      }>;
    } = await new CurriculumBusiness().findcurriculumgrades(curriculumid);
    const files: Array<string> = [];
    // the items whose further documents (link rows) are part of the media set too
    const learningIds: Array<string> = [];

    const extractFile = (y: Array<any>) => {
      if (!Array.isArray(y)) {
        return;
      }
      y.forEach((f: any) => {
        if (f?.questionfile?.filename) {
          files.push(f?.questionfile?.filename);
        }
        if (f?.questionheading?.headingfile?.filename) {
          files.push(f?.questionheading?.headingfile?.filename);
        }
        if (f?.questionoptions) {
          f?.questionoptions.forEach((g: any) => {
            if (g?.questionoptionfile?.filename) {
              files.push(g?.questionoptionfile?.filename);
            }
            if (g?.questionassociate?.questionassociatefile?.filename) {
              files.push(g?.questionassociate?.questionassociatefile?.filename);
            }
          });
        }
      });
    };

    const fc = map.grades.map(async (x) => {
      return await Promise.all(
        x.levels.map(async (y: any) => {
          y.lessons = await Promise.all(
            y.lessons.map(async (z: any) => {
              z.question = JSON.parse(
                JSON.stringify(await qb.getlessonquestions(z.lessonid))
              );
              z.question.learningpath.forEach((h: any) => {
                if (h?.lessonpracticequestions) {
                  extractFile(
                    h.lessonpracticequestions.map((q: any) => q.question)
                  );
                }
                if (h?.lessonquizquestions) {
                  extractFile(
                    h.lessonquizquestions.map((q: any) => q.question)
                  );
                }
                // an item with no primary document carries no file object, so it adds nothing here
                if (h?.lessonlearningfileobject?.filename) {
                  files.push(h?.lessonlearningfileobject?.filename);
                }
                if (typeof h?.lessonlearningid === "string") {
                  learningIds.push(h.lessonlearningid);
                }
              });
              return z;
            })
          );
          if (y.hasquiz) {
            y.questions = JSON.parse(
              JSON.stringify(await qb.getlevelquestions(y.levelid))
            );

            extractFile(
              y.questions.levelquizquestions.map((fc: any) => fc.question)
            );
          }
          return y;
        })
      );
    });
    await Promise.all(fc);

    // the documents an item references beyond its own (renditions, assets): offline, a learner needs them too
    if (learningIds.length > 0) {
      const links = await lessonlearningdocuments.findAll({
        attributes: ["documentid"],
        where: { lessonlearningid: { [Op.in]: uniq(learningIds) } },
      });
      if (links.length > 0) {
        const linked = await documents.findAll({
          attributes: ["documentid", "documentname"],
          where: { documentid: { [Op.in]: uniq(links.map((l) => l.documentid)) } },
        });
        linked.forEach((d) => files.push(rawfilenameextractor(d.documentname).filename));
      }
    }

    return uniq(files);
  }

  createcurriculumcountry = async (countryid: Array<string>, curriculumid: string, curriculumcountryid?: string) => {
    const cts = await countries.findAll({
      where: {
        countryid: countryid
      }
    })
    if (countryid.length != cts.length) {
      throw new ApiError(ErrorCode.NOT_FOUND, "One or more of those countries doesn't exist.");
    }
    const curriculumcountrys: curriculumcountryCreationAttributes[] = [];
    cts.forEach(ct => {
      curriculumcountrys.push({
        curriculumcountryid: !curriculumcountryid ? uuidv4() : curriculumcountryid,
        curriculumid: curriculumid,
        countryid: ct.countryid
      })
    });
    curriculumcountry.bulkCreate(curriculumcountrys, {
      updateOnDuplicate: ["countryid"]
    })
  }
  updatecurriculumcountry = async (countryid: Array<string>, curriculumid: string) => {
    const cts = await countries.findAll({
      where: {
        countryid: countryid
      }
    })
    if (countryid.length != cts.length) {
      throw new ApiError(ErrorCode.NOT_FOUND, "One or more of those countries doesn't exist.");
    }
    await curriculumcountry.destroy({
      where: {
        curriculumid
      }
    })
    const curriculumcountrys: curriculumcountryCreationAttributes[] = [];
    cts.forEach(ct => {
      curriculumcountrys.push({
        curriculumcountryid: uuidv4(),
        curriculumid: curriculumid,
        countryid: ct.countryid
      })
    });
    curriculumcountry.bulkCreate(curriculumcountrys, {
      updateOnDuplicate: ["countryid"]
    })
  }

  getAllCurriculumbyCountryid = async (countryid: string, getBaseline: boolean = false) => {
    const curriculumcountries = await curriculumcountry.findAll({
      attributes: ['curriculumid'],
      where: {
        countryid
      }
    })
    const curriculumids = curriculumcountries.map(curt => curt.curriculumid);
    let curs = await curriculums.findAll({
      where: await andScope(this.org, "curriculum", { curriculumid: curriculumids, isdeleted: false }),
    });
    if (!getBaseline) {
      curs = curs.filter(cur => !cur.curriculumname.includes('Baseline') && !cur.curriculumname.includes('baseline'))
    }
    return curs
  }
}
