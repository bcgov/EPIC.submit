import { PackageType } from "@/models/Package";

type PackageTypeIdentity = Pick<PackageType, "name" | "phases">;

/**
 * Package type names are not unique. A package type is identified by its name
 * plus the phases it is mapped to, so use this key (never the name alone) to
 * tell same-name package types apart.
 */
export const getPackageTypeKey = ({
  name,
  phases,
}: PackageTypeIdentity): string =>
  `${name}|${(phases ?? [])
    .map((phase) => phase.id)
    .sort((a, b) => a - b)
    .join(",")}`;
