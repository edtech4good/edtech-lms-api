import { Controller, Get, HttpCode, HttpStatus, Param, UseGuards, UseInterceptors } from "@nestjs/common";
import { ApiBearerAuth, ApiParam, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ModuleQuizContent, readModuleQuizContent } from "src/business/module-quiz-content";
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { Org, OrgContext } from "src/decorators/org.decorator";
import { RequirePermissions } from "src/decorators/requirePermissions.decorator";
import { AccessGuard } from "src/guards/access.guard";
import { CheckPermissionsGuard } from "src/guards/checkPermission.guard";
import { SchemaValidationInterceptor } from "src/interceptors";
import { TokenType } from "src/models/enums";
import { Permission } from "src/models/enums/permissions.enum";
import { showlevel } from "./level.request.validator";

@ApiTags("Level Quiz Questions")
@Controller("level/quiz/content")
@ApiBearerAuth()
export class LevelQuizContentController {
  @OrgPolicy("owned", { enforcedBy: "src/modules/level/module-quiz-page.spec.ts" })
  @Get(":levelid")
  @ApiResponse({
    status: 200,
    description: "The module, its quiz questions in order, and the lessons a question can be tied to",
  })
  @ApiResponse({
    status: 404,
    description: "The level is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(showlevel))
  @RequirePermissions(Permission.VIEW_QUIZ)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async content(@Param("levelid") levelid: string, @Org() org: OrgContext): Promise<{ error: boolean; data: ModuleQuizContent }> {
    return {
      error: false,
      data: await readModuleQuizContent(org, levelid),
    };
  }
}
