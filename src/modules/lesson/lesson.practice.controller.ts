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
import { LessonPracticeBusiness } from "src/business/lessonpractice.business";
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
  DeleteLessonPractice,
  LessonPracticeExists,
} from "./lesson.business.validator";
import {
  createlessonpractice,
  getlessonpractice,
  updatelessonpractice,
  updateorderlessonpractice,
  updatestatuslessonpractice, reorderlessonpractice, patchlessonpractice
} from "./lesson.practice.request.validator";
import { showlesson } from "./lesson.request.validator";
import { LessonBase, LessonCreateResponse } from "./models/LessonBase";
import { LessonGetAllResponse } from "./models/LessonGetAllResponse";
import { LessonPracticeCreate } from "./models/LessonPracticeCreate";
import {
  LessonPracticeBase,
  LessonPracticeResponse,
  LessonPracticesResponse,
} from "./models/LessonPracticesResponse";
import { LessonPracticesUpdate } from "./models/LessonPracticesUpdate";
import { LessonPracticePatch } from "./models/LessonItemPatches";
import { PatchMergeInterceptor } from "../../interceptors/patch-merge.interceptor";
import { RejectPrototypeKeysInterceptor } from "src/interceptors/rejectprototypekeys.interceptor";
import { LessonResponse } from "./models/LessonResponse";
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { assertSameOwner, ownerOfLesson, ownerOfPractice } from "src/business/content-owner";
import { Org, OrgContext } from "src/decorators/org.decorator";
import { assertInScope, findOwnedLesson } from "src/business/content-scope";

