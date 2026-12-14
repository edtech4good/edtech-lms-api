import { INestApplication, PayloadTooLargeException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sign } from "jsonwebtoken";
import request from "supertest";
import { Config, Logger } from "src/config";
import { ORGANISATION_ADMIN_PERMISSIONS_20261002 } from "src/db/frozen/organisation-admin-20261002";
import { GlobalExceptionFilter } from "src/filters/global-exception.filter";
import { Role } from "src/models/enums";
import { JwtAccessStrategy } from "src/services/auth.strategy";
import { dbinstance } from "src/services/dbservice";
import { ContentFake } from "src/test-support/content-fake";
import { jpgBytes, pngBytes } from "src/test-support/synthetic-media";
import { levelImageKey } from "src/business/level-image";
import { MODULE_IMAGE_STORE_LIMITS } from "src/services/aws.service";
import { LevelController } from "./level.controller";
import { LevelModule } from "./level.module";

/**
 * A module's picture: stored under `level-<levelid>.jpg`, read back, removed. The module must be the caller's (anything
 * else answers as a module that is not there); the caller must be allowed to change modules; the file must be one JPEG
 * (its first bytes, not its name) of at most 5 MB. Driven over real HTTP through the real guards and controller; only
 * the models, the token lookup and the file store are replaced, so nothing is stored anywhere.
 */
const tokenExists = jest.fn();
jest.mock("src/business/token.business", () => ({
  ...jest.requireActual("src/business/token.business"),
  TokenBusiness: jest.fn().mockImplementation(() => ({
    tokenExists,
    validateStaffAccessToken: (...args: unknown[]) => tokenExists(...args),
  })),
}));
jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), put: jest.fn(), get: jest.fn() } }));
const uploadS3 = jest.fn();
const deleteS3Object = jest.fn();
const getS3ObjectModified = jest.fn();
jest.mock("src/services/aws.service", () => ({
  MODULE_IMAGE_STORE_LIMITS: jest.requireActual("src/services/aws.service").MODULE_IMAGE_STORE_LIMITS,
  AWSService: {
    uploadS3: (...a: unknown[]) => uploadS3(...a),
    deleteS3Object: (...a: unknown[]) => deleteS3Object(...a),
    getS3ObjectModified: (...a: unknown[]) => getS3ObjectModified(...a),
    uploadS3InFolder: jest.fn(),
    checkExistS3Object: jest.fn().mockResolvedValue(false),
  },
}));

const X = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const Y = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [C, G, V] = [id(1), id(2), id(3)];
const [CY, GY, VY] = [id(51), id(52), id(53)];
const MISSING = id(999);
const MB = 1024 * 1024;

const db = new ContentFake();
const transaction = { commit: jest.fn(), rollback: jest.fn(), LOCK: { SHARE: "SHARE", UPDATE: "UPDATE" } };

const seed = () => {
  db.add("organisations", { organisationid: X, brandingconfig: null });
  db.add("organisations", { organisationid: Y, brandingconfig: null });
  db.add("curriculums", { curriculumid: C, curriculumname: "ភាសាខ្មែរ", organisationid: X, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: G, curriculumid: C, gradename: "ថ្នាក់ ក", gradeorder: 1, gradestatus: true, isdeleted: false, points: 0 });
  db.add("levels", { levelid: V, gradeid: G, levelname: "កម្រិត ក", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 0, updated_at: new Date("2026-01-01T00:00:00Z") });
  db.add("curriculums", { curriculumid: CY, curriculumname: "Other", organisationid: Y, curriculumstatus: true, isdeleted: false });
  db.add("grades", { gradeid: GY, curriculumid: CY, gradename: "Other", gradeorder: 1, gradestatus: true, isdeleted: false, points: 0 });
  db.add("levels", { levelid: VY, gradeid: GY, levelname: "Other", levelorder: 1, levelstatus: true, isdeleted: false, quiz_points: 0, passing_points: 0, points: 0 });
};

