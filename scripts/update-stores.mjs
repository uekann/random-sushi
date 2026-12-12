// The official prefecture menu pages embed the same store records used by their map.
import { writeFile, rename } from "node:fs/promises";

const stores = new Map();
for (let prefecture = 1; prefecture <= 47; prefecture++) {
  const url = "https://www.akindo-sushiro.co.jp/menu/?pref=" + prefecture;
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(url + " HTTP " + response.status);
  const page = await response.text();
  const match = /^\s*items\s*=\s*(\[.+\]);\s*$/m.exec(page);
  if (!match) throw new Error("店舗一覧を取得できませんでした: " + url);
  const rows = JSON.parse(match[1]);
  if (!rows.length) throw new Error("空の店舗一覧: " + url);
  for (const row of rows) {
    const id = row.sushipass_id;
    if (
      !/^\d+$/.test(id) ||
      !row.name ||
      !row.city_name ||
      Number(row.pref_id) !== prefecture
    )
      throw new Error("店舗情報を確認してください: " + url);
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (
      !row.lat ||
      !row.lng ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < 20 ||
      lat > 46 ||
      lng < 122 ||
      lng > 154
    )
      throw new Error("緯度経度を確認してください: " + row.name);
    stores.set(id, {
      id: String(id),
      name: row.name,
      kana: row.kana ?? "",
      address: row.pref_name + row.city_name + (row.address ?? ""),
      lat,
      lng,
    });
  }
}
const path = "public/store-directory.json";
await writeFile(path + ".tmp", JSON.stringify([...stores.values()]) + "\n");
await rename(path + ".tmp", path);
console.log(stores.size + " 店舗の検索データを更新しました。");
