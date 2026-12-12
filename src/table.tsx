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
  ChevronDown,
} from "lucide-react";
import { categories, yen, type Member, type Session } from "./model";
import { CategoryIcon, Dialog, localDate } from "./ui";
import { Settings } from "./settings";
import { weightedMenu } from "./rules";

export type Actions = (action: string, data: object) => Promise<boolean>;
type TableProps = { s: Session; act: Actions; busy: boolean };
function TicketCard({ s, member, busy, act }: TableProps & { member: Member }) {
  const last = s.rounds
    .at(-1)
    ?.assignments.find((a) => a.memberId === member.id);
  if (!last || last.cancelled) return null;
  const mine = s.me === member.id;
  return (
    <article className="result-ticket">
      <div className="ticket-top">
        <span>
          {member.name}
          {mine && <small>あなた</small>}
        </span>
        <span className="ticket-category">
          <CategoryIcon category={last.category} size={16} />
          {categories[last.category]}
        </span>
      </div>
      <strong>{last.name}</strong>
      <div className="ticket-bottom">
        <span className="price">{yen(last.price)}</span>
        {mine && (
          <button
            type="button"
            className="smallbtn"
            aria-label={last.name + "の結果を削除"}
            disabled={busy}
            onClick={() => void act("cancel", { assignmentId: last.id })}
          >
            <Trash2 size={16} />
            削除
          </button>
        )}
      </div>
    </article>
  );
}
function Invite({ onClose }: { onClose: () => void }) {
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
      <p>友だちにこのQRコードかリンクを共有してください。</p>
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
    round.assignments.map((a) => ({ ...a, number: i + 1, at: round.at })),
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
            <b>
              {yen(
                history
                  .filter((a) => a.memberId === m.id && !a.cancelled)
                  .reduce((n, a) => n + a.price, 0),
              )}
            </b>
          </button>
        ))}
      </div>
      <h3>{s.members.find((m) => m.id === selected)?.name}さんの履歴</h3>
      {entries.length ? (
        <ul className="rows">
          {entries.map((a) => (
            <li key={a.id} className={a.cancelled ? "cancelled" : ""}>
              <span className={"cat-icon " + a.category}>
                <CategoryIcon category={a.category} />
              </span>
              <span className="grow">
                <strong>{a.name}</strong>
                <small>
                  第{a.number}回 · {localDate(a.at)}
                  {a.cancelled ? " · 取消済み" : ""}
                </small>
              </span>
              <b>{yen(a.price)}</b>
              {selected === s.me && !a.cancelled && (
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
          <p>「{cancel.name}」をあなたの合計から差し引きます。</p>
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
  const [target, setTarget] = useState("all");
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
  const count = weightedMenu(s.items, s.weights, now).length;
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
            スシロー
          </div>
          <h1>{s.store.name}の卓</h1>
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
            <label>
              抽選する人
              <div className="field-icon">
                <Users size={18} />
                <select
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  <option value="all">全員分（{s.members.length}人）</option>
                  {s.members.map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name}さんだけ
                    </option>
                  ))}
                </select>
                <ChevronDown className="chevron" size={16} />
              </div>
            </label>
            <div className="draw-summary">
              <span>
                <ListFilter size={16} />
                抽選対象
              </span>
              <b>{count} 品</b>
            </div>
            <button
              className="primary full"
              disabled={busy || !count}
              onClick={() =>
                void act("draw", {
                  target,
                  requestId: crypto.randomUUID(),
                  roundCount: s.rounds.length,
                })
              }
            >
              <Dices size={20} />
              {target === "all" ? "全員分を回す" : "1人分を回す"}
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
                {last.assignments.every((a) => a.cancelled) ? (
                  <p className="quiet">
                    この回の結果はすべて取り消されました。
                  </p>
                ) : (
                  s.members.map((m) => (
                    <TicketCard
                      key={m.id}
                      s={s}
                      member={m}
                      act={act}
                      busy={busy}
                    />
                  ))
                )}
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
      {invite && <Invite onClose={() => setInvite(false)} />}
    </div>
  );
}
