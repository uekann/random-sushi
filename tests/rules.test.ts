import test from "node:test";
import assert from "node:assert/strict";
import {
  available,
  boostDrinks,
  canBoostDrinks,
  diningTime,
  pick,
  weightedMenu,
} from "../src/rules.ts";
import { defaultWeights, type MenuItem } from "../src/model.ts";
import catalog from "../catalog/stores.json" with { type: "json" };

const base: MenuItem = {
  id: "1",
  name: "まぐろ",
  category: "nigiri",
  price: 120,
  enabled: true,
};
const items: MenuItem[] = [
  base,
  { ...base, id: "2", category: "nigiri" },
  { ...base, id: "3", category: "side" },
  { ...base, id: "4", category: "alcohol" },
];
const lunch = new Date("2026-12-11T05:59:59Z");
test("default gives each available non-alcoholic item exactly two tickets", () => {
  const pool = weightedMenu(items, defaultWeights, lunch);
  assert.deepEqual(
    Array.from({ length: 6 }, (_, n) => pick(pool, () => n).id),
    ["1", "1", "2", "2", "3", "3"],
  );
});
test("category multipliers apply per item and allow explicit alcohol opt-in", () => {
  const pool = weightedMenu(
    items,
    { ...defaultWeights, nigiri: 2, alcohol: 0.5 },
    lunch,
  );
  assert.deepEqual(
    Array.from({ length: 11 }, (_, n) => pick(pool, () => n).id),
    ["1", "1", "1", "1", "2", "2", "2", "2", "3", "3", "4"],
  );
});
test("drink boost sets each soft drink to 5x without changing the shared pool or alcohol", () => {
  const drink: MenuItem = { ...base, id: "5", category: "soft" };
  const menu = [...items, drink, { ...drink, id: "6" }];
  const weights = { ...defaultWeights, alcohol: 0.5, soft: 2 };
  const pool = weightedMenu(menu, weights, lunch);
  assert.ok(canBoostDrinks(pool));
  assert.deepEqual(
    boostDrinks(pool).map((e) => e.tickets),
    [2, 2, 2, 1, 10, 10],
  );
  assert.deepEqual(pool.map((e) => e.tickets), [2, 2, 2, 1, 4, 4]);
  for (const soft of [0, 5]) {
    const unchanged = weightedMenu(menu, { ...weights, soft }, lunch);
    assert.equal(canBoostDrinks(unchanged), false);
    assert.deepEqual(boostDrinks(unchanged), unchanged);
  }
  const soldOut = weightedMenu([base, { ...drink, enabled: false }], weights, lunch);
  assert.equal(canBoostDrinks(soldOut), false);
});
test("lunch and standard price never overlap, including Japanese holidays and the 15:00 cutoff", () => {
  const lunchItem = { ...base, lunchOnly: true };
  for (const [date, expected] of [
    ["2026-12-11T05:59:59Z", true],
    ["2026-12-11T06:00:00Z", false],
    ["2026-12-12T03:00:00Z", false],
    ["2026-11-23T03:00:00Z", false],
  ] as const) {
    const time = diningTime(new Date(date));
    assert.equal(available(lunchItem, time), expected);
    assert.equal(
      available({ ...base, outsideLunchOnly: true }, time),
      !expected,
    );
  }
});
test("seasonal, disabled, and weekday-only items obey Tokyo service dates", () => {
  const time = diningTime(new Date("2026-12-11T15:00Z"));
  assert.equal(time.date, "2026-12-12");
  for (const condition of [
    { enabled: false },
    { until: "2026-12-11" },
    { from: "2026-12-13" },
    { weekdayOnly: true },
  ])
    assert.equal(available({ ...base, ...condition }, time), false);
  assert.equal(
    available({ ...base, from: time.date, until: time.date }, time),
    true,
  );
});
test("each bundled store has a unique list, prices, and every food and drink category", () => {
  for (const store of catalog) {
    assert.equal(
      new Set(store.items.map((i) => i.name)).size,
      store.items.length,
    );
    assert.deepEqual(
      new Set(store.items.map((i) => i.category)),
      new Set(Object.keys(defaultWeights)),
    );
    assert.ok(
      store.items.every((i) => Number.isInteger(i.price) && i.price >= 0),
    );
  }
});
