import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiExtraModels, ApiParam, ApiResponse, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { LessonQuizQuestionBusiness } from 'src/business/lessonquizquestion.business';
import { RequirePermissions } from 'src/decorators/requirePermissions.decorator';
import { AccessGuard } from 'src/guards/access.guard';
import { CheckPermissionsGuard } from 'src/guards/checkPermission.guard';
import { SchemaValidationInterceptor } from 'src/interceptors';
import { lessonquizquestionsAttributes } from 'src/models/data-models/lessonquizquestions';
import { TokenType } from 'src/models/enums';
import { Permission } from 'src/models/enums/permissions.enum';
import { ResponseBoolean } from 'src/models/ResponseBoolean';
import { BusinessValidationInterceptor } from '../../interceptors/businessvalidation.interceptor';
import { DeleteQuestion } from '../question/question.business.validator';
import { DeleteLessonQuiz, DeleteLessonQuizQuestion, LessonQuizQuestionExists } from './lesson.business.validator';
import { createlessonquizquestion, getlessonquizid, updateorderlessonquizquestion, updatestatuslessonquizquestion, reorderlessonquizquestion } from './lesson.quiz.request.validator';
import { LessonBase, LessonCreateResponse } from './models/LessonBase';
import { LessonGetAllResponse } from './models/LessonGetAllResponse';
import { LessonQuizQuestionBase, LessonQuizQuestionsResponse } from './models/LessonQuizQuestionBase';
import { LessonResponse } from './models/LessonResponse';
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { assertSameOwner, ownerOfQuestion, ownerOfQuiz } from "src/business/content-owner";
import { Org, OrgContext } from "src/decorators/org.decorator";
import { findOwnedQuestion, findOwnedQuiz } from "src/business/content-scope";

