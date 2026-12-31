import {
  PACKAGE_TYPE_EXPORT_FORMAT,
  PACKAGE_TYPE_SUPPORTED_EXPORT_VERSIONS,
  PackageTypeExport,
  PackageTypePhaseRange,
} from "@/models/PackageTypeAdmin";

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** The phase names of a range in workflow order, whether the file is version 1 or version 2. */
export const phaseNamesOf = (range: PackageTypePhaseRange): string[] => {
  if (range.phase_names?.length) return range.phase_names;
  const start = range.start_phase_name ?? "";
  return range.end_phase_name && range.end_phase_name !== start ? [start, range.end_phase_name] : [start];
};

/** File name such as `package-type-dpd-dpd-development.json`, so exports of same-named types differ. */
export const exportFileName = (file: PackageTypeExport): string => {
  const { name, phase_range: range } = file.package_type;
  const parts = ["package-type", slug(name)];
  if (range) {
    const names = phaseNamesOf(range);
    parts.push(slug(names[0]));
    const last = names[names.length - 1];
    if (last !== names[0]) parts.push(slug(last));
  }
  return `${parts.filter(Boolean).join("-")}.json`;
};

/** Save the export as a JSON file in the browser. */
export const downloadExport = (file: PackageTypeExport): void => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = exportFileName(file);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export type ParsedExport =
  | { ok: true; file: PackageTypeExport }
  | { ok: false; error: string };

/** Check that text is a package type export before sending it; the API validates the details. */
export const parseExport = (text: string): ParsedExport => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "The file is not valid JSON." };
  }
  if (typeof data !== "object" || data === null) {
    return { ok: false, error: "The file is not a package type export." };
  }
  const candidate = data as Partial<PackageTypeExport>;
  if (candidate.format !== PACKAGE_TYPE_EXPORT_FORMAT || !candidate.package_type) {
    return { ok: false, error: "The file is not a package type export." };
  }
  if (!PACKAGE_TYPE_SUPPORTED_EXPORT_VERSIONS.includes(candidate.version as number)) {
    return {
      ok: false,
      error: `The file uses export version ${String(candidate.version)}; this environment reads versions ${PACKAGE_TYPE_SUPPORTED_EXPORT_VERSIONS.join(" and ")}.`,
    };
  }
  return { ok: true, file: candidate as PackageTypeExport };
};

/** Readable phases of an export or import result, in workflow order. */
export const describePhaseRange = (range: PackageTypeExport["package_type"]["phase_range"]): string => {
  if (!range) return "No phases";
  return `${range.ea_act_name} / ${range.work_type_name}: ${phaseNamesOf(range).join(" → ")}`;
};
