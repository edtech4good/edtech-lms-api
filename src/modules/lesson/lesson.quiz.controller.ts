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
  Request,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtraModels,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from "@nestjs/swagger";
import { LessonQuizBusiness } from "src/business/lessonquiz.business";
import { RequirePermissions } from "src/decorators/requirePermissions.decorator";
import { AccessGuard } from "src/guards/access.guard";
import { CheckPermissionsGuard } from "src/guards/checkPermission.guard";
import { SchemaValidationInterceptor } from "src/interceptors";
import { IRequest } from "src/models";
import { TokenType } from "src/models/enums";
import { Permission } from "src/models/enums/permissions.enum";
import { ResponseBoolean } from "src/models/ResponseBoolean";
import { CreatedRowResponse } from "src/models/CreatedRowResponse";
import { BusinessValidationInterceptor } from "../../interceptors/businessvalidation.interceptor";
import {
  DeleteLesson,
  DeleteLessonQuiz,
  LessonQuizExists,
} from "./lesson.business.validator";
import {
  createlessonquiz,
  getlessonquiz,
  updatelessonquiz,
  updateorderlessonquiz,
  updatestatuslessonquiz, reorderlessonquiz, patchlessonquiz
} from "./lesson.quiz.request.validator";
import { showlesson } from "./lesson.request.validator";
import { LessonBase, LessonCreateResponse } from "./models/LessonBase";
import { LessonGetAllResponse } from "./models/LessonGetAllResponse";
import { LessonQuizCreate } from "./models/LessonQuizCreate";
import {
  LessonQuizBase,
  LessonQuizResponse,
  LessonQuizsResponse,
} from "./models/LessonQuizResponse";
import { LessonQuizsUpdate } from "./models/LessonQuizUpdate";
import { LessonQuizPatch } from "./models/LessonItemPatches";
import { PatchMergeInterceptor } from "../../interceptors/patch-merge.interceptor";
import { RejectPrototypeKeysInterceptor } from "src/interceptors/rejectprototypekeys.interceptor";
import { LessonResponse } from "./models/LessonResponse";
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { assertSameOwner, ownerOfLesson, ownerOfQuiz } from "src/business/content-owner";
import { Org, OrgContext } from "src/decorators/org.decorator";
import { assertInScope, findOwnedLesson } from "src/business/content-scope";

