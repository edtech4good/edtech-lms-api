import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiExtraModels, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { LessonLearningBusiness } from 'src/business/lessonlearning.business';
import { RequirePermissions } from 'src/decorators/requirePermissions.decorator';
import { AccessGuard } from 'src/guards/access.guard';
import { CheckPermissionsGuard } from 'src/guards/checkPermission.guard';
import { SchemaValidationInterceptor } from 'src/interceptors';
import { TokenType } from 'src/models/enums';
import { Permission } from 'src/models/enums/permissions.enum';
import { ResponseBoolean } from 'src/models/ResponseBoolean';
import { CreatedRowResponse } from "src/models/CreatedRowResponse";
import { BusinessValidationInterceptor } from '../../interceptors/businessvalidation.interceptor';
import { DeleteDocument } from '../document/document.business.validator';
import { DeleteLesson, DeleteLessonLearning, DeleteLessonPlan, LessonPlanExists } from './lesson.business.validator';
import {
  updateorderlessonlearning
} from './lesson.learning.request.validator';
import { showlesson } from './lesson.request.validator';
import { LessonBase, LessonCreateResponse } from './models/LessonBase';
import { LessonGetAllResponse } from './models/LessonGetAllResponse';
import { LessonLearningBase } from './models/LessonLearningsResponse';
import { LessonResponse } from './models/LessonResponse';
import { LessonPlanBusiness } from 'src/business/lessonplan.business';
import { LessonPlansCreate } from './models/LessonPlan.model';
import { createlessonplan, getlessonplan, patchlessonplan, reorderlessonplan, updatelessonplan, updatestatuslessonplan } from './lesson.plan.request.validator';
import { LessonPlanBase, LessonPlanResponse, LessonPlansResponse } from './models/LessonPlansResponse';
import { LessonPlansUpdate } from './models/LessonPlansUpdate';
import { LessonPlanPatch } from './models/LessonItemPatches';
import { PatchMergeInterceptor } from '../../interceptors/patch-merge.interceptor';
import { RejectPrototypeKeysInterceptor } from 'src/interceptors/rejectprototypekeys.interceptor';
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { assertSameOwner, ownerOfDocument, ownerOfLesson, ownerOfPlan } from "src/business/content-owner";
import { assertInScope, findOwnedDocument, findOwnedLesson, findOwnedPlan } from "src/business/content-scope";
import { Org, OrgContext } from "src/decorators/org.decorator";

