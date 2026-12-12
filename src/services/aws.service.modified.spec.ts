/**
 * `AWSService.getS3ObjectModified` reads whether a stored object exists. Only a missing object (404 / NotFound) is "no
 * object"; every other failure of the store must be thrown, so a caller never reads a refusal or an outage as "none".
 * The S3 client is replaced; nothing is sent anywhere.
 */
const headObject = jest.fn();
jest.mock("aws-sdk", () => ({
  config: { update: jest.fn() },
  S3: jest.fn().mockImplementation(() => ({ headObject: (...a: unknown[]) => ({ promise: () => headObject(...a) }) })),
}));

import { AWSService } from "./aws.service";

const storeError = (statusCode: number, code: string) => Object.assign(new Error(code), { statusCode, code });

describe("AWSService.getS3ObjectModified", () => {
  beforeEach(() => headObject.mockReset());

  it("returns the object's last-changed time", async () => {
    headObject.mockResolvedValue({ LastModified: new Date("2026-12-01T10:20:30.000Z") });
    expect((await AWSService.getS3ObjectModified("level-a.jpg"))?.toISOString()).toBe("2026-12-01T10:20:30.000Z");
  });
  it("returns null for an object that is not there (404)", async () => {
    headObject.mockRejectedValue(storeError(404, "NotFound"));
    expect(await AWSService.getS3ObjectModified("level-a.jpg")).toBeNull();
  });
  it("returns null for the NotFound code even without a status", async () => {
    headObject.mockRejectedValue(Object.assign(new Error("x"), { code: "NotFound" }));
    expect(await AWSService.getS3ObjectModified("level-a.jpg")).toBeNull();
  });
  it.each([
    [403, "Forbidden"],
    [500, "InternalError"],
    [503, "ServiceUnavailable"],
  ])("throws a %i from the store instead of reading it as no object", async (status, code) => {
    headObject.mockRejectedValue(storeError(status, code));
    await expect(AWSService.getS3ObjectModified("level-a.jpg")).rejects.toMatchObject({ statusCode: status });
  });
  it("throws a network failure", async () => {
    headObject.mockRejectedValue(Object.assign(new Error("socket hang up"), { code: "NetworkingError" }));
    await expect(AWSService.getS3ObjectModified("level-a.jpg")).rejects.toThrow("socket hang up");
  });
});