@ApiExtraModels(CreatedRowResponse)
@ApiExtraModels(LessonBase)
@ApiExtraModels(LessonCreateResponse)
@ApiExtraModels(LessonResponse)
@ApiExtraModels(LessonGetAllResponse)
@ApiTags("Lesson Practice")
@Controller("lesson/practice")
@ApiBearerAuth()
export class LessonPracticeController {
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(":lessonid")
  @ApiResponse({
    status: 200,
    description: "Lesson Practice fetch successfully",
    schema: { $ref: getSchemaPath(LessonPracticeBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(showlesson),
    new BusinessValidationInterceptor([DeleteLesson])
  )
  @RequirePermissions(Permission.VIEW_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  async getpractice(
    @Param("lessonid") lessonid: string,
    @Org() org: OrgContext
  ): Promise<LessonPracticesResponse> {
    const data = await new LessonPracticeBusiness(org).getLessonPracticebyLessonid(
      lessonid
    );
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(":lessonid/:lessonpracticeid")
  @ApiResponse({
    status: 200,
    description: "Lesson Practice fetch successfully",
    schema: { $ref: getSchemaPath(LessonPracticeBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(getlessonpractice),
    new BusinessValidationInterceptor([DeleteLessonPractice])
  )
  @RequirePermissions(Permission.VIEW_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  async getpracticebyid(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Org() org: OrgContext
  ): Promise<LessonPracticeResponse> {
    const data = await new LessonPracticeBusiness(org).getLessonPracticebyid(
      lessonpracticeid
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
    description: "Lesson Practice added successfully: the data is the created row, with its id",
    schema: { $ref: getSchemaPath(CreatedRowResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while adding lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(createlessonpractice),
    new BusinessValidationInterceptor([DeleteLesson, LessonPracticeExists])
  )
  @RequirePermissions(Permission.CREATE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  async addpractice(
    @Param("lessonid") lessonid: string,
    @Body() lessonpractice: LessonPracticeCreate,
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<CreatedRowResponse> {
    // the lesson in the path is the caller's, or not found (as one that is not there): nothing is written
    await findOwnedLesson(org, lessonid);
    const created = await new LessonPracticeBusiness(org).createLessonPractice(
      {
        ...lessonpractice,
        lessonid,
        lessonpracticeid: "",
        lessonpracticestatus: true,
      },
      payload?.user
    );
    return {
      error: false,
      data: created,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("activate/:lessonpracticeid")
  @ApiResponse({
    status: 200,
    description: "Lesson Practice activated successfully",
    schema: { $ref: getSchemaPath(LessonPracticeBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while activating lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatestatuslessonpractice),
    new BusinessValidationInterceptor([DeleteLessonPractice])
  )
  @RequirePermissions(Permission.UPDATE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  async activatepractice(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonPracticeBusiness(org).activateLessonPractice(lessonpracticeid);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("deactivate/:lessonpracticeid")
  @ApiResponse({
    status: 200,
    description: "Lesson Practice deactivated successfully",
    schema: { $ref: getSchemaPath(LessonPracticeBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deactivating lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatestatuslessonpractice),
    new BusinessValidationInterceptor([DeleteLessonPractice])
  )
  @RequirePermissions(Permission.UPDATE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  async deactivatepractice(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonPracticeBusiness(org).deactivateLessonPractice(
      lessonpracticeid
    );
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("order/:lessonpracticeid/:lessonpracticeorder")
  @ApiResponse({
    status: 200,
    description: "Lesson Practice order updated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while updating lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updateorderlessonpractice),
    new BusinessValidationInterceptor([DeleteLessonPractice])
  )
  @RequirePermissions(Permission.UPDATE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  @ApiParam({ name: `lessonpracticeorder`, type: () => Number, required: true })
  async orderpractice(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Param("lessonpracticeorder") lessonpracticeorder: number,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonPracticeBusiness(org).updateorderLessonPractice(
      lessonpracticeid,
      lessonpracticeorder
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
    description: "Lesson practices reordered: the order is 1..n in the order given",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The list is not exactly the lesson's practices, once each",
  })
  @ApiResponse({
    status: 404,
    description: "The lesson or a practice is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(reorderlessonpractice))
  @RequirePermissions(Permission.UPDATE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: "string", required: true })
  async reorderpractices(
    @Param("lessonid") lessonid: string,
    @Body() body: { lessonpracticeids: string[] },
    @Org() org: OrgContext,
  ): Promise<ResponseBoolean> {
    // the lesson in the path and every id in the list are the caller's, or the 404 an absent one gets; nothing is written otherwise
    await new LessonPracticeBusiness(org).reorderLessonPractices(lessonid, body.lessonpracticeids);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put(":lessonpracticeid")
  @ApiResponse({
    status: 200,
    description: "Lesson Practice updated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while updating lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatelessonpractice),
    new BusinessValidationInterceptor([
      DeleteLessonPractice,
      LessonPracticeExists,
    ])
  )
  @RequirePermissions(Permission.UPDATE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  async updatepractice(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Body() lessonpractice: LessonPracticesUpdate,
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // The practice in the path and the lesson in the body are both the caller's, or not found (before anything is
    // compared). Moving a practice carries its questions with it: it may only go to a lesson with the same owner.
    await assertInScope(org, "practice", lessonpracticeid);
    await findOwnedLesson(org, lessonpractice.lessonid);
    assertSameOwner(await ownerOfPractice(lessonpracticeid), await ownerOfLesson(lessonpractice.lessonid));
    await new LessonPracticeBusiness(org).updateLessonPractice(lessonpracticeid, {
      ...lessonpractice,
      lessonpracticeid,
      lessonpracticestatus: true,
      lessonpracticeorder: 0,
    }, payload?.user);
    return {
      error: false,
      data: true,
    };
  }

  /**
   * A partial edit: the name and the description the request names are laid over the stored row (PatchMergeInterceptor) and the
   * rules and the update that follow are the `PUT`'s. The practice's points, order, lesson and status are the stored ones and
   * stay as they are.
   */
  @OrgPolicy("owned", { enforcedBy: "src/modules/lesson/lesson-page.spec.ts" })
  @Patch(":lessonpracticeid")
  @ApiBody({ type: LessonPracticePatch })
  @ApiResponse({
    status: 200,
    description: "Lesson Practice updated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The body is empty, names a field that cannot be patched, or breaks a rule of the field",
  })
  @ApiResponse({
    status: 404,
    description: "The practice is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new RejectPrototypeKeysInterceptor(),
    new SchemaValidationInterceptor(patchlessonpractice),
    new PatchMergeInterceptor("practice", "lessonpracticeid", ["lessonid", "lessonpracticename", "lessonpracticedescription"], undefined, { deleted_at: null }),
    new BusinessValidationInterceptor([DeleteLessonPractice, LessonPracticeExists])
  )
  @RequirePermissions(Permission.UPDATE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  async patchpractice(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Body() lessonpractice: LessonPracticePatch & { lessonid: string },
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // the points are not named: the update leaves them as stored (a practice's points are the lesson's split, not an edit of its text)
    await new LessonPracticeBusiness(org).updateLessonPractice(lessonpracticeid, {
      lessonid: lessonpractice.lessonid,
      lessonpracticename: lessonpractice.lessonpracticename ?? "",
      lessonpracticedescription: lessonpractice.lessonpracticedescription ?? "",
      lessonpracticeid,
      lessonpracticestatus: true,
      lessonpracticeorder: 0,
    }, payload?.user);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Delete(":lessonpracticeid")
  @ApiResponse({
    status: 200,
    description: "Lesson Practice deleted successfully",
    schema: { $ref: getSchemaPath(LessonPracticeBase) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deleting lesson practice",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatestatuslessonpractice),
    new BusinessValidationInterceptor([DeleteLessonPractice])
  )
  @RequirePermissions(Permission.DELETE_LESSONPRACTICE)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  async deletepractice(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonPracticeBusiness(org).deleteLessonPractice(lessonpracticeid);
    return {
      error: false,
      data: true,
    };
  }
}
