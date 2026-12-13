import catalog from "../catalog/stores.json";
import { importStore, MissingCategories, type StoreMenu } from "./catalog";
import { categoryIds, defaultWeights, multipliers } from "../src/model";
import type {
  Assignment,
  Category,
  DrawnItem,
  Member,
  MenuItem,
  Round,
  Session,
  Store,
} from "../src/model";
import {
  boostDrinks,
  canBoostDrinks,
  pick,
  randomBelow,
  weightedMenu,
} from "../src/rules";

export interface Bindings {
  DB: D1Database;
  ASSETS: Fetcher;
}
type InternalMember = Member & { subject: string };
type InternalRound = Round & { requestId: string; by: string };
type State = Omit<Session, "version" | "me" | "members" | "rounds"> & {
  members: InternalMember[];
  rounds: InternalRound[];
};
type Row = { state: string; version: number };
type Input = Record<string, unknown>;
const stores = catalog as StoreMenu[];
const describe = (store: (typeof stores)[number]): Store => ({
  id: store.id,
  name: store.name,
  source: store.source,
  updated: store.updated,
  count: store.items.length,
});
const uuid = () => crypto.randomUUID();
class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
function check(
  condition: unknown,
  message: string,
  status = 400,
): asserts condition {
  if (!condition) throw new Problem(status, message);
}
function label(value: unknown, max: number) {
  check(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.trim().length <= max,
    "名前は1〜" + max + "文字で入力してください。",
  );
  return value.trim();
}
function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
}
function view(state: State, subject: string, version: number) {
  const member = state.members.find((m) => m.subject === subject);
  if (!member)
    return {
      id: state.id,
      sessionName: state.sessionName,
      store: state.store,
      memberCount: state.members.length,
    };
  return {
    ...state,
    version,
    me: member.id,
    members: state.members.map(({ id, name }) => ({ id, name })),
    rounds: state.rounds.map(({ id, at, assignments, replaced, by }) => ({
      id,
      at,
      assignments,
      replaced,
      drawnBy: by,
    })),
  };
}
async function input(request: Request): Promise<Input> {
  check(
    request.headers.get("Origin") === new URL(request.url).origin,
    "この操作はアプリの画面から実行してください。",
    403,
  );
  check(
    request.headers.get("Content-Type")?.startsWith("application/json"),
    "JSONを指定してください。",
    415,
  );
  let body;
  try {
    body = await request.json();
  } catch {
    throw new Problem(400, "入力内容を確認してください。");
  }
  check(
    body && typeof body === "object" && !Array.isArray(body),
    "入力内容を確認してください。",
  );
  return body as Input;
}
function addMember(state: State, subject: string, name: string) {
  check(
    !state.members.some((member) => member.name === name),
    "同じ表示名の参加者がいます。別の名前を入力してください。",
    409,
  );
  const member = { id: uuid(), subject, name };
  state.members.push(member);
  return member;
}
function assign(
  memberId: string,
  pool: ReturnType<typeof weightedMenu>,
  drinkBoost: boolean,
): DrawnItem {
  const { id: itemId, name, price, category } = pick(
    drinkBoost ? boostDrinks(pool) : pool,
  );
  return {
    id: uuid(),
    memberId,
    drinkBoost,
    itemId,
    name,
    price,
    category,
    cancelled: false,
  };
}
function draw(state: State, member: Member, data: Input) {
  check(
    typeof data.requestId === "string" &&
      /^[a-f0-9-]{36}$/.test(data.requestId),
    "抽選IDを確認してください。",
  );
  if (
    state.rounds.some(
      (round) => round.requestId === data.requestId && round.by === member.id,
    )
  )
    return false;
  check(
    data.roundCount === state.rounds.length,
    "ほかの抽選が先に確定しました。最新の結果を確認してください。",
    409,
  );
  // Accept the original single-target payload from clients already open at deployment.
  const memberIds = state.members.map((m) => m.id);
  const ids =
    data.memberIds === undefined
      ? data.target === undefined || data.target === "all"
        ? memberIds
        : [data.target]
      : data.memberIds;
  check(
    Array.isArray(ids) && ids.length > 0,
    "抽選する人を1人以上選んでください。",
  );
  const targets = new Set(ids);
  check(
    targets.size === ids.length && ids.every((id) => memberIds.includes(id)),
    "参加者を確認してください。",
  );
  const now = new Date();
  const pool = weightedMenu(state.items, state.weights, now);
  check(
    pool.length > 0,
    "抽選できる商品がありません。倍率とメニュー設定を確認してください。",
    422,
  );
  const boostedId = canBoostDrinks(pool)
    ? ids[randomBelow(ids.length)]
    : undefined;
  const assignments: Assignment[] = memberIds.map((memberId) =>
    targets.has(memberId)
      ? assign(memberId, pool, memberId === boostedId)
      : { id: uuid(), memberId, skipped: true, cancelled: true, price: 0 },
  );
  state.rounds.push({
    id: uuid(),
    at: now.toISOString(),
    by: member.id,
    requestId: data.requestId,
    assignments,
  });
  return true;
}
function changeResult(
  state: State,
  member: Member,
  action: "redraw" | "cancel",
  assignmentId: unknown,
) {
  for (const round of state.rounds) {
    const index = round.assignments.findIndex((a) => a.id === assignmentId);
    const entry =
      round.assignments[index] ??
      round.replaced?.find((a) => a.id === assignmentId);
    if (!entry) continue;
    check(
      [entry.memberId, round.by, state.hostId].includes(member.id),
      "この結果を変更する権限がありません。",
      403,
    );
    // A request for a result already removed or replaced can safely be retried.
    if (entry.cancelled) return false;
    if (action === "cancel") {
      entry.cancelled = true;
      return true;
    }
    const menu = weightedMenu(state.items, state.weights, new Date());
    const pool = menu.filter(
      ({ item }) =>
        entry.itemId ? item.id !== entry.itemId : item.name !== entry.name,
    );
    check(
      pool.length,
      "ほかに抽選できる商品がありません。現在の結果を維持します。",
      422,
    );
    // The host may temporarily disable drinks between redraws.
    const original =
      round.replaced?.find((a) => a.memberId === entry.memberId) ?? entry;
    (round.replaced ??= []).push({ ...entry, cancelled: true });
    round.assignments[index] = assign(
      entry.memberId,
      pool,
      !!original.drinkBoost && canBoostDrinks(menu),
    );
    return true;
  }
  throw new Problem(404, "この結果が見つかりません。");
}
function change(state: State, action: string, data: Input, subject: string) {
  const member = state.members.find((m) => m.subject === subject);
  if (action === "join") {
    if (member) return false;
    addMember(state, subject, label(data.name, 24));
    return true;
  }
  check(member, "このセッションに参加してください。", 403);
  if (action === "draw") return draw(state, member, data);
  if (action === "cancel" || action === "redraw") {
    return changeResult(state, member, action, data.assignmentId);
  }
  check(member.id === state.hostId, "設定を変更できるのは幹事だけです。", 403);
  if (action === "weight") {
    check(
      categoryIds.includes(data.category as Category) &&
        multipliers.includes(Number(data.value)) &&
        typeof data.value === "number",
      "倍率を確認してください。",
    );
    state.weights[data.category as Category] = data.value;
    return true;
  }
  check(action === "item", "操作が見つかりません。", 404);
  const item = state.items.find((i) => i.id === data.id);
  if (data.id !== undefined) check(item, "商品が見つかりません。", 404);
  if (item && typeof data.enabled === "boolean") {
    item.enabled = data.enabled;
    return true;
  }
  const name = label(data.name, 120);
  check(
    Number.isInteger(data.price) &&
      Number(data.price) >= 0 &&
      Number(data.price) <= 100000,
    "税込価格を整数で入力してください。",
  );
  check(
    categoryIds.includes(data.category as Category),
    "カテゴリを選んでください。",
  );
  const values = {
    name,
    price: Number(data.price),
    category: data.category as Category,
  };
  check(
    !state.items.some((i) => i.id !== item?.id && i.name === name),
    "同じ名前の商品が登録されています。",
  );
  if (item) Object.assign(item, values);
  else {
    state.items.push({ id: uuid(), enabled: true, ...values });
  }
  return true;
}
async function api(
  request: Request,
  env: Bindings,
  subject: string,
  local: boolean,
) {
  const path = new URL(request.url).pathname;
  if (path === "/api/lobby" && request.method === "GET") {
    const list = await env.DB.prepare(
      `SELECT s.id, s.created_at AS createdAt, json_extract(s.state,'$.store.name') AS store,
              json_extract(s.state,'$.sessionName') AS sessionName,
              json_extract(m.value,'$.name') AS memberName
       FROM sessions AS s, json_each(s.state,'$.members') AS m
       WHERE json_extract(m.value,'$.subject') = ?
       ORDER BY s.created_at DESC`,
    )
      .bind(subject)
      .all();
    const saved = await env.DB.prepare(
      "SELECT id, json_extract(menu,'$.name') AS name, json_extract(menu,'$.source') AS source, json_extract(menu,'$.updated') AS updated, json_array_length(menu,'$.items') AS count FROM store_menus ORDER BY id",
    ).all<Store>();
    const choices = new Map(stores.map((s) => [s.id, describe(s)]));
    for (const store of saved.results) choices.set(store.id, store);
    return json({ stores: [...choices.values()], recent: list.results, local });
  }
  const data = request.method === "POST" ? await input(request) : {};
  if (
    (path === "/api/stores" || path === "/api/sessions") &&
    request.method === "POST"
  ) {
    check(
      typeof data.storeId === "string" && /^\d{1,6}$/.test(data.storeId),
      "店舗番号を確認してください。",
    );
    let store: StoreMenu;
    const creating = path === "/api/sessions";
    const memberName = creating ? label(data.name, 24) : "";
    const sessionName =
      creating && data.sessionName != null && data.sessionName !== ""
        ? label(data.sessionName, 60)
        : undefined;
    const saved = await env.DB.prepare(
      "SELECT menu FROM store_menus WHERE id=?",
    )
      .bind(data.storeId)
      .first<{ menu: string }>();
    const previous: StoreMenu | undefined = saved
      ? JSON.parse(saved.menu)
      : stores.find((s) => s.id === data.storeId);
    // Reuse prior classifications only. Products, availability and prices come from this request.
    const choices = new Map(
      previous?.items.map((item) => [item.name, item.category]),
    );
    if (data.categories && typeof data.categories === "object") {
      for (const [name, category] of Object.entries(data.categories)) {
        check(
          categoryIds.includes(category),
          "商品のカテゴリを選んでください。",
        );
        choices.set(name, category);
      }
    }
    try {
      store = await importStore(data.storeId, choices);
    } catch (error) {
      if (error instanceof MissingCategories)
        return json({ needsCategories: error.names });
      throw new Problem(
        422,
        error instanceof Error
          ? error.message
          : "公式メニューを取得できません。",
      );
    }
    const saveMenu = env.DB.prepare(
      "INSERT INTO store_menus(id,menu) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET menu=excluded.menu",
    ).bind(store.id, JSON.stringify(store));
    if (!creating) {
      await saveMenu.run();
      return json(describe(store));
    }
    const state: State = {
      id: uuid(),
      sessionName,
      createdAt: new Date().toISOString(),
      store: describe(store),
      members: [],
      hostId: "",
      items: store.items.map((item, i) => ({
        ...item,
        enabled: true,
        id: "m" + i,
      })),
      weights: { ...defaultWeights },
      rounds: [],
    };
    state.hostId = addMember(state, subject, memberName).id;
    await env.DB.batch([
      saveMenu,
      env.DB.prepare(
        "INSERT INTO sessions(id,created_at,version,state) VALUES(?,?,1,?)",
      ).bind(state.id, state.createdAt, JSON.stringify(state)),
    ]);
    return json(view(state, subject, 1), 201);
  }
  const match =
    /^\/api\/sessions\/([a-f0-9-]{36})(?:\/(join|draw|cancel|redraw|weight|item))?$/.exec(
      path,
    );
  check(match, "セッションが見つかりません。", 404);
  const [, id, action] = match;
  check(
    (action && request.method === "POST") ||
      (!action && request.method === "GET"),
    "操作を確認してください。",
    405,
  );
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await env.DB.prepare(
      "SELECT state, version FROM sessions WHERE id=?",
    )
      .bind(id)
      .first<Row>();
    check(row, "セッションが見つかりません。", 404);
    const tag = '"' + row.version + '"';
    if (!action && request.headers.get("If-None-Match") === tag)
      return new Response(null, {
        status: 304,
        headers: { ETag: tag, "Cache-Control": "private, no-store" },
      });
    const state: State = JSON.parse(row.state);
    if (!action || !change(state, action, data, subject))
      return json(view(state, subject, row.version), 200, { ETag: tag });
    const result = await env.DB.prepare(
      "UPDATE sessions SET state=?,version=version+1 WHERE id=? AND version=?",
    )
      .bind(JSON.stringify(state), id, row.version)
      .run();
    if (result.meta.changes) return json(view(state, subject, row.version + 1));
  }
  throw new Problem(409, "同時に更新されました。もう一度お試しください。");
}
export async function handle(
  request: Request,
  env: Bindings,
  subject: string,
  local: boolean,
) {
  try {
    if (!new URL(request.url).pathname.startsWith("/api/"))
      return await env.ASSETS.fetch(request);
    return await api(request, env, subject, local);
  } catch (error) {
    if (error instanceof Problem)
      return json({ error: error.message }, error.status);
    console.error(error);
    return json(
      { error: "読み込みに失敗しました。もう一度お試しください。" },
      500,
    );
  }
}
