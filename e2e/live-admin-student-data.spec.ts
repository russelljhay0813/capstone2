import { expect, test } from "@playwright/test";

const adminToken = process.env.PIAT_LIVE_ADMIN_TOKEN;
const facultyToken = process.env.PIAT_LIVE_FACULTY_TOKEN;
const liveTokens = adminToken && facultyToken ? { admin: adminToken, faculty: facultyToken } : null;

test("live admin API and UI expose all student accounts and configured-term analytics", async ({
  page,
}) => {
  test.skip(!liveTokens, "Live database verification tokens are not configured.");
  if (!liveTokens) return;

  await page.addInitScript((token) => {
    window.localStorage.setItem(
      "piat-auth-user",
      JSON.stringify({
        id: "live-verification-admin",
        name: "Live Verification",
        email: "live-verification@example.test",
        role: "admin",
        token,
      }),
    );
  }, liveTokens.admin);

  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/dashboard\/admin$/);

  const liveData = await page.evaluate(async () => {
    const user = JSON.parse(window.localStorage.getItem("piat-auth-user") || "{}");
    const response = await fetch("/api/users?role=student&limit=all", {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    const payload = await response.json();
    return {
      status: response.status,
      total: payload.total,
      length: payload.data?.length,
      lastStudentId: payload.data?.[payload.data.length - 1]?.studentId,
    };
  });
  expect(liveData.status).toBe(200);
  expect(liveData.total).toBe(liveData.length);
  expect(liveData.lastStudentId).toBeTruthy();

  await page.getByRole("link", { name: "Users", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/admin\/users$/);
  await page.getByLabel("Filter by role").selectOption("student");
  await expect(
    page.getByText(`${liveData.total} student accounts total`, { exact: false }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(25);

  const pageCount = Math.ceil(liveData.total / 25);
  for (let currentPage = 2; currentPage <= pageCount; currentPage += 1) {
    await page.getByRole("button", { name: "Next users page" }).click();
    await expect(
      page.getByText(`Page ${currentPage} of ${pageCount}`, { exact: true }),
    ).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(
      Math.min(25, liveData.total - (currentPage - 1) * 25),
    );
  }
  await expect(page.getByRole("button", { name: "Next users page" })).toBeDisabled();

  await page.getByLabel("Rows per page").selectOption("50");
  await expect(page.locator("tbody tr")).toHaveCount(Math.min(50, liveData.total));
  await page.getByLabel("Rows per page").selectOption("100");
  await expect(page.locator("tbody tr")).toHaveCount(Math.min(100, liveData.total));
  await page.getByLabel("Rows per page").selectOption("all");
  await expect(page.locator("tbody tr")).toHaveCount(liveData.total);
  await page.getByLabel("Rows per page").selectOption("25");

  await page.getByPlaceholder("Search users").fill(liveData.lastStudentId);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "View details" }).click();
  await expect(page.getByText("Not yet assigned", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("dialog").getByText("Student Details")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .first()
    .click();

  await page.getByPlaceholder("Search users").fill("");
  await page.getByLabel("Filter by role").selectOption("student");
  await page.getByLabel("User status").selectOption("active");
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await page.getByLabel("User status").selectOption("inactive");
  await expect(page.locator("tbody tr")).toHaveCount(0);

  const unauthenticated = await page.request.get("/api/users?role=student&limit=all");
  expect(unauthenticated.status()).toBe(401);
  const facultyDenied = await page.request.get("/api/users?role=student&limit=all", {
    headers: { Authorization: `Bearer ${liveTokens.faculty}` },
  });
  expect(facultyDenied.status()).toBe(403);
  const analyticsDenied = await page.request.get("/api/dashboard/analytics", {
    headers: { Authorization: `Bearer ${liveTokens.faculty}` },
  });
  expect(analyticsDenied.status()).toBe(403);

  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Students by Year Level" })).toBeVisible();
  const analytics = await page.evaluate(async () => {
    const user = JSON.parse(window.localStorage.getItem("piat-auth-user") || "{}");
    const response = await fetch("/api/dashboard/analytics", {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    return { status: response.status, payload: await response.json() };
  });
  expect(analytics.status).toBe(200);
  expect(analytics.payload.academicYear).toBe("2025-2026");
  expect(analytics.payload.semester).toBe("First Semester");
  expect(
    analytics.payload.studentsByYearLevel.reduce(
      (total: number, entry: { count: number }) => total + entry.count,
      0,
    ),
  ).toBe(analytics.payload.studentEnrollmentSummary.enrolled);
  expect(
    analytics.payload.approvedNotEnrolledByYearLevel.reduce(
      (total: number, entry: { count: number }) => total + entry.count,
      0,
    ),
  ).toBe(analytics.payload.studentEnrollmentSummary.approvedNotEnrolled);
  expect(
    analytics.payload.studentEnrollmentSummary.enrolled +
      analytics.payload.studentEnrollmentSummary.approvedNotEnrolled +
      analytics.payload.studentEnrollmentSummary.activeNotEnrolled,
  ).toBe(analytics.payload.totalStudents);
  expect(analytics.payload.studentEnrollmentSummary).toMatchObject({
    enrolled: 0,
    approvedNotEnrolled: 170,
    activeNotEnrolled: 0,
    pendingRegistrations: 10,
  });
  expect(analytics.payload.approvedNotEnrolledByYearLevel).toEqual([
    { yearLevel: "1st Year", count: 0 },
    { yearLevel: "2nd Year", count: 0 },
    { yearLevel: "3rd Year", count: 0 },
    { yearLevel: "4th Year", count: 0 },
    { yearLevel: "Unassigned", count: 170 },
  ]);
  await expect(page.getByRole("heading", { name: "Currently Enrolled" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Approved, Not Yet Enrolled" })).toBeVisible();

  const yearLevelGroups = [
    {
      heading: "Currently Enrolled",
      entries: analytics.payload.studentsByYearLevel as Array<{
        yearLevel: string;
        count: number;
      }>,
    },
    {
      heading: "Approved, Not Yet Enrolled",
      entries: analytics.payload.approvedNotEnrolledByYearLevel as Array<{
        yearLevel: string;
        count: number;
      }>,
    },
  ];
  for (const group of yearLevelGroups) {
    const panel = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: group.heading }) });
    for (const entry of group.entries) {
      const label = panel.getByText(entry.yearLevel, { exact: true });
      await expect(label).toBeVisible();
      await expect(
        label.locator("xpath=../../..").getByText(String(entry.count), { exact: true }),
      ).toBeVisible();
    }
  }
});
