import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { pushSetAfterWrite, WithSetPush } from "src/business/publish-push";
import { OrganisationBusiness } from "src/business/organisation.business";
import { RequirePermissions } from "src/decorators/requirePermissions.decorator";
import { Org, OrgContext } from "src/decorators/org.decorator";
import { User } from "src/decorators/user.decorator";
import { AccessGuard } from "src/guards/access.guard";
import { CheckPermissionsGuard } from "src/guards/checkPermission.guard";
import { PlatformGuard } from "src/guards/platform.guard";
import {
  BusinessValidationInterceptor,
  SchemaValidationInterceptor,
} from "src/interceptors";
import { RejectPrototypeKeysInterceptor } from "src/interceptors/rejectprototypekeys.interceptor";
import { TokenType } from "src/models/enums";
import { Permission } from "src/models/enums/permissions.enum";
import { ResponseBoolean } from "src/models/ResponseBoolean";
import { LmsUserToken } from "src/models/token.model";
import {
  CreateOrganisation,
  UpdateOrganisation,
} from "./organisation.business.validator";
import {
  createorganisation,
  deleteorganisation,
  showallorganisation,
  showorganisation,
  updateorganisation,
} from "./organisation.request.validator";
import { OrganisationBase } from "./models/OrganisationBase";
import {
  OrganisationCreateRequest,
  OrganisationUpdateRequest,
} from "./models/OrganisationRequest";
import {
  OrganisationCreateResponse,
  OrganisationGetAllResponse,
} from "./models/OrganisationResponse";
import { OrgPolicy } from "src/decorators/orgPolicy.decorator";
import type { LabelChanges } from "src/business/tier-labels";
import { updateorganisationlabels } from "./organisation.labels.validator";

/**
 * Organisations (docs/admin-organisations-schema.md): platform-only for now.
 *
 * Every route has the same three guards, in this order:
 *  1. AccessGuard(TokenType.ACCESS) - a valid, current staff access token (no
 *     role list, so the application API key is not accepted: 401);
 *  2. PlatformGuard - the one place that says who the platform is (403 for
 *     anyone else: an organisation's staff, even one holding Super Admin, and
 *     a staff user with no organisation and no Super Admin);
 *  3. CheckPermissionsGuard with the route's permission.
 */
