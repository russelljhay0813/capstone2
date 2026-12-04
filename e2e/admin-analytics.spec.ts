import { expect, test, type Page } from "@playwright/test";

const analytics = {
  totalStudents: 191,
  activeFaculty: 17,
  registrars: 2,
  subjectOfferings: 1126,
  studentsByProgram: [
    { program: "Diploma in Hospitality Services and Technology", count: 39 },
    { program: "Diploma in Tourism and Travel Services", count: 38 },
    { program: "Diploma in Multimedia Arts and Design", count: 38 },
    {
      program: "Diploma in Industrial Education (Major in Hotel and Restaurant Services)",
      count: 38,
    },
    {
      program: "Diploma in Industrial Education (Major in Multimedia Arts and Design)",
      count: 38,
    },
    { program: "Unassigned", count: 0 },
  ],
  studentsByYearLevel: [
    { yearLevel: "1st Year", count: 48 },
    { yearLevel: "2nd Year", count: 47 },
    { yearLevel: "3rd Year", count: 46 },
    { yearLevel: "4th Year", count: 45 },
    { yearLevel: "Unassigned", count: 5 },
  ],
  approvedNotEnrolledByYearLevel: [
    { yearLevel: "1st Year", count: 0 },
    { yearLevel: "2nd Year", count: 0 },
    { yearLevel: "3rd Year", count: 0 },
    { yearLevel: "4th Year", count: 0 },
    { yearLevel: "Unassigned", count: 0 },
  ],
  studentEnrollmentSummary: {
    enrolled: 191,
    approvedNotEnrolled: 0,
    activeNotEnrolled: 0,
    pendingRegistrations: 10,
  },
  academicYear: "2025-2026",
  semester: "First Semester",
};

async function signInAs(page: Page, role: "admin" | "registrar") {
  await page.route("**/api/notifications**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/api/dashboard/admin", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        totalStudents: 191,
        activeFaculty: 17,
        activeOfferings: 1126,
        pendingApplications: 10,
      }),
    }),
  );
  await page.route("**/api/dashboard/registrar", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        pendingApplications: 10,
        approvedStudents: 191,
        pendingEnrollments: 0,
        activeStudents: 191,
        totalSubjects: 1126,
        assignedFaculty: 17,
        programsOffered: 5,
        eligibleReenrollment: 0,
        recentActivities: [],
      }),
    }),
  );
  await page.addInitScript((userRole) => {
    window.localStorage.setItem(
      "piat-auth-user",
      JSON.stringify({
        id: `e2e-${userRole}`,
        userId: `e2e-${userRole}`,
        name: "Analytics Test",
        email: "analytics@example.test",
        role: userRole,
        status: "active",
        token: `e2e-${userRole}-token`,
        firstName: "Analytics",
        lastName: "Test",
      }),
    );
  }, role);
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(new RegExp(`/dashboard/${role}$`));
}

async function openAnalytics(page: Page) {
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/admin\/analytics$/);
}