@ApiExtraModels(CreatedRowResponse)
@ApiExtraModels(LessonBase)
@ApiExtraModels(LessonCreateResponse)
@ApiExtraModels(LessonResponse)
@ApiExtraModels(LessonGetAllResponse)
@ApiTags("Lesson Quiz")
@Controller("lesson/quiz")
@ApiBearerAuth()
export class LessonQuizController {
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(":lessonid")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz fetch successfully",
    schema: { $ref: getSchemaPath(LessonQuizBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(showlesson),
    new BusinessValidationInterceptor([DeleteLesson])
  )
  @RequirePermissions(Permission.VIEW_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  async getquiz(
    @Param("lessonid") lessonid: string,
    @Org() org: OrgContext
  ): Promise<LessonQuizsResponse> {
    const data = await new LessonQuizBusiness(org).getLessonQuizbyLessonid(
      lessonid
    );
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post(":lessonid")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz added successfully: the data is the created row, with its id",
    schema: { $ref: getSchemaPath(CreatedRowResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while adding lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(createlessonquiz),
    new BusinessValidationInterceptor([DeleteLesson, LessonQuizExists])
  )
  @RequirePermissions(Permission.CREATE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  async addquiz(
    @Param("lessonid") lessonid: string,
    @Body() lessonquiz: LessonQuizCreate,
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<CreatedRowResponse> {
    // the lesson in the path is the caller's, or not found (as one that is not there): nothing is written
    await findOwnedLesson(org, lessonid);
    const created = await new LessonQuizBusiness(org).createLessonQuiz(
      {
        ...lessonquiz,
        lessonid,
        lessonquizstatus: true,
        lessonquizid: "",
      },
      payload?.user
    );
    return {
      error: false,
      data: created,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(":lessonid/:lessonquizid")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz fetch successfully",
    schema: { $ref: getSchemaPath(LessonQuizBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(getlessonquiz),
    new BusinessValidationInterceptor([DeleteLessonQuiz])
  )
  @RequirePermissions(Permission.VIEW_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  async getquizbyid(
    @Param("lessonquizid") lessonquizid: string,
    @Org() org: OrgContext
  ): Promise<LessonQuizResponse> {
    const data = await new LessonQuizBusiness(org).getLessonQuizbyid(lessonquizid);
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("activate/:lessonquizid")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz activated successfully",
    schema: { $ref: getSchemaPath(LessonQuizBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while activating lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatestatuslessonquiz),
    new BusinessValidationInterceptor([DeleteLessonQuiz])
  )
  @RequirePermissions(Permission.UPDATE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  async activatequiz(
    @Param("lessonquizid") lessonquizid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonQuizBusiness(org).activateLessonQuiz(lessonquizid);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("deactivate/:lessonquizid")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz deactivated successfully",
    schema: { $ref: getSchemaPath(LessonQuizBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deactivating lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatestatuslessonquiz),
    new BusinessValidationInterceptor([DeleteLessonQuiz])
  )
  @RequirePermissions(Permission.UPDATE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  async deactivatequiz(
    @Param("lessonquizid") lessonquizid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonQuizBusiness(org).deactivateLessonQuiz(lessonquizid);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("order/:lessonquizid/:lessonquizorder")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz order updated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while updating lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updateorderlessonquiz),
    new BusinessValidationInterceptor([DeleteLessonQuiz])
  )
  @RequirePermissions(Permission.UPDATE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  @ApiParam({ name: `lessonquizorder`, type: () => Number, required: true })
  async orderquiz(
    @Param("lessonquizid") lessonquizid: string,
    @Param("lessonquizorder") lessonquizorder: number,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonQuizBusiness(org).updateorderLessonQuiz(
      lessonquizid,
      lessonquizorder
    );
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("reorder/:lessonid")
  @ApiResponse({
    status: 200,
    description: "Lesson quizzes reordered: the order is 1..n in the order given",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The list is not exactly the lesson's quizzes, once each",
  })
  @ApiResponse({
    status: 404,
    description: "The lesson or a quiz is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(reorderlessonquiz))
  @RequirePermissions(Permission.UPDATE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: "string", required: true })
  async reorderquizzes(
    @Param("lessonid") lessonid: string,
    @Body() body: { lessonquizids: string[] },
    @Org() org: OrgContext,
  ): Promise<ResponseBoolean> {
    // the lesson in the path and every id in the list are the caller's, or the 404 an absent one gets; nothing is written otherwise
    await new LessonQuizBusiness(org).reorderLessonQuizzes(lessonid, body.lessonquizids);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put(":lessonquizid")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz updated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while updating lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatelessonquiz),
    new BusinessValidationInterceptor([DeleteLessonQuiz, LessonQuizExists])
  )
  @RequirePermissions(Permission.UPDATE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  async updatequiz(
    @Param("lessonquizid") lessonquizid: string,
    @Body() lessonquiz: LessonQuizsUpdate,
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // The quiz in the path and the lesson in the body are both the caller's, or not found (before anything is
    // compared). Moving a quiz carries its questions with it: it may only go to a lesson with the same owner.
    await assertInScope(org, "quiz", lessonquizid);
    await findOwnedLesson(org, lessonquiz.lessonid);
    assertSameOwner(await ownerOfQuiz(lessonquizid), await ownerOfLesson(lessonquiz.lessonid));
    await new LessonQuizBusiness(org).updateLessonQuiz(
      lessonquizid,
      {
        ...lessonquiz,
        lessonquizid,
        lessonquizstatus: true,
        lessonquizorder: 0,
      },
      payload?.user
    );
    return {
      error: false,
      data: true,
    };
  }

  /**
   * A partial edit: the name and the description the request names are laid over the stored row (PatchMergeInterceptor) and the
   * rules and the update that follow are the `PUT`'s. The quiz's points, order, lesson and status are the stored ones and
   * stay as they are.
   */
  @OrgPolicy("owned", { enforcedBy: "src/modules/lesson/lesson-page.spec.ts" })
  @Patch(":lessonquizid")
  @ApiBody({ type: LessonQuizPatch })
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz updated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The body is empty, names a field that cannot be patched, or breaks a rule of the field",
  })
  @ApiResponse({
    status: 404,
    description: "The quiz is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new RejectPrototypeKeysInterceptor(),
    new SchemaValidationInterceptor(patchlessonquiz),
    new PatchMergeInterceptor("quiz", "lessonquizid", ["lessonid", "lessonquizname", "lessonquizdescription"], undefined, { deleted_at: null }),
    new BusinessValidationInterceptor([DeleteLessonQuiz, LessonQuizExists])
  )
  @RequirePermissions(Permission.UPDATE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  async patchquiz(
    @Param("lessonquizid") lessonquizid: string,
    @Body() lessonquiz: LessonQuizPatch & { lessonid: string },
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // the points are not named: the update leaves them as stored (a quiz's points are the lesson's split, not an edit of its text)
    await new LessonQuizBusiness(org).updateLessonQuiz(lessonquizid, {
      lessonid: lessonquiz.lessonid,
      lessonquizname: lessonquiz.lessonquizname ?? "",
      lessonquizdescription: lessonquiz.lessonquizdescription ?? "",
      lessonquizid,
      lessonquizstatus: true,
      lessonquizorder: 0,
    }, payload?.user);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Delete(":lessonquizid")
  @ApiResponse({
    status: 200,
    description: "Lesson Quiz deleted successfully",
    schema: { $ref: getSchemaPath(LessonQuizBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deleting lesson quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatestatuslessonquiz),
    new BusinessValidationInterceptor([DeleteLessonQuiz])
  )
  @RequirePermissions(Permission.DELETE_LESSONQUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  async deletequiz(
    @Param("lessonquizid") lessonquizid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonQuizBusiness(org).deleteLessonQuiz(lessonquizid);
    return {
      error: false,
      data: true,
    };
  }
}
