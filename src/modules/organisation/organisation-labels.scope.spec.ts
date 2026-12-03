import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { ThrottlerModule } from "@nestjs/throttler";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { Config, Logger } from "src/config";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { ContentFake } from "src/test-support/content-fake";
import { OrganisationController } from "./organisation.controller";

/**
 * The tier labels of an organisation (`PUT /organisation/labels/:organisationid`) and what reads and writes
 * `organisations.brandingconfig` beside them. Driven over HTTP through the real strategy, guards, validators and business
 * class; replaced are the models (in memory), the token lookup and the transaction.
 */
const tokenExists = jest.fn();
jest.mock("src/business/token.business", () => ({
  ...jest.requireActual("src/business/token.business"),
  TokenBusiness: jest.fn().mockImplementation(() => ({
    tokenExists,
    validateStaffAccessToken: (...args: unknown[]) => tokenExists(...args),
  })),
}));

const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Y = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MISSING = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const C1 = "00000000-0000-4000-8000-000000000101";
const KM = "សាលាបឋមសិក្សា ក";
const LOGO = { logourl: "https://example.org/logo.png", displayname: "សមាគម ក", tilecolour: "#112233" };

const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };
const bearer = (claims: Record<string, unknown>) =>
  `Bearer ${sign({ jti: "test-jti", ...claims }, Config.fortyk.api.applicationsecret, { expiresIn: "5m" })}`;
const callers = {
  "X's staff with update_organisation": bearer({ lmsuserid: "u1", lmsuserroles: [Role.admin], permissions: ["update_organisation"], organisationid: X, isplatform: false }),
  "X's staff without update_organisation": bearer({ lmsuserid: "u2", lmsuserroles: [Role.organisationadmin], permissions: ["view_school"], organisationid: X, isplatform: false }),
  "Y's staff with update_organisation": bearer({ lmsuserid: "u3", lmsuserroles: [Role.admin], permissions: ["update_organisation"], organisationid: Y, isplatform: false }),
  "a platform user acting as X": bearer({ lmsuserid: "p", lmsuserroles: [Role.superadmin], permissions: ["superadmin"], organisationid: X, isplatform: true }),
  "a platform user not acting": bearer({ lmsuserid: "p", lmsuserroles: [Role.superadmin], permissions: ["superadmin"], organisationid: null, isplatform: true }),
} as const;
type Who = keyof typeof callers;
const OWN_X: Who[] = ["X's staff with update_organisation", "a platform user acting as X"];

const COMPANY = {
  curriculum: { en: { one: "Programme", other: "Programmes" } },
  grade: { en: { one: "Track", other: "Tracks" } },
  level: { en: { one: "Module", other: "Modules" } },
  lesson: { en: { one: "Lesson", other: "Lessons" } },
};
const PLATFORM_DEFAULT = {
  curriculum: { en: { one: "Curriculum", other: "Curricula" } },
  grade: { en: { one: "Grade", other: "Grades" } },
  level: { en: { one: "Level", other: "Levels" } },
  lesson: { en: { one: "Lesson", other: "Lessons" } },
};

type Row = Record<string, unknown>;
const withoutReference = (body: Row) => {
  const { reference, logid, stack, ...rest } = body;
  return rest;
};

