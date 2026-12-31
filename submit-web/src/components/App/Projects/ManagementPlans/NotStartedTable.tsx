import { Table, TableBody, TableContainer, Typography } from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import { Link } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { ConditionBadge } from "@/components/Shared/ConditionBadge";
import { separatedRowsTableSx } from "@/components/Shared/Table/separatedRowsTableSx";
import { PlanRequirement } from "@/models/ManagementPlan";
import {
  StyledProjectTableCell as Cell,
  StyledProjectTableRow as Row,
} from "../ProjectTable/StyledComponents";
import TableHead from "../ProjectTable/TableHead";

type Props = {
  requirements: PlanRequirement[];
  accountProjectId: number;
  isStaff: boolean;
  canStart: boolean;
};

export function NotStartedTable({
  requirements,
  accountProjectId,
  isStaff,
  canStart,
}: Props) {
  return (
    <TableContainer>
      <Table
        aria-label="Not started plans"
        sx={{
          ...separatedRowsTableSx,
          "& > thead > tr > th:first-child": {
            boxSizing: "border-box",
            minWidth: "96px",
            whiteSpace: "nowrap",
          },
        }}
      >
        <TableHead isManagementPlan />
        <TableBody>
          {requirements.map(
            ({ condition_number, plan_name, type, main_condition }) => (
              <Row key={JSON.stringify([type, condition_number, plan_name])}>
                <Cell>
                  <ConditionBadge conditionNumber={condition_number} />
                </Cell>
                <Cell sx={{ width: isStaff ? "35%" : "50%" }}>
                  <Typography
                    component="span"
                    sx={{
                      fontSize: "1rem",
                      fontWeight: "bold",
                      color: canStart
                        ? BCDesignTokens.themeBlue90
                        : BCDesignTokens.typographyColorPrimary,
                      "& a": {
                        color: "inherit",
                        fontWeight: "inherit",
                        textDecoration: "none",
                      },
                    }}
                  >
                    {canStart ? (
                      <Link
                        to="/proponent/projects/$projectId/new-submission"
                        params={{ projectId: String(accountProjectId) }}
                        search={{ plan: { type, condition_number, plan_name } }}
                      >
                        {plan_name}
                      </Link>
                    ) : (
                      plan_name
                    )}
                  </Typography>
                </Cell>
                {isStaff ? (
                  <>
                    <Cell>
                      {
                        main_condition.condition_attributes
                          ?.submitted_to_eao_for
                      }
                    </Cell>
                    <Cell />
                    <Cell />
                    <Cell />
                    <Cell />
                  </>
                ) : (
                  <>
                    <Cell>-</Cell>
                    <Cell>-</Cell>
                  </>
                )}
                <Cell align="right">
                  <span aria-hidden="true">-</span>
                  <span style={visuallyHidden}>Not started</span>
                </Cell>
              </Row>
            ),
          )}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