@ApiExtraModels(CreatedRowResponse)
@ApiExtraModels(LessonBase)
@ApiExtraModels(LessonCreateResponse)
@ApiExtraModels(LessonResponse)
@ApiExtraModels(LessonGetAllResponse)
@ApiTags('Lesson Plan')
@Controller('lesson/plan')
@ApiBearerAuth()
export class LessonPlanController {
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(':lessonid')
  @ApiResponse({
    status: 200,
    description: 'Lesson Learning fetch successfully',
    schema: { $ref: getSchemaPath(LessonPlanBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while fetching lesson learning',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(showlesson), new BusinessValidationInterceptor([DeleteLesson]))
  @RequirePermissions(Permission.VIEW_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  async getlearning(@Param('lessonid') lessonid: string, @Org() org: OrgContext): Promise<LessonPlansResponse> {
    const data = await new LessonPlanBusiness(org).getLessonPlanbyLessonid(lessonid);
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(':lessonid/:lessonplanid')
  @ApiResponse({
    status: 200,
    description: 'Lesson Learning fetch successfully',
    schema: { $ref: getSchemaPath(LessonPlanBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while fetching lesson learning',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(getlessonplan), new BusinessValidationInterceptor([DeleteLessonPlan]))
  @RequirePermissions(Permission.VIEW_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  @ApiParam({ name: `lessonplanid`, type: () => String, required: true })
  async getplanbyid(@Param('lessonplanid') lessonplanid: string, @Org() org: OrgContext): Promise<LessonPlanResponse> {
    const data = await new LessonPlanBusiness(org).getLessonPlanbyid(lessonplanid);
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post(':lessonid')
  @ApiResponse({
    status: 200,
    description: 'Lesson Plan added successfully: the data is the created row, with its id',
    schema: { $ref: getSchemaPath(CreatedRowResponse) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while adding lesson learning',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(createlessonplan),
    new BusinessValidationInterceptor([DeleteLesson, DeleteDocument, LessonPlanExists])
  )
  @RequirePermissions(Permission.CREATE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: () => String, required: true })
  async addplan(@Param('lessonid') lessonid: string, @Body() lessonplan: LessonPlansCreate, @Org() org: OrgContext): Promise<CreatedRowResponse> {
    // the lesson in the path and the document in the body are both the caller's, or not found (before anything is compared)
    await findOwnedLesson(org, lessonid);
    await findOwnedDocument(org, lessonplan.documentid);
    assertSameOwner(await ownerOfLesson(lessonid), await ownerOfDocument(lessonplan.documentid));
    const created = await new LessonPlanBusiness().createLessonPlan({ ...lessonplan, lessonid, lessonplanid: "", lessonplanstatus: true });
    return {
      error: false,
      data: created,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('activate/:lessonplanid')
  @ApiResponse({
    status: 200,
    description: 'Lesson plan switched on',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 404,
    description: 'The plan is not found',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonplan))
  @RequirePermissions(Permission.UPDATE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonplanid`, type: () => String, required: true })
  async activateplan(@Param('lessonplanid') lessonplanid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    // the plan in the path is the caller's, or the 404 a plan that is not there gets
    await findOwnedPlan(org, lessonplanid);
    await new LessonPlanBusiness(org).activateLessonPlan(lessonplanid);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('deactivate/:lessonplanid')
  @ApiResponse({
    status: 200,
    description: 'Lesson plan switched off',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 404,
    description: 'The plan is not found',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonplan))
  @RequirePermissions(Permission.UPDATE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonplanid`, type: () => String, required: true })
  async deactivateplan(@Param('lessonplanid') lessonplanid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await findOwnedPlan(org, lessonplanid);
    await new LessonPlanBusiness(org).deactivateLessonPlan(lessonplanid);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('order/:lessonlearningid/:lessonlearningorder')
  @ApiResponse({
    status: 200,
    description: 'Lesson Learning order updated successfully',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while updating lesson learning order',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updateorderlessonlearning), new BusinessValidationInterceptor([DeleteLessonLearning]))
  @RequirePermissions(Permission.UPDATE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonlearningid`, type: () => String, required: true })
  @ApiParam({ name: `lessonlearningorder`, type: () => Number, required: true })
  async orderlearning(
    @Param('lessonlearningid') lessonlearningid: string,
    @Param('lessonlearningorder') lessonlearningorder: number,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonLearningBusiness(org).updateorderLessonLearning(lessonlearningid, lessonlearningorder);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("reorder/:lessonid")
  @ApiResponse({
    status: 200,
    description: "Plans reordered: the order is 1..n in the order given",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The list is not exactly the lesson's plans, once each",
  })
  @ApiResponse({
    status: 404,
    description: "The lesson or a plan is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(reorderlessonplan))
  @RequirePermissions(Permission.UPDATE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonid`, type: "string", required: true })
  async reorderplans(
    @Param("lessonid") lessonid: string,
    @Body() body: { lessonplanids: string[] },
    @Org() org: OrgContext,
  ): Promise<ResponseBoolean> {
    // the lesson in the path and every id in the list are the caller's, or the 404 an absent one gets; nothing is written otherwise
    await new LessonPlanBusiness(org).reorderLessonPlans(lessonid, body.lessonplanids);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put(':lessonplanid')
  @ApiResponse({
    status: 200,
    description: 'Lesson Plan updated successfully',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while updating lesson plan',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatelessonplan), new BusinessValidationInterceptor([DeleteLessonPlan, LessonPlanExists]))
  @RequirePermissions(Permission.UPDATE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonplanid`, type: () => String, required: true })
  async updatelearning(
    @Param('lessonplanid') lessonplanid: string,
    @Body() lessonplan: LessonPlansUpdate,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // the plan in the path and the document in the body are both the caller's, or not found (before anything is compared)
    await assertInScope(org, "plan", lessonplanid);
    await findOwnedDocument(org, lessonplan.documentid);
    assertSameOwner(await ownerOfPlan(lessonplanid), await ownerOfDocument(lessonplan.documentid));
    await new LessonPlanBusiness(org).updateLessonPlan(lessonplanid, { ...lessonplan, lessonplanid, lessonplanstatus: true, lessonplanorder: 0 });
    return {
      error: false,
      data: true,
    };
  }

  /**
   * A partial edit: the name and the description the request names are laid over the stored row (PatchMergeInterceptor) and the
   * rules and the update that follow are the `PUT`'s. The plan's document, order, lesson and status are the stored ones and stay
   * as they are; an empty description is allowed (an imported plan has one).
   */
  @OrgPolicy("owned", { enforcedBy: "src/modules/lesson/lesson-page.spec.ts" })
  @Patch(':lessonplanid')
  @ApiBody({ type: LessonPlanPatch })
  @ApiResponse({
    status: 200,
    description: 'Lesson Plan updated successfully',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: 'The body is empty, names a field that cannot be patched, or breaks a rule of the field',
  })
  @ApiResponse({
    status: 404,
    description: 'The plan is not found',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(
    new RejectPrototypeKeysInterceptor(),
    new SchemaValidationInterceptor(patchlessonplan),
    new PatchMergeInterceptor('plan', 'lessonplanid', ['lessonid', 'documentid', 'lessonplanname', 'lessonplandescription'], undefined, { deleted_at: null }),
    new BusinessValidationInterceptor([DeleteLessonPlan, LessonPlanExists])
  )
  @RequirePermissions(Permission.UPDATE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonplanid`, type: () => String, required: true })
  async patchplan(
    @Param('lessonplanid') lessonplanid: string,
    @Body() lessonplan: LessonPlanPatch & { lessonid: string; documentid: string },
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // the plan's document is the stored one (the merge put it in the body), so the update writes it back unchanged
    await new LessonPlanBusiness(org).updateLessonPlan(lessonplanid, {
      lessonid: lessonplan.lessonid,
      documentid: lessonplan.documentid,
      lessonplanname: lessonplan.lessonplanname ?? '',
      lessonplandescription: lessonplan.lessonplandescription ?? '',
      lessonplanid,
      lessonplanstatus: true,
      lessonplanorder: 0,
    });
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Delete(':lessonplanid')
  @ApiResponse({
    status: 200,
    description: 'Lesson Learning deleted successfully',
    schema: { $ref: getSchemaPath(LessonLearningBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while deleting lesson plan',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonplan), new BusinessValidationInterceptor([DeleteLessonPlan]))
  @RequirePermissions(Permission.DELETE_LESSONLEARNING)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonplanid`, type: () => String, required: true })
  async deleteplan(@Param('lessonplanid') lessonplanid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LessonPlanBusiness(org).deleteLessonPlan(lessonplanid);
    return {
      error: false,
      data: true,
    };
  }
}
