import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowLeft,
  Check,
  Copy,
  Dices,
  History,
  ListFilter,
  MapPin,
  QrCode,
  ReceiptText,
  SlidersHorizontal,
  Ticket,
  Trash2,
  Users,
  RotateCw,
  SkipForward,
} from "lucide-react";
import {
  categories,
  tableName,
  yen,
  type Member,
  type Assignment,
  type Session,
} from "./model";
import { CategoryIcon, Dialog, localDate } from "./ui";
import { Settings } from "./settings";
import { canBoostDrinks, weightedMenu } from "./rules";

export type Actions = (action: string, data: object) => Promise<boolean>;
type TableProps = { s: Session; act: Actions; busy: boolean };
function TicketCard({
  member,
  entry,
  mine,
  editable,
  busy,
  act,
}: {
  member: Member;
  entry: Assignment;
  mine: boolean;
  editable: boolean;
  busy: boolean;
  act: Actions;
}) {
  return (
    <article
      className={"result-ticket" + (entry.cancelled ? " skipped-ticket" : "")}
    >
      <div className="ticket-top">
        <span>
          {member.name}
          {mine && <small>あなた</small>}
        </span>
        {entry.cancelled ? (
          <b>（スキップ）</b>
        ) : (
          <span className="ticket-category">
            <CategoryIcon category={entry.category} size={16} />
            {categories[entry.category]}
          </span>
        )}
      </div>
      {!entry.cancelled && (
        <>
          {entry.drinkBoost && (
            <span className="drink-boost">ソフトドリンク5倍</span>
          )}
          <strong>{entry.name}</strong>
          <div className="ticket-bottom">
            <span className="price">{yen(entry.price)}</span>
            {editable && (
              <div className="ticket-actions">
                <button
                  type="button"
                  className="smallbtn"
                  disabled={busy}
                  aria-label={member.name + "の結果を削除して再抽選"}
                  onClick={() => void act("redraw", { assignmentId: entry.id })}
                >
                  <RotateCw size={16} />
                  削除して再抽選
                </button>
                <button
                  type="button"
                  className="smallbtn"
                  disabled={busy}
                  aria-label={member.name + "の結果を削除"}
                  onClick={() => void act("cancel", { assignmentId: entry.id })}
                >
                  <Trash2 size={16} />
                  削除
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </article>
  );
}
function Invite({ name, onClose }: { name: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = location.origin + location.pathname;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  }
  return (
    <Dialog title="卓に招待" onClose={onClose}>
      <p>「{name}」のQRコードかリンクを友だちに共有してください。</p>
      <div className="qr">
        <QRCodeSVG
          value={url}
          size={178}
          marginSize={3}
          title="参加用QRコード"
        />
      </div>
      <label>
        参加用リンク
        <input value={url} readOnly onFocus={(e) => e.target.select()} />
      </label>
      <button className="secondary full" onClick={copy}>
        {copied ? <Check size={17} /> : <Copy size={17} />}{" "}
        {copied ? "コピーしました" : "リンクをコピー"}
      </button>
      {failed && (
        <p className="subtle">上のリンクを選択してコピーしてください。</p>
      )}
      {["localhost", "127.0.0.1"].includes(location.hostname) && (
        <p className="subtle">
          ローカルテストでは、SSH転送を設定した端末で開けます。別の参加者はシークレットウィンドウでも試せます。
        </p>
      )}
    </Dialog>
  );
}
function HistoryTab({ s, act, busy }: TableProps) {
  const [selected, setSelected] = useState(s.me);
  const [cancel, setCancel] = useState<{ id: string; name: string } | null>(
    null,
  );
  const history = s.rounds.flatMap((round, i) =>
    [...(round.replaced ?? []), ...round.assignments].map((a, index) => ({
      ...a,
      number: i + 1,
      at: round.at,
      replaced: index < (round.replaced?.length ?? 0),
      editable:
        s.me === a.memberId || s.me === s.hostId || s.me === round.drawnBy,
    })),
  );
  const totals = new Map<string, number>();
  for (const entry of history) {
    if (!entry.cancelled)
      totals.set(
        entry.memberId,
        (totals.get(entry.memberId) ?? 0) + entry.price,
      );
  }
  const grandTotal = [...totals.values()].reduce(
    (sum, value) => sum + value,
    0,
  );
  const entries = history.filter((a) => a.memberId === selected).reverse();
  return (
    <section className="panel">
      <div className="panel-head">
        <span className="head-icon">
          <ReceiptText />
        </span>
        <h2>参加者の履歴・合計</h2>
      </div>
      <div className="grand-total">
        <span>全員の合計（税込）</span>
        <strong>{yen(grandTotal)}</strong>
      </div>
      <div className="members-list">
        {s.members.map((m) => (
          <button
            key={m.id}
            className={"member-choice " + (m.id === selected ? "active" : "")}
            onClick={() => setSelected(m.id)}
            aria-pressed={m.id === selected}
          >
            <span>
              {m.name}
              {m.id === s.me ? "（あなた）" : ""}
            </span>
            <b>{yen(totals.get(m.id) ?? 0)}</b>
          </button>
        ))}
      </div>
      <h3>{s.members.find((m) => m.id === selected)?.name}さんの履歴</h3>
      {entries.length ? (
        <ul className="rows">
          {entries.map((a) => (
            <li
              key={a.id}
              className={a.cancelled && !a.skipped ? "cancelled" : ""}
            >
              <span className={"cat-icon " + (a.skipped ? "" : a.category)}>
                {a.skipped ? (
                  <SkipForward size={18} />
                ) : (
                  <CategoryIcon category={a.category} />
                )}
              </span>
              <span className="grow">
                <strong>{a.skipped ? "（スキップ）" : a.name}</strong>
                <small>
                  第{a.number}回 · {localDate(a.at)}
                  {!a.skipped && a.drinkBoost && " · ソフトドリンク5倍"}
                  {a.replaced
                    ? " · 再抽選前"
                    : a.cancelled && !a.skipped
                      ? " · 削除（スキップ）"
                      : ""}
                </small>
              </span>
              <b>{yen(a.cancelled ? 0 : a.price)}</b>
              {a.editable && !a.cancelled && (
                <button
                  className="iconbtn"
                  aria-label={a.name + "を取り消す"}
                  onClick={() => setCancel(a)}
                  disabled={busy}
                >
                  <Trash2 size={17} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">まだ抽選履歴がありません。</p>
      )}
      {cancel && (
        <Dialog
          title="この1品を取り消しますか？"
          onClose={() => setCancel(null)}
        >
          <p>「{cancel.name}」を削除し、この回はスキップにします。</p>
          <div className="actions">
            <button className="secondary" onClick={() => setCancel(null)}>
              戻る
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={async () => {
                if (await act("cancel", { assignmentId: cancel.id }))
                  setCancel(null);
              }}
            >
              取り消す
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
export function Table({ s, act, busy }: TableProps) {
  const [tab, setTab] = useState("draw");
  const [invite, setInvite] = useState(false);
  const [selection, setSelection] = useState<string[] | null>(null);
  const allIds = s.members.map((m) => m.id);
  const selectedIds = selection ?? allIds;
  function toggleMember(id: string) {
    const next = selectedIds.includes(id)
      ? selectedIds.filter((m) => m !== id)
      : [...selectedIds, id];
    setSelection(next.length === allIds.length ? null : next);
  }
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const pool = weightedMenu(s.items, s.weights, now);
  const count = pool.length;
  const last = s.rounds.at(-1);
  return (
    <div className="table-view">
      <a href="/" className="back">
        <ArrowLeft size={15} />
        ロビー
      </a>
      <div className="table-head">
        <div>
          <div className="eyebrow">
            <MapPin size={14} />
            スシロー {s.sessionName && s.store.name}
          </div>
          <h1>{tableName(s)}</h1>
          <div className="metadata">
            <span>
              <Users size={15} />
              {s.members.length}人参加中
            </span>
            <span>{localDate(s.createdAt)} 開始</span>
          </div>
        </div>
        <button className="secondary invite" onClick={() => setInvite(true)}>
          <QrCode size={18} />
          招待する
        </button>
      </div>
      <nav className="tabs" aria-label="卓の画面">
        {[
          { id: "draw", name: "抽選台", Icon: Dices },
          { id: "history", name: "履歴・合計", Icon: History },
          { id: "settings", name: "メニュー設定", Icon: SlidersHorizontal },
        ].map(({ id, name, Icon }) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            className={tab === id ? "selected" : ""}
            onClick={() => setTab(id)}
          >
            <Icon size={17} />
            {name}
          </button>
        ))}
      </nav>
      {tab === "draw" && (
        <div className="draw-grid">
          <section className="panel draw-panel">
            <div className="panel-head">
              <span className="head-icon red">
                <Dices />
              </span>
              <h2>メニューを引く</h2>
            </div>
            <fieldset className="draw-members">
              <legend>抽選する人</legend>
              <div className="members-list">
                {s.members.map((m) => (
                  <label key={m.id} className="draw-member">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(m.id)}
                      onChange={() => toggleMember(m.id)}
                      disabled={busy}
                    />
                    {m.name}
                  </label>
                ))}
              </div>
              {selection !== null && (
                <button
                  className="smallbtn"
                  type="button"
                  disabled={busy}
                  onClick={() => setSelection(null)}
                >
                  全員を選択
                </button>
              )}
            </fieldset>
            <div className="draw-summary">
              <span>
                <ListFilter size={16} />
                抽選対象
              </span>
              <b>{count} 品</b>
            </div>
            {canBoostDrinks(pool) && selectedIds.length > 0 && (
              <p className="subtle">
                {selectedIds.length === 1
                  ? "選んだ人のソフトドリンク倍率は5倍です。"
                  : "毎回ランダムで1人だけ、ソフトドリンクの倍率が5倍になります。"}
              </p>
            )}
            <button
              className="primary full"
              disabled={busy || !count || !selectedIds.length}
              onClick={() =>
                void act("draw", {
                  memberIds: selection ?? undefined,
                  requestId: crypto.randomUUID(),
                  roundCount: s.rounds.length,
                })
              }
            >
              <Dices size={20} />
              {selection === null
                ? "全員分を回す"
                : selectedIds.length + "人分を回す"}
            </button>
            {!count && (
              <p className="error">
                抽選対象がありません。メニュー設定を確認してください。
              </p>
            )}
          </section>
          <section className="panel">
            <div className="panel-head">
              <span className="head-icon">
                <Ticket />
              </span>
              <h2>今回の結果</h2>
              {last && (
                <span className="round-number">第{s.rounds.length}回</span>
              )}
            </div>
            {last ? (
              <div className="results" aria-live="polite">
                {last.assignments.map((entry) => (
                  <TicketCard
                    key={entry.memberId}
                    entry={entry}
                    member={s.members.find((m) => m.id === entry.memberId)!}
                    mine={s.me === entry.memberId}
                    editable={
                      s.me === entry.memberId ||
                      s.me === last.drawnBy ||
                      s.me === s.hostId
                    }
                    act={act}
                    busy={busy}
                  />
                ))}
              </div>
            ) : (
              <div className="empty">
                <div className="empty-icon">
                  <Dices size={32} />
                </div>
                <strong>最初の抽選を待っています</strong>
                <p>みんなが参加したら、全員分を回しましょう。</p>
              </div>
            )}
          </section>
        </div>
      )}
      {tab === "history" && <HistoryTab s={s} act={act} busy={busy} />}
      {tab === "settings" && <Settings s={s} act={act} busy={busy} now={now} />}
      {invite && (
        <Invite name={tableName(s)} onClose={() => setInvite(false)} />
      )}
    </div>
  );
}
