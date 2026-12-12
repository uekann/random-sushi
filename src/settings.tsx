import { useState, type FormEvent } from "react";
import {
  ChevronDown,
  ExternalLink,
  ListFilter,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  categories,
  categoryIds,
  multipliers,
  yen,
  type Category,
  type MenuItem,
  type Session,
} from "./model";
import { available, diningTime } from "./rules";
import { CategoryIcon, Dialog } from "./ui";
import type { Actions } from "./table";
function ItemEditor({
  item,
  act,
  onClose,
  busy,
}: {
  item: Partial<MenuItem>;
  act: Actions;
  onClose: () => void;
  busy: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState(item.name ?? "");
  const [category, setCategory] = useState<Category>(item.category ?? "nigiri");
  const [price, setPrice] = useState(item.price?.toString() ?? "");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      await act("item", { id: item.id, name, category, price: Number(price) })
    )
      onClose();
    else setFailed(true);
  }
  return (
    <Dialog title={item.id ? "商品を編集" : "商品を追加"} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label>
          商品名
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
          />
        </label>
        <label>
          カテゴリ
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
          >
            {categoryIds.map((c) => (
              <option value={c} key={c}>
                {categories[c]}
              </option>
            ))}
          </select>
        </label>
        <label>
          税込価格（円）
          <input
            type="number"
            min="0"
            max="100000"
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        {failed && (
          <p className="error" role="alert">
            商品を保存できませんでした。商品名の重複と入力内容を確認してください。
          </p>
        )}
        <button className="primary" disabled={busy}>
          保存する
        </button>
      </form>
    </Dialog>
  );
}
export function Settings({
  now,
  s,
  act,
  busy,
}: {
  now: Date;
  s: Session;
  act: Actions;
  busy: boolean;
}) {
  const host = s.me === s.hostId;
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(20);
  const [edit, setEdit] = useState<Partial<MenuItem> | null>(null);
  const time = diningTime(now);
  const filtered = s.items.filter(
    (i) =>
      (category === "all" || i.category === category) &&
      i.name.includes(search.trim()),
  );
  return (
    <div className="settings-grid">
      <section className="panel">
        <div className="panel-head">
          <span className="head-icon">
            <SlidersHorizontal />
          </span>
          <h2>カテゴリの倍率</h2>
        </div>
        <p className="subtle">
          {host
            ? "同じ倍率の商品は、1品ずつ等確率で当たります。0倍にすると抽選から外れます。"
            : "倍率とメニューは幹事が変更できます。"}
        </p>
        <div className="weight-list">
          {categoryIds.map((c) => (
            <label key={c}>
              <span className={"cat-icon " + c}>
                <CategoryIcon category={c} />
              </span>
              <span className="grow">{categories[c]}</span>
              <select
                aria-label={categories[c] + "の倍率"}
                value={s.weights[c]}
                disabled={!host || busy}
                onChange={(e) =>
                  void act("weight", {
                    category: c,
                    value: Number(e.target.value),
                  })
                }
              >
                {multipliers.map((n) => (
                  <option value={n} key={n}>
                    {n} 倍
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <span className="head-icon">
            <ListFilter />
          </span>
          <h2>店舗メニュー</h2>
          {host && (
            <button className="smallbtn" onClick={() => setEdit({})}>
              <Plus size={15} />
              追加
            </button>
          )}
        </div>
        <p className="subtle">
          {s.store.name} · {s.store.updated} 取得　
          <a href={s.store.source} rel="noreferrer" target="_blank">
            公式メニュー <ExternalLink size={13} />
          </a>
        </p>
        <div className="filters">
          <div className="field-icon">
            <Search size={16} />
            <input
              aria-label="商品名で検索"
              placeholder="商品名で検索"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(20);
              }}
            />
          </div>
          <select
            aria-label="カテゴリで絞り込み"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setLimit(20);
            }}
          >
            <option value="all">全カテゴリ</option>
            {categoryIds.map((c) => (
              <option value={c} key={c}>
                {categories[c]}
              </option>
            ))}
          </select>
        </div>
        <ul className="rows menu-list">
          {filtered.slice(0, limit).map((i) => (
            <li key={i.id}>
              <span className="grow">
                <strong>{i.name}</strong>
                <small>
                  {categories[i.category]} · {yen(i.price)}
                  {!i.enabled
                    ? " · 品切れ"
                    : !available(i, time)
                      ? " · 販売時間外"
                      : i.lunchOnly
                        ? " · ランチ限定"
                        : ""}
                </small>
              </span>
              {host && (
                <>
                  <button
                    className={"toggle " + (i.enabled ? "on" : "")}
                    role="switch"
                    aria-label={i.name + "を抽選対象にする"}
                    aria-checked={i.enabled}
                    disabled={busy}
                    onClick={() =>
                      void act("item", { id: i.id, enabled: !i.enabled })
                    }
                  >
                    <span />
                  </button>
                  <button
                    className="iconbtn"
                    aria-label={i.name + "を編集"}
                    onClick={() => setEdit(i)}
                  >
                    <Pencil size={15} />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        {!filtered.length && (
          <p className="quiet">該当する商品がありません。</p>
        )}
        {filtered.length > limit && (
          <button
            className="secondary full"
            onClick={() => setLimit(limit + 30)}
          >
            <ChevronDown size={16} />
            さらに表示（残り {filtered.length - limit} 品）
          </button>
        )}
      </section>
      {edit && (
        <ItemEditor
          item={edit}
          act={act}
          busy={busy}
          onClose={() => setEdit(null)}
        />
      )}
    </div>
  );
}
