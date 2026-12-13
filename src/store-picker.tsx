import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";
import { categories, categoryIds, type Category, type Store } from "./model";
import { Dialog, getData, message } from "./ui";

interface Coordinates {
  lat: number;
  lng: number;
}
interface Branch {
  id: string;
  name: string;
  address: string;
  kana: string;
  lat?: number;
  lng?: number;
}

function searchable(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
}
function distanceKm(from: Coordinates, to: Branch) {
  if (to.lat === undefined || to.lng === undefined) return undefined;
  const radians = Math.PI / 180;
  const a =
    Math.sin(((to.lat - from.lat) * radians) / 2) ** 2 +
    Math.cos(from.lat * radians) *
      Math.cos(to.lat * radians) *
      Math.sin(((to.lng - from.lng) * radians) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function CategoryFields({
  names,
  choices,
  onChange,
}: {
  names: string[];
  choices: Record<string, Category>;
  onChange: (choices: Record<string, Category>) => void;
}) {
  return names.map((name) => (
    <label key={name}>
      {name}
      <select
        required
        value={choices[name] ?? ""}
        onChange={(e) =>
          onChange({ ...choices, [name]: e.target.value as Category })
        }
      >
        <option value="">選択してください</option>
        {categoryIds.map((c) => (
          <option key={c} value={c}>
            {categories[c]}
          </option>
        ))}
      </select>
    </label>
  ));
}

export function StorePicker({
  saved,
  onClose,
  onStore,
}: {
  saved: Store[];
  onClose: () => void;
  onStore: (s: Pick<Store, "id" | "name">) => void;
}) {
  const [directory, setDirectory] = useState<Branch[]>();
  const [directoryError, setDirectoryError] = useState(false);
  const [query, setQuery] = useState("");
  const [coords, setCoords] = useState<Coordinates>();
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [limit, setLimit] = useState(12);
  const [pending, setPending] = useState<Branch>();
  const [unclassified, setUnclassified] = useState<string[]>([]);
  const [choices, setChoices] = useState<Record<string, Category>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    getData<Branch[]>("/store-directory.json")
      .then((rows) => {
        if (open.current) setDirectory(rows);
      })
      .catch(() => {
        if (open.current) setDirectoryError(true);
      });
    return () => {
      open.current = false;
    };
  }, []);

  function locate() {
    setGeoError("");
    if (!navigator.geolocation) {
      setGeoError(
        "このブラウザでは位置情報を利用できません。店名・地名で検索できます。",
      );
      return;
    }
    setLocating(true);
    setQuery("");
    setLimit(12);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!open.current) return;
        setCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setLocating(false);
      },
      (e) => {
        if (!open.current) return;
        setLocating(false);
        setGeoError(
          e.code === 1
            ? "位置情報の利用が許可されていません。店名・地名で検索できます。"
            : "現在地を取得できませんでした。再試行するか、店名・地名で検索してください。",
        );
      },
      { timeout: 10000, maximumAge: 60000 },
    );
  }

  async function importMenu(
    branch: Branch,
    classifications: Record<string, Category> = {},
  ) {
    setPending(branch);
    setBusy(true);
    setError("");
    try {
      const store = await getData<Store | { needsCategories: string[] }>(
        "/api/stores",
        {
          storeId: branch.id,
          categories: classifications,
        },
      );
      if (!open.current) return;
      if ("needsCategories" in store) setUnclassified(store.needsCategories);
      else onStore(store);
    } catch (e) {
      if (open.current) setError(message(e));
    } finally {
      if (open.current) setBusy(false);
    }
  }

  const savedById = new Map(saved.map((s) => [s.id, s]));
  const branches = new Map<string, Branch>(
    saved.map((s) => [s.id, { id: s.id, name: s.name, address: "", kana: "" }]),
  );
  for (const branch of directory ?? []) branches.set(branch.id, branch);
  const tokens = searchable(query.trim()).split(/\s+/).filter(Boolean);
  const browsingSaved = !tokens.length && !coords;
  const results = [...branches.values()]
    .filter((branch) => {
      if (browsingSaved) return savedById.has(branch.id);
      const text = searchable(
        "スシロー" + branch.name + " " + branch.kana + "てん " + branch.address,
      );
      return tokens.every((token) => text.includes(token));
    })
    .map((branch) => ({
      branch,
      distance: coords && distanceKm(coords, branch),
    }));
  if (coords)
    results.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));

  return (
    <Dialog title="店舗を選ぶ" onClose={onClose}>
      {pending && unclassified.length ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void importMenu(pending, choices);
          }}
        >
          <p>
            <strong>{pending.name}</strong>{" "}
            の新しい商品のカテゴリを選んでください。
          </p>
          <CategoryFields
            names={unclassified}
            choices={choices}
            onChange={setChoices}
          />
          <button className="primary" disabled={busy}>
            この店舗を選ぶ
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              setUnclassified([]);
              setChoices({});
              setError("");
            }}
          >
            店舗検索に戻る
          </button>
        </form>
      ) : (
        <>
          <label>
            店名・地名
            <div className="field-icon">
              <Search size={17} />
              <input
                type="search"
                value={query}
                placeholder="例：新宿、しんじゅく"
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(12);
                }}
              />
            </div>
          </label>
          <button
            type="button"
            className="secondary full"
            disabled={locating || busy || directoryError}
            onClick={locate}
          >
            <LocateFixed size={17} />
            {locating ? "現在地を取得中…" : "現在地から探す"}
          </button>
          {geoError && (
            <p className="subtle" role="status">
              {geoError}
            </p>
          )}
          {directoryError && (
            <p className="error" role="alert">
              全国の店舗一覧を読み込めませんでした。登録済みの店舗は選べます。もう一度検索するには、この画面を開き直してください。
            </p>
          )}
          <p className="branch-count" aria-live="polite">
            {browsingSaved
              ? "登録済みの店舗"
              : coords
                ? "現在地に近い順"
                : "検索結果"}{" "}
            · {results.length}件
          </p>
          <ul className="branch-list">
            {results.slice(0, limit).map(({ branch, distance }) => {
              const cached = savedById.get(branch.id);
              return (
                <li key={branch.id}>
                  <button
                    className="branch-option"
                    type="button"
                    disabled={busy}
                    onClick={() => onStore(branch)}
                  >
                    <MapPin size={17} />
                    <span>
                      <strong>{branch.name}</strong>
                      <small>{branch.address}</small>
                    </span>
                    {distance !== undefined && (
                      <span className="distance">{distance.toFixed(1)} km</span>
                    )}
                    <ChevronRight size={16} />
                  </button>
                  {cached && (
                    <button
                      className="iconbtn"
                      type="button"
                      disabled={busy}
                      aria-label={branch.name + "のメニューを更新"}
                      title="メニューを更新"
                      onClick={() => void importMenu(branch)}
                    >
                      <RefreshCw size={15} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!results.length && (
            <p className="subtle">
              {!directory && !directoryError
                ? "店舗一覧を読み込み中…"
                : "該当する店舗がありません。別の店名や地名で検索してください。"}
            </p>
          )}
          {results.length > limit && (
            <button
              type="button"
              className="secondary full"
              onClick={() => setLimit(limit + 20)}
            >
              さらに表示
            </button>
          )}
        </>
      )}
      {busy && (
        <p className="subtle" role="status">
          {pending?.name}のメニューを取得中…
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  );
}
