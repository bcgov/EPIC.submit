import {
  PACKAGE_TYPE_EXPORT_FORMAT,
  PACKAGE_TYPE_EXPORT_VERSION,
  PackageTypeExport,
} from "@/models/PackageTypeAdmin";

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** File name such as `package-type-dpd-dpd-development.json`, so exports of same-named types differ. */
export const exportFileName = (file: PackageTypeExport): string => {
  const { name, phase_range: range } = file.package_type;
  const parts = ["package-type", slug(name)];
  if (range) {
    parts.push(slug(range.start_phase_name));
    if (range.end_phase_name && range.end_phase_name !== range.start_phase_name) {
      parts.push(slug(range.end_phase_name));
    }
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
  if (candidate.version !== PACKAGE_TYPE_EXPORT_VERSION) {
    return {
      ok: false,
      error: `The file uses export version ${String(candidate.version)}; this environment reads version ${PACKAGE_TYPE_EXPORT_VERSION}.`,
    };
  }
  return { ok: true, file: candidate as PackageTypeExport };
};

/** Readable phase range of an export or import result. */
export const describePhaseRange = (range: PackageTypeExport["package_type"]["phase_range"]): string => {
  if (!range) return "No phase range";
  const phases =
    range.end_phase_name && range.end_phase_name !== range.start_phase_name
      ? `${range.start_phase_name} → ${range.end_phase_name}`
      : range.start_phase_name;
  return `${range.ea_act_name} / ${range.work_type_name}: ${phases}`;
};
