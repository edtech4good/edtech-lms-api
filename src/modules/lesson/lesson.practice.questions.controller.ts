import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { LessonPracticeQuestionBusiness } from 'src/business/lessonpracticequestion.business';
import { RequirePermissions } from 'src/decorators/requirePermissions.decorator';
import { AccessGuard } from 'src/guards/access.guard';
import { CheckPermissionsGuard } from 'src/guards/checkPermission.guard';
import { SchemaValidationInterceptor } from 'src/interceptors';
import { lessonpracticequestionsAttributes } from 'src/models/data-models/lessonpracticequestions';
import { TokenType } from 'src/models/enums';
import { Permission } from 'src/models/enums/permissions.enum';
import { ResponseBoolean } from 'src/models/ResponseBoolean';
import { BusinessValidationInterceptor } from '../../interceptors/businessvalidation.interceptor';
import { DeleteQuestion } from '../question/question.business.validator';
import { DeleteLessonPractice, DeleteLessonPracticeQuestion, LessonPracticeQuestionExists } from './lesson.business.validator';
import { createlessonpracticequestion, getlessonpracticeid, updateorderlessonpracticequestion, updatestatuslessonpracticequestion, reorderlessonpracticequestion } from './lesson.practice.request.validator';
import { LessonBase, LessonCreateResponse } from './models/LessonBase';
import { LessonGetAllResponse } from './models/LessonGetAllResponse';
import { LessonPracticeQuestionBase, LessonPracticeQuestionsResponse } from './models/LessonPracticeQuestionBase';
import { LessonResponse } from './models/LessonResponse';
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { assertSameOwner, ownerOfPractice, ownerOfQuestion } from "src/business/content-owner";
import { Org, OrgContext } from "src/decorators/org.decorator";
import { findOwnedPractice, findOwnedQuestion } from "src/business/content-scope";

