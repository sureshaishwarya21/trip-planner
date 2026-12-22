import { expect, test } from "@playwright/test";

// The keep-alive job runs once per deploy; one project is enough.
test.describe("keep-alive job", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "phone", "runs once, on the phone project");
  });

  test("rejects requests without the cron secret", async ({ request }) => {
    const res = await request.get("/api/keep-alive");
    expect(res.status()).toBe(401);
  });

  test("queries the database with the cron secret", async ({ request }) => {
    const res = await request.get("/api/keep-alive", {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, waitlistDeleted: expect.any(Number) });
  });
});
