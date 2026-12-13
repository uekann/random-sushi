// Mock only the upstream restaurant. The Worker still fetches and parses the HTML.
export function officialMenu(request) {
  const url = new URL(request.url);
  const storeId = url.searchParams.get("s_id");
  const stores = { 456: "関目店", 879: "新宿西口店", 22: "池田店" };
  if (
    url.origin !== "https://www.akindo-sushiro.co.jp" ||
    url.pathname !== "/menu/menu_detail/" ||
    !stores[storeId]
  ) {
    return new Response("Unknown store", { status: 404 });
  }
  const menu = [
    ["にぎり", "まぐろ", 120],
    ["サイドメニュー", "茶碗蒸し", 220],
    ["ドリンク", "ペプシコーラ", 200],
    ["ドリンク", "生ビール グラス", 320],
  ];
  if (storeId === "22") menu.push(["フェア商品", "季節の一品", 240]);
  const html =
    '<h1 class="commonPageHeading">' +
    stores[storeId] +
    "のメニュー</h1>" +
    menu
      .map(
        ([section]) => '<div class="category-tab__item">' + section + "</div>",
      )
      .join("") +
    menu
      .map(
        ([, name, price], i) =>
          '<div class="menu-items"><div class="menu-item" data-target="item' +
          i +
          '">' +
          '<div class="menu-item__name">' +
          name +
          "</div>" +
          '<div class="menu-item__price">' +
          price +
          "円(税込)</div></div></div>",
      )
      .join("");
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}
