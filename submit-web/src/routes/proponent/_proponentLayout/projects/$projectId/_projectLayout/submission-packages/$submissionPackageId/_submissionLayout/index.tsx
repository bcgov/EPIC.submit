import { PackageStatusChipStack } from "@/components/App/PackageStatusChip/PackageStatusChipStack";
import {
  ApprovalBanner,
  NotApprovedBanner,
  RevisionRequiredBanner,
} from "@/components/App/Submission/Banners";
import { EnforceableBanner } from "@/components/App/Submission/EnforceableBanner/EnforceableBanner";
import { useEnforceableBanner } from "@/components/App/Submission/EnforceableBanner/useEnforceableBanner";
import { InfoBox } from "@/components/App/Submission/InfoBox";
import ItemsTable from "@/components/App/Submission/ItemsTable";
import { MISSING_PACKAGE_FILE_MESSAGE } from "@/components/App/Submission/messages";
import OfficialSubmissionModal from "@/components/App/Submission/Modals/OfficialSubmissionModal";
import { UnaddressedSectionsModal } from "@/components/App/Submission/Modals/UnaddressedSectionsModal";
import WithdrawSubmissionModal from "@/components/App/Submission/Modals/WithdrawSubmissionModal";
import DeleteSubmissionModal from "@/components/App/Submission/Modals/DeleteSubmissionModal";
import { usePackageTableStore } from "@/components/App/Submission/packageTableStore";
import { SubmissionTitle } from "@/components/App/Submission/SubmissionTitle";
import { SubmissionSuccessBox } from "@/components/App/Submission/SuccessBox";
import {
  isOfficialMainPackage,
  isSubmissionItemReadyToSubmit,
} from "@/components/App/Submission/utils";
import WithdrawalBanner from "@/components/App/Submission/WithdrawalBanner";
import { ProponentUpdateRequestPanel } from "@/components/App/SubmissionItem/ProponentUpdateRequestPanel";
import type {
  PreviousRequest,
  SentRequest,
} from "@/components/App/SubmissionItem/SectionUpdateRequestPanel/types";
import { ContentBox } from "@/components/Shared/Layouts/ContentBox";
import { LoadingButton as Button } from "@/components/Shared/LoadingButton";
import { SubmitLoaderBackdrop } from "@/components/Shared/Overlays/SubmitLoaderBackdrop";
import { PageGrid } from "@/components/Shared/PageGrid";
import PermissionsGate from "@/components/Shared/PermissionGate";
import { canCreateProjectPackage } from "@/components/Shared/PermissionGate/utils";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import BarTitle from "@/components/Shared/Text/BarTitle";
import { GeoUpload, useGetGeoUploads } from "@/hooks/api/useGeo";
import {
  useDeletePackage,
  useGetPackageVersionsByOriginalPackageId,
  useGetSubmissionPackage,
  useUpdateStateSubmissionPackage,
  useWithdrawPackage,
} from "@/hooks/api/usePackages";
import { useGetAccountProject } from "@/hooks/api/useProjects";
import { useSaveProponentNote } from "@/hooks/api/useUpdateRequests";
import { useMounted } from "@/hooks/common";
import { useDocumentChangeTracking } from "@/hooks/useDocumentChangeTracking";
import { useManagementPlanName } from "@/hooks/useManagementPlanName";
import { useSubmissionBannerState } from "@/hooks/useSubmissionBannerState";
import { useSubmitAvailability } from "@/hooks/useSubmitAvailability";
import { useWithdrawAvailability } from "@/hooks/useWithdrawAvailability";
import { useAccount } from "@/store/accountStore";
import { PACKAGE_STATUS, NON_CANONICAL_PACKAGE_STATUS, SubmissionPackageType, SubmissionPackageApprovalType, MANAGEMENT_PLAN_RELATED_TYPES, isNamedSubmissionType } from "@/models/Package";
import { ACCOUNT_USER_PERMISSIONS } from "@/models/Role";
import { SUBMISSION_TYPE } from "@/models/Submission";
import { hasNewDocuments } from "@/utils/hasNewDocuments";
import {
  UPDATE_REQUEST_STATUS,
  UPDATE_REQUEST_TYPE,
} from "@/models/UpdateRequest";
import { getUnaddressedUpdateRequestSections } from "@/utils/updateRequestHelpers";
import GppGoodOutlinedIcon from "@mui/icons-material/GppGoodOutlined";
import { Box, Grid, Typography } from "@mui/material";
import {
  createFileRoute,
  Navigate,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { useMemo, useRef, useState } from "react";
import { Unless, When } from "react-if";

export const Route = createFileRoute(
  "/proponent/_proponentLayout/projects/$projectId/_projectLayout/submission-packages/$submissionPackageId/_submissionLayout/",
)({
  component: SubmissionPage,
});

export default function SubmissionPage() {
  const [showUnaddressedModal, setShowUnaddressedModal] = useState(false);
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  // Set once the package is deleted: the page may re-render without its package before the
  // navigation to the project page unmounts it, and must not redirect to the error page then.
  const isDeletedRef = useRef(false);
  const [showOfficialModal, setShowOfficialModal] = useState(false);
  const continueAfterUnaddressedRef = useRef(false);
  const [unaddressedSections, setUnaddressedSections] = useState<
    ReturnType<typeof getUnaddressedUpdateRequestSections>
  >([]);
  const { isValidating, setIsValidating, reset } = usePackageTableStore();

  const { projectId: accountProjectIdParam } = useParams({ strict: false });
  const accountProjectId = Number(accountProjectIdParam);
  const { data: accountProject } = useGetAccountProject({
    accountProjectId,
  });
  const { submissionPackageId: submissionPackageIdParam } = useParams({
    strict: false,
  });
  const submissionPackageId = Number(submissionPackageIdParam);
  const { data: submissionPackage, isFetching } = useGetSubmissionPackage({
    packageId: submissionPackageId,
    enabled: Boolean(accountProject?.id),
  });

  const documentChanges = useDocumentChangeTracking({
    submissionPackage,
    enabled: Boolean(submissionPackage),
  });

  const { mutate: saveProponentNote, isPending: isSavingNote } =
    useSaveProponentNote();

  const { data: packageVersions } = useGetPackageVersionsByOriginalPackageId({
    originalPackageId: submissionPackage?.version?.original_package_id,
    enabled: Boolean(submissionPackage?.version?.original_package_id),
  });

  const { data: geoUploads } = useGetGeoUploads(
    { packageId: submissionPackageId, autoRefetch: false },
    { enabled: Boolean(submissionPackageId) },
  );

  const currentPackageVersion = packageVersions?.find(
    (pv) => pv.package_id === submissionPackageId,
  );

  // Point to the newest existing package. If this is the newest, the next one
  // to be created is current + 1.
  const currentVersionNumber = currentPackageVersion?.version || 1;
  const latestVersionNumber = Math.max(
    currentVersionNumber,
    ...(packageVersions?.map((pv) => pv.version) ?? []),
  );
  const nextPackageVersion =
    latestVersionNumber > currentVersionNumber
      ? latestVersionNumber
      : currentVersionNumber + 1;

  const { bannerType, hasBanner } = useEnforceableBanner({
    packageVersions,
    currentPackageVersion,
  });

  const {
    mutate: updateStateSubmissionPackage,
    isPending: isSubmittingPackage,
  } = useUpdateStateSubmissionPackage({
    onError: (error: any) => {
      notify.error(
        error?.response?.data?.message ?? "Failed to submit the package.",
      );
    },
  });

  const { mutate: withdrawPackage, isPending: isWithdrawingPackage } =
    useWithdrawPackage({
      onSuccess: () => {
        notify.success(
          "Your submission has been withdrawn successfully.",
          15000,
        );
        setShowWithdrawModal(false);
      },
      onError: (error: any) => {
        notify.error(
          error?.response?.data?.message ?? "Failed to withdraw the package.",
        );
      },
    });

  const navigate = useNavigate();

  const { mutate: deletePackage, isPending: isDeletingPackage } =
    useDeletePackage({
      onSuccess: () => {
        isDeletedRef.current = true;
        setShowDeleteModal(false);
        navigate({ to: `/proponent/projects/${accountProjectId}` });
        notify.success("Submission deleted");
      },
      onError: (error: any) => {
        notify.error(
          error?.response?.data?.message ?? "Failed to delete the submission.",
        );
      },
    });

  useMounted(() => {
    return () => {
      reset();
    };
  });

  const handleSaveNote = (updateRequestId: number, note: string) => {
    if (!submissionPackage) return;

    saveProponentNote(
      {
        packageId: submissionPackage.id,
        updateRequestId,
        note,
      },
      {
        onSuccess: () => {
          notify.success("Note saved successfully");
        },
        onError: () => {
          notify.error("Failed to save note");
        },
      },
    );
  };

  const proceedWithSubmission = () => {
    if (!submissionPackage) return;

    setIsValidating(false);
    setShowUnaddressedModal(false);
    updateStateSubmissionPackage({
      packageId: submissionPackage.id,
      data: {
        status: PACKAGE_STATUS.SUBMITTED.value,
      },
    });

    const isResubmission = Boolean(submissionPackage.submitted_on);
    const successMessage = isResubmission
      ? "Your submission package has been resubmitted successfully to the EAO."
      : "Your submission package has been submitted successfully to the EAO.";

    notify.success(successMessage, 15000);
  };

  const confirmOfficialSubmission = () => {
    if (!submissionPackage) return;

    if (
      isOfficialMainPackage(submissionPackage.type) &&
      !submissionPackage.submitted_on
    ) {
      setShowOfficialModal(true);
      return;
    }
    proceedWithSubmission();
  };

  const submitPackage = () => {
    if (!submissionPackage) {
      return;
    }

    const isNamedSubmission = isNamedSubmissionType(submissionPackage.type);

    if (isNamedSubmission) {
      const totalDocuments = submissionPackage.items.reduce((acc, item) => {
        const documentSubmissions = item.submissions.filter(
          (s) => s.type === SUBMISSION_TYPE.DOCUMENT,
        );
        return acc + documentSubmissions.length;
      }, 0);

      if (totalDocuments === 0) {
        setIsValidating(true);
        notify.error(MISSING_PACKAGE_FILE_MESSAGE);
        return;
      }
    }

    // Check for new files in update-requested sections for acknowledged packages
    if (isPackageAcknowledged && openRequests.length > 0) {
      const requestedItemTypeIds = new Set<number>();
      openRequests.forEach((request) => {
        request.submission_item_types.forEach((typeId) => {
          requestedItemTypeIds.add(typeId);
        });
      });

      const hasNewFilesInRequestedSections = submissionPackage.items.some(
        (item) => {
          if (!requestedItemTypeIds.has(item.type_id)) {
            return false;
          }
          return item.submissions.some(
            (submission) =>
              submission.is_updated &&
              submission.type === SUBMISSION_TYPE.DOCUMENT &&
              submission.submitted_document_id !== undefined,
          );
        },
      );

      if (!hasNewFilesInRequestedSections) {
        notify.warning(
          "You must have at least one new file added to your package to resubmit your submission package.",
          15000,
        );
        return;
      }
    }

    // Resubmission before acknowledgement: at least one new file is required
    if (
      submissionPackage.submitted_on &&
      !isPackageAcknowledged &&
      !hasNewDocuments(submissionPackage)
    ) {
      notify.warning(
        "You must have at least one new file added to your package to resubmit your submission package.",
        15000,
      );
      return;
    }

    if (
      !isNamedSubmission &&
      submissionPackage.items.some(
        (item) =>
          !isSubmissionItemReadyToSubmit({
            submissionItem: item,
            submissionPackage: submissionPackage,
          }),
      )
    ) {
      setIsValidating(true);
      return;
    }

    const hasProcessingGeoFiles = (geoUploads as GeoUpload[] | undefined)?.some(
      (u: GeoUpload) => u.status === "processing",
    );
    if (hasProcessingGeoFiles) {
      setIsValidating(true);
      notify.warning(
        "One or more geospatial files are still processing. Please check the status and try again later.",
      );
      return;
    }

    const hasUnapprovedGeoFiles = (geoUploads as GeoUpload[] | undefined)?.some(
      (u: GeoUpload) => !u.is_approved,
    );
    if (hasUnapprovedGeoFiles) {
      setIsValidating(true);
      notify.warning(
        "One or more geospatial files have not been approved. Please open each geospatial file, review the preview, and approve it before submitting.",
      );
      return;
    }

    // Check for unaddressed update request sections
    const unaddressed = getUnaddressedUpdateRequestSections(
      submissionPackage,
      documentChanges,
    );

    if (unaddressed.length > 0) {
      setUnaddressedSections(unaddressed);
      setShowUnaddressedModal(true);
      return;
    }

    confirmOfficialSubmission();
  };

  const handleDeleteSubmission = () => {
    if (!submissionPackage) return;
    deletePackage({ packageId: submissionPackage.id, accountProjectId });
  };

  const handleWithdrawSubmission = () => {
    if (!submissionPackage) return;
    withdrawPackage({ packageId: submissionPackage.id });
  };

  const managementPlanName = useManagementPlanName(submissionPackage);

  // Transform update requests for ProponentUpdateRequestPanel
  // PROPONENT VIEW: Open requests from EAO become "sentRequests"
  const sentRequests: SentRequest[] = useMemo(() => {
    if (!submissionPackage) return [];

    const openRequests = submissionPackage.update_requests.filter(
      (updateRequest) =>
        (updateRequest.status === UPDATE_REQUEST_STATUS.OPEN.value ||
          updateRequest.status ===
            UPDATE_REQUEST_STATUS.PENDING_REVIEW.value) &&
        updateRequest.active,
    );

    return openRequests.map((req) => {
      const item = submissionPackage.items.find((i) =>
        req.submission_item_types.includes(i.type_id),
      );
      return {
        updateRequestId: req.id,
        itemTypeId: req.submission_item_types[0] || 0,
        itemTypeName: item?.type.name || "Unknown Section",
        reason: req.reason,
        createdDate: req.created_date,
        createdBy: req.created_by,
        status: req.status,
        note: req.note,
        noteUpdatedBy: req.note_updated_by,
        noteUpdatedAt: req.note_updated_at,
      };
    });
  }, [submissionPackage]);

  // PROPONENT VIEW: Accepted requests become "previousRequests"
  const previousRequestsData: PreviousRequest[] = useMemo(() => {
    if (!submissionPackage?.all_update_requests) return [];

    return submissionPackage.all_update_requests
      .filter(
        (req) =>
          !req.active &&
          (req.status === UPDATE_REQUEST_STATUS.ACCEPTED.value ||
            req.status === UPDATE_REQUEST_STATUS.CLOSED.value),
      )
      .map((req) => {
        const item = submissionPackage.items.find((i) =>
          req.submission_item_types.includes(i.type_id),
        );
        return {
          updateRequestId: req.id,
          itemTypeId: req.submission_item_types[0] || 0,
          itemTypeName: item?.type.name || "Unknown Section",
          reason: req.reason,
          createdDate: req.created_date,
          createdBy: req.created_by,
          status: req.status,
          note: req.note,
          noteUpdatedBy: req.note_updated_by,
          noteUpdatedAt: req.note_updated_at,
        };
      });
  }, [submissionPackage]);
  const hasDocuments = submissionPackage?.items?.some((item) =>
    item.submissions.some((s) => s.type === SUBMISSION_TYPE.DOCUMENT),
  );

  const {
    isSubmitDisabled,
    isPackageWithdrawn,
    isPackageAcknowledged,
    hasUpdatedItems,
    openRequests,
  } = useSubmitAvailability(submissionPackage);

  const isRevisionRequired = Boolean(
    submissionPackage?.status.some((status) => String(status) === NON_CANONICAL_PACKAGE_STATUS.REVISION_REQUIRED.value) ||
      submissionPackage?.update_requests.some(
        (updateRequest) =>
          updateRequest.status === UPDATE_REQUEST_STATUS.OPEN.value &&
          updateRequest.active &&
          updateRequest.type === UPDATE_REQUEST_TYPE.REVIEW.value,
      ),
  );

  const {
    showSubmissionConfirmation,
    showApprovalBanner,
    showNotApprovedBanner,
    showRevisionRequiredBanner,
    contactEmail,
  } = useSubmissionBannerState({
    submissionPackage,
    packageVersions,
    hasUpdatedItems,
    isRevisionRequired,
  });

  // The backend decides whether the package can be withdrawn (same rules as the
  // withdraw endpoint), so the button is disabled instead of failing on click.
  const { isWithdrawDisabled } = useWithdrawAvailability(submissionPackage);

  // The backend decides whether the package can be deleted (can_delete); the user must also be able to
  // start submissions in this project, not just in some project of the account.
  const { userManagementRoles } = useAccount();
  // Withdraw is not offered for approval type A and B packages.
  const isApprovalTypeAOrB =
    submissionPackage?.type?.approval_type ===
      SubmissionPackageApprovalType.A ||
    submissionPackage?.type?.approval_type === SubmissionPackageApprovalType.B;
  const canDelete =
    Boolean(submissionPackage?.can_delete) &&
    canCreateProjectPackage(accountProjectId, userManagementRoles);

  if (!accountProject || !submissionPackage) {
    return isDeletedRef.current ? null : <Navigate to="/error" />;
  }

  return (
    <PageGrid>
      <SubmitLoaderBackdrop isOpen={isFetching} />
      <Grid size={12}>
        <ContentBox
          mainLabel={accountProject?.project?.name}
          topLabel={accountProject?.project?.proponent?.name || ""}
          bottomLabel={
            accountProject?.project?.ea_certificate
              ? `EAC # ${accountProject?.project?.ea_certificate}`
              : ""
          }
        >
          <Box
            sx={{
              padding: BCDesignTokens.layoutPaddingMedium,
              display: "flex",
              flexDirection: "column",
              borderRadius: "4px",
              border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
              gap: BCDesignTokens.layoutPaddingSmall,
            }}
          >
            <SubmissionTitle
              sx={{ pb: BCDesignTokens.layoutPaddingSmall }}
              submissionPackage={submissionPackage}
            />
            <Box
              sx={{
                pt: BCDesignTokens.layoutPaddingSmall,
                pb: BCDesignTokens.layoutPaddingMedium,
                px: BCDesignTokens.layoutPaddingMedium,
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                borderRadius: "4px",
                border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
              }}
            >
              <Box
                sx={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  mb: hasBanner ? 0 : BCDesignTokens.layoutMarginXlarge,
                }}
              >
                <BarTitle title={managementPlanName} />
                <Box
                  sx={{
                    flexDirection: "row",
                    display: "flex"
                  }}>
                  <Typography
                    color={BCDesignTokens.themeGray70}
                    sx={{
                      fontWeight: 900,
                      mr: BCDesignTokens.layoutMarginMedium
                    }}>
                    Submission Status:
                  </Typography>
                  <PackageStatusChipStack
                    submissionPackage={submissionPackage}
                  />
                </Box>
              </Box>
              <EnforceableBanner
                bannerType={bannerType}
                enforceableText="This submission is the version the EAO has finalized for implementation."
                notEnforceableText={
                  <>
                    Please Note: This submission is not considered enforceable.
                    Please refer to the Submission Package with this icon
                    <GppGoodOutlinedIcon
                      fontSize="small"
                      sx={{ verticalAlign: "middle" }}
                    />
                    for the enforceable version.
                  </>
                }
              />
              <InfoBox submissionPackage={submissionPackage} />
              {/* PROPONENT VIEW: Update Requests Panel with Figma design */}
              <ProponentUpdateRequestPanel
                sentRequests={sentRequests}
                previousRequests={previousRequestsData}
                onUpdateNote={handleSaveNote}
                isLoading={isSavingNote}
                packageId={Number(submissionPackageId)}
              />
              <Box
                sx={{
                  mb: BCDesignTokens.layoutMarginXlarge,
                  pt: BCDesignTokens.layoutPaddingSmall,
                }}
              >
                <ItemsTable
                  submissionPackage={submissionPackage}
                  accountProject={accountProject}
                />
                <When
                  condition={
                    isValidating &&
                    isNamedSubmissionType(submissionPackage.type) &&
                    !hasDocuments
                  }
                >
                  <Typography
                    variant="body2"
                    sx={{ color: BCDesignTokens.typographyColorDanger, mt: 1 }}
                  >
                    {MISSING_PACKAGE_FILE_MESSAGE}
                  </Typography>
                </When>
              </Box>
              <When condition={isPackageWithdrawn}>
                <WithdrawalBanner
                  packageTypeName={
                    submissionPackage.type.title || submissionPackage.type.name
                  }
                  nextPackageNumber={
                    latestVersionNumber > currentVersionNumber
                      ? latestVersionNumber
                      : undefined
                  }
                />
              </When>
              <When condition={showSubmissionConfirmation}>
                <Box
                  sx={{
                    mb: BCDesignTokens.layoutMarginXlarge,
                    width: "100%"
                  }}>
                  <SubmissionSuccessBox
                    submissionPackageType={submissionPackage.type}
                    contactEmail={contactEmail}
                    isProvided={submissionPackage.status.includes(PACKAGE_STATUS.PROVIDED.value)}
                  />
                </Box>
              </When>
              <When condition={showApprovalBanner}>
                <ApprovalBanner contactEmail={contactEmail} />
              </When>
              <When condition={showNotApprovedBanner}>
                <NotApprovedBanner
                  contactEmail={contactEmail}
                  packageTypeName={submissionPackage.type.title ?? submissionPackage.type.name}
                  nextVersion={nextPackageVersion}
                  decision={
                    submissionPackage.type.name ===
                    SubmissionPackageType.REVISED_APPLICATION
                      ? "accepted"
                      : "approved"
                  }
                />
              </When>
              <When condition={showRevisionRequiredBanner}>
                <RevisionRequiredBanner
                  contactEmail={contactEmail}
                  showDecisionLetterText={
                    MANAGEMENT_PLAN_RELATED_TYPES.includes(submissionPackage.type.name)
                  }
                />
              </When>
              <Box
                sx={{
                  pt: BCDesignTokens.layoutPaddingXlarge,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  width: "100%",
                }}
              >
                <Box sx={{ display: "flex", gap: 1 }}>
                  <Button
                    color="secondary"
                    onClick={() =>
                      navigate({
                        to: `/proponent/projects/${accountProject.id}`,
                      })
                    }
                  >
                    Save & Close
                  </Button>
                  <PermissionsGate
                    scopes={[ACCOUNT_USER_PERMISSIONS.SUBMIT_PACKAGE]}
                  >
                    <Unless condition={submissionPackage.completed_on}>
                      <Button
                        onClick={submitPackage}
                        loading={isSubmittingPackage || isFetching}
                        disabled={isSubmitDisabled || isPackageWithdrawn}
                      >
                        Submit to EAO
                      </Button>
                    </Unless>
                  </PermissionsGate>
                </Box>
                <Box sx={{ display: "flex", gap: 1 }}>
                  <When condition={canDelete}>
                    <Button
                      color="error"
                      variant="outlined"
                      onClick={() => setShowDeleteModal(true)}
                      loading={isDeletingPackage}
                    >
                      Delete
                    </Button>
                  </When>
                  <PermissionsGate
                    scopes={[ACCOUNT_USER_PERMISSIONS.SUBMIT_PACKAGE]}
                  >
                    <Unless condition={submissionPackage.completed_on}>
                      <When
                        condition={
                          !!submissionPackage.account_project_work &&
                          !isApprovalTypeAOrB
                        }
                      >
                        <Button
                          color="error"
                          variant="outlined"
                          onClick={() => setShowWithdrawModal(true)}
                          loading={isWithdrawingPackage}
                          disabled={isWithdrawDisabled}
                        >
                          Withdraw Submission
                        </Button>
                      </When>
                    </Unless>
                  </PermissionsGate>
                </Box>
              </Box>
            </Box>
          </Box>
        </ContentBox>
      </Grid>
      <UnaddressedSectionsModal
        open={showUnaddressedModal}
        sections={unaddressedSections}
        onConfirm={() => {
          continueAfterUnaddressedRef.current = true;
          setShowUnaddressedModal(false);
        }}
        onCancel={() => setShowUnaddressedModal(false)}
        onExited={() => {
          if (!continueAfterUnaddressedRef.current) return;
          continueAfterUnaddressedRef.current = false;
          confirmOfficialSubmission();
        }}
      />
      {showOfficialModal && (
        <OfficialSubmissionModal
          packageName={submissionPackage.type.title || submissionPackage.type.name}
          onConfirm={() => {
            setShowOfficialModal(false);
            proceedWithSubmission();
          }}
          onCancel={() => setShowOfficialModal(false)}
        />
      )}
      {showDeleteModal && (
        <DeleteSubmissionModal
          submissionName={submissionPackage.name}
          onConfirm={handleDeleteSubmission}
          onCancel={() => setShowDeleteModal(false)}
          isDeleting={isDeletingPackage}
        />
      )}
      {showWithdrawModal && (
        <WithdrawSubmissionModal
          onConfirm={handleWithdrawSubmission}
          onCancel={() => setShowWithdrawModal(false)}
        />
      )}
    </PageGrid>
  );
}