@ApiExtraModels(LessonBase)
@ApiExtraModels(LessonCreateResponse)
@ApiExtraModels(LessonResponse)
@ApiExtraModels(LessonGetAllResponse)
@ApiTags('Lesson Quiz Questions')
@Controller('lesson/quiz/question')
@ApiBearerAuth()
export class LessonQuizQuestionController {
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(':lessonquizid')
  @ApiResponse({
    status: 200,
    description: 'Lesson quiz question fetch successfully',
    schema: { $ref: getSchemaPath(LessonQuizQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while fetching lesson quiz question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(getlessonquizid), new BusinessValidationInterceptor([DeleteLessonQuiz]))
  @RequirePermissions(Permission.EDIT_LESSONQUIZ_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  async getquizquestion(@Param('lessonquizid') lessonquizid: string, @Org() org: OrgContext): Promise<LessonQuizQuestionsResponse> {
    const data = await new LessonQuizQuestionBusiness(org).getLessonQuizQuestionbyLessonid(lessonquizid);
    return {
      error: false,
      data: data ? data : undefined
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post(':lessonquizid/:questionid/:lessonquizquestionorder')
  @ApiResponse({
    status: 200,
    description: 'Lesson quiz question added successfully',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while adding lesson quiz question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(createlessonquizquestion), new BusinessValidationInterceptor([DeleteLessonQuiz, DeleteQuestion, LessonQuizQuestionExists]))
  @RequirePermissions(Permission.EDIT_LESSONQUIZ_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: () => String, required: true })
  @ApiParam({ name: `questionid`, type: () => String, required: true })
  @ApiParam({ name: `lessonquizquestionorder`, type: () => Number, required: true })
  async addquizquestion(@Param('lessonquizid') lessonquizid: string,
    @Param('questionid') questionid: string,
    @Param('lessonquizquestionorder') lessonquizquestionorder: number,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // the quiz and the question in the path are both the caller's, or not found (before anything is compared)
    await findOwnedQuiz(org, lessonquizid);
    await findOwnedQuestion(org, questionid);
    assertSameOwner(await ownerOfQuiz(lessonquizid), await ownerOfQuestion(questionid));
    await new LessonQuizQuestionBusiness(org).createLessonQuizQuestion(<lessonquizquestionsAttributes>{
      lessonquizid,
      lessonquizquestionstatus: false,
      lessonquizquestionid: "",
      questionid,
      lessonquizquestionorder,
    });
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('activate/:lessonquizquestionid')
  @ApiResponse({
    status: 200,
    description: 'Lesson quiz question activated successfully',
    schema: { $ref: getSchemaPath(LessonQuizQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while activating lesson quiz question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonquizquestion), new BusinessValidationInterceptor([DeleteLessonQuizQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONQUIZ_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizquestionid`, type: () => String, required: true })
  async activatequizquestion(@Param('lessonquizquestionid') lessonquizquestionid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LessonQuizQuestionBusiness(org).activateLessonQuizQuestion(lessonquizquestionid);
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('deactivate/:lessonquizquestionid')
  @ApiResponse({
    status: 200,
    description: 'Lesson quiz question deactivated successfully',
    schema: { $ref: getSchemaPath(LessonQuizQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while deactivating lesson quiz question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonquizquestion), new BusinessValidationInterceptor([DeleteLessonQuizQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONQUIZ_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizquestionid`, type: () => String, required: true })
  async deactivatequizquestion(@Param('lessonquizquestionid') lessonquizquestionid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LessonQuizQuestionBusiness(org).deactivateLessonQuizQuestion(lessonquizquestionid);
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("reorder/:lessonquizid")
  @ApiResponse({
    status: 200,
    description: "Questions reordered: the order is 1..n in the order given",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The list is not exactly the quiz's questions, once each",
  })
  @ApiResponse({
    status: 404,
    description: "The quiz or a question is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(reorderlessonquizquestion))
  @RequirePermissions(Permission.EDIT_LESSONQUIZ_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizid`, type: "string", required: true })
  async reorderquizquestions(
    @Param("lessonquizid") lessonquizid: string,
    @Body() body: { lessonquizquestionids: string[] },
    @Org() org: OrgContext,
  ): Promise<ResponseBoolean> {
    // the quiz in the path and every id in the list are the caller's, or the 404 an absent one gets; nothing is written otherwise
    await new LessonQuizQuestionBusiness(org).reorderLessonQuizQuestions(lessonquizid, body.lessonquizquestionids);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put('order/:lessonquizquestionid/:lessonquizquestionorder')
  @ApiResponse({
    status: 200,
    description: 'Lesson quiz question order updated successfully',
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while updating lesson quiz question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updateorderlessonquizquestion), new BusinessValidationInterceptor([DeleteLessonQuizQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONQUIZ_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizquestionid`, type: () => String, required: true })
  @ApiParam({ name: `lessonquizquestionorder`, type: () => Number, required: true })
  async orderquizquestion(@Param('lessonquizquestionid') lessonquizquestionid: string,
    @Param('lessonquizquestionorder') lessonquizquestionorder: number,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LessonQuizQuestionBusiness(org).updateorderLessonQuizQuestion(
      lessonquizquestionid,
      lessonquizquestionorder);
    return {
      error: false,
      data: true
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Delete(':lessonquizquestionid')
  @ApiResponse({
    status: 200,
    description: 'Lesson quiz question deleted successfully',
    schema: { $ref: getSchemaPath(LessonQuizQuestionBase) },
  })
  @ApiResponse({
    status: 400,
    description: 'Error while deleting lesson quiz question',
  })
  @ApiResponse({
    status: 500,
    description: 'Server error',
  })
  @UseInterceptors(new SchemaValidationInterceptor(updatestatuslessonquizquestion), new BusinessValidationInterceptor([DeleteLessonQuizQuestion]))
  @RequirePermissions(Permission.EDIT_LESSONQUIZ_QUESTION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `lessonquizquestionid`, type: () => String, required: true })
  async deletequizquestion(@Param('lessonquizquestionid') lessonquizquestionid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LessonQuizQuestionBusiness(org).deleteLessonQuizQuestion(lessonquizquestionid);
    return {
      error: false,
      data: true
    };
  }
}
