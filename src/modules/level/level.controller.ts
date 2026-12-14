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
  Request,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { AnyFilesInterceptor } from "@nestjs/platform-express";
import "multer";
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiExtraModels,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from "@nestjs/swagger";
import { RequirePermissions } from "src/decorators/requirePermissions.decorator";
import { User } from "src/decorators/user.decorator";
import { AccessGuard } from "src/guards/access.guard";
import { DeclaredSizeGuard } from "src/guards/declaredSize.guard";
import { UploadLimits } from "src/constants/upload-limits";
import { AWSService, MODULE_IMAGE_STORE_LIMITS } from "src/services/aws.service";
import { checkLevelImage, LEVEL_IMAGE_CONTENT_TYPE, levelImageKey, viaStore } from "src/business/level-image";
import { PlatformGuard } from "src/guards/platform.guard";
import { CheckPermissionsGuard } from "src/guards/checkPermission.guard";
import { SchemaValidationInterceptor } from "src/interceptors";
import { IRequest } from "src/models";
import { levelsAttributes } from "src/models/data-models/levels";
import { TokenType } from "src/models/enums";
import { Permission } from "src/models/enums/permissions.enum";
import { IPaging } from "src/models/IPaging";
import { ResponseBoolean } from "src/models/ResponseBoolean";
import { LmsUserToken } from "src/models/token.model";
import { LevelBusiness } from "../../business";
import { BusinessValidationInterceptor } from "../../interceptors/businessvalidation.interceptor";
import {
  CreateLevel,
  DeleteLevel,
  EditLevel,
} from "./level.business.validator";
import {
  createlevel,
  deletelevel,
  showalllevel,
  showlevel,
  updatelevel, reorderlevel, patchlevel
} from "./level.request.validator";
import { LevelBase, LevelCreateResponse } from "./models/LevelBase";
import {
  LevelGetAllResponse,
  LevelGetResponse,
} from "./models/LevelGetAllResponse";
import { LevelRequest } from "./models/LevelRequest";
import { LevelPatch } from "./models/LevelPatch";
import { PatchMergeInterceptor } from "../../interceptors/patch-merge.interceptor";
import { RejectPrototypeKeysInterceptor } from "src/interceptors/rejectprototypekeys.interceptor";
import { LevelResponse } from "./models/LevelResponse";
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import { assertSameOwner, ownerOfGrade, ownerOfLevel } from "src/business/content-owner";
import { assertInScope, findOwnedGrade, findOwnedLevel } from "src/business/content-scope";
import { Org, OrgContext, OrgOrSchoolUser } from "src/decorators/org.decorator";

