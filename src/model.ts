export const categories = {
  nigiri: "にぎり",
  roll: "軍艦・巻物",
  side: "サイド・麺類",
  dessert: "デザート",
  soft: "ソフトドリンク",
  alcohol: "酒類",
} as const;
export type Category = keyof typeof categories;
export const categoryIds = Object.keys(categories) as Category[];
export const defaultWeights: Record<Category, number> = {
  nigiri: 1,
  roll: 1,
  side: 1,
  dessert: 1,
  soft: 1,
  alcohol: 0,
};
export const multipliers = [0, 0.5, 1, 1.5, 2, 3, 5];
export interface MenuItem {
  id: string;
  name: string;
  category: Category;
  price: number;
  enabled: boolean;
  from?: string;
  until?: string;
  lunchOnly?: boolean;
  weekdayOnly?: boolean;
  outsideLunchOnly?: boolean;
}
export interface Store {
  id: string;
  name: string;
  updated: string;
  source: string;
  count: number;
}
export interface Member {
  id: string;
  name: string;
}
export interface DrawnItem {
  id: string;
  memberId: string;
  drinkBoost?: boolean;
  itemId?: string;
  name: string;
  price: number;
  category: Category;
  cancelled: boolean;
  skipped?: false;
}
export type Assignment =
  | DrawnItem
  | {
      id: string;
      memberId: string;
      skipped: true;
      cancelled: true;
      price: 0;
    };
export interface Round {
  id: string;
  at: string;
  assignments: Assignment[];
  replaced?: DrawnItem[];
  drawnBy?: string;
}
export interface Session {
  id: string;
  sessionName?: string;
  store: Store;
  createdAt: string;
  members: Member[];
  me: string;
  hostId: string;
  items: MenuItem[];
  weights: Record<Category, number>;
  rounds: Round[];
  version: number;
}
export interface Invitation {
  id: string;
  sessionName?: string;
  store: Store;
  memberCount: number;
}
export interface Lobby {
  stores: Store[];
  recent: {
    id: string;
    sessionName?: string;
    store: string;
    createdAt: string;
    memberName: string;
  }[];
  local: boolean;
}
export type SessionView = Session | Invitation;
export const tableName = (s: SessionView) =>
  s.sessionName || s.store.name + "の卓";
export const yen = (n: number) => "¥" + n.toLocaleString("ja-JP");
