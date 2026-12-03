import { resolveOwnedSchoolRef } from "src/business/school-scope";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from "@nestjs/swagger";
import { buildCurriculumTree } from "src/business/curriculum-tree";
import { LessonPracticeBusiness } from "src/business/lessonpractice.business";
import { LessonQuizBusiness } from "src/business/lessonquiz.business";
import { RequirePermissions } from "src/decorators/requirePermissions.decorator";
import { User } from "src/decorators/user.decorator";
import { AccessGuard } from "src/guards/access.guard";
import { CheckPermissionsGuard } from "src/guards/checkPermission.guard";
import { SchemaValidationInterceptor } from "src/interceptors";
import { curriculumsAttributes } from "src/models/data-models/curriculums";
import { Role, TokenType } from "src/models/enums";
import { Permission } from "src/models/enums/permissions.enum";
import { IPaging } from "src/models/IPaging";
import { ResponseBoolean } from "src/models/ResponseBoolean";
import { LmsUserToken } from "src/models/token.model";
import {
  CurriculumBusiness,
  GradeBusiness,
  LessonBusiness,
  LevelBusiness,
} from "../../business";
import { BusinessValidationInterceptor } from "../../interceptors/businessvalidation.interceptor";
import { ShowCountry } from "../country/country.business.validator";
import {
  CreateCurriculum,
  DeleteCurriculum,
  EditCurriculum,
} from "./curriculum.business.validator";
import {
  createcurriculum,
  deletecurriculum,
  patchcurriculum,
  showallcurriculum,
  showcurriculum,
  showcurriculumbycountry,
  updatecurriculum,
} from "./curriculum.request.validator";
import {
  CurriculumBase,
  CurriculumCountryResponse,
  CurriculumCreateResponse,
} from "./models/CurriculumBase";
import { CurriculumGetAllResponse } from "./models/CurriculumGetAllResponse";
import { CurriculumPatch } from "./models/CurriculumPatch";
import { PatchMergeInterceptor } from "../../interceptors/patch-merge.interceptor";
import { RejectPrototypeKeysInterceptor } from "src/interceptors/rejectprototypekeys.interceptor";
import { CurriculumRequest } from "./models/CurriculumRequest";
import { CurriculumResponse } from "./models/CurriculumResponse";
import { recognitionForNewCurriculum, recognitionFrom } from "src/business/curriculum-recognition";
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { Org, OrgContext, OrgOrServer } from "src/decorators/org.decorator";
import { assertSameOwner, ownerForNewContent, ownerOfCurriculum, ownerOfSubject } from "src/business/content-owner";
import { assertInScope } from "src/business/content-scope";
import { notFoundError } from "src/business/org-scope";
import { publicationOverview } from "src/business/curriculum-publication";
import { pushAfterDelete, publishAndPush, PushOutcome, retireAndPush } from "src/business/publish-push";

