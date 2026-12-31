export type FileLimits = {
  /** Accepted extensions without a dot. Empty or missing means no restriction. */
  acceptedFileTypes?: string[];
  /** Largest accepted file in MB. Missing means no limit. */
  maxFileSizeMb?: number;
};

/** Message for a file that breaks the section limits, or undefined when the file is fine. */
export const getFileLimitError = (
  file: File,
  { acceptedFileTypes, maxFileSizeMb }: FileLimits,
): string | undefined => {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (acceptedFileTypes?.length && (!ext || !acceptedFileTypes.includes(ext))) {
    return `Only ${acceptedFileTypes.map((type) => `.${type}`).join(", ")} files are allowed.`;
  }
  if (maxFileSizeMb && file.size > maxFileSizeMb * 1024 * 1024) {
    return `Files must be ${maxFileSizeMb} MB or smaller.`;
  }
  return undefined;
};

/** Value for the `accept` attribute of a file input, or undefined for no restriction. */
export const toAcceptAttribute = (acceptedFileTypes?: string[]) =>
  acceptedFileTypes?.length
    ? acceptedFileTypes.map((type) => `.${type}`).join(",")
    : undefined;
