import { useMemo } from "react";
import { useAccount } from "@/store/accountStore";
import { PackageType, SubmissionPackage } from "@/models/Package";
import { S3_FOLDER } from "@/models/documentUploadConfig";
import {
  hasGisPermission,
  hasPermission,
  hasWorkPermission,
} from "@/components/Shared/PermissionGate/utils";
import { usePackageRoles } from "./usePackageRoles";

export interface PackagePermissions {
  canView: boolean;
  canEdit: boolean;
  canCreate: boolean;
  canApprove: boolean;
  /** GIS tasks: verifying GIS documents and acting on GIS update requests. */
  canGis: boolean;
}

/**
 * What the current staff user may do on a package.
 *
 * Work packages honour the w_* roles only when the user has an active assignment on the
 * package's work, and approval also needs the TEAM_LEAD role there. GIS documents need
 * gis_extended_edit, or gis_default on an assigned work. Other packages use the Keycloak
 * roles from usePackageRoles. full_access always passes. Mirrors the API checks.
 */
export const usePackagePermissions = (
  submissionPackage?: SubmissionPackage,
  packageType?: PackageType,
  documentFolder?: string,
): PackagePermissions => {
  const { roles } = useAccount();
  const packageRoles = usePackageRoles(submissionPackage, packageType);
  const isWorkPackage = submissionPackage?.account_project_work != null;
  const hasAssignment = submissionPackage?.has_work_assignment ?? false;
  const workRole = submissionPackage?.staff_work_role;
  const isGISDocument = documentFolder === S3_FOLDER.GEOSPATIAL.value;

  return useMemo(() => {
    const permissions = roles || [];
    const canGis = hasGisPermission({ permissions, isWorkPackage, hasAssignment });
    if (isGISDocument) {
      return { canView: canGis, canEdit: canGis, canCreate: canGis, canApprove: canGis, canGis };
    }
    const allows = (role: string) =>
      isWorkPackage
        ? hasWorkPermission({ permissions, scopes: [role], workRole, isWorkPackage, hasAssignment })
        : hasPermission({ permissions, scopes: [role] });
    return {
      canView: allows(packageRoles.view),
      canEdit: allows(packageRoles.edit),
      canCreate: allows(packageRoles.create),
      canApprove: allows(packageRoles.approve),
      canGis,
    };
  }, [roles, packageRoles, isWorkPackage, hasAssignment, workRole, isGISDocument]);
};