@ApiExtraModels(
  CurriculumBase,
  CurriculumCreateResponse,
  CurriculumResponse,
  CurriculumGetAllResponse
)
@ApiTags("Curriculum")
@Controller("curriculum")
@ApiBearerAuth()
export class CurriculumController {

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get('all')
  @ApiResponse({
    status: 200,
    description: "Fetched curriculums successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Error fetching curriculums",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  // Role.teacher reads: feeds the curriculum filter on the report screens.
  @UseGuards(AccessGuard(TokenType.ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher))
  @ApiQuery({ name: "cur", required: false, type: 'string' })
  @ApiQuery({ name: "studentid", required: false, type: 'string' })
  @ApiQuery({ name: "standardid", required: false, type: 'string' })
  @ApiQuery({ name: "schoolname", required: false, type: 'string' })
  @ApiQuery({ name: "schoolid", required: false, type: 'string' })
  @HttpCode(HttpStatus.OK)
  async getAllCurriculums(
    @Query("cur") cur: string = '',
    @Query("studentid") studentid: string = '',
    @Query("standardid") standardid: string = '',
    @Query("schoolname") schoolname: string = '',
    @Query("schoolid") schoolid: string = '',
    @OrgOrServer() org: OrgContext,
  ): Promise<any> {
    // The school is named by id or by name; resolved once, here, among the caller's schools (unknown, or another
    // organisation's: the same 404). The server token reads every organisation's.
    const school = await resolveOwnedSchoolRef(org, { schoolid, schoolname });
    const data = await new CurriculumBusiness(org).getCurriculumsWithFilter(cur, studentid, standardid, school?.schoolid);
    return {
        data: data,
        error: false,
    };
  }
  
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post("create")
  @ApiResponse({
    status: 200,
    description: "Curriculum created successfully",
    schema: { $ref: getSchemaPath(CurriculumCreateResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while creating curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(createcurriculum),
    new BusinessValidationInterceptor([CreateCurriculum])
  )
  @RequirePermissions(Permission.CREATE_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async create(
    @Body() body: CurriculumRequest,
    @User() user: LmsUserToken,
    @Org() org: OrgContext
  ): Promise<CurriculumCreateResponse> {
    // The owner is the organisation the caller acts in (never from the request); a
    // subject of another organisation cannot be attached to it.
    const organisationid = ownerForNewContent(org);
    if (body.subjectid) {
      assertSameOwner(organisationid, await ownerOfSubject(body.subjectid));
    }
    const temp: curriculumsAttributes = {
      organisationid,
      curriculumname: body.curriculumname,
      curriculumdescription: body.curriculumdescription,
      subjectid: body.subjectid,
      curriculumid: "",
      isdeleted: false,
      curriculumstatus: false,
      // the preset defaults of the owning organisation, unless the request names values (validated by the request schema)
      ...(await recognitionForNewCurriculum(organisationid, body)),
    };

    const data = await new CurriculumBusiness().createCurriculum(temp, user);
    await new CurriculumBusiness().createcurriculumcountry(body.countryid, data.curriculumid);
    return {
      error: false,
      data: data,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Delete(":curriculumid")
  @ApiResponse({
    status: 200,
    description: "Curriculum deleted successfully (a published one is withdrawn with it); `push` says how pushing the organisation's published set to the learner server went",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deleting curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(deletecurriculum),
    new BusinessValidationInterceptor([DeleteCurriculum])
  )
  @RequirePermissions(Permission.DELETE_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async delete(
    @Param("curriculumid") curriculumid: string,
    @User() user: LmsUserToken,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean & { push?: PushOutcome }> {
    const deleted = await new CurriculumBusiness(org).deleteCurriculum(curriculumid, user);
    // A curriculum that was published is withdrawn by its delete (same transaction); the organisation's published set is then
    // pushed to the learner server, after the commit. `data` stays `true`: the push is reported beside it, and a failed
    // push does not undo the delete.
    const push = deleted ? await pushAfterDelete(deleted) : undefined;
    return {
      error: false,
      data: true,
      ...(push ? { push } : {}),
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("deactivate/:curriculumid")
  @ApiResponse({
    status: 200,
    description: "Curriculum deactivate successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deactivate curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(deletecurriculum),
    new BusinessValidationInterceptor([DeleteCurriculum])
  )
  @RequirePermissions(Permission.UPDATE_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async deactivate(
    @Param("curriculumid") curriculumid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new CurriculumBusiness(org).deavtivateCurriculum(curriculumid);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("activate/:curriculumid")
  @ApiResponse({
    status: 200,
    description: "Curriculum activated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while activated curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(deletecurriculum),
    new BusinessValidationInterceptor([DeleteCurriculum])
  )
  @RequirePermissions(Permission.UPDATE_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async activate(
    @Param("curriculumid") curriculumid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new CurriculumBusiness(org).activateCurriculum(curriculumid);
    return {
      error: false,
      data: true,
    };
  }
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get("map")
  @ApiResponse({
    status: 200,
    description: "Curriculums map fetch successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching curriculum map",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @RequirePermissions(Permission.VIEW_CURRICULUM, Permission.VIEW_LESSON)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async map(@Org() org: OrgContext) {
    const curriculums = await new CurriculumBusiness(org).getCurriculums();
    const grades = await new GradeBusiness(org).getGrades();
    const levels = await new LevelBusiness(org).getLevels();
    const lessons = await new LessonBusiness(org).getLessons();
    const lessonquizzes = await new LessonQuizBusiness(org).getLessonQuizzes();
    const lessonpractices =
      await new LessonPracticeBusiness(org).getLessonPractices();
    /*const data = curriculums.map(curriculum => {
      const tempc: any = { ...curriculum.toJSON() };
      tempc.grades = grades.filter(x => x.curriculumid === curriculum.curriculumid).map(grade => {
        const tempg: any = { ...grade.toJSON() };
        tempg.levels = orderBy(levels.filter(x => x.gradeid === grade.gradeid).map(level => {
          const templev: any = { ...level.toJSON() };
          templev.lessons = orderBy(lessons.filter(x => x.levelid === level.levelid).map(lesson => {

            return {
              ...lesson.toJSON(),
              quizzes: orderBy(lessonquizzes.filter(x => x.lessonid === lesson.lessonid).map(x => x.toJSON()), "lessonquizorder"),
              practices: orderBy(lessonpractices.filter(x => x.lessonid === lesson.lessonid).map(x => x.toJSON()), "lessonpracticeorder"),
            }
          }), "lessonorder")
          return templev;
        }), "levelorder")
        return tempg;
      })
      return tempc;
    });*/

    return {
      error: false,
      data: {
        grades,
        levels,
        lessons,
        lessonquizzes,
        lessonpractices,
        curriculums,
      },
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get("tree")
  @ApiResponse({
    status: 200,
    description: "Curriculums tree: curricula > grades (by gradeorder) > levels (by levelorder) > lessons (by lessonorder), each the whole row (points, on/off column, isdeleted). Beside the row: `state` (published, changed or never) on every curriculum, grade, level and lesson; `childcount` (a lesson: learnings, practices, quizzes, plans, practicequestions, quizquestions); `levelquiz` { questioncount, activequestioncount } on a level; on a curriculum `enrolmentcount`, `publicationstatus`, `publishedat` and `labels` { labelsresolved, hideSingleItemTiers } of its organisation.",
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching curriculum tree",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @RequirePermissions(Permission.VIEW_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async tree(@Org() org: OrgContext) {
    const data = await buildCurriculumTree(org);
    return {
      error: false,
      data: data,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get("tree/:curriculumid")
  @ApiResponse({
    status: 200,
    description: "One curriculum, as in the whole tree: curricula > grades (by gradeorder) > levels (by levelorder) > lessons (by lessonorder), each the whole row (points, on/off column, isdeleted). Beside the row: `state` (published, changed or never) on every curriculum, grade, level and lesson; `childcount` (a lesson: learnings, practices, quizzes, plans, practicequestions, quizquestions); `levelquiz` { questioncount, activequestioncount } on a level; on a curriculum `enrolmentcount`, `publicationstatus`, `publishedat` and `labels` { labelsresolved, hideSingleItemTiers } of its organisation.",
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(showcurriculum),
    new BusinessValidationInterceptor([DeleteCurriculum])
  )
  @RequirePermissions(Permission.VIEW_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async getcurriculumtree(
    @Param("curriculumid") curriculumid: string,
    @Org() org: OrgContext
  ): Promise<any> {
    // the path row is checked on its own (a curriculum of another organisation is not found, as an absent one is not)
    await assertInScope(org, "curriculum", curriculumid);
    const data = await buildCurriculumTree(org, curriculumid);
    return {
      error: false,
      data: data,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("publish/:curriculumid")
  @ApiResponse({
    status: 200,
    description: "Curriculum published: the id and time of the publication, what changed since the one before, and `push`: how pushing the organisation's published set to the learner server went (pushed, skipped, or failed: the publish stands)",
  })
  @ApiResponse({
    status: 400,
    description: "The curriculum's rows cannot be published as they are (the answer says which tables and how many rows), or the caller is a platform user who is not acting as an organisation",
  })
  @ApiResponse({
    status: 404,
    description: "The curriculum is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(showcurriculum))
  @RequirePermissions(Permission.PUBLISH_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async publish(
    @Param("curriculumid") curriculumid: string,
    @User() user: LmsUserToken,
    @Org() org: OrgContext
  ): Promise<any> {
    // The curriculum in the path is the caller's, or the 404 an absent one gets; the organisation is the one the token
    // acts in. A publish with nothing changed since the last one still records a publication (summary 0, 0, 0): the
    // record of who published and when is the act, and a publish repeated after a push that failed must push again.
    // The organisation's published set is then pushed to the learner server by central (the caller never holds the key);
    // the answer's `push` says how that went, and a failed push does not undo the publish.
    const data = await publishAndPush(org, user.lmsuserid, curriculumid);
    return {
      error: false,
      data,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("retire/:curriculumid")
  @ApiResponse({
    status: 200,
    description: "Curriculum retired (or already not published: `retired` is false and nothing changed), and `push`: how pushing the organisation's published set to the learner server went",
  })
  @ApiResponse({
    status: 400,
    description: "The caller is a platform user who is not acting as an organisation",
  })
  @ApiResponse({
    status: 404,
    description: "The curriculum is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(showcurriculum))
  @RequirePermissions(Permission.PUBLISH_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async retire(
    @Param("curriculumid") curriculumid: string,
    @Org() org: OrgContext
  ): Promise<any> {
    // The published set is pushed afterwards, so that the retired curriculum leaves the learner server at once.
    const data = await retireAndPush(org, curriculumid);
    return {
      error: false,
      data,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get("publication/:curriculumid")
  @ApiResponse({
    status: 200,
    description: "Where the curriculum stands: its publication state, whether it changed since it was published, and what a publish now would record",
  })
  @ApiResponse({
    status: 404,
    description: "The curriculum is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(showcurriculum))
  @RequirePermissions(Permission.VIEW_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async publication(
    @Param("curriculumid") curriculumid: string,
    @Org() org: OrgContext
  ): Promise<any> {
    // Read on demand and not in the tree: working out "changed since publish" reads the organisation's whole question and
    // document bank, which the tree (loaded with every open of the Curricula workspace) does not (see curriculum-tree.ts).
    const data = await publicationOverview(org, curriculumid);
    return {
      error: false,
      data,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(":curriculumid")
  @ApiResponse({
    status: 200,
    description: "Curriculum fetch successfully",
    schema: { $ref: getSchemaPath(CurriculumCreateResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(showcurriculum),
    new BusinessValidationInterceptor([DeleteCurriculum])
  )
  @RequirePermissions(Permission.VIEW_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async get(
    @Param("curriculumid") curriculumid: string,
    @Org() org: OrgContext
  ): Promise<CurriculumCreateResponse> {
    const data = await new CurriculumBusiness(org).getCurriculumbyid(curriculumid);
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put(":curriculumid")
  @ApiResponse({
    status: 200,
    description: "Curriculum update successfully",
    schema: { $ref: getSchemaPath(CurriculumCreateResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatecurriculum),
    new BusinessValidationInterceptor([DeleteCurriculum, EditCurriculum])
  )
  @RequirePermissions(Permission.UPDATE_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async update(
    @Param("curriculumid") curriculumid: string,
    @Body() body: CurriculumRequest,
    @User() user: LmsUserToken,
    @Org() org: OrgContext
  ): Promise<CurriculumCreateResponse> {
    // The curriculum in the path and the subject in the body are both the caller's, or not found (before anything is
    // compared, so a row of another organisation is never answered with a refusal of its own). Never changes the
    // owner; the subject it is given must have the same owner.
    await assertInScope(org, "curriculum", curriculumid);
    if (body.subjectid) {
      await assertInScope(org, "subject", body.subjectid, () => notFoundError("That subject doesn't exist."));
      assertSameOwner(await ownerOfCurriculum(curriculumid), await ownerOfSubject(body.subjectid));
    }
    const data = await new CurriculumBusiness(org).updateCurriculum(<
      curriculumsAttributes
    >{
      curriculumid,
      curriculumname: body.curriculumname,
      curriculumdescription: body.curriculumdescription,
      subjectid: body.subjectid,
      // only the fields the request names; an absent one leaves the stored value as it is
      ...recognitionFrom(body),
    }, user);
    if (data && body.countryid !== undefined) {
      await new CurriculumBusiness().updatecurriculumcountry(body.countryid, data.curriculumid);
    }
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  /**
   * A partial edit: the fields the request names are laid over the stored row (PatchMergeInterceptor) and the rules and the
   * update that follow are the `PUT`'s. The countries are replaced only when the request names them.
   */
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Patch(":curriculumid")
  @ApiBody({ type: CurriculumPatch })
  @ApiResponse({
    status: 200,
    description: "Curriculum update successfully",
    schema: { $ref: getSchemaPath(CurriculumCreateResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "The body is empty, names a field that cannot be patched, or breaks a rule of the field",
  })
  @ApiResponse({
    status: 404,
    description: "The curriculum is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new RejectPrototypeKeysInterceptor(),
    new SchemaValidationInterceptor(patchcurriculum),
    new PatchMergeInterceptor("curriculum", "curriculumid", ["curriculumname", "curriculumdescription", "subjectid"]),
    new BusinessValidationInterceptor([DeleteCurriculum, EditCurriculum])
  )
  @RequirePermissions(Permission.UPDATE_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `curriculumid`, type: "string", required: true })
  async patch(
    @Param("curriculumid") curriculumid: string,
    @Body() body: CurriculumPatch,
    @User() user: LmsUserToken,
    @Org() org: OrgContext
  ): Promise<CurriculumCreateResponse> {
    return this.update(curriculumid, body as CurriculumRequest, user, org);
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post("")
  @ApiResponse({
    status: 200,
    description: "Curriculums fetch successfully",
    schema: { $ref: getSchemaPath(CurriculumGetAllResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(showallcurriculum))
  @ApiBody({ required: false, type: IPaging })
  @RequirePermissions(Permission.VIEW_CURRICULUM)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async getall(@Body() body: IPaging, @Org() org: OrgContext): Promise<CurriculumGetAllResponse> {
    const tempresult = await new CurriculumBusiness(org).getCurriculumall({
      pageindex: body?.pageindex || 0,
      pagesize: body?.pagesize || 0,
      filter: body?.filter || [],
    });
    return <CurriculumGetAllResponse>{
      error: false,
      data: {
        data: tempresult.rows,
        total: tempresult.count,
        pageindex: body?.pageindex || 0,
        pagesize: body?.pagesize || 0,
      },
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get("country/:countryid")
  @ApiResponse({
    status: 200,
    description: "Curriculum fetch successfully",
    schema: { $ref: getSchemaPath(CurriculumCountryResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching curriculum",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(showcurriculumbycountry),
    new BusinessValidationInterceptor([ShowCountry])
  )
  // Role.teacher reads: feeds the curriculum filter on the report screens.
  @UseGuards(AccessGuard(TokenType.ACCESS, Role.apikey, Role.superadmin, Role.admin, Role.organisationadmin, Role.teacher))
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `countryid`, type: "string", required: true })
  async getCurriculumByCountry(
    @Param("countryid") countryid: string,
    @OrgOrServer() org: OrgContext
  ): Promise<CurriculumCountryResponse> {
    const data = await new CurriculumBusiness(org).getAllCurriculumbyCountryid(countryid);
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  
}
