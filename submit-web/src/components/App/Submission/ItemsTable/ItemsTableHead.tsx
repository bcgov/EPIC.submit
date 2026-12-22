import { TableHead, TableRow, Tooltip, Box } from "@mui/material";
import { BCDesignTokens } from "epic.theme";
import { SubmitTableHeadCell } from "@/components/Shared/Table/common";
import { SubmissionPackageApprovalType } from "@/models/Package";
import HelpIcon from "@mui/icons-material/Help";
import TypeASvg from "@/assets/approval_type_svgs/submission-flow-type-a.svg";
import TypeBSvg from "@/assets/approval_type_svgs/submission-flow-type-b.svg";
import TypeCSvg from "@/assets/approval_type_svgs/submission-flow-type-c.svg";
import { useAccount } from "@/store/accountStore";
import { USER_TYPE } from "@/models/User";

// width and height match each SVG's viewBox: diagrams are never scaled up, and the tooltip
// knows its height before the image loads, so it can be placed fully on screen.
const APPROVAL_TYPE_FLOWS: Record<
  SubmissionPackageApprovalType,
  { src: string; width: number; height: number }
> = {
  [SubmissionPackageApprovalType.A]: { src: TypeASvg, width: 880, height: 440 },
  [SubmissionPackageApprovalType.B]: { src: TypeBSvg, width: 960, height: 470 },
  [SubmissionPackageApprovalType.C]: { src: TypeCSvg, width: 1660, height: 490 },
};

type ItemsTableHeadProps = Readonly<{
  approvalType?: SubmissionPackageApprovalType;
}>;

export default function ItemsTableHead({ approvalType }: ItemsTableHeadProps) {
  const { userType } = useAccount();
  const isStaffUser = userType === USER_TYPE.STAFF;

  const flow = approvalType ? APPROVAL_TYPE_FLOWS[approvalType] : null;
  return (
    <TableHead
      sx={{
        ".MuiTableCell-root": {
          p: BCDesignTokens.layoutPaddingXsmall,
        },
      }}
    >
      <TableRow>
        <SubmitTableHeadCell width={"45%"}>
          Form/Document
        </SubmitTableHeadCell>
        <SubmitTableHeadCell width={"10%"} align="left">
          Uploaded by
        </SubmitTableHeadCell>
        <SubmitTableHeadCell width={"10%"} align="right" sx={{
          paddingRight: "0.5rem !important"
        }}>
          Version
        </SubmitTableHeadCell>
        <SubmitTableHeadCell width={"18%"} align="left" sx={{
          paddingLeft: "0.75rem !important"
        }}>
          Status
        </SubmitTableHeadCell>
        <SubmitTableHeadCell
          width="17%"
          align="right"
          sx={{
            paddingRight: "16px !important",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "10px" }}>
            Actions
            {flow && isStaffUser && (
              <Tooltip
                title={
                  <Box
                    component="img"
                    src={flow.src}
                    alt={`Type ${approvalType} submission flow`}
                    sx={{
                      width: "100%",
                      height: "auto",
                      aspectRatio: `${flow.width} / ${flow.height}`,
                      display: "block",
                    }}
                  />
                }
                placement="bottom-end"
                arrow
                slotProps={{
                  tooltip: {
                    sx: {
                      bgcolor: "white",
                      boxSizing: "content-box",
                      maxWidth: "90vw",
                      width: flow.width,
                      p: 1.5,
                      boxShadow: "0px 4px 20px rgba(0, 0, 0, 0.15)",
                      "& .MuiTooltip-arrow": {
                        color: "white",
                      },
                    },
                  },

                  popper: {
                    disablePortal: false,
                    modifiers: [
                      {
                        name: "preventOverflow",
                        options: {
                          boundary: "viewport",
                          // Also shift vertically, over the icon if needed, to keep the diagram on screen.
                          altAxis: true,
                          tether: false,
                        },
                      },
                    ],
                  }
                }}>
                <Box
                  component="span"
                  role="img"
                  aria-label="Submission requirements"
                  sx={{
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    width: "32px",
                    height: "32px",
                    cursor: "pointer",
                  }}
                >
                  {/* The circle fills 20/24 of the icon, so 38.4px gives a 32px circle. */}
                  <HelpIcon sx={{ fontSize: "38.4px", color: "#255A90" }} />
                </Box>
              </Tooltip>
            )}
          </Box>
        </SubmitTableHeadCell>
      </TableRow>
    </TableHead>
  );
}
