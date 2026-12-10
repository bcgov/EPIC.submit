# Package type configuration

Staff with the `full_access` role manage package types from **Configurations → Package Types**
(`/staff/configurations/package-types`) and the phases they depend on from **Configurations → Phases**
(`/staff/configurations/phases`). The Banner tab on the same page is unchanged.

## What you can do

| Action | Where |
|---|---|
| List every package type with its phase range, flags and how many packages use it | Package Types tab |
| Create a package type | **New package type** |
| Edit a package type | **Edit** on a row |
| Choose, order and mark item types as required | Item types section of the form |
| Create an item type | **New item type** in the item types section |
| Set the upload layout of a document upload item type | **Configure upload** on an item row |
| Change the submission method of an unused item type | **Change method** on an item row |
| Export a package type to a file | **Export JSON** at the bottom of the edit form |
| Import a file exported from another environment | **Import** on the package types list |

## How identity works

A package type is identified by its **name plus start and end phase**. Phases and item types are
chosen by name, never by id, because ids differ between environments. Export files use the same names
(see [Export and import](#export-and-import)).

The name of a package type and the name and submission method of an item type cannot change after
creation. Some names carry built-in behavior in the application (for example `IPD` and
`Additional Information`).

## Phases

A package type is offered while a work is in its **start phase or its end phase**. Both phases must
have submissions enabled (`enable_submit`), otherwise the package type is not offered and the form
shows a warning with an **Enable submissions** button for each phase that is off.

`enable_submit` gates more than package types. For a phase it decides whether works in it are eligible
for onboarding in EPIC.submit, which package types are offered, and whether mandatory packages are
created. The **Phases** tab lists every active phase with the works currently in it and the package types
that use it, and turns submissions on or off with a confirmation that shows those counts. Turning a phase
off keeps the packages that already exist. Phases themselves still come from EPIC.track; this page only
changes the submissions flag. Package types that are not tied to a phase range (for example Management Plan) can be
edited but never get a phase range from this page.

A package type marked **mandatory** is created for a work when the work enters one of its phases.
Works that are already in the phase receive it on their next phase sync.
Mandatory package types are the official EA packages (IPD, DPD, Application, Revised Application):
proponents confirm in a modal before submitting them. Marking another package type mandatory adds that
confirmation to it as well.

## What is locked once packages exist

When at least one package uses a package type, the API refuses to change:

- the approval type and the versioning setting
- the phase range
- the removal of an item type that existing packages already contain

Titles, the phase label, the success message, the mandatory flag, required flags, the order of item
types and adding item types stay editable. Existing packages keep the items they were created with.

The `Management Plan` and `IEM` package types also keep their item types at all times, because their
submission flow is coded in the application. Only the order of their item types can change; the API
returns 409 for anything else.

## Submission method

The submission method (document upload or form) of an item type can change only while **no package
contains the item type** (`item_count` is 0); otherwise the API returns 409. Built-in item types
(Management Plan, IEM Terms of Engagement, Consultation Record(s)) keep their method. Switching to a form
removes the upload layout; switching to document upload starts with a single main section. The change
applies to every package type that uses the item type.

## Upload layouts

Each document upload item type can store an upload layout: an optional title and introduction, and up
to six sections. A section has a role (a file in a **main** section completes the item, **supporting** files do not),
a label (shown exactly as typed, with no "Upload" prefix), an optional table header and description,
and a storage folder. A section can also set two file rules: `accepted_file_types` (extensions without a
dot, such as `pdf`, at most 20) and `max_file_size_mb` (a whole number from 1 to 500). Blank means the
platform default (pdf, doc, docx, xls, xlsx and 500 MB). Both are stored and enforced per section.
A section can also set `max_files` (a whole number from 1 to 20, blank means no limit) and an optional
`max_files_message` shown when more files are added.

**Built-in layouts.** The `Management Plan`, `IEM Terms of Engagement` and `Consultation Record(s)` item types (the last is shared by both the Management Plan and IEM package types) keep the layout coded
in their proponent and update forms (a main section in `management_plans` or `iems`, plus
`supporting_documents`, each main section limited to one file; Consultation Record is one main section in `consultation_records`). The UI shows them read-only ("View upload
layout") and `PUT /item-types/{id}` returns 409 for them. The list of names is
`BUILT_IN_LAYOUT_ITEM_TYPES` in `item_type_admin_service.py`; the layouts shown are in
`builtInUploadLayouts.ts` and must be kept in step with the forms.

- At least one section must be `main`. Folders must be unique; the folder identifies a section, so there is no separate key (a `key` in older files is ignored).
- Folders are lowercase letters, digits and underscores. `submissions` and `internal_staff_documents` are reserved. The report folders `reports` and `report_supporting_documents`
  are allowed, because report package types store their documents there.
- Text is plain text; `<` and `>` are not allowed.
- Once documents were uploaded to a folder, the layout must keep a section for that folder with the
  same role, and a layout that documents rely on cannot be removed.
- An item type is shared by every package type that uses it, so a change applies to all of them.

The layout is stored with the item type. Every document upload item type except the built-in ones renders
from its saved layout, on the proponent first submission, the proponent update form and the staff view.
A null layout shows an "Upload not configured" message instead of an upload screen, so save the layout for
Initial Project Description, Engagement Plan, Upload Files/Documents and Early Engagement Checklist in every
environment before deploying this change.

What the screens do with a layout:
- The **introduction** is rich text (bold, italic, lists and links, edited with the same editor as the banner).
  It shows above the section title on the first submission, update and staff screens. Links open in a new
  tab. It is stored as HTML (up to 5000 characters, markup included) and sanitized with the banner allowlist
  every time it is displayed, so scripts, event handlers, styles and `javascript:` links are removed. A plain-text
  introduction saved before this change still shows, with its line breaks.
- The title (default "Document(s) Upload") shows above the sections. Section labels show exactly as
  typed, and the description keeps its line breaks. The "Must be an unlocked PDF" and tracked-changes lines
  are no longer added automatically; write them in the description.
- `accepted_file_types` and `max_file_size_mb` are enforced per section, for dropped files, added files and
  replaced files. Blank means pdf, doc, docx, xls, xlsx and 500 MB.
- Saving never blocks. The item is saved as completed when at least one main section has a file. Otherwise it
  keeps its status, and a completed item drops back to partially completed. Whether the item is required
  stays with the package type (`is_required`), and the server checks it when the item is completed.
- Staff see the documents of each section read-only, with Request Update. Staff do not upload here.
- **Reports.** The add-document pages for Regulated Parties and EAO staff take their upload sections from the
  upload layout of the report package's item type (`items[0].type.upload_config`). The first **main** section is
  the report upload and the first **supporting** section is the supporting upload; each section's folder is where
  its documents are stored, so keep `reports` and `report_supporting_documents` for existing reports. Labels,
  descriptions, file types and size limits come from the sections. Anything a section leaves blank, and the
  whole layout when none is saved, falls back to the built-in values in `reportUpload.ts` (primary pdf only,
  supporting pdf/doc/docx/xls/xlsx, 500 MB, "Upload Report", "Upload Supporting Documents"). A notification
  report (Compliance Notification, Project Status Notification) always shows "Upload Notification" for the
  primary section, whatever the label. Files are still held in the browser and uploaded on submit, so the
  required "Please upload a document." message and the Date Received field work as before.
- **Geospatial.** The Geospatial Information item type keeps its own screens (map preview, GIS validation,
  approve and reject), but their text comes from the saved layout. The first **main** section supplies the label
  (shown as typed), table header and description, and the layout title replaces "Geospatial File(s) Upload".
  The text above the title on the proponent, update and staff screens is the layout **introduction** only; there is
  no built-in paragraph, so save the Spatial Data Submission Guideline text and link there. The map preview has
  its own fixed guidance (`MapPreviewGuidelines`, link from `VITE_GEO_DOC_URL`) asking the proponent to review the
  guideline and re-upload; it does not come from the configuration.
  Without a saved layout the built-in text stays, so the screens never show "Upload not configured". The folder
  (`geospatial`), the accepted file types (shp, zip) and the 20 MB limit are fixed in the application, because
  GIS processing depends on them; `accepted_file_types` and `max_file_size_mb` in a Geospatial layout are
  ignored. Only the Geospatial Information item type can use the `geospatial` folder; the API refuses it for any
  other item type (422).
- Item type screens and report pages share one section look (`UploadSectionView`): heading, description,
  dropzone, and the "Accepted file types / Max file size" caption.
- The Early Engagement Checklist has no screen of its own any more. Its guidelines paragraph and the link to the
  Early Engagement Guide (PDF) belong in its **introduction**; until that is saved, the checklist shows no
  guidelines text. An item type that needs a custom screen, like Geospatial, is added to the maps in
  `ProponentItemForm.tsx` and `StaffItemForm.tsx`.
- The "(optional)" label in the proponent's package table follows the package type's **required** switch
  (`is_required`) for every item type. Turn it off for the Early Engagement Checklist (and any other optional item)
  in the package type's item list.

## Export and import

**Export JSON** downloads the saved configuration of one package type as
`package-type-<name>-<start phase>[-<end phase>].json`. The file holds no database ids:

```json
{
  "format": "epic-submit.package-type",
  "version": 1,
  "package_type": {
    "name": "DPD",
    "title": "Detailed Project Description",
    "phase_label": "Readiness Decision",
    "approval_type": "B",
    "versioning_enabled": false,
    "mandatory": true,
    "success_message": "...",
    "phase_range": {
      "ea_act_name": "EA Act (2018)",
      "work_type_name": "Assessment",
      "start_phase_name": "DPD Development (Proponent Time)",
      "end_phase_name": "Readiness Decision"
    },
    "item_types": [
      {"name": "Table of Responses", "submission_method": "DOCUMENT_UPLOAD", "is_required": true,
       "upload_config": {"kind": "document_upload", "sections": ["..."]}}
    ]
  }
}
```

**Import** in the target environment first runs a dry run and shows what would change; nothing is saved
until you confirm. On import:

- Phases are resolved by EA Act, work type and phase name (display name first, then name). An unknown
  phase stops the import.
- The package type is matched by name plus the resolved start and end phase. A match is updated; otherwise
  a new package type is created.
- Item types are matched by name. A missing item type is created with the layout from the file. An existing
  one takes the submission method from the file if no package contains it yet (otherwise the import stops
  with 409); its layout is replaced when it differs.
- The same guard rails as the edit screen apply: locked settings, item types that packages contain, folders
  that hold documents, and the fixed item types of Management Plan and IEM. Any refusal rolls back the
  whole import.
- Built-in layouts (Management Plan, IEM Terms of Engagement, Consultation Record(s)) are never exported or
  overwritten; the dialog warns if a file carries one.
- Phase `enable_submit` flags are not part of the file. Check the Phases tab in the target environment.

## API

All endpoints require `full_access` and are mounted under `/api/staff`.

| Method and path | Purpose |
|---|---|
| `GET /package-types` | List with phase names, flags and counts |
| `GET /package-types/{id}` | Detail with ordered item types and what is locked |
| `GET /package-types/lookups` | EA Acts, work types, phases, item types and approval types |
| `POST /package-types` | Create (upsert by name and phase range); restricted to `full_access` |
| `PUT /package-types/{id}` | Partial update; omitted fields keep their value |
| `GET /package-types/{id}/export` | Export file of the package type, identified by names |
| `POST /package-types/import[?dry_run=true]` | Apply an export file; a dry run reports the changes and saves nothing |
| `GET /track-phases` | Active phases with works in the phase and package types using it |
| `PUT /track-phases/{id}` | Turn submissions on or off for a phase (`{"enable_submit": true}`) |
| `GET /item-types` | Item types with the package types that use them and the folders holding documents |
| `POST /item-types` | Create an item type, optionally with an upload layout |
| `PUT /item-types/{id}` | Change the submission method (unused item types only) and/or the upload layout |

A token without the required role is answered with 401 by the staff role guard, like the banner endpoints.
