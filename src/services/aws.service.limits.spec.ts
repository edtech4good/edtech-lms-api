/**
 * Only the module image calls are given time limits. A document upload (which can be a large video) is built exactly as
 * before: no `httpOptions`, no `maxRetries`. The S3 client is replaced to see how it is built; nothing is sent anywhere.
 */
const built: Array<Record<string, unknown>> = [];
jest.mock("aws-sdk", () => ({
  config: { update: jest.fn() },
  S3: jest.fn().mockImplementation((options: Record<string, unknown>) => {
    built.push(options);
    const done = { promise: () => Promise.resolve({}) };
    return { upload: () => done, deleteObject: () => done, headObject: () => done };
  }),
}));

import { AWSService, MODULE_IMAGE_STORE_LIMITS } from "./aws.service";

describe("store limits", () => {
  beforeEach(() => (built.length = 0));

  it("a document upload is built without limits", async () => {
    await AWSService.uploadS3("doc.mp4", Buffer.from("x"), "video/mp4");
    expect(built).toHaveLength(1);
    expect(built[0]).not.toHaveProperty("httpOptions");
    expect(built[0]).not.toHaveProperty("maxRetries");
  });
  it("the log upload is built without limits", async () => {
    await AWSService.uploadS3("logs.zip", Buffer.from("x"));
    expect(built[0]).not.toHaveProperty("httpOptions");
    expect(built[0]).not.toHaveProperty("maxRetries");
  });
  it.each([
    ["upload", () => AWSService.uploadS3("level-a.jpg", Buffer.from("x"), "image/jpeg", MODULE_IMAGE_STORE_LIMITS)],
    ["delete", () => AWSService.deleteS3Object("level-a.jpg", MODULE_IMAGE_STORE_LIMITS)],
    ["read of the modified time", () => AWSService.getS3ObjectModified("level-a.jpg", MODULE_IMAGE_STORE_LIMITS)],
  ])("the module image %s is built with the limits", async (_name, call) => {
    await call();
    expect(built[0]).toMatchObject({ httpOptions: { connectTimeout: 5000, timeout: 15000 }, maxRetries: 1 });
  });
});
