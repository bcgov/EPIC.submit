import { Accept } from "react-dropzone";
import { EXTENSION_TO_MIME_TYPE_MAP } from "@/utils/constants";

/** Dropzone `accept` map for a list of extensions (with or without a leading dot). */
export const buildAccept = (fileTypes: string[]): Accept => {
  const acceptObj: Accept = {};

  fileTypes.forEach((ext) => {
    const cleanExt = ext.replace(/^\./, "").toLowerCase();
    const mimeTypes = EXTENSION_TO_MIME_TYPE_MAP[cleanExt] || [
      "application/octet-stream",
    ];

    mimeTypes.forEach((mime) => {
      if (!acceptObj[mime]) {
        acceptObj[mime] = [];
      }
      if (!acceptObj[mime].includes(`.${cleanExt}`)) {
        acceptObj[mime].push(`.${cleanExt}`);
      }
    });
  });

  return acceptObj;
};