test("administrator sees database-backed analytics and values persist after refresh", async ({
  page,
}) => {
  await signInAs(page, "admin");

  const requests: string[] = [];
  await page.route("**/api/dashboard/analytics", async (route) => {
    requests.push(route.request().headers().authorization ?? "");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(analytics),
    });
  });

  await openAnalytics(page);
  await expect(page.getByRole("heading", { name: "Analytics" })).toBeVisible();
  await expect(page.getByText("Total Students", { exact: true })).toBeVisible();
  for (const value of ["191", "17", "2", "1126", "39", "0"]) {
    await expect(page.getByText(value, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText("38", { exact: true })).toHaveCount(4);
  for (const program of analytics.studentsByProgram) {
    await expect(page.getByText(program.program, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Students by Year Level" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Currently Enrolled" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Approved, Not Yet Enrolled" })).toBeVisible();
  await expect(page.getByText("Approved, not enrolled", { exact: true })).toBeVisible();
  await expect(page.getByText("Pending profiles (all terms)", { exact: true })).toBeVisible();
  for (const yearLevel of analytics.studentsByYearLevel) {
    await expect(page.getByText(yearLevel.yearLevel, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(String(yearLevel.count), { exact: true })).toBeVisible();
  }
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every((authorization) => authorization === "Bearer e2e-admin-token")).toBe(true);

  const initialRequestCount = requests.length;
  await page.reload();
  await expect(page.getByText("1126", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Diploma in Hospitality Services and Technology", { exact: true }),
  ).toBeVisible();
  expect(requests.length).toBeGreaterThan(initialRequestCount);
  expect(requests.every((authorization) => authorization === "Bearer e2e-admin-token")).toBe(true);
});

test("admin user list can navigate, search all accounts, and show student enrollment details", async ({
  page,
}) => {
  await signInAs(page, "admin");
  const users = Array.from({ length: 123 }, (_, index) => {
    const number = index + 1;
    return {
      id: `student-user-${number}`,
      userId: `student-user-${number}`,
      username: `student${number}@example.test`,
      email: `student${number}@example.test`,
      firstName: `Student${String(number).padStart(3, "0")}`,
      lastName: "Test",
      role: "student",
      status: number % 2 === 0 ? "inactive" : "active",
      createdAt: number,
      studentId: `STD2026-${String(number).padStart(4, "0")}`,
      program: number === 123 ? "Verified Test Program" : null,
      yearLevel: number === 123 ? "4th Year" : null,
      semester: number === 123 ? "First Semester" : null,
      academicYear: number === 123 ? "2025-2026" : null,
      section: number === 123 ? "Section A" : null,
    };
  });
  await page.route("**/api/users?limit=all", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: users }),
    }),
  );

  await page.getByRole("link", { name: "Users", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/admin\/users$/);
  await expect(page.getByText("123 student accounts total", { exact: false })).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await page.getByRole("button", { name: "Next users page" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(25);

  await page.getByPlaceholder("Search users").fill("STD2026-0123");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.getByText("Student123 Test")).toBeVisible();
  await page.getByRole("button", { name: "View details" }).click();
  await expect(page.getByText("Verified Test Program", { exact: true })).toBeVisible();
  await expect(page.getByText("Section A", { exact: true })).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close", exact: true })
    .first()
    .click();

  await page.getByPlaceholder("Search users").fill("");
  await page.getByLabel("Filter by role").selectOption("student");
  await page.getByLabel("User status").selectOption("inactive");
  await expect(page.locator("tbody tr")).toHaveCount(25);
  await page.getByLabel("Rows per page").selectOption("50");
  await expect(page.locator("tbody tr")).toHaveCount(50);
  await page.getByLabel("Rows per page").selectOption("100");
  await expect(page.locator("tbody tr")).toHaveCount(61);
  await page.getByLabel("Rows per page").selectOption("all");
  await expect(page.locator("tbody tr")).toHaveCount(61);
});

test("non-administrator cannot open or fetch analytics directly", async ({ page }) => {
  await signInAs(page, "registrar");

  const analyticsRequests: string[] = [];
  await page.route("**/api/dashboard/analytics", async (route) => {
    analyticsRequests.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(analytics),
    });
  });

  await expect(page.getByRole("link", { name: "Analytics", exact: true })).toHaveCount(0);
  await page.goto("/dashboard/admin/analytics", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("alert")).toHaveText(
    "Administrator access is required to view analytics.",
  );
  await expect(page.getByText("1126", { exact: true })).toHaveCount(0);
  expect(analyticsRequests).toHaveLength(0);
});

test("analytics API errors are visible rather than replaced with zero values", async ({ page }) => {
  await signInAs(page, "admin");
  await page.route("**/api/dashboard/analytics", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "Analytics temporarily unavailable" }),
    }),
  );

  await openAnalytics(page);
  await expect(page.getByRole("alert")).toHaveText(
    "Unable to load analytics: Analytics temporarily unavailable",
  );
  await expect(page.getByText("Unavailable", { exact: true })).toHaveCount(18);
  await expect(page.getByText("Program distribution is unavailable.")).toBeVisible();
});
