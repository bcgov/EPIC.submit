import { test, expect } from "../../fixtures/db.fixtures";
import { SubmissionPackagePage } from "../../pages/submissions";

test("a proponent starts a required plan from its project card", async ({
  authenticatedProponentWithProject,
}) => {
  const { page, accountProjectId } = authenticatedProponentWithProject;
  const card = page.getByTestId(`project-${accountProjectId}`);
  const pendingPlans = card.getByRole("table", { name: "Not started plans" });
  const plan = pendingPlans.getByRole("link").first();
  await expect(plan).toBeVisible();
  // A condition can share a plan name with another condition on this card.
  const href = await plan.getAttribute("href");
  await plan.click();

  await expect(
    page.getByRole("radio", { name: "Yes, this information is correct" }),
  ).toBeChecked();
  await page.getByRole("button", { name: "Create Submission" }).click();

  const packagePage = new SubmissionPackagePage(page);
  await packagePage.verifyPackageCreated();
  const packageId = packagePage.getPackageIdFromUrl();
  await page.goto(`/proponent/projects/${accountProjectId}`);
  await expect(pendingPlans).toBeVisible();
  await expect
    .poll(() =>
      pendingPlans
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
    )
    .not.toContain(href);
  const activeRow = card.getByTestId(`package-row-${packageId}`);
  await expect(activeRow.getByText("New", { exact: true })).toBeVisible();
  await activeRow.locator("a").click();
  await expect(page).toHaveURL(
    `/proponent/projects/${accountProjectId}/submission-packages/${packageId}`,
  );
});
