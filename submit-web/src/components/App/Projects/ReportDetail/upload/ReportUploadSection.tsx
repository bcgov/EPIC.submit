import { useMemo } from "react";
import { Box, Link, Table, TableBody, TableRow } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { FileUpload } from "@/components/Shared/FileUpload";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import {
  SubmitTableCell,
  SubmitTableHead,
  SubmitTableHeadCell,
  SubmitTableRow,
} from "@/components/Shared/Table/common";
import { separatedRowsTableSx } from "@/components/Shared/Table/separatedRowsTableSx";
import { DEFAULT_MAX_FILE_SIZE_MB } from "@/utils/constants";
import { buildAccept } from "@/components/App/DocumentUpload/uploadAccept";
import { UploadSectionView } from "@/components/App/DocumentUpload/UploadSectionView";
import { PRIMARY_REQUIRED_ERROR } from "../reportUpload";

const saveStagedFile = (file: File) => {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export type StagedFile = {
  id: string;
  file: File;
};

type ReportUploadSectionProps = {
  heading: string;
  description: string;
  acceptedFileTypes: string[];
  /** Largest accepted file in MB. Defaults to the platform limit. */
  maxFileSizeMb?: number;
  uploadedByName: string;
  files: StagedFile[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (id: string) => void;
  error?: boolean;
  dropZoneRef?: React.Ref<HTMLDivElement>;
};

/**
 * One upload section for the report add-document page: the shared upload section
 * look (heading, description, drop zone, accepted-types/max-size caption) and a
 * list of staged files (name, Uploaded by, Remove). Files are staged client-side;
 * nothing is uploaded here.
 */
export const ReportUploadSection = ({
  heading,
  description,
  acceptedFileTypes,
  maxFileSizeMb = DEFAULT_MAX_FILE_SIZE_MB,
  uploadedByName,
  files,
  onAddFiles,
  onRemoveFile,
  error = false,
  dropZoneRef,
}: ReportUploadSectionProps) => {
  const accept = useMemo(
    () => buildAccept(acceptedFileTypes),
    [acceptedFileTypes],
  );

  return (
    <Box sx={{ width: "100%" }}>
      <UploadSectionView
        heading={heading}
        description={description}
        acceptedFileTypes={acceptedFileTypes}
        maxFileSizeMb={maxFileSizeMb}
        errorMessage={error ? PRIMARY_REQUIRED_ERROR : undefined}
      >
        <Box ref={dropZoneRef} tabIndex={-1}>
          <FileUpload
            height="13.125rem"
            accept={accept}
            maxSize={maxFileSizeMb * 1024 * 1024}
            error={error}
            onDrop={onAddFiles}
          />
        </Box>
      </UploadSectionView>

      {files.length > 0 && (
        <Box
          sx={{
            mt: 2,
          }}
        >
          <Table sx={separatedRowsTableSx}>
            <SubmitTableHead>
              <TableRow>
                <SubmitTableHeadCell>Document</SubmitTableHeadCell>
                <SubmitTableHeadCell align="left">
                  Uploaded by
                </SubmitTableHeadCell>
                <SubmitTableHeadCell align="right">Actions</SubmitTableHeadCell>
              </TableRow>
            </SubmitTableHead>
            <TableBody>
              {files.map((staged) => (
                <SubmitTableRow key={staged.id}>
                  <SubmitTableCell sx={{ pl: "1rem !important" }}>
                    <Link
                      component="button"
                      type="button"
                      onClick={() => saveStagedFile(staged.file)}
                      sx={{
                        textAlign: "left",
                        verticalAlign: "baseline",
                        wordBreak: "break-word",
                      }}
                    >
                      {staged.file.name}
                    </Link>
                  </SubmitTableCell>

                  <SubmitTableCell align="left">
                    {uploadedByName}
                  </SubmitTableCell>
                  <SubmitTableCell align="right">
                    <LoadingButton
                      variant="text"
                      loading={false}
                      onClick={() => onRemoveFile(staged.id)}
                      sx={{
                        color: BCDesignTokens.typographyColorLink,
                        "&:hover": { backgroundColor: "transparent" },
                      }}
                    >
                      Remove
                    </LoadingButton>
                  </SubmitTableCell>
                </SubmitTableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </Box>
  );
};

export default ReportUploadSection;
