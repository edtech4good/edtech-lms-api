import { ApiError } from "src/models";
import { ErrorCode } from "src/models/enums/errorcode.enum";
import { NO_FILE_MESSAGE } from "./document-media";
import { ONE_FILE_MESSAGE } from "src/constants/upload-limits";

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
