import { Accept } from "react-dropzone";
import { UploadDestination } from "@/models/documentUploadConfig";
import {
  DEFAULT_ACCEPTED_FILE_TYPES,
  EXTENSION_TO_MIME_TYPE_MAP,
} from "@/utils/constants";

const normalizeExtension = (ext: string) => ext.replace(/^\./, "").toLowerCase();

export const getAcceptedFileTypes = ({
  acceptedFileTypes,
  destination,
}: {
  acceptedFileTypes?: readonly string[];
  destination: UploadDestination;
}): readonly string[] =>
  acceptedFileTypes ??
  destination.acceptedFileTypes ??
  DEFAULT_ACCEPTED_FILE_TYPES;

export const buildDropzoneAccept = (fileTypes: readonly string[]): Accept => {
  const accept: Accept = {};
  fileTypes.forEach((ext) => {
    const clean = normalizeExtension(ext);
    const mimeTypes = EXTENSION_TO_MIME_TYPE_MAP[clean] ?? [
      "application/octet-stream",
    ];
    mimeTypes.forEach((mime) => {
      accept[mime] ??= [];
      if (!accept[mime].includes(`.${clean}`)) accept[mime].push(`.${clean}`);
    });
  });
  return accept;
};

export const buildInputAccept = (fileTypes: readonly string[]): string =>
  fileTypes.map((ext) => `.${normalizeExtension(ext)}`).join(",");

export const isAcceptedFileName = (
  fileName: string,
  fileTypes: readonly string[],
): boolean => {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) return false;
  const ext = fileName.slice(dot + 1).toLowerCase();
  return fileTypes.some((type) => normalizeExtension(type) === ext);
};

export const getFileButtonRules = (fileTypes?: readonly string[]) => ({
  accept: fileTypes ? buildInputAccept(fileTypes) : undefined,
  fileTypeError: (fileName: string): string | null =>
    fileTypes && !isAcceptedFileName(fileName, fileTypes)
      ? `Invalid file type. Accepted file types: ${fileTypes.join(", ")}.`
      : null,
});
