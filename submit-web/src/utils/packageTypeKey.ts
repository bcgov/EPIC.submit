import { PackageType } from "@/models/Package";

type PackageTypeIdentity = Pick<
  PackageType,
  "name" | "start_phase_id" | "end_phase_id"
>;

/**
 * Package type names are not unique. A package type is identified by its name
 * plus its start and end phase, so use this key (never the name alone) to tell
 * same-name package types apart.
 */
export const getPackageTypeKey = ({
  name,
  start_phase_id,
  end_phase_id,
}: PackageTypeIdentity): string =>
  `${name}|${start_phase_id ?? ""}|${end_phase_id ?? ""}`;
