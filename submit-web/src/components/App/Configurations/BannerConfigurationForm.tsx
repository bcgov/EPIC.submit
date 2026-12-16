import { useMemo, useState } from "react";
import { Box, Stack, Switch } from "@mui/material";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";
import * as yup from "yup";
import { $generateHtmlFromNodes } from "@lexical/html";
import { EditorState, LexicalEditor as Editor } from "lexical";
import LexicalEditor from "@/components/Shared/LexicalEditor/LexicalEditor";
import ControlledSelect from "@/components/Shared/ControlledFormFields/ControlledSelect";
import { LoadingButton } from "@/components/Shared/LoadingButton";
import { notify } from "@/components/Shared/Snackbar/snackbarStore";
import {
  BANNER_TYPE,
  BannerConfiguration,
  BannerType,
} from "@/models/BannerConfiguration";
import {
  useCreateBannerConfiguration,
  useGetBannerConfigurations,
  useUpdateBannerConfiguration,
} from "@/hooks/api/useBannerConfigurations";
import { ConfigField } from "./ConfigField";
import { selectSlotProps } from "./configFieldUtils";

// 36px between fields; no BC Design token has this value.
const FIELD_SPACING = 4.5;

const bannerTypeOptions = Object.values(BANNER_TYPE).map((value) => ({
  value,
  label: value === BANNER_TYPE.NONE ? "No background" : value,
}));

const bannerSchema = yup.object().shape({
  banner_type: yup
    .string()
    .oneOf(Object.values(BANNER_TYPE))
    .required("Type is required."),
  content: yup.string().required("Content is required."),
  is_active: yup.boolean().required(),
});

type BannerFormValues = {
  banner_type: BannerType;
  content: string;
  is_active: boolean;
};

const EMPTY_HTML_PATTERNS = ["", "<p></p>", "<p><br></p>"];

/**
 * Extract the human-readable text from an HTML string using the browser's DOM
 * parser rather than a regex. A regex like `/<[^>]*>/g` only strips tags in a
 * single pass, so crafted input (e.g. `<scr<p></p>ipt>`) can reassemble into a
 * live tag after one replacement. Parsing to a document and reading
 * `textContent` never reconstructs markup, so it is a safe way to test for
 * "visually empty" content.
 */
const extractTextContent = (html: string) => {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return doc.body.textContent ?? "";
};

const isEmptyHtml = (html: string) => {
  const trimmed = html.trim();
  return (
    EMPTY_HTML_PATTERNS.includes(trimmed) ||
    extractTextContent(trimmed).trim().length === 0
  );
};

export const BannerConfigurationForm = () => {
  const { data: banners, isLoading } = useGetBannerConfigurations();
  const activeBanner: BannerConfiguration | undefined = banners?.[0];

  const [saving, setSaving] = useState(false);

  const defaultValues = useMemo<BannerFormValues>(
    () => ({
      banner_type: activeBanner?.banner_type ?? BANNER_TYPE.INFO,
      content: activeBanner?.content ?? "",
      is_active: activeBanner?.is_active ?? false,
    }),
    [activeBanner],
  );

  const methods = useForm<BannerFormValues>({
    resolver: yupResolver(bannerSchema),
    mode: "onSubmit",
    values: defaultValues,
  });

  const { handleSubmit, control, setValue } = methods;

  const { mutate: createBanner } = useCreateBannerConfiguration();
  const { mutate: updateBanner } = useUpdateBannerConfiguration();

  const handleEditorChange = (_editorState: EditorState, editor: Editor) => {
    editor.read(() => {
      const html = $generateHtmlFromNodes(editor);
      setValue("content", isEmptyHtml(html) ? "" : html, {
        shouldValidate: false,
      });
    });
  };

  const onSuccess = () => {
    setSaving(false);
    notify.success("Banner configuration saved successfully");
  };

  const onError = () => {
    setSaving(false);
    notify.error("Failed to save banner configuration");
  };

  const onSubmit = (values: BannerFormValues) => {
    setSaving(true);
    const payload = {
      banner_type: values.banner_type,
      content: values.content,
      is_active: values.is_active,
    };

    if (activeBanner) {
      updateBanner(
        { bannerId: activeBanner.id, data: payload },
        { onSuccess, onError },
      );
    } else {
      createBanner({ data: payload }, { onSuccess, onError });
    }
  };

  if (isLoading) {
    return null;
  }

  return (
    <FormProvider {...methods}>
      <form onSubmit={handleSubmit(onSubmit)}>
        <Stack spacing={FIELD_SPACING}>
          <ConfigField name="banner_type" label="Type">
            {(field) => (
              <ControlledSelect
                name="banner_type"
                placeholder="Select a banner type"
                clearable={false}
                options={bannerTypeOptions}
                helperText=""
                slotProps={selectSlotProps(field)}
                fullWidth
              />
            )}
          </ConfigField>
          <ConfigField name="content" label="Content" fullWidth>
            {({ labelId, describedBy }) => (
              // The shared editor takes no id or aria props, so the group carries the label.
              <Box role="group" aria-labelledby={labelId} aria-describedby={describedBy || undefined}>
                <Controller
                  control={control}
                  name="content"
                  render={({ fieldState }) => (
                    <LexicalEditor
                      placeholder="Enter the banner content"
                      defaultHtml={defaultValues.content}
                      onChange={handleEditorChange}
                      isAdvanced
                      errorMsg={fieldState.error?.message}
                      height="220px"
                    />
                  )}
                />
              </Box>
            )}
          </ConfigField>
          <ConfigField
            name="is_active"
            label="Show banner"
            helperText="Shows the banner on the public welcome page."
          >
            {({ labelId, describedBy }) => (
              <Controller
                control={control}
                name="is_active"
                render={({ field }) => (
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <Switch
                      checked={field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                      color="primary"
                      slotProps={{
                        input: {
                          "aria-labelledby": labelId,
                          "aria-describedby": describedBy || undefined,
                        },
                      }}
                    />
                    <span>{field.value ? "On" : "Off"}</span>
                  </Stack>
                )}
              />
            )}
          </ConfigField>
          <Box>
            <LoadingButton
              type="submit"
              variant="contained"
              color="secondary"
              loading={saving}
            >
              Save
            </LoadingButton>
          </Box>
        </Stack>
      </form>
    </FormProvider>
  );
};
