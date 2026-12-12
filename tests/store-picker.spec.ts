import { expect, test } from "@playwright/test";

test("nearby stores are ordered by distance and the selected menu starts a session", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({
    latitude: 34.7150862,
    longitude: 135.5467585,
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "セッションを作る" }),
  ).toBeVisible();
  await expect(page.locator("section.hero")).toHaveCount(0);
  await page.getByRole("button", { name: "店舗を選ぶ" }).click();
  await page.getByRole("button", { name: "現在地から探す" }).click();
  const options = page.locator(".branch-option");
  await expect(options.first()).toContainText("関目店");
  await expect(options.first()).toContainText("0.0 km");
  const distances = (
    await page.locator(".branch-list .distance").allTextContents()
  ).map(parseFloat);
  expect(distances.length).toBeGreaterThan(1);
  expect(distances).toEqual([...distances].sort((a, b) => a - b));
  await options.first().click();
  await page.getByLabel("あなたの表示名").fill("近くの参加者");
  await page
    .getByRole("button", { name: "この店舗でセッションを開始" })
    .click();
  await expect(page.getByRole("heading", { name: "関目店の卓" })).toBeVisible();
});

test("location denial keeps name and area search usable, including for a new store", async ({
  page,
  context,
}) => {
  await context.grantPermissions([]);
  await page.goto("/");
  await page.getByRole("button", { name: "店舗を選ぶ" }).click();
  await page.getByRole("button", { name: "現在地から探す" }).click();
  await expect(
    page.getByText(/位置情報の利用が許可されていません/),
  ).toBeVisible();
  const input = page.getByRole("searchbox", { name: "店名・地名" });
  await input.fill("この名前の店舗はありません");
  await expect(page.getByText(/該当する店舗がありません/)).toBeVisible();
  await input.fill("大阪府　いけだ");
  const result = page.locator(".branch-option").filter({ hasText: "池田店" });
  await expect(result).toContainText("大阪府池田市");
  let imports = 0;
  await page.route("**/api/stores", async (route) => {
    const { storeId, categories } = route.request().postDataJSON();
    expect(storeId).toBe("22");
    imports++;
    if (imports === 1)
      await route.fulfill({ json: { needsCategories: ["季節の一品"] } });
    else {
      expect(categories).toEqual({ 季節の一品: "side" });
      await route.fulfill({
        json: {
          id: "22",
          name: "池田店",
          updated: "2026-12-12",
          source: "https://www.akindo-sushiro.co.jp/menu/menu_detail/?s_id=22",
          count: 1,
        },
      });
    }
  });
  await result.click();
  await page.getByLabel("季節の一品").selectOption("side");
  await page.getByRole("button", { name: "この店舗を選ぶ" }).click();
  await expect(
    page.getByRole("button", { name: "店舗を変更：池田店" }),
  ).toBeVisible();
  expect(imports).toBe(2);
});