@ApiExtraModels(LevelBase)
@ApiExtraModels(LevelCreateResponse)
@ApiExtraModels(LevelResponse)
@ApiExtraModels(LevelGetAllResponse)
@ApiTags("Level")
@Controller("level")
@ApiBearerAuth()
export class LevelController {

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get('all')
  @ApiResponse({
    status: 200,
    description: "Fetched levels successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Error fetching levels",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseGuards(AccessGuard(TokenType.ACCESS))
  @ApiQuery({ name: "gradeid", required: false, type: 'string' })
  @ApiQuery({ name: "level", required: false, type: 'string' })
  @HttpCode(HttpStatus.OK)
  async getAllLevels(
    @Query("gradeid") gradeid: string = '',
    @Query("level") levelname: string = '',
    @OrgOrSchoolUser() org: OrgContext | undefined
  ): Promise<any> {
    // A staff token reads the levels of its organisation; a school-user token has no organisation context and keeps
    // reading every level.
    const data = await new LevelBusiness(org).getLevelsWithFilter(gradeid, levelname);
    return {
        data: data,
        error: false,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post("create")
  @ApiResponse({
    status: 200,
    description: "Level created successfully",
    schema: { $ref: getSchemaPath(LevelCreateResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while creating level",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(createlevel),
    new BusinessValidationInterceptor([CreateLevel])
  )
  @RequirePermissions(Permission.CREATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async create(
    @Body() body: LevelRequest,
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<LevelCreateResponse> {
    // the grade it goes under is the caller's, or not found (as one that is not there): nothing is written
    await findOwnedGrade(org, body.gradeid);
    const temp: levelsAttributes = {
      levelname: body.levelname,
      leveldescription: body.leveldescription,
      levelid: "",
      isdeleted: false,
      levelstatus: false,
      gradeid: body.gradeid,
      levelorder: body.levelorder,
      // absent: the business class uses its defaults (100 and 0)
      quiz_points: body.quiz_points,
      passing_points: body.passing_points,
    };

    const data = await new LevelBusiness().createLevel(temp, payload?.user);
    return {
      error: false,
      data: data,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Delete(":levelid")
  @ApiResponse({
    status: 200,
    description: "Level deleted successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deleting level",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(deletelevel),
    new BusinessValidationInterceptor([DeleteLevel])
  )
  @RequirePermissions(Permission.DELETE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async delete(
    @Param("levelid") levelid: string,
    @User() user: LmsUserToken,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LevelBusiness(org).deleteLevel(levelid, user);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("deactivate/:levelid")
  @ApiResponse({
    status: 200,
    description: "Level deactivate successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while deactivate level",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(deletelevel),
    new BusinessValidationInterceptor([DeleteLevel])
  )
  @RequirePermissions(Permission.UPDATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async deactivate(
    @Param("levelid") levelid: string,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    await new LevelBusiness(org).deavtivateLevel(levelid);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("activate/:levelid")
  @ApiResponse({
    status: 200,
    description: "Level activated successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while activated level",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(deletelevel),
    new BusinessValidationInterceptor([DeleteLevel])
  )
  @RequirePermissions(Permission.UPDATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async activate(@Param("levelid") levelid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    await new LevelBusiness(org).activateLevel(levelid);
    return {
      error: false,
      data: true,
    };
  }

  // A module's picture: the learner app loads `level-<levelid>.jpg` from the media address. Nothing here is published,
  // and the module row (and its edit stamp) is not touched: the picture is read from the store when a learner opens it.
  @OrgPolicy("owned", { enforcedBy: "src/modules/level/level-image.spec.ts" })
  @Post(":levelid/image")
  @ApiResponse({ status: 200, description: "The module's image was stored", schema: { $ref: getSchemaPath(ResponseBoolean) } })
  @ApiResponse({ status: 400, description: "No file, more than one file, or not a JPEG" })
  @ApiResponse({ status: 404, description: "No such module in the caller's organisation" })
  @ApiResponse({ status: 413, description: "Image too large" })
  @ApiResponse({ status: 502, description: "The image store refused the change (nothing was changed), or didn't answer (the image may or may not have changed)" })
  @RequirePermissions(Permission.UPDATE_LEVEL)
  // the declared size is checked after who may upload and before multer reads the body, as the document upload does
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard, DeclaredSizeGuard(UploadLimits.LEVEL_IMAGE.fileSize))
  // multer refuses a file that reaches its limit, so its limit is one over the largest size accepted
  @UseInterceptors(AnyFilesInterceptor({ limits: { ...UploadLimits.LEVEL_IMAGE, fileSize: UploadLimits.LEVEL_IMAGE.fileSize + 1 } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", properties: { file: { type: "string", format: "binary" } } } })
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async uploadImage(
    @Param("levelid") levelid: string,
    @UploadedFiles() files: Array<Express.Multer.File>,
    @Org() org: OrgContext
  ): Promise<ResponseBoolean> {
    // the module is the caller's, or not found: refused before the file is read or stored
    const level = await findOwnedLevel(org, levelid);
    const buffer = checkLevelImage(files);
    await viaStore(() => AWSService.uploadS3(levelImageKey(level.levelid), buffer, LEVEL_IMAGE_CONTENT_TYPE, MODULE_IMAGE_STORE_LIMITS) as Promise<unknown>, true);
    return { error: false, data: true };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/level/level-image.spec.ts" })
  @Delete(":levelid/image")
  @ApiResponse({ status: 200, description: "The module's image was removed (or there was none)", schema: { $ref: getSchemaPath(ResponseBoolean) } })
  @ApiResponse({ status: 502, description: "The image store refused the change (nothing was changed), or didn't answer (the image may or may not have changed)" })
  @ApiResponse({ status: 404, description: "No such module in the caller's organisation" })
  @RequirePermissions(Permission.UPDATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async deleteImage(@Param("levelid") levelid: string, @Org() org: OrgContext): Promise<ResponseBoolean> {
    const level = await findOwnedLevel(org, levelid);
    await viaStore(() => AWSService.deleteS3Object(levelImageKey(level.levelid), MODULE_IMAGE_STORE_LIMITS) as Promise<unknown>, true);
    return { error: false, data: true };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/level/level-image.spec.ts" })
  @Get(":levelid/image")
  @ApiResponse({ status: 200, description: "Whether the module has an image, and when it was last changed" })
  @ApiResponse({ status: 502, description: "The image store didn't answer" })
  @ApiResponse({ status: 404, description: "No such module in the caller's organisation" })
  @RequirePermissions(Permission.VIEW_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async getImage(
    @Param("levelid") levelid: string,
    @Org() org: OrgContext
  ): Promise<{ error: false; data: { exists: boolean; lastupdated: string | null } }> {
    const level = await findOwnedLevel(org, levelid);
    const modified = await viaStore(() => AWSService.getS3ObjectModified(levelImageKey(level.levelid), MODULE_IMAGE_STORE_LIMITS), false);
    return { error: false, data: { exists: modified !== null, lastupdated: modified ? modified.toISOString() : null } };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Get(":levelid")
  @ApiResponse({
    status: 200,
    description: "Level fetch successfully",
    schema: { $ref: getSchemaPath(LevelGetResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching level",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(showlevel),
    new BusinessValidationInterceptor([DeleteLevel])
  )
  @RequirePermissions(Permission.VIEW_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async get(@Param("levelid") levelid: string, @Org() org: OrgContext): Promise<LevelGetResponse> {
    const data = await new LevelBusiness(org).getLevelbyid(levelid);
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put("reorder/:gradeid")
  @ApiResponse({
    status: 200,
    description: "Levels reordered: the order is 1..n in the order given",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({
    status: 400,
    description: "The list is not exactly the grade's levels, once each",
  })
  @ApiResponse({
    status: 404,
    description: "The grade or a level is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(reorderlevel))
  @RequirePermissions(Permission.UPDATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `gradeid`, type: "string", required: true })
  async reorderlevels(
    @Param("gradeid") gradeid: string,
    @Body() body: { levelids: string[] },
    @Org() org: OrgContext,
  ): Promise<ResponseBoolean> {
    // the grade in the path and every id in the list are the caller's, or the 404 an absent one gets; nothing is written otherwise
    await new LevelBusiness(org).reorderLevels(gradeid, body.levelids);
    return {
      error: false,
      data: true,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Put(":levelid")
  @ApiResponse({
    status: 200,
    description: "Level update successfully",
    schema: { $ref: getSchemaPath(LevelCreateResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching level",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new SchemaValidationInterceptor(updatelevel),
    new BusinessValidationInterceptor([DeleteLevel, EditLevel])
  )
  @RequirePermissions(Permission.UPDATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async update(
    @Param("levelid") levelid: string,
    @Body() body: LevelRequest,
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<LevelCreateResponse> {
    // the points the body sends are stored; an absent field keeps the stored value
    return this.saveLevel(levelid, body, payload, org);
  }

  /**
   * A partial edit: the fields the request names are laid over the stored row (PatchMergeInterceptor) and the rules and the
   * update that follow are the `PUT`'s. The grade and the order are the stored ones: a move is a `PUT`, the order a reorder.
   * The quiz points and the pass mark are the ones the merged body holds (the stored ones when the request
   * does not name them), so an edit of the name leaves them as they are.
   */
  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Patch(":levelid")
  @ApiBody({ type: LevelPatch })
  @ApiResponse({
    status: 200,
    description: "Level update successfully",
    schema: { $ref: getSchemaPath(LevelCreateResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "The body is empty, names a field that cannot be patched, or breaks a rule of the field",
  })
  @ApiResponse({
    status: 404,
    description: "The level is not found",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(
    new RejectPrototypeKeysInterceptor(),
    new SchemaValidationInterceptor(patchlevel),
    new PatchMergeInterceptor("level", "levelid", ["levelname", "leveldescription", "levelorder", "gradeid", "quiz_points", "passing_points"]),
    new BusinessValidationInterceptor([DeleteLevel, EditLevel])
  )
  @RequirePermissions(Permission.UPDATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: `levelid`, type: "string", required: true })
  async patch(
    @Param("levelid") levelid: string,
    @Body() body: LevelPatch,
    @Request() payload: IRequest,
    @Org() org: OrgContext
  ): Promise<LevelCreateResponse> {
    const merged = body as LevelRequest;
    return this.saveLevel(levelid, merged, payload, org);
  }

  private async saveLevel(
    levelid: string,
    body: LevelRequest,
    payload: IRequest,
    org: OrgContext
  ): Promise<LevelCreateResponse> {
    // The level in the path and the grade in the body are both the caller's, or not found (before anything is
    // compared). Moving a level moves everything beneath it: it may only go to a grade with the same owner.
    await assertInScope(org, "level", levelid);
    await findOwnedGrade(org, body.gradeid);
    assertSameOwner(await ownerOfLevel(levelid), await ownerOfGrade(body.gradeid));
    const data = await new LevelBusiness(org).updateLevel(<levelsAttributes>{
      levelid,
      levelname: body.levelname,
      leveldescription: body.leveldescription,
      gradeid: body.gradeid,
      levelorder: body.levelorder,
      // absent: the stored value stands
      quiz_points: body.quiz_points,
      passing_points: body.passing_points,
    }, payload?.user);
    return {
      error: false,
      data: data ? data : undefined,
    };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/content-scope.leak.spec.ts" })
  @Post("")
  @ApiResponse({
    status: 200,
    description: "Levels fetch successfully",
    schema: { $ref: getSchemaPath(LevelGetAllResponse) },
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching level",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @UseInterceptors(new SchemaValidationInterceptor(showalllevel))
  @ApiBody({ required: false, type: IPaging })
  @RequirePermissions(Permission.VIEW_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async getall(@Body() body: IPaging, @Org() org: OrgContext): Promise<LevelGetAllResponse> {
    const tempresult = await new LevelBusiness(org).getLevelall({
      pageindex: body?.pageindex || 0,
      pagesize: body?.pagesize || 0,
      filter: body?.filter || [],
    });
    return <LevelGetAllResponse>{
      error: false,
      data: {
        data: tempresult.rows,
        total: tempresult.count,
        pageindex: body?.pageindex || 0,
        pagesize: body?.pagesize || 0,
      },
    };
  }

  @OrgPolicy("platform", { note: "Bulk recompute across all organisations; platform only." })
  @Post("update_quiz_points")
  @ApiResponse({
    status: 200,
    description: "Level Quiz update successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Error while fetching level quiz",
  })
  @ApiResponse({
    status: 500,
    description: "Server error",
  })
  @RequirePermissions(Permission.UPDATE_LEVEL)
  @UseGuards(AccessGuard(TokenType.ACCESS), PlatformGuard, CheckPermissionsGuard)
  async autoupdatelessonprogresspoints(
    @Request() payload: IRequest
  ): Promise<any> {
    await new LevelBusiness().updateLevelQuizPoints(payload?.user);
    return {
      error: false,
      data: 'updated levels',
    };
  }
}
