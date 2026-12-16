import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { useNavigate } from "@tanstack/react-router";
import { BCDesignTokens } from "epic.theme";
import { BarBlueTitle } from "@/components/Shared/Text/BarTitle";
import { AdminItemType } from "@/models/PackageTypeAdmin";
import { ConfigField } from "../ConfigField";
import { BUILT_IN_UPLOAD_LAYOUTS } from "../PackageTypes/builtInUploadLayouts";
import { ItemTypePreviewButton } from "../Preview/ItemTypePreviewButton";
import { ITEM_TYPES_PATH, METHOD_LABEL, plural } from "./itemTypeFormUtils";

// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;

type ItemTypeViewProps = Readonly<{ itemType: AdminItemType }>;

const readOnlySx = { color: BCDesignTokens.typographyColorPrimary };

/** Read-only view of an item type whose upload layout is coded in the application. */
export const ItemTypeView = ({ itemType }: ItemTypeViewProps) => {
  const navigate = useNavigate();
  const layout = BUILT_IN_UPLOAD_LAYOUTS[itemType.name];
  return (
    <Stack spacing={FIELD_SPACING}>
      <Box>
        <BarBlueTitle title="Details" />
        <Stack spacing={FIELD_SPACING} sx={{ mt: 3 }}>
          <ConfigField name="name" label="Name" helperText="Item type names can't be changed.">
            {({ id, describedBy }) => (
              <Typography id={id} aria-describedby={describedBy || undefined} sx={readOnlySx}>
                {itemType.name}
              </Typography>
            )}
          </ConfigField>
          <ConfigField name="submission_method" label="Submission method">
            {({ id }) => (
              <Typography id={id} sx={readOnlySx}>
                {METHOD_LABEL[itemType.submission_method]}
              </Typography>
            )}
          </ConfigField>
        </Stack>
      </Box>
      <Box>
        <BarBlueTitle title="Upload layout" />
        <Stack spacing={2} sx={{ mt: 3 }}>
          <Alert severity="info">
            This layout is coded in the application, including the update forms, so it cannot be changed
            here. The sections below show what proponents and holders see today.
          </Alert>
          {layout ? (
            layout.sections.map((section) => (
              <Box
                key={section.folder}
                role="group"
                aria-label={section.label}
                sx={{
                  border: `1px solid ${BCDesignTokens.surfaceColorBorderDefault}`,
                  borderRadius: BCDesignTokens.layoutBorderRadiusMedium,
                  p: 2,
                }}
              >
                <Typography sx={{ fontWeight: BCDesignTokens.typographyFontWeightsBold }}>{section.label}</Typography>
                {section.description && <Typography variant="body2">{section.description}</Typography>}
                <Typography variant="caption" component="div">
                  {section.role === "main" ? "Main document" : "Supporting documents"} · folder {section.folder}
                  {section.max_files ? ` · up to ${plural(section.max_files, "file")}` : ""}
                </Typography>
                {section.max_files_message && (
                  <Typography variant="caption" component="div">
                    Message when over the limit: {section.max_files_message}
                  </Typography>
                )}
              </Box>
            ))
          ) : (
            <Typography variant="body2">No layout details are available for this item type.</Typography>
          )}
        </Stack>
      </Box>
      <Box>
        <Stack direction="row" spacing={2}>
          <Button variant="outlined" onClick={() => navigate({ to: ITEM_TYPES_PATH })}>
            Back to item types
          </Button>
          {layout && <ItemTypePreviewButton name={itemType.name} config={layout} />}
        </Stack>
      </Box>
    </Stack>
  );
};