describe("organisation tier labels", () => {
  let app: INestApplication;
  beforeAll(async () => {
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot({ ttl: 60, limit: 1000 })],
      controllers: [OrganisationController],
      providers: [JwtAccessStrategy],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.listen(0);
  });
  afterAll(async () => app.close());

  const orgRow = (id: string) => db.tables.organisations.find((o) => o.organisationid === id)!;
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    tokenExists.mockResolvedValue(true);
    db.install();
    const base = { organisationstatus: true, uitheme: "corporate", isdeleted: false, organisationpreset: "company" };
    db.add("organisations", { organisationid: X, organisationname: "សមាគម ក", organisationcode: "xorg", organisationshortname: "សក", ...base, brandingconfig: { ...LOGO } });
    db.add("organisations", { organisationid: Y, organisationname: "Other group", organisationcode: "yorg", organisationshortname: "OG", ...base, brandingconfig: null });
    db.add("countries", { countryid: C1, countryname: "កម្ពុជា", expectedusage: 1, isdeleted: false });
    db.add("organisationcountry", { organisationcountryid: "00000000-0000-4000-8000-000000000701", organisationid: X, countryid: C1 });
    jest.spyOn(dbinstance.getdbinstance(), "transaction").mockResolvedValue(transaction as never);
  });

  const send = (who: Who, method: "get" | "put", path: string, body?: object) => {
    const r = request(app.getHttpServer())[method](path).set("Authorization", callers[who]).set("Connection", "close");
    return body ? r.send(body) : r;
  };
  const said = (res: request.Response) => ({ status: res.status, body: withoutReference(res.body) });
  const refuses = async (who: Who, path: string, body: object) => {
    const before = db.snapshot();
    const res = await send(who, "put", path, body);
    expect(db.snapshot()).toEqual(before);
    return res;
  };
  const url = (id: string) => `/organisation/labels/${id}`;

  describe("PUT /organisation/labels/:organisationid", () => {
    it.each(OWN_X)("%s: sets the preset, and the organisation reads back resolved labels with its logo, name and colour kept", async (who) => {
      const res = await send(who, "put", url(X), { labelPreset: "company" }).expect(200);
      expect(res.body.data.labelsresolved).toEqual(COMPANY);
      expect(res.body.data.hideSingleItemTiers).toBe(false);
      expect(orgRow(X).brandingconfig).toEqual({ ...LOGO, labelPreset: "company" });
    });

    it.each(OWN_X)("%s: an own label wins for its tier, the Khmer text is kept exactly, and the hide switch is stored", async (who) => {
      const res = await send(who, "put", url(X), { labelPreset: "company", labels: { curriculum: { en: { one: "Curriculum", other: "Curricula" }, km: KM } }, hideSingleItemTiers: true }).expect(200);
      expect(res.body.data.labelsresolved).toEqual({ ...COMPANY, curriculum: { en: { one: "Curriculum", other: "Curricula" }, km: KM } });
      expect(res.body.data.hideSingleItemTiers).toBe(true);
      expect(orgRow(X).brandingconfig).toEqual({
        ...LOGO,
        labelPreset: "company",
        labels: { curriculum: { en: { one: "Curriculum", other: "Curricula" }, km: KM } },
        hideSingleItemTiers: true,
      });
      // null clears; the logo, name and colour stay
      await send(who, "put", url(X), { labelPreset: null, labels: null, hideSingleItemTiers: false }).expect(200);
      expect(orgRow(X).brandingconfig).toEqual(LOGO);
    });

    it("clearing every label key of an organisation with no branding leaves the column NULL", async () => {
      await send("a platform user not acting", "put", url(Y), { labelPreset: "company" }).expect(200);
      expect(orgRow(Y).brandingconfig).toEqual({ labelPreset: "company" });
      await send("a platform user not acting", "put", url(Y), { labelPreset: null }).expect(200);
      expect(orgRow(Y).brandingconfig).toBeNull();
    });

    it("another organisation's staff get the 404 an id that is not there gets, and nothing is written", async () => {
      const res = await refuses("Y's staff with update_organisation", url(X), { labelPreset: "company" });
      const none = await refuses("Y's staff with update_organisation", url(MISSING), { labelPreset: "company" });
      expect(res.status).toBe(404);
      expect(said(res)).toEqual(said(none));
      const acting = await refuses("a platform user acting as X", url(Y), { labelPreset: "company" });
      expect(acting.status).toBe(404);
    });

    it("staff without update_organisation are refused (403) and nothing is written", async () => {
      const res = await refuses("X's staff without update_organisation", url(X), { labelPreset: "company" });
      expect(res.status).toBe(403);
    });

    it("a platform user not acting may name any live organisation, and a missing one is a 404", async () => {
      for (const id of [X, Y]) {
        await send("a platform user not acting", "put", url(id), { labelPreset: "company" }).expect(200);
        expect((orgRow(id).brandingconfig as Row).labelPreset).toBe("company");
      }
      const none = await refuses("a platform user not acting", url(MISSING), { labelPreset: "company" });
      expect(none.status).toBe(404);
    });

    it.each(OWN_X)("%s: a bad body is a 400 naming the field, nothing written", async (who) => {
      const cases: Array<[object, string, string]> = [
        [{ labelPreset: "club" }, "labelPreset", "LabelPreset must be one of the allowed values."],
        [{ labels: { level: { en: { one: "Stage" } } } }, "labels.level.en.other", "Enter a value for labels.level.en.other."],
        [{ labels: { level: { en: { one: "x".repeat(61), other: "Stages" } } } }, "labels.level.en.one", "Labels.level.en.one must be no more than 60 characters."],
        [{ labels: { cohort: { en: { one: "Cohort", other: "Cohorts" } } } }, "body", "This request contains a field that isn't allowed."],
        [{ hideSingleItemTiers: "yes" }, "hideSingleItemTiers", "HideSingleItemTiers must be true or false."],
        [{}, "body", "Body needs at least one of labelPreset, labels or hideSingleItemTiers."],
      ];
      for (const [bad, field, message] of cases) {
        const res = await refuses(who, url(X), bad);
        expect(res.status).toBe(400);
        expect(res.body.fields).toEqual([{ field, message }]);
      }
    });

    it("is not an organisation id: a path that is not a uuid is a 400", async () => {
      const res = await refuses("a platform user not acting", "/organisation/labels/not-an-id", { labelPreset: "company" });
      expect(res.status).toBe(400);
    });
  });

  describe("GET /organisation/:organisationid", () => {
    it("returns the resolved labels and the hide switch beside the row, the default when none are stored", async () => {
      const plain = await send("a platform user not acting", "get", `/organisation/${Y}`).expect(200);
      expect(plain.body.data.labelsresolved).toEqual(PLATFORM_DEFAULT);
      expect(plain.body.data.hideSingleItemTiers).toBe(false);
      await send("a platform user not acting", "put", url(X), { labelPreset: "company", hideSingleItemTiers: true }).expect(200);
      const read = await send("a platform user not acting", "get", `/organisation/${X}`).expect(200);
      expect(read.body.data.labelsresolved).toEqual(COMPANY);
      expect(read.body.data.hideSingleItemTiers).toBe(true);
      expect(read.body.data.brandingconfig).toEqual({ ...LOGO, labelPreset: "company", hideSingleItemTiers: true });
    });
  });

  describe("PUT /organisation/:organisationid", () => {
    const update = (branding?: object | null) => ({
      organisationname: "សមាគម ក",
      organisationshortname: "សក",
      countryids: [C1],
      ...(branding === undefined ? {} : { brandingconfig: branding }),
    });
    const LABELS = { labelPreset: "company", labels: { level: { en: { one: "Stage", other: "Stages" }, km: KM } }, hideSingleItemTiers: true };

    it("keeps the label keys when it replaces the branding, clears the branding, or leaves it out", async () => {
      const who: Who = "a platform user not acting";
      await send(who, "put", url(X), LABELS).expect(200);
      const labelKeys = { labelPreset: "company", labels: LABELS.labels, hideSingleItemTiers: true };
      // new branding replaces the logo, name and colour; the labels stay
      await send(who, "put", `/organisation/${X}`, update({ displayname: "New name" })).expect(200);
      expect(orgRow(X).brandingconfig).toEqual({ displayname: "New name", ...labelKeys });
      // null clears the branding keys; the labels stay
      await send(who, "put", `/organisation/${X}`, update(null)).expect(200);
      expect(orgRow(X).brandingconfig).toEqual(labelKeys);
      // no branding in the body: nothing changes
      await send(who, "put", `/organisation/${X}`, update()).expect(200);
      expect(orgRow(X).brandingconfig).toEqual(labelKeys);
      // the labels still read back resolved
      const read = await send(who, "get", `/organisation/${X}`).expect(200);
      expect(read.body.data.labelsresolved.level).toEqual({ en: { one: "Stage", other: "Stages" }, km: KM });
    });

    it("cannot set label keys through the branding", async () => {
      const res = await refuses("a platform user not acting", `/organisation/${X}`, update({ labelPreset: "company" }));
      expect(res.status).toBe(400);
    });

    it("an organisation with no labels and cleared branding is NULL", async () => {
      await send("a platform user not acting", "put", `/organisation/${X}`, update(null)).expect(200);
      expect(orgRow(X).brandingconfig).toBeNull();
    });
  });
});