@ApiExtraModels(OrganisationBase)
@ApiExtraModels(OrganisationCreateResponse)
@ApiTags("Organisation")
@Controller("organisation")
@ApiBearerAuth()
export class OrganisationController {
  @OrgPolicy("platform")
  @Get("")
  @ApiResponse({
    status: 200,
    description: "Organisations fetched successfully",
    schema: { $ref: getSchemaPath(OrganisationGetAllResponse) },
  })
  @ApiResponse({ status: 400, description: "Invalid paging or filter" })
  @ApiResponse({ status: 401, description: "Not signed in" })
  @ApiResponse({ status: 403, description: "Not the platform, or no view_organisation" })
  @ApiResponse({ status: 500, description: "Server error" })
  @ApiQuery({ name: "pageindex", required: false, type: "number", description: "1-based; 0 and 1 are the first page" })
  @ApiQuery({ name: "pagesize", required: false, type: "number", description: "Default 20, at most 200" })
  @ApiQuery({ name: "organisationname", required: false, type: "string", description: "Name contains this text" })
  @UseInterceptors(new SchemaValidationInterceptor(showallorganisation))
  @RequirePermissions(Permission.VIEW_ORGANISATION)
  @UseGuards(AccessGuard(TokenType.ACCESS), PlatformGuard, CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async getall(
    @Query("pageindex") pageindex?: string,
    @Query("pagesize") pagesize?: string,
    @Query("organisationname") organisationname?: string,
  ): Promise<OrganisationGetAllResponse> {
    const result = await new OrganisationBusiness().getorganisationall({
      pageindex: Number(pageindex) || 0,
      pagesize: Number(pagesize) || 0,
      organisationname: organisationname ?? "",
    });
    return <OrganisationGetAllResponse>{
      error: false,
      data: {
        data: result.rows,
        total: result.count,
        pageindex: result.pageindex,
        pagesize: result.pagesize,
      },
    };
  }

  // Declared before `:organisationid` so that "mine" is not read as an id.
  @OrgPolicy("self", { note: "Reads only the organisation named by the caller's own token." })
  @Get("mine")
  @ApiResponse({
    status: 200,
    description:
      "The caller's own organisation: the one the token acts in (a platform user acting as one gets that one). `data` is null for a platform user who is not acting as an organisation.",
  })
  @ApiResponse({ status: 401, description: "Not signed in" })
  @HttpCode(HttpStatus.OK)
  // Any valid staff access token; no permission is asked for, so a staff account that holds
  // none can still see which organisation it works in. A suspended or deleted organisation
  // never gets here: the per-request token check (JwtAccessStrategy) already refuses a token
  // that acts in one. The organisation comes from the token, never from the request.
  @UseGuards(AccessGuard(TokenType.ACCESS))
  async mine(@Org() org: OrgContext) {
    return {
      error: false,
      data: org.organisationid ? await new OrganisationBusiness().getmine(org.organisationid) : null,
    };
  }

  @OrgPolicy("platform")
  @Get(":organisationid")
  @ApiResponse({
    status: 200,
    description: "Organisation fetched successfully",
    schema: { $ref: getSchemaPath(OrganisationCreateResponse) },
  })
  @ApiResponse({ status: 401, description: "Not signed in" })
  @ApiResponse({ status: 403, description: "Not the platform, or no view_organisation" })
  @ApiResponse({ status: 404, description: "No such organisation" })
  @ApiParam({ name: "organisationid", type: "string", required: true })
  @UseInterceptors(new SchemaValidationInterceptor(showorganisation))
  @RequirePermissions(Permission.VIEW_ORGANISATION)
  @UseGuards(AccessGuard(TokenType.ACCESS), PlatformGuard, CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async get(
    @Param("organisationid") organisationid: string,
  ): Promise<OrganisationCreateResponse> {
    const data = await new OrganisationBusiness().getorganisationbyid(organisationid);
    return { error: false, data };
  }

  @OrgPolicy("platform")
  @Post("")
  @ApiResponse({
    status: 200,
    description: "Organisation created successfully",
    schema: { $ref: getSchemaPath(OrganisationCreateResponse) },
  })
  @ApiResponse({ status: 400, description: "Invalid input" })
  @ApiResponse({ status: 401, description: "Not signed in" })
  @ApiResponse({ status: 403, description: "Not the platform, or no create_organisation" })
  @ApiResponse({ status: 409, description: "That name or code is already in use" })
  @ApiResponse({ status: 500, description: "Server error" })
  @ApiBody({ type: OrganisationCreateRequest })
  @UseInterceptors(
    new RejectPrototypeKeysInterceptor(),
    new SchemaValidationInterceptor(createorganisation),
    new BusinessValidationInterceptor([CreateOrganisation]),
  )
  @RequirePermissions(Permission.CREATE_ORGANISATION)
  @UseGuards(AccessGuard(TokenType.ACCESS), PlatformGuard, CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async create(
    @Body() body: OrganisationCreateRequest,
    @User() user: LmsUserToken,
  ): Promise<OrganisationCreateResponse> {
    const data = await new OrganisationBusiness().createorganisation(
      {
        organisationname: body.organisationname.trim(),
        organisationcode: body.organisationcode,
        organisationshortname: body.organisationshortname,
        organisationpreset: body.organisationpreset,
        uitheme: body.uitheme,
        brandingconfig: body.brandingconfig,
      },
      body.countryids,
      user,
    );
    return { error: false, data };
  }

  @OrgPolicy("owned", { enforcedBy: "src/modules/organisation/organisation-labels.scope.spec.ts" })
  @Put("labels/:organisationid")
  @ApiResponse({
    status: 200,
    description: "Organisation tier labels updated: the organisation with its resolved labels (`labelsresolved`, `hideSingleItemTiers`). Nothing is pushed to the learning server.",
    schema: { $ref: getSchemaPath(OrganisationCreateResponse) },
  })
  @ApiResponse({ status: 400, description: "The labels are not valid" })
  @ApiResponse({ status: 401, description: "Not signed in" })
  @ApiResponse({ status: 403, description: "No update_organisation" })
  @ApiResponse({ status: 404, description: "No such organisation, or another organisation's" })
  @ApiParam({ name: "organisationid", type: "string", required: true })
  @UseInterceptors(new RejectPrototypeKeysInterceptor(), new SchemaValidationInterceptor(updateorganisationlabels))
  @RequirePermissions(Permission.UPDATE_ORGANISATION)
  @UseGuards(AccessGuard(TokenType.ACCESS), CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async updatelabels(
    @Param("organisationid") organisationid: string,
    @Body() body: LabelChanges,
    @User() user: LmsUserToken,
    @Org() org: OrgContext,
  ): Promise<OrganisationCreateResponse> {
    // the keys are named one by one: what is passed on is never the request object itself
    const data = await new OrganisationBusiness().updateLabels(
      organisationid,
      { labelPreset: body.labelPreset, labels: body.labels, hideSingleItemTiers: body.hideSingleItemTiers },
      user,
      org,
    );
    return { error: false, data };
  }

  @OrgPolicy("platform")
  @Put(":organisationid")
  @ApiResponse({
    status: 200,
    description: "Organisation updated successfully",
    schema: { $ref: getSchemaPath(OrganisationCreateResponse) },
  })
  @ApiResponse({ status: 400, description: "Invalid input, or an attempt to change the code or preset" })
  @ApiResponse({ status: 401, description: "Not signed in" })
  @ApiResponse({ status: 403, description: "Not the platform, or no update_organisation" })
  @ApiResponse({ status: 404, description: "No such organisation" })
  @ApiResponse({ status: 409, description: "That name is already in use, or a school of this organisation is in a country being removed" })
  @ApiResponse({ status: 500, description: "Server error" })
  @ApiParam({ name: "organisationid", type: "string", required: true })
  @ApiBody({ type: OrganisationUpdateRequest })
  @UseInterceptors(
    new RejectPrototypeKeysInterceptor(),
    new SchemaValidationInterceptor(updateorganisation),
    new BusinessValidationInterceptor([UpdateOrganisation]),
  )
  @RequirePermissions(Permission.UPDATE_ORGANISATION)
  @UseGuards(AccessGuard(TokenType.ACCESS), PlatformGuard, CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async update(
    @Param("organisationid") organisationid: string,
    @Body() body: OrganisationUpdateRequest,
    @User() user: LmsUserToken,
  ): Promise<OrganisationCreateResponse & Partial<WithSetPush>> {
    const data = await new OrganisationBusiness().updateorganisation(
      organisationid,
      {
        organisationname: body.organisationname.trim(),
        organisationshortname: body.organisationshortname,
        uitheme: body.uitheme,
        brandingconfig: body.brandingconfig,
        organisationstatus: body.organisationstatus,
        contentlanguage: body.contentlanguage,
        requireLessonQuizPass: body.requireLessonQuizPass,
      },
      body.countryids,
      user,
    );
    // the quiz-pass switch rides the organisation's set: it reaches the learning server when it is saved
    return body.requireLessonQuizPass === undefined
      ? { error: false, data }
      : { error: false, data, push: await pushSetAfterWrite([organisationid]) };
  }

  @OrgPolicy("platform")
  @Delete(":organisationid")
  @ApiResponse({
    status: 200,
    description: "Organisation deleted successfully",
    schema: { $ref: getSchemaPath(ResponseBoolean) },
  })
  @ApiResponse({ status: 401, description: "Not signed in" })
  @ApiResponse({ status: 403, description: "Not the platform, or no delete_organisation" })
  @ApiResponse({ status: 404, description: "No such organisation" })
  @ApiResponse({ status: 409, description: "The organisation still has schools that are not deleted, or staff users" })
  @ApiResponse({ status: 500, description: "Server error" })
  @ApiParam({ name: "organisationid", type: "string", required: true })
  @UseInterceptors(new SchemaValidationInterceptor(deleteorganisation))
  @RequirePermissions(Permission.DELETE_ORGANISATION)
  @UseGuards(AccessGuard(TokenType.ACCESS), PlatformGuard, CheckPermissionsGuard)
  @HttpCode(HttpStatus.OK)
  async delete(
    @Param("organisationid") organisationid: string,
    @User() user: LmsUserToken,
  ): Promise<ResponseBoolean> {
    await new OrganisationBusiness().deleteorganisation(organisationid, user);
    return { error: false, data: true };
  }
}
