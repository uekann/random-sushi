import holidays from "../catalog/holidays.json" with { type: "json" };
import type { Category, MenuItem } from "./model.ts";

const holidayDates = new Set<string>(holidays);
export function diningTime(now: Date) {
  const tokyo = new Date(now.getTime() + 9 * 3600_000);
  const date = tokyo.toISOString().slice(0, 10);
  const day = tokyo.getUTCDay();
  const weekday = day >= 1 && day <= 5 && !holidayDates.has(date);
  return { date, weekday, lunch: weekday && tokyo.getUTCHours() < 15 };
}
export function available(item: MenuItem, time: ReturnType<typeof diningTime>) {
  return (
    item.enabled &&
    (!item.from || item.from <= time.date) &&
    (!item.until || item.until >= time.date) &&
    (!item.weekdayOnly || time.weekday) &&
    (!item.lunchOnly || time.lunch) &&
    (!item.outsideLunchOnly || !time.lunch)
  );
}
const ticketsPerUnit = 2;
const boostedDrinkTickets = 5 * ticketsPerUnit;

export function weightedMenu(
  items: MenuItem[],
  weights: Record<Category, number>,
  now: Date,
) {
  const time = diningTime(now);
  return items
    .filter((item) => available(item, time) && weights[item.category] > 0)
    .map((item) => ({
      item,
      tickets: ticketsPerUnit * weights[item.category],
    }));
}
export function canBoostDrinks(pool: ReturnType<typeof weightedMenu>) {
  return pool.some(
    ({ item, tickets }) =>
      item.category === "soft" && tickets < boostedDrinkTickets,
  );
}
export function boostDrinks(pool: ReturnType<typeof weightedMenu>) {
  return pool.map((entry) =>
    entry.item.category === "soft"
      ? { ...entry, tickets: boostedDrinkTickets }
      : entry,
  );
}
export function randomBelow(max: number) {
  const limit = 0x100000000 - (0x100000000 % max);
  const sample = new Uint32Array(1);
  do {
    crypto.getRandomValues(sample);
  } while (sample[0] >= limit);
  return sample[0] % max;
}
export function pick(
  pool: ReturnType<typeof weightedMenu>,
  next = randomBelow,
): MenuItem {
  const total = pool.reduce((sum, entry) => sum + entry.tickets, 0);
  if (!total) throw new Error("抽選対象がありません。");
  let ticket = next(total);
  for (const entry of pool) {
    if (ticket < entry.tickets) return entry.item;
    ticket -= entry.tickets;
  }
  throw new Error("抽選番号が範囲外です。");
}