@ApiExtraModels(LessonBase)
@ApiExtraModels(LessonCreateResponse)
@ApiExtraModels(LessonResponse)
@ApiExtraModels(LessonGetAllResponse)
@ApiTags('Lesson Practice Questions')
@Controller('lesson/practice/question')
@ApiBearerAuth()
export class LessonPracticeQuestionController {
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(':lessonpracticeid')
  @ApiResponse({
    status: 200,
    description: 'Lesson practice question fetch successfully',
    schema: { $ref: getSchemaPath(LessonPracticeQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while fetching lesson practice question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(getlessonpracticeid), new BusinessValidationInterceptor([DeleteLessonPractice]))
  @RequirePermissions(Permission.EDIT_LESSONPRACTICE_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  async getpracticequestion(@Param('lessonpracticeid') lessonpracticeid: string, @Org() org: OrgContext): Promise<LessonPracticeQuestionsResponse> {
    const data = await new LessonPracticeQuestionBusiness(org).getLessonPracticeQuestionbyLessonid(lessonpracticeid);
    return {
      error: false,
      data: data ? data : undefined
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post(':lessonpracticeid/:questionid/:lessonpracticequestionorder')
  @ApiResponse({
    status: 200,
    description: 'Lesson practice question added successfully',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while adding lesson practice question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(createlessonpracticequestion), new BusinessValidationInterceptor([DeleteLessonPractice, DeleteQuestion, LessonPracticeQuestionExists]))
  @RequirePermissions(Permission.EDIT_LESSONPRACTICE_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: () => String, required: true })
  @ApiParam({ name: `questionid`, type: () => String, required: true })
  @ApiParam({ name: `lessonpracticequestionorder`, type: () => Number, required: true })
  async addpracticequestion(@Param('lessonpracticeid') lessonpracticeid: string,
    @Param('questionid') questionid: string,
    @Param('lessonpracticequestionorder') lessonpracticequestionorder: number,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // the practice and the question in the path are both the caller's, or not found (before anything is compared)
    await findOwnedPractice(org, lessonpracticeid);
    await findOwnedQuestion(org, questionid);
    assertSameOwner(await ownerOfPractice(lessonpracticeid), await ownerOfQuestion(questionid));
    await new LessonPracticeQuestionBusiness(org).createLessonPracticeQuestion(<lessonpracticequestionsAttributes>{
      lessonpracticeid,
      lessonpracticequestionstatus: false,
      lessonpracticequestionid: "",
      questionid,
      lessonpracticequestionorder,
    });
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('activate/:lessonpracticequestionid')
  @ApiResponse({
    status: 200,
    description: 'Lesson practice question activated successfully',
    schema: { $ref: getSchemaPath(LessonPracticeQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while activating lesson practice question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonpracticequestion), new BusinessValidationInterceptor([DeleteLessonPracticeQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONPRACTICE_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticequestionid`, type: () => String, required: true })
  async activatepracticequestion(@Param('lessonpracticequestionid') lessonpracticequestionid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LessonPracticeQuestionBusiness(org).activateLessonPracticeQuestion(lessonpracticequestionid);
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('deactivate/:lessonpracticequestionid')
  @ApiResponse({
    status: 200,
    description: 'Lesson practice question deactivated successfully',
    schema: { $ref: getSchemaPath(LessonPracticeQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while deactivating lesson practice question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonpracticequestion), new BusinessValidationInterceptor([DeleteLessonPracticeQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONPRACTICE_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticequestionid`, type: () => String, required: true })
  async deactivatepracticequestion(@Param('lessonpracticequestionid') lessonpracticequestionid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LessonPracticeQuestionBusiness(org).deactivateLessonPracticeQuestion(lessonpracticequestionid);
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("reorder/:lessonpracticeid")
  @ApiResponse({
    status: 200,
    description: "Questions reordered: the order is 1..n in the order given",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The list is not exactly the practice's questions, once each",
  })
  @ApiResponse({
    status: 404,
    description: "The practice or a question is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(reorderlessonpracticequestion))
  @RequirePermissions(Permission.EDIT_LESSONPRACTICE_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticeid`, type: "string", required: true })
  async reorderpracticequestions(
    @Param("lessonpracticeid") lessonpracticeid: string,
    @Body() body: { lessonpracticequestionids: string[] },
    @Org() org: OrgContext,
  ): Promise<ResponseBoolean> {
    // the practice in the path and every id in the list are the caller's, or the 404 an absent one gets; nothing is written otherwise
    await new LessonPracticeQuestionBusiness(org).reorderLessonPracticeQuestions(lessonpracticeid, body.lessonpracticequestionids);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('order/:lessonpracticequestionid/:lessonpracticequestionorder')
  @ApiResponse({
    status: 200,
    description: 'Lesson practice question order updated successfully',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while updating lesson practice question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updateorderlessonpracticequestion), new BusinessValidationInterceptor([DeleteLessonPracticeQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONPRACTICE_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticequestionid`, type: () => String, required: true })
  @ApiParam({ name: `lessonpracticequestionorder`, type: () => Number, required: true })
  async orderpracticequestion(@Param('lessonpracticequestionid') lessonpracticequestionid: string,
    @Param('lessonpracticequestionorder') lessonpracticequestionorder: number,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonPracticeQuestionBusiness(org).updateorderLessonPracticeQuestion(
      lessonpracticequestionid,
      lessonpracticequestionorder);
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Delete(':lessonpracticequestionid')
  @ApiResponse({
    status: 200,
    description: 'Lesson practice question deleted successfully',
    schema: { $ref: getSchemaPath(LessonPracticeQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while deleting lesson practice question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonpracticequestion), new BusinessValidationInterceptor([DeleteLessonPracticeQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONPRACTICE_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonpracticequestionid`, type: () => String, required: true })
  async deletepracticequestion(@Param('lessonpracticequestionid') lessonpracticequestionid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LessonPracticeQuestionBusiness(org).deleteLessonPracticeQuestion(lessonpracticequestionid);
    return {
      error: false,
      data: true
    };
  }
}
