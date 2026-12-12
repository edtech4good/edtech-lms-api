import { ApiError } from "src/models";
import { ErrorCode } from "src/models/enums/errorcode.enum";
import { NO_FILE_MESSAGE } from "./document-media";
import { ONE_FILE_MESSAGE } from "src/constants/upload-limits";
import { Logger } from "src/config";

/** The content type a module image is stored with. */
export const LEVEL_IMAGE_CONTENT_TYPE = "image/jpeg";

/**
 * The key a module's image is stored under: its own id, from the stored row, never from text a person sent.
 * The learner app loads exactly this name from the media address.
 */
export const levelImageKey = (levelid: string): string => `level-${levelid}.jpg`;

/** The first bytes of a JPEG. The file's name and the browser's type are never read. */
export const isJpeg = (buffer: Buffer): boolean =>
  buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

export const NOT_JPEG_MESSAGE = "The image must be a JPEG file.";

/** The one file of an upload, or a refusal that says what to do. */
export const checkLevelImage = (files: Array<{ buffer: Buffer }> | undefined): Buffer => {
  if (!files || files.length <= 0) {
    throw new ApiError(ErrorCode.FILE_REJECTED, NO_FILE_MESSAGE);
  }
  if (files.length !== 1) {
    throw new ApiError(ErrorCode.FILE_REJECTED, ONE_FILE_MESSAGE);
  }
  const { buffer } = files[0];
  if (!buffer || !isJpeg(buffer)) {
    throw new ApiError(ErrorCode.FILE_REJECTED, NOT_JPEG_MESSAGE);
  }
  return buffer;
};

export const STORE_DIDNT_ANSWER_MESSAGE = "The image store didn't answer.";
export const STORE_DIDNT_ANSWER_UNCHANGED_MESSAGE = "The image store didn't answer. Nothing was changed.";

/** Only a short code such as "AccessDenied" or "NoSuchBucket" is logged from a storage error: never its message, key or address. */
const storeErrorCode = (err: unknown): string => {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(code) ? code : "unknown";
};

/**
 * A failure of the file store is a gateway failure (502), never a refusal of the caller: a storage 403 or 404 must not
 * reach the browser as "not allowed" or "not found", which it reads as a lost session or a missing module.
 * `changing` is true for a write (upload, remove), whose answer also says nothing was changed.
 */
export const storeFailure = (err: unknown, changing: boolean): ApiError => {
  Logger.error("Module image store failed", { storecode: storeErrorCode(err) });
  return new ApiError(ErrorCode.BAD_GATEWAY, changing ? STORE_DIDNT_ANSWER_UNCHANGED_MESSAGE : STORE_DIDNT_ANSWER_MESSAGE, {
    hint: "Try again. If it keeps happening, contact support with the reference.",
  });
};

/** Runs one call to the file store; any failure of it answers 502 (see `storeFailure`). */
export const viaStore = async <T>(call: () => Promise<T>, changing: boolean): Promise<T> => {
  try {
    return await call();
  } catch (err) {
    throw storeFailure(err, changing);
  }
};
