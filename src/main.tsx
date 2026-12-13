import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Dices,
  Store as Shop,
  Users,
  History,
  Plus,
  MapPin,
  Ticket,
  UserRound,
  Monitor,
  ChevronDown,
  ClipboardList,
} from "lucide-react";
import "@fontsource-variable/noto-sans-jp";
import "@fontsource/barlow-condensed/latin-700.css";
import "./style.css";
import {
  tableName,
  type Category,
  type Lobby,
  type Session,
  type Invitation,
  type Store,
} from "./model";
import { Brand, getData, localDate, message } from "./ui";
import { Table } from "./table";
import { CategoryFields, StorePicker } from "./store-picker";

function Home({ lobby }: { lobby: Lobby }) {
  const [importing, setImporting] = useState(false);
  const [selectedStore, setSelectedStore] =
    useState<Pick<Store, "id" | "name">>();
  const [sessionName, setSessionName] = useState("");
  const [unclassified, setUnclassified] = useState<string[]>([]);
  const [choices, setChoices] = useState<Record<string, Category>>({});
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function create(event: FormEvent) {
    event.preventDefault();
    if (busy || !selectedStore) return;
    setBusy(true);
    setError("");
    try {
      const result = await getData<Session | { needsCategories: string[] }>(
        "/api/sessions",
        {
          name,
          sessionName: sessionName.trim(),
          storeId: selectedStore.id,
          categories: choices,
        },
      );
      if ("needsCategories" in result) {
        setUnclassified(result.needsCategories);
        setBusy(false);
        return;
      }
      location.assign("/s/" + result.id);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <>
      <div className="home-grid">
        <section className="panel recent">
          <div className="panel-head">
            <span className="head-icon">
              <History />
            </span>
            <h2>参加したセッション</h2>
          </div>
          {lobby.recent.length ? (
            <ul className="recent-list">
              {lobby.recent.map((r) => (
                <li key={r.id}>
                  <a href={"/s/" + r.id}>
                    <Ticket />
                    <span>
                      <strong>{r.sessionName || r.store + "の卓"}</strong>
                      <small>
                        {r.sessionName && r.store + " · "}
                        {r.memberName} · {localDate(r.createdAt)} 開始
                      </small>
                    </span>
                    <span className="open-text">再開</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">
              <div className="empty-icon">
                <ClipboardList size={30} />
              </div>
              <strong>参加したセッションはまだありません</strong>
              <p>
                友だちが作った卓には、招待用のQRコードか
                <br className="desktop" />
                リンクから参加できます。
              </p>
            </div>
          )}
        </section>
        <section className="panel">
          <div className="panel-head">
            <span className="head-icon red">
              <Plus />
            </span>
            <h2>セッションを作る</h2>
          </div>
          <form onSubmit={create} className="stack">
            <div className="store-field">
              <span>店舗</span>
              <button
                type="button"
                className="store-trigger"
                aria-haspopup="dialog"
                disabled={busy}
                aria-expanded={importing}
                aria-label={
                  selectedStore
                    ? "店舗を変更：" + selectedStore.name
                    : "店舗を選ぶ"
                }
                onClick={() => setImporting(true)}
              >
                <Shop size={18} />
                {selectedStore
                  ? "スシロー " + selectedStore.name
                  : "店舗を選ぶ"}
                <ChevronDown size={16} />
              </button>
            </div>
            <label>
              セッション名（任意）
              <input
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                placeholder={
                  selectedStore
                    ? selectedStore.name + "の卓"
                    : "例：日曜の寿司会"
                }
                maxLength={60}
                disabled={busy}
              />
            </label>
            <label>
              あなたの表示名
              <div className="field-icon">
                <UserRound size={18} />
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例：たろう"
                  maxLength={24}
                  required
                  disabled={busy}
                  autoComplete="nickname"
                />
              </div>
            </label>
            {unclassified.length > 0 && (
              <>
                <p>
                  新しい商品のカテゴリを選んでから、セッションを開始してください。
                </p>
                <CategoryFields
                  names={unclassified}
                  choices={choices}
                  onChange={setChoices}
                />
              </>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy || !selectedStore}>
              <Dices size={20} />
              {busy ? "店舗メニューを取得中…" : "この店舗でセッションを開始"}
            </button>
          </form>
        </section>
      </div>
      {importing && (
        <StorePicker
          saved={lobby.stores}
          onClose={() => setImporting(false)}
          onStore={(store) => {
            setUnclassified([]);
            setChoices({});
            setError("");
            setSelectedStore(store);
            setImporting(false);
          }}
        />
      )}
    </>
  );
}
function Join({
  invite,
  onJoin,
  busy,
}: {
  invite: Invitation;
  onJoin: (name: string) => void;
  busy: boolean;
}) {
  const [name, setName] = useState("");
  return (
    <div className="join">
      <div className="panel">
        <div className="eyebrow">
          <MapPin size={15} />
          スシロー {invite.store.name}
        </div>
        <h1>{tableName(invite)}に参加</h1>
        <p>
          <Users size={17} />
          現在 {invite.memberCount} 人が参加中
        </p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            onJoin(name);
          }}
        >
          <label>
            あなたの表示名
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={24}
              placeholder="例：はな"
              autoComplete="nickname"
            />
          </label>
          <button className="primary" disabled={busy}>
            <Ticket size={18} />
            参加する
          </button>
        </form>
      </div>
    </div>
  );
}
const sessionId = /^\/s\/([a-f0-9-]{36})\/?$/.exec(location.pathname)?.[1];
function App() {
  const [lobby, setLobby] = useState<Lobby>();
  const [session, setSession] = useState<Session | Invitation>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sessionUrl = "/api/sessions/" + sessionId;
  function receive(next: Session | Invitation | undefined) {
    if (!next) return;
    setSession((old) => {
      if (old && "me" in old && (!("me" in next) || old.version > next.version))
        return old;
      return next;
    });
  }
  useEffect(() => {
    getData<Lobby>("/api/lobby")
      .then(setLobby)
      .catch((e) => setError(message(e)));
  }, []);
  useEffect(() => {
    if (!sessionId) return;
    let active = true;
    async function refresh() {
      if (document.hidden) return;
      try {
        const next = await getData<Session | Invitation>(
          sessionUrl,
          undefined,
          version ? { "If-None-Match": '"' + version + '"' } : undefined,
        );
        if (active) receive(next);
      } catch (e) {
        if (active) setError(message(e));
      }
    }
    const version = session && "version" in session ? session.version : 0;
    if (!session) void refresh();
    const timer = setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [
    sessionUrl,
    session && "version" in session ? session.version : !!session,
  ]);
  async function act(action: string, data: object) {
    setError("");
    setBusy(true);
    try {
      receive(await getData<Session>(sessionUrl + "/" + action, data));
      return true;
    } catch (e) {
      setError(message(e));
      try {
        receive(await getData<Session | Invitation>(sessionUrl));
      } catch {
        /* Keep original error. */
      }
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="mast">
        <div className="wrap mast-inner">
          <Brand />
          {lobby?.local && (
            <span className="local-label">
              <Monitor size={15} />
              ローカルテスト
            </span>
          )}
        </div>
      </header>
      <main className="wrap">
        {error && (
          <div role="alert" className="error banner">
            {error}
            <button onClick={() => setError("")}>閉じる</button>
          </div>
        )}
        {sessionId ? (
          session ? (
            "me" in session ? (
              <Table s={session} act={act} busy={busy} />
            ) : (
              <Join
                invite={session}
                busy={busy}
                onJoin={(name) => void act("join", { name })}
              />
            )
          ) : (
            <p className="loading">
              {error ? "セッションを開けませんでした。" : "卓を読み込み中…"}{" "}
              <a href="/">ロビーへ</a>
            </p>
          )
        ) : lobby ? (
          <Home lobby={lobby} />
        ) : (
          <p className="loading">
            {error ? "ページを再読み込みしてください。" : "メニューを準備中…"}
          </p>
        )}
      </main>
      <footer className="wrap">
        <span className="footer-logo">
          <Dices size={17} />
          無作為抽出寿司
        </span>
        <span>スシロー非公式・友人向けメニュー抽選</span>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
