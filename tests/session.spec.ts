import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Session, categoryIds, yen } from "../src/model";
const origin = "http://127.0.0.1:18788";
function post(request: APIRequestContext, url: string, data: object) {
  return request.post(url, { data, headers: { Origin: origin } });
}
test("two mobile browsers share rounds, single-person draws, receipts and cancellations", async ({
  page: host,
  browser,
}) => {
  const other = await browser.newContext({
    baseURL: origin,
    viewport: { width: 375, height: 812 },
    locale: "ja-JP",
  });
  const friend = await other.newPage();
  try {
    await host.goto("/");
    await host.getByRole("button", { name: "店舗を選ぶ" }).click();
    await host
      .getByRole("searchbox", { name: "店名・地名" })
      .fill("しんじゅくにしぐち");
    await host.getByRole("button", { name: /^新宿西口店 / }).click();
    await host.getByLabel("あなたの表示名").fill("幹事さん");
    await host
      .getByRole("button", { name: "この店舗でセッションを開始" })
      .click();
    await expect(
      host.getByRole("heading", { name: "新宿西口店の卓" }),
    ).toBeVisible();
    await host.getByRole("button", { name: "招待する" }).click();
    const invite = await host.getByLabel("参加用リンク").inputValue();
    await expect(
      host.getByRole("dialog").locator('svg[role="img"], svg').first(),
    ).toBeVisible();
    await host.getByRole("button", { name: "閉じる" }).click();
    await friend.goto(invite);
    await friend.getByLabel("あなたの表示名").fill("はな");
    await friend.getByRole("button", { name: "参加する" }).click();
    await expect(host.getByText("2人参加中")).toBeVisible();
    await friend.getByRole("button", { name: "全員分を回す" }).click();
    await expect(host.locator(".result-ticket")).toHaveCount(2);
    await expect(friend.locator(".result-ticket")).toHaveCount(2);
    const api = "/api/sessions/" + invite.split("/").at(-1);
    const view = async (): Promise<Session> =>
      (await friend.request.get(api)).json();
    const initial = await view();
    const me = initial.me;
    const mine = initial.rounds[0].assignments.find((a) => a.memberId === me)!;
    const theirs = initial.rounds[0].assignments.find(
      (a) => a.memberId !== me,
    )!;
    await host
      .getByRole("checkbox", { name: "幹事さん", exact: true })
      .uncheck();
    await host.getByRole("button", { name: "1人分を回す" }).click();
    await expect(friend.getByText("第2回", { exact: true })).toBeVisible();
    await expect(friend.locator(".skipped-ticket")).toContainText("幹事さん");
    const single = (await view()).rounds[1].assignments.find(
      (a) => a.memberId === me,
    )!;
    expect(single.memberId).toBe(me);
    expect(single).toMatchObject({ drinkBoost: true });
    await expect(
      friend.getByText("ソフトドリンク5倍", { exact: true }),
    ).toBeVisible();
    await friend.getByRole("button", { name: "履歴・合計" }).click();
    await expect(friend.locator(".rows li").first()).toContainText(
      "ソフトドリンク5倍",
    );
    let mineTotal = friend.getByRole("button", { name: /はな（あなた）/ });
    await expect(mineTotal).toContainText(yen(mine.price + single.price));
    await friend.locator(".rows li").first().getByRole("button").click();
    await friend
      .getByRole("dialog")
      .getByRole("button", { name: "取り消す", exact: true })
      .click();
    await expect(mineTotal).toContainText(yen(mine.price));
    await expect(friend.locator(".rows li.cancelled")).toContainText(
      "スキップ",
    );
    await host.getByRole("button", { name: "履歴・合計" }).click();
    await expect(
      host.getByRole("button", { name: /幹事さん（あなた）/ }),
    ).toContainText(yen(theirs.price));
    await expect(host.getByRole("button", { name: /はな/ })).toContainText(
      yen(mine.price),
    );
    await friend.reload();
    await expect(
      friend.getByRole("heading", { name: "新宿西口店の卓" }),
    ).toBeVisible();
    await friend.getByRole("button", { name: "メニュー設定" }).click();
    await expect(
      friend.getByRole("combobox", { name: "にぎりの倍率" }),
    ).toBeDisabled();
    await host.getByRole("button", { name: "メニュー設定" }).click();
    await host
      .getByRole("combobox", { name: "にぎりの倍率" })
      .selectOption("2");
    await expect(
      friend.getByRole("combobox", { name: "にぎりの倍率" }),
    ).toHaveValue("2");
    await host.getByRole("button", { name: "追加", exact: true }).click();
    const dialog = host.getByRole("dialog");
    await dialog.getByLabel("商品名").fill("店頭限定テスト寿司");
    await dialog.getByLabel("税込価格（円）").fill("350");
    await dialog.getByRole("button", { name: "保存する" }).click();
    await host
      .getByRole("textbox", { name: "商品名で検索" })
      .fill("店頭限定テスト寿司");
    const toggle = host.getByRole("switch", {
      name: "店頭限定テスト寿司を抽選対象にする",
    });
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(host.locator(".menu-list")).toContainText("品切れ");
    expect(
      await host.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await host.getByRole("link", { name: "ロビー", exact: true }).click();
    await expect(host.getByRole("link", { name: /新宿西口店/ })).toBeVisible();
  } finally {
    await other.close();
  }
});

test("a participant can delete their result and resume the same table after restarting the browser", async ({
  playwright,
  request,
}, testInfo) => {
  const created = await post(request, "/api/sessions", {
    storeId: "456",
    name: "幹事",
  });
  expect(created.status()).toBe(201);
  const host: Session = await created.json();
  const api = "/api/sessions/" + host.id;
  const directory = await mkdtemp(join(tmpdir(), "random-sushi-profile-"));
  const launch = () =>
    playwright.chromium.launchPersistentContext(directory, {
      baseURL: origin,
      channel: testInfo.project.use.channel,
      viewport: { width: 390, height: 844 },
    });
  let profile = await launch();
  try {
    const first = await profile.newPage();
    await first.goto("/s/" + host.id);
    await first.getByLabel("あなたの表示名").fill("あお");
    await first.getByRole("button", { name: "参加する" }).click();
    await first.getByRole("button", { name: "全員分を回す" }).click();
    await expect(first.locator(".result-ticket")).toHaveCount(2);
    const before: Session = await (await first.request.get(api)).json();
    const theirs = before.rounds[0].assignments.find(
      (a) => a.memberId === host.me,
    )!;
    assert.ok(!theirs.skipped);
    await first
      .getByRole("button", { name: "あおの結果を削除", exact: true })
      .click();
    await expect(first.locator(".skipped-ticket")).toContainText("あお");
    await expect(
      first.locator(".result-ticket").filter({ hasText: "幹事" }),
    ).toContainText(theirs.name);
    await first.getByRole("checkbox", { name: "幹事", exact: true }).uncheck();
    await first.getByRole("button", { name: "1人分を回す" }).click();
    await expect(first.getByText("第2回", { exact: true })).toBeVisible();
    const secondRound: Session = await (await first.request.get(api)).json();
    const active = secondRound.rounds[1].assignments.find(
      (a) => a.memberId === before.me,
    )!;
    assert.ok(!active.skipped);
    await profile.close();

    // Start a new browser process with its own on-disk cookies, like a normal relaunch.
    profile = await launch();
    const reopened = await profile.newPage();
    await reopened.goto("/");
    await reopened.getByRole("link", { name: /関目店.*あお.*再開/ }).click();
    await expect(
      reopened.locator(".result-ticket").filter({ hasText: "あお" }),
    ).toContainText(active.name);
    const resumed: Session = await (await reopened.request.get(api)).json();
    expect(resumed.me).toBe(before.me);
    expect(resumed.members).toHaveLength(2);
    await reopened.getByRole("button", { name: "履歴・合計" }).click();
    const mine = reopened.getByRole("button", { name: /あお（あなた）/ });
    await expect(mine).toContainText(yen(active.price));
    await expect(reopened.locator(".rows li.cancelled")).toHaveCount(1);
    await reopened.getByRole("button", { name: "抽選台" }).click();
    await reopened.getByRole("button", { name: /の結果を削除$/ }).click();
    await expect(reopened.locator(".skipped-ticket")).toHaveCount(2);
    await reopened.getByRole("button", { name: "履歴・合計" }).click();
    await expect(mine).toContainText(yen(0));
    await expect(reopened.getByRole("button", { name: /幹事/ })).toContainText(
      yen(theirs.price),
    );
    const shared: Session = await (await request.get(api)).json();
    expect(shared.rounds[1].assignments.every((a) => a.cancelled)).toBe(true);
  } finally {
    await profile.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("Worker and D1 preserve each round under concurrency and validate menu and member actions", async ({
  request,
  playwright,
}) => {
  await request.get("/api/lobby");
  const start = await post(request, "/api/sessions", {
    name: "幹事",
    storeId: "456",
  });
  expect(start.status()).toBe(201);
  const initial: Session = await start.json(),
    url = "/api/sessions/" + initial.id;
  const guest = await playwright.request.newContext({ baseURL: origin });
  try {
    const invitation = await (await guest.get(url)).json();
    expect(invitation.memberCount).toBe(1);
    expect(invitation.rounds).toBeUndefined();
    expect((await post(guest, url + "/draw", {})).status()).toBe(403);
    const joined: Session = await (
      await post(guest, url + "/join", { name: "友人" })
    ).json();
    expect(
      (
        await post(guest, url + "/weight", { category: "alcohol", value: 3 })
      ).status(),
    ).toBe(403);
    const doDraw = (id: string) =>
      post(request, url + "/draw", {
        requestId: id,
        target: "all",
        roundCount: 0,
      });
    for (const ids of [[], [joined.me, joined.me], [randomUUID()]]) {
      const invalid = await post(request, url + "/draw", {
        memberIds: ids,
        roundCount: 0,
        requestId: randomUUID(),
      });
      expect(invalid.status()).toBe(400);
    }
    const key = randomUUID();
    const same = await Promise.all([doDraw(key), doDraw(key)]);
    expect(same.map((r) => r.status())).toEqual([200, 200]);
    expect((await doDraw(randomUUID())).status()).toBe(409);
    const round = ((await same[0].json()) as Session).rounds[0];
    expect((await same[1].json()).rounds[0]).toEqual(round);
    expect(round.assignments).toHaveLength(2);
    const other = round.assignments.find((a) => a.memberId !== joined.me)!;
    expect(
      (await post(guest, url + "/cancel", { assignmentId: other.id })).status(),
    ).toBe(403);
    expect(
      (await post(guest, url + "/redraw", { assignmentId: other.id })).status(),
    ).toBe(403);
    assert.ok(!other.skipped);
    const stored = initial.items.find((i) => i.name === other.name)!;
    await post(request, url + "/item", {
      id: stored.id,
      name: "価格変更後",
      category: stored.category,
      price: 900,
    });
    const snapshot: Session = await (await request.get(url)).json();
    expect(snapshot.rounds[0].assignments).toEqual(round.assignments);
    const multi = await Promise.all(
      [request, guest].map((actor) =>
        post(actor, url + "/draw", {
          requestId: randomUUID(),
          target: "all",
          roundCount: 1,
        }),
      ),
    );
    expect(multi.map((r) => r.status()).sort()).toEqual([200, 409]);
    for (const category of categoryIds)
      expect(
        (await post(request, url + "/weight", { category, value: 0 })).status(),
      ).toBe(200);
    const payload = { requestId: randomUUID(), target: "all", roundCount: 2 };
    expect((await post(request, url + "/draw", payload)).status()).toBe(422);
    await post(request, url + "/weight", { category: "alcohol", value: 1 });
    const final: Session = await (
      await post(request, url + "/draw", payload)
    ).json();
    expect(final.rounds).toHaveLength(3);
    expect(
      final.rounds[2].assignments.every(
        (a) => !a.skipped && a.category === "alcohol",
      ),
    ).toBe(true);
    const noAlternative = await post(request, url + "/redraw", {
      assignmentId: final.rounds[2].assignments[0].id,
    });
    expect(noAlternative.status()).toBe(422);
    expect(
      (
        await request.get(url, {
          headers: { "If-None-Match": '"' + final.version + '"' },
        })
      ).status(),
    ).toBe(304);
  } finally {
    await guest.dispose();
  }
});

test("redraws respect disabled drinks and retain the original boost when re-enabled", async ({
  request,
}) => {
  const start = await post(request, "/api/sessions", {
    name: "幹事",
    storeId: "456",
  });
  const url = "/api/sessions/" + (await start.json()).id;
  const draw = await post(request, url + "/draw", {
    requestId: randomUUID(),
    roundCount: 0,
  });
  let entry = (await draw.json()).rounds[0].assignments[0];
  expect(entry.drinkBoost).toBe(true);
  for (const value of [0, 2]) {
    await post(request, url + "/weight", { category: "soft", value });
    const redraw = await post(request, url + "/redraw", {
      assignmentId: entry.id,
    });
    entry = (await redraw.json()).rounds[0].assignments[0];
    expect(entry.drinkBoost).toBe(value > 0);
    if (!value) expect(entry.category).not.toBe("soft");
  }
});

test("a named table draws a subset, replaces individual results and totals only active dishes", async ({
  page,
  playwright,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "店舗を選ぶ" }).click();
  await page.getByRole("button", { name: /^関目店 / }).click();
  await page.getByLabel("セッション名（任意）").fill("日曜の寿司会");
  await page.getByLabel("あなたの表示名").fill("赤");
  await page
    .getByRole("button", { name: "この店舗でセッションを開始" })
    .click();
  await expect(
    page.getByRole("heading", { name: "日曜の寿司会" }),
  ).toBeVisible();
  const path = new URL(page.url()).pathname;
  const url = "/api/sessions/" + path.split("/").at(-1);
  const view = async (): Promise<Session> =>
    (await page.request.get(url)).json();
  const guests = await Promise.all(
    [0, 1].map(() => playwright.request.newContext({ baseURL: origin })),
  );
  try {
    expect((await (await guests[0].get(url)).json()).sessionName).toBe(
      "日曜の寿司会",
    );
    for (const [i, guest] of guests.entries()) {
      expect(
        (await post(guest, url + "/join", { name: ["青", "緑"][i] })).status(),
      ).toBe(200);
    }
    await expect(page.getByRole("checkbox", { name: "緑" })).toBeChecked();
    await page.getByRole("checkbox", { name: "青" }).uncheck();
    await page.getByRole("button", { name: "2人分を回す" }).click();
    await expect(page.locator(".skipped-ticket")).toContainText("青");
    const before = await view();
    const original = before.rounds[0].assignments;
    const boosted = original.filter((a) => !a.skipped && a.drinkBoost);
    expect(boosted).toHaveLength(1);
    expect(before.weights.soft).toBe(1);
    const badge = page
      .locator(".result-ticket")
      .filter({ hasText: "ソフトドリンク5倍" });
    await expect(badge).toHaveCount(1);
    await expect(badge).toContainText(
      before.members.find((m) => m.id === boosted[0].memberId)!.name,
    );
    for (const name of ["赤", "緑"]) {
      const id = before.members.find((m) => m.name === name)!.id;
      const entry = original.find((a) => a.memberId === id)!;
      const redraw = page.getByRole("button", {
        name: name + "の結果を削除して再抽選",
      });
      await redraw.click();
      await expect(redraw).toBeEnabled();
      const now = (await view()).rounds[0];
      const replacement = now.assignments.find((a) => a.memberId === id)!;
      expect(replacement.id).not.toBe(entry.id);
      assert.ok(!entry.skipped && !replacement.skipped);
      expect(replacement.drinkBoost).toBe(entry.drinkBoost);
      expect(replacement.name).not.toBe(entry.name);
      expect(now.replaced?.find((a) => a.id === entry.id)?.cancelled).toBe(
        true,
      );
      const replay = await post(page.request, url + "/redraw", {
        assignmentId: entry.id,
      });
      expect((await replay.json()).rounds[0]).toEqual(now);
    }
    await page
      .getByRole("button", { name: "赤の結果を削除", exact: true })
      .click();
    await expect(page.locator(".skipped-ticket")).toHaveCount(2);
    const after = await view();
    expect(after.rounds).toHaveLength(1);
    const remaining = after.rounds[0].assignments.filter((a) => !a.cancelled);
    expect(remaining).toHaveLength(1);
    await page.getByRole("button", { name: "履歴・合計" }).click();
    await expect(page.locator(".grand-total")).toContainText(
      yen(remaining[0].price),
    );
    await expect(
      page.getByRole("button", { name: /赤（あなた）/ }),
    ).toContainText(yen(0));
    await page.getByRole("button", { name: /青/ }).click();
    await expect(page.locator(".rows li")).toContainText("スキップ");
    await page.getByRole("link", { name: "ロビー", exact: true }).click();
    await expect(
      page.getByRole("link", { name: /日曜の寿司会.*関目店/ }),
    ).toBeVisible();
  } finally {
    await Promise.all(guests.map((g) => g.dispose()));
  }
});
