import overrides from "../catalog/category-map.json";
import type { Category, MenuItem } from "../src/model";

type CatalogItem = Omit<MenuItem, "id" | "enabled">;
export interface StoreMenu {
  id: string;
  name: string;
  source: string;
  updated: string;
  items: CatalogItem[];
}
type Card = { key: string; name: string; price: string; note: string };
const sections: Record<string, Category> = {
  にぎり: "nigiri",
  "軍艦・巻物": "roll",
  サイドメニュー: "side",
  デザート: "dessert",
};
const extra = new Map(
  Object.entries(overrides).flatMap(([category, names]) =>
    names.map((name) => [name, category as Category] as const),
  ),
);
const normalize = (text: string) =>
  text.normalize("NFKC").replace(/\s+/g, " ").trim();
const isoDate = (timestamp: number) =>
  new Date(timestamp).toISOString().slice(0, 10);

function restrictions(note: string, today: string): Partial<CatalogItem> {
  const result: Partial<CatalogItem> = {};
  const dates =
    /(\d{1,2})\/(\d{1,2})\s*(?:\([月火水木金土日祝・]+\))?\s*[~〜]\s*(?:(\d{1,2})\/(\d{1,2}))?/.exec(
      normalize(note),
    );
  if (dates) {
    const [, m, d, endM, endD] = dates;
    const now = Date.parse(today),
      year = new Date(now).getUTCFullYear();
    const starts = [year - 1, year, year + 1].map((y) =>
      Date.UTC(y, Number(m) - 1, Number(d)),
    );
    const first = starts.reduce((a, b) =>
      Math.abs(a - now) < Math.abs(b - now) ? a : b,
    );
    result.from = isoDate(first);
    if (endM && endD) {
      const endYear =
        new Date(first).getUTCFullYear() +
        Number(Number(endM) * 100 + Number(endD) < Number(m) * 100 + Number(d));
      result.until = isoDate(Date.UTC(endYear, Number(endM) - 1, Number(endD)));
    }
  }
  if (note.includes("平日15時まで")) result.lunchOnly = true;
  else if (note.includes("平日のみ")) result.weekdayOnly = true;
  return result;
}
export class MissingCategories extends Error {
  constructor(readonly names: string[]) {
    super("商品のカテゴリを選んでください。");
  }
}
export async function importStore(
  id: string,
  choices: Map<string, Category>,
): Promise<StoreMenu> {
  if (!/^\d{1,6}$/.test(id))
    throw new Error("公式メニューページの店舗番号を確認してください。");
  const source =
    "https://www.akindo-sushiro.co.jp/menu/menu_detail/?s_id=" + id;
  let response: Response;
  try {
    response = await fetch(source, {
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error(
      "公式メニューに接続できません。少し待ってもう一度お試しください。",
    );
  }
  if (!response.ok)
    throw new Error(
      "公式メニューを取得できません。店舗を確認してもう一度お試しください。",
    );
  const updated = isoDate(Date.now() + 9 * 3600_000),
    tabs: string[] = [],
    groups: Card[][] = [];
  let heading = "",
    card: Card | undefined;
  const parser = new HTMLRewriter()
    .on("h1.commonPageHeading", {
      text(t) {
        heading += t.text;
      },
    })
    .on(".category-tab__item", {
      element() {
        tabs.push("");
      },
      text(t) {
        tabs[tabs.length - 1] += t.text;
      },
    })
    .on(".menu-items", {
      element() {
        groups.push([]);
      },
    })
    .on(".menu-items .menu-item", {
      element(el) {
        card = {
          key: el.getAttribute("data-target") ?? "",
          name: "",
          price: "",
          note: "",
        };
        groups.at(-1)!.push(card);
      },
    });
  for (const [field, cls] of [
    ["name", "name"],
    ["price", "price"],
    ["note", "annotation"],
  ] as const) {
    parser.on(".menu-items .menu-item__" + cls, {
      text(t) {
        if (card) card[field] += t.text;
      },
    });
  }
  await parser
    .transform(response)
    .body!.pipeTo(new WritableStream({ write() {} }));
  heading = heading.trim();
  if (
    !heading.endsWith("のメニュー") ||
    !groups.length ||
    groups.length !== tabs.length
  )
    throw new Error(
      "店舗のメニューを読み取れません。公式の店舗別ページを確認してください。",
    );
  const known = new Map<string, Category>();
  for (const [i, group] of groups.entries()) {
    const cat = sections[tabs[i].trim()];
    if (cat) for (const raw of group) known.set(raw.key, cat);
  }
  const seen = new Set<string>(),
    items = new Map<string, CatalogItem>(),
    missing = new Set<string>();
  for (const [i, group] of groups.entries()) {
    const tab = tabs[i].trim();
    if (tab.includes("お持ち帰り")) continue;
    for (const raw of group) {
      if (raw.key && seen.has(raw.key)) continue;
      const name = raw.name.replace(/\s+/g, " ").trim();
      const category =
        known.get(raw.key) ??
        sections[tab] ??
        extra.get(name) ??
        (tab === "ランチ" && name.includes("丼")
          ? "side"
          : tab === "ランチ" && name.startsWith("すし") && name.includes("盛り")
            ? "nigiri"
            : undefined) ??
        choices.get(name);
      if (!category) {
        missing.add(name);
        continue;
      }
      const price = /^([\d,]+)円\(税込\)$/.exec(normalize(raw.price));
      if (!price || !name) throw new Error("商品の税込価格を確認できません。");
      const item = {
        name,
        category,
        price: Number(price[1].replaceAll(",", "")),
        ...restrictions(raw.note, updated),
      };
      const key = normalize(name);
      if (
        items.has(key) &&
        JSON.stringify(items.get(key)) !== JSON.stringify(item)
      )
        throw new Error("「" + name + "」の商品条件を確認してください。");
      items.set(key, item);
      seen.add(raw.key);
    }
  }
  if (missing.size) throw new MissingCategories([...missing]);
  if (!items.size) throw new Error("抽選できる店内商品を取得できません。");
  for (const [name, item] of items) {
    if (!item.lunchOnly || !name.startsWith("平日ランチ限定価格!")) continue;
    const regular = items.get(name.slice("平日ランチ限定価格!".length).trim());
    if (regular) regular.outsideLunchOnly = true;
  }
  return {
    id,
    name: heading.slice(0, -"のメニュー".length),
    source,
    updated,
    items: [...items.values()],
  };
}
