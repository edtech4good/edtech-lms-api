import * as net from "net";
import { AddressInfo } from "net";
import { Config } from "src/config";
import { STORE_DIDNT_ANSWER_MESSAGE, STORE_UNSURE_MESSAGE, viaStore } from "src/business/level-image";
import { AWSService, MODULE_IMAGE_STORE_LIMITS, StoreLimits } from "./aws.service";

/**
 * A store that accepts a connection and never answers. The calls the module image uses must give up on their own,
 * with a failure the image code reads as "didn't answer". (That a document upload is built without them: aws.service.limits.spec.ts.)
 * The server below is real (a local TCP socket); nothing leaves this machine.
 */
const SHORT: StoreLimits = { httpOptions: { connectTimeout: 500, timeout: 300 }, maxRetries: 1 };

let server: net.Server;
const sockets = new Set<net.Socket>();
const aws = Config.fortyk.api.aws;
const saved = { ...aws };

beforeAll(async () => {
  server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => undefined);
    socket.on("close", () => sockets.delete(socket));
    // reads nothing, answers nothing
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  aws.endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  aws.s3bucketname = "Silent_Store"; // not a DNS-style name, so the SDK keeps the address as given
  aws.accesskeyid = "test-key";
  aws.secretaccesskey = "test-secret";
});

afterAll(async () => {
  Object.assign(aws, saved);
  sockets.forEach((s) => s.destroy());
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const timed = async <T>(run: () => Promise<T>): Promise<{ ms: number; err: unknown }> => {
  const t0 = Date.now();
  try {
    await run();
    return { ms: Date.now() - t0, err: undefined };
  } catch (err) {
    return { ms: Date.now() - t0, err };
  }
};

describe("the module image calls against a store that never answers", () => {
  it("the limits in use keep the worst case under 45 s", () => {
    const { httpOptions, maxRetries } = MODULE_IMAGE_STORE_LIMITS;
    expect((maxRetries + 1) * Math.max(httpOptions.connectTimeout, httpOptions.timeout)).toBeLessThan(45000);
    expect(MODULE_IMAGE_STORE_LIMITS).toEqual({ httpOptions: { connectTimeout: 5000, timeout: 15000 }, maxRetries: 1 });
  });

  it.each([
    ["upload", () => AWSService.uploadS3("level-a.jpg", Buffer.from("x"), "image/jpeg", SHORT), true, STORE_UNSURE_MESSAGE],
    ["delete", () => AWSService.deleteS3Object("level-a.jpg", SHORT), true, STORE_UNSURE_MESSAGE],
    ["read of the modified time", () => AWSService.getS3ObjectModified("level-a.jpg", SHORT), false, STORE_DIDNT_ANSWER_MESSAGE],
  ])("%s gives up and says the store didn't answer (502)", async (_name, call, changing, message) => {
    const { ms, err } = await timed(() => viaStore(call as () => Promise<unknown>, changing as boolean));
    expect(ms).toBeLessThan(4000);
    expect(ms).toBeGreaterThanOrEqual(300);
    expect(err).toMatchObject({ message: expect.stringContaining(message as string) });
    expect((err as { getStatus?: () => number }).getStatus?.() ?? (err as { status?: number }).status).toBe(502);
  });

  it("the SDK raises a timeout code, which carries no status (so it is never read as a refusal)", async () => {
    const { err } = await timed(() => AWSService.deleteS3Object("level-a.jpg", SHORT) as unknown as Promise<unknown>);
    expect(["TimeoutError", "NetworkingError"]).toContain((err as { code?: string }).code);
    expect((err as { statusCode?: number }).statusCode).toBeUndefined();
  });
});