/** A JPEG-headed body of exactly `bytes` bytes. */
const jpegOf = (bytes: number): Buffer => Buffer.concat([jpgBytes(), Buffer.alloc(bytes - jpgBytes().length)]);

describe("a module's image", () => {
  let app: INestApplication;
  const bearer = (organisationid: string, permissions: readonly string[]) =>
    `Bearer ${sign({ jti: "test-jti", lmsuserid: "oa", lmsuserroles: [Role.organisationadmin], permissions, organisationid, isplatform: false }, Config.fortyk.api.applicationsecret, { expiresIn: "5m" })}`;
  const asX = bearer(X, ORGANISATION_ADMIN_PERMISSIONS_20261002);
  const asY = bearer(Y, ORGANISATION_ADMIN_PERMISSIONS_20261002);
  const viewOnly = bearer(X, ["view_level"]);
  const upload = (levelid: string, file: Buffer | undefined, token = asX, name = "picture.jpg") => {
    const r = request(app.getHttpServer()).post(`/level/${levelid}/image`).set("Authorization", token).set("Connection", "close");
    return file ? r.attach("file", file, name) : r.field("note", "no file");
  };
  const call = (method: "get" | "delete", levelid: string, token = asX) =>
    request(app.getHttpServer())[method](`/level/${levelid}/image`).set("Authorization", token).set("Connection", "close");
  const said = (res: { status: number; body: Record<string, unknown> }) => {
    const { reference: _r, logid: _l, ...rest } = res.body;
    return { status: res.status, body: rest };
  };

  beforeAll(async () => {
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    const moduleRef = await Test.createTestingModule({ imports: [LevelModule], providers: [JwtAccessStrategy] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.listen(0);
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Logger, "warn").mockImplementation(() => Logger);
    tokenExists.mockResolvedValue(true);
    uploadS3.mockReset().mockResolvedValue({ Key: "k" });
    deleteS3Object.mockReset().mockResolvedValue({});
    getS3ObjectModified.mockReset().mockResolvedValue(null);
    db.install();
    seed();
    jest.spyOn(dbinstance.getdbinstance(), "transaction").mockResolvedValue(transaction as never);
  });

  describe("POST /level/:levelid/image", () => {
    it("stores a JPEG under level-<levelid>.jpg with the image/jpeg content type", async () => {
      const res = await upload(V, jpgBytes());
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ error: false, data: true });
      expect(uploadS3).toHaveBeenCalledTimes(1);
      expect(uploadS3).toHaveBeenCalledWith(`level-${V}.jpg`, expect.any(Buffer), "image/jpeg", MODULE_IMAGE_STORE_LIMITS);
      expect(uploadS3.mock.calls[0][1]).toEqual(jpgBytes());
    });
    it("names the stored key from the module's own id, whatever the file is called", async () => {
      const res = await upload(V, jpgBytes(), asX, "../../other-name.png");
      expect(res.status).toBe(200);
      expect(uploadS3.mock.calls[0][0]).toBe(levelImageKey(V));
      expect(levelImageKey(V)).toBe(`level-${V}.jpg`);
    });
    it("takes a JPEG by its first bytes, not by its name", async () => {
      expect((await upload(V, jpgBytes(), asX, "picture.png")).status).toBe(200);
      expect(uploadS3).toHaveBeenCalledTimes(1);
    });
    it("refuses a PNG named .jpg (400) and stores nothing", async () => {
      const res = await upload(V, pngBytes(), asX, "picture.jpg");
      expect(res.status).toBe(400);
      expect(res.body.message ?? JSON.stringify(res.body)).toMatch(/JPEG/);
      expect(uploadS3).not.toHaveBeenCalled();
    });
    it("refuses a request with no file, and one with two files (400)", async () => {
      expect((await upload(V, undefined)).status).toBe(400);
      const two = await request(app.getHttpServer())
        .post(`/level/${V}/image`).set("Authorization", asX).set("Connection", "close")
        .attach("file", jpgBytes(), "a.jpg").attach("file2", jpgBytes(), "b.jpg");
      expect(two.status).toBe(400);
      expect(uploadS3).not.toHaveBeenCalled();
    });
    it("takes a file of exactly 5 MB", async () => {
      expect((await upload(V, jpegOf(5 * MB))).status).toBe(200);
      expect(uploadS3).toHaveBeenCalledTimes(1);
    });
    it("refuses a file one byte over 5 MB (413) and stores nothing", async () => {
      const res = await upload(V, jpegOf(5 * MB + 1));
      expect(res.status).toBe(413);
      expect(JSON.stringify(res.body)).toMatch(/5 MB/);
      expect(uploadS3).not.toHaveBeenCalled();
    });
    it("refuses a body that declares more than 5 MB before the file is read (413)", () => {
      const guards: Array<new () => { canActivate: (c: unknown) => boolean }> = Reflect.getMetadata("__guards__", LevelController.prototype.uploadImage);
      const sizeGuard = guards.find((g) => g.name === "DeclaredSizeGuard")!;
      expect(sizeGuard).toBeDefined();
      const ctx = (length: string) => ({ switchToHttp: () => ({ getRequest: () => ({ headers: { "content-length": length }, resume: jest.fn() }) }) });
      expect(() => new sizeGuard().canActivate(ctx(String(6 * MB)))).toThrow(PayloadTooLargeException);
      expect(new sizeGuard().canActivate(ctx(String(5 * MB)))).toBe(true);
    });
    it("answers a module of another organisation exactly as one that is not there (404), and stores nothing", async () => {
      const other = await upload(VY, jpgBytes());
      const absent = await upload(MISSING, jpgBytes());
      expect(other.status).toBe(404);
      expect(said(other)).toEqual(said(absent));
      expect(uploadS3).not.toHaveBeenCalled();
    });
    it("is refused for a caller who may only view modules (403)", async () => {
      const res = await upload(V, jpgBytes(), viewOnly);
      expect(res.status).toBe(403);
      expect(uploadS3).not.toHaveBeenCalled();
    });
    it("does not touch the module's row or its edit stamp", async () => {
      const before = JSON.stringify(db.tables.levels);
      expect((await upload(V, jpgBytes())).status).toBe(200);
      expect(JSON.stringify(db.tables.levels)).toBe(before);
      expect(db.created).toEqual([]);
    });
  });

  describe("DELETE /level/:levelid/image", () => {
    it("removes the object named for the module", async () => {
      const res = await call("delete", V);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ error: false, data: true });
      expect(deleteS3Object).toHaveBeenCalledTimes(1);
      expect(deleteS3Object).toHaveBeenCalledWith(`level-${V}.jpg`, MODULE_IMAGE_STORE_LIMITS);
    });
    it("answers a module of another organisation as one that is not there (404) and removes nothing", async () => {
      const other = await call("delete", VY);
      expect(other.status).toBe(404);
      expect(said(other)).toEqual(said(await call("delete", MISSING)));
      expect(deleteS3Object).not.toHaveBeenCalled();
    });
    it("is refused for a caller who may only view modules (403)", async () => {
      expect((await call("delete", V, viewOnly)).status).toBe(403);
      expect(deleteS3Object).not.toHaveBeenCalled();
    });
    it("does not touch the module's row", async () => {
      const before = JSON.stringify(db.tables.levels);
      await call("delete", V);
      expect(JSON.stringify(db.tables.levels)).toBe(before);
    });
  });

  describe("a failure of the image store", () => {
    // a storage 403 must never reach the browser as "not allowed", nor a storage 404 as "not found"
    type Fail = { statusCode?: number; code: string };
    const failures: Array<[string, Fail]> = [
      ["a 403", { statusCode: 403, code: "AccessDenied" }],
      ["a 500", { statusCode: 500, code: "InternalError" }],
      ["a 404", { statusCode: 404, code: "NoSuchBucket" }],
      ["a timeout with no status", { code: "TimeoutError" }],
    ];
    const REFUSED = "The image store refused the change. Nothing was changed.";
    const UNSURE = "The image store didn't answer. The image may or may not have changed. Reload the page to check.";
    const writeSays = (f: Fail) => (f.statusCode !== undefined && f.statusCode >= 400 && f.statusCode < 500 ? REFUSED : UNSURE);
    const SECRET = "https://bucket.example/level-secret-key?X-Amz-Signature=abc";
    const failure = (f: Fail) => Object.assign(new Error(`${f.code} ${SECRET}`), f);
    let logged: jest.SpyInstance;
    beforeEach(() => {
      logged = jest.spyOn(Logger, "error").mockImplementation(() => Logger);
    });
    const body = (res: { body: Record<string, unknown> }) => JSON.stringify(res.body);

    it.each(failures)("answers 502 when the upload meets %s, says whether it was changed, and logs only the code", async (_n, f) => {
      uploadS3.mockRejectedValue(failure(f));
      const res = await upload(V, jpgBytes());
      expect(res.status).toBe(502);
      expect(res.body.errormessage).toBe(writeSays(f));
      expect(body(res)).not.toContain(SECRET);
      expect(JSON.stringify(logged.mock.calls)).toContain(f.code);
      expect(JSON.stringify(logged.mock.calls)).not.toContain(SECRET);
      expect(JSON.stringify(logged.mock.calls)).not.toContain(`level-${V}`);
    });
    it.each(failures)("answers 502 when the removal meets %s, and says whether it was changed", async (_n, f) => {
      deleteS3Object.mockRejectedValue(failure(f));
      const res = await call("delete", V);
      expect(res.status).toBe(502);
      expect(res.body.errormessage).toBe(writeSays(f));
      expect(body(res)).not.toContain(SECRET);
      expect(JSON.stringify(logged.mock.calls)).toContain(f.code);
    });
    it.each(failures)("answers 502 when reading whether there is an image meets %s", async (_n, f) => {
      getS3ObjectModified.mockRejectedValue(failure(f));
      const res = await call("get", V);
      expect(res.status).toBe(502);
      expect(res.body.errormessage).toBe("The image store didn't answer.");
      expect(body(res)).not.toContain(SECRET);
      expect(JSON.stringify(logged.mock.calls)).toContain(f.code);
    });
    it("leaves our own 403, 404 and 413 as they were", async () => {
      expect((await upload(V, jpgBytes(), viewOnly)).status).toBe(403);
      expect((await upload(VY, jpgBytes())).status).toBe(404);
      expect((await upload(V, jpegOf(5 * MB + 1))).status).toBe(413);
      expect(logged).not.toHaveBeenCalled();
    });
    it("still reads a missing object as no image (not a failure)", async () => {
      getS3ObjectModified.mockResolvedValue(null);
      const res = await call("get", V);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ error: false, data: { exists: false, lastupdated: null } });
    });
  });

  describe("GET /level/:levelid/image", () => {
    it("says there is none", async () => {
      const res = await call("get", V);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ error: false, data: { exists: false, lastupdated: null } });
      expect(getS3ObjectModified).toHaveBeenCalledWith(`level-${V}.jpg`, MODULE_IMAGE_STORE_LIMITS);
    });
    it("says there is one, and when it was last changed", async () => {
      getS3ObjectModified.mockResolvedValue(new Date("2026-12-01T10:20:30.000Z"));
      const res = await call("get", V);
      expect(res.body).toEqual({ error: false, data: { exists: true, lastupdated: "2026-12-01T10:20:30.000Z" } });
    });
    it("answers a module of another organisation as one that is not there (404) and reads nothing", async () => {
      const other = await call("get", VY);
      expect(other.status).toBe(404);
      expect(said(other)).toEqual(said(await call("get", MISSING)));
      expect(getS3ObjectModified).not.toHaveBeenCalled();
    });
    it("answers an organisation's own module for that organisation only", async () => {
      expect((await call("get", V, asY)).status).toBe(404);
      expect((await call("get", VY, asY)).status).toBe(200);
    });
  });
});
