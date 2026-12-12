import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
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
    await host.getByLabel("抽選する人").selectOption(me);
    await host.getByRole("button", { name: "1人分を回す" }).click();
    await expect(friend.getByText("第2回", { exact: true })).toBeVisible();
    await expect(friend.locator(".result-ticket")).toHaveCount(1);
    const single = (await view()).rounds[1].assignments[0];
    expect(single.memberId).toBe(me);
    await friend.getByRole("button", { name: "履歴・合計" }).click();
    let mineTotal = friend.getByRole("button", { name: /はな（あなた）/ });
    await expect(mineTotal).toContainText(yen(mine.price + single.price));
    await friend.locator(".rows li").first().getByRole("button").click();
    await friend
      .getByRole("dialog")
      .getByRole("button", { name: "取り消す", exact: true })
      .click();
    await expect(mineTotal).toContainText(yen(mine.price));
    await expect(friend.getByText(/取消済み/)).toBeVisible();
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
    await expect(
      first
        .locator(".result-ticket")
        .filter({ hasText: "幹事" })
        .getByRole("button"),
    ).toHaveCount(0);
    await first.getByRole("button", { name: /の結果を削除$/ }).click();
    await expect(first.locator(".result-ticket")).toHaveCount(1);
    await expect(first.locator(".result-ticket")).toContainText(theirs.name);

    await first.getByLabel("抽選する人").selectOption(before.me);
    await first.getByRole("button", { name: "1人分を回す" }).click();
    await expect(first.getByText("第2回", { exact: true })).toBeVisible();
    const secondRound: Session = await (await first.request.get(api)).json();
    const active = secondRound.rounds[1].assignments[0];
    await profile.close();

    // Start a new browser process with its own on-disk cookies, like a normal relaunch.
    profile = await launch();
    const reopened = await profile.newPage();
    await reopened.goto("/");
    await reopened.getByRole("link", { name: /関目店.*あお.*再開/ }).click();
    await expect(reopened.locator(".result-ticket")).toContainText(active.name);
    const resumed: Session = await (await reopened.request.get(api)).json();
    expect(resumed.me).toBe(before.me);
    expect(resumed.members).toHaveLength(2);
    await reopened.getByRole("button", { name: "履歴・合計" }).click();
    const mine = reopened.getByRole("button", { name: /あお（あなた）/ });
    await expect(mine).toContainText(yen(active.price));
    await expect(reopened.locator(".rows li.cancelled")).toHaveCount(1);
    await reopened.getByRole("button", { name: "抽選台" }).click();
    await reopened.getByRole("button", { name: /の結果を削除$/ }).click();
    await expect(
      reopened.getByText("この回の結果はすべて取り消されました。"),
    ).toBeVisible();
    await reopened.getByRole("button", { name: "履歴・合計" }).click();
    await expect(mine).toContainText(yen(0));
    await expect(reopened.getByRole("button", { name: /幹事/ })).toContainText(
      yen(theirs.price),
    );
    const shared: Session = await (await request.get(api)).json();
    expect(shared.rounds[1].assignments[0].cancelled).toBe(true);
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
    const key = randomUUID();
    const same = await Promise.all([doDraw(key), doDraw(key)]);
    expect(same.map((r) => r.status())).toEqual([200, 200]);
    expect((await doDraw(randomUUID())).status()).toBe(409);
    const round = ((await same[0].json()) as Session).rounds[0];
    expect(round.assignments).toHaveLength(2);
    const other = round.assignments.find((a) => a.memberId !== joined.me)!;
    expect(
      (await post(guest, url + "/cancel", { assignmentId: other.id })).status(),
    ).toBe(403);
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
      final.rounds[2].assignments.every((a) => a.category === "alcohol"),
    ).toBe(true);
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
