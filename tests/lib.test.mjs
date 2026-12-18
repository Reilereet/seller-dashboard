import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dailyRevenue, filterRows, formatPct, formatRub, kpis, pluralRu, productMetrics, sortRows, syncSummary, timeAgo, topBy,
} from "../js/lib.js";

const p = (over = {}) => ({ sku: "PL-1", barcode: "460", name: "Свеча", category: "Мотозапчасти", stock: 10,
  price: 200, prev_price: 200, cost: 120, sales_30d: Array(30).fill(1), ...over });

test("форматирование рублей и процентов по-русски", () => {
  assert.equal(formatRub(1234567.4), "1\u00a0234\u00a0567\u00a0₽");
  assert.equal(formatPct(0.0834, { sign: true }), "+8,3%");
  assert.equal(formatPct(-0.05), "\u22125,0%");
  assert.equal(formatPct(NaN), "—");
});

test("склонение: 1 товар, 3 товара, 11 товаров, 21 товар", () => {
  const f = (n) => pluralRu(n, ["товар", "товара", "товаров"]);
  assert.deepEqual([1, 3, 5, 11, 21, 104].map(f), ["товар", "товара", "товаров", "товаров", "товар", "товара"]);
});

test("метрики товара: выручка, маржа, запас в днях и статус", () => {
  const m = productMetrics(p());
  assert.equal(m.units, 30);
  assert.equal(m.revenue, 6000);
  assert.equal(m.marginPct, 0.4);
  assert.equal(m.daysOfStock, 10);
  assert.equal(m.status, "ok");
  assert.equal(productMetrics(p({ stock: 0 })).status, "out");
  assert.equal(productMetrics(p({ stock: 3 })).status, "low");
  assert.equal(productMetrics(p({ sales_30d: Array(30).fill(0) })).daysOfStock, Infinity);
});

test("маржа в KPI взвешена по выручке, а не простое среднее", () => {
  const rows = [productMetrics(p({ price: 1000, cost: 500 })), productMetrics(p({ price: 100, cost: 90, sku: "PL-2" }))];
  const k = kpis(rows);
  assert.equal(k.revenue, 33000);
  assert.ok(Math.abs(k.marginPct - (15000 + 300) / 33000) < 1e-12);
});

test("выручка по дням складывается по товарам", () => {
  const rows = [productMetrics(p({ sales_30d: [1, 2, 0] })), productMetrics(p({ price: 50, sales_30d: [0, 1, 4] }))];
  assert.deepEqual(dailyRevenue(rows), [200, 450, 200]);
});

test("поиск не зависит от регистра и буквы ё, фильтр по статусу", () => {
  const rows = [productMetrics(p({ name: "Ёлочная игрушка", sku: "PL-9" })), productMetrics(p({ stock: 0, sku: "PL-8" }))];
  assert.equal(filterRows(rows, { query: "елочная" }).length, 1);
  assert.equal(filterRows(rows, { query: "pl-8" }).length, 1);
  assert.equal(filterRows(rows, { status: "out" })[0].sku, "PL-8");
  assert.equal(filterRows(rows, { status: "changed" }).length, 0);
});

test("сортировка устойчивая и в обе стороны, строки по-русски", () => {
  const rows = [{ k: 2, n: "б" }, { k: 1, n: "а" }, { k: 2, n: "в" }];
  assert.deepEqual(sortRows(rows, "k", "asc").map((r) => r.n), ["а", "б", "в"]);
  assert.deepEqual(sortRows(rows, "k", "desc").map((r) => r.n), ["б", "в", "а"]);
  assert.deepEqual(sortRows(rows, "n", "desc").map((r) => r.n), ["в", "б", "а"]);
  assert.deepEqual(topBy(rows, "k", 1).map((r) => r.n), ["б"]);
});

test("status.json: разбор и понятная ошибка на чужом файле", () => {
  const ok = syncSummary({ last_run: { started_at: "2026-12-17T09:00:00Z", pushed_ok: 5, pushed_failed_count: 0 } });
  assert.equal(ok.health, "ok");
  const warn = syncSummary({ last_run: { started_at: "x", pushed_ok: 1, pushed_failed_count: 2, stocks_source: "wb" } });
  assert.equal(warn.health, "warn");
  const err = syncSummary({ last_run: { started_at: "x", pushed_ok: 0, pushed_failed_count: 0, error: "нет токена" } });
  assert.equal(err.health, "error");
  assert.throws(() => syncSummary({ foo: 1 }), /нет last_run/);
  assert.throws(() => syncSummary({ last_run: { started_at: "x" } }), /pushed_ok/);
});

test("«сколько времени назад» по-русски", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  assert.equal(timeAgo("2026-12-17T11:59:30Z", now), "только что");
  assert.equal(timeAgo("2026-12-17T11:58:00Z", now), "2 минуты назад");
  assert.equal(timeAgo("2026-12-17T07:00:00Z", now), "5 часов назад");
  assert.equal(timeAgo("2026-12-16T12:00:00Z", now), "1 день назад");
  assert.equal(timeAgo("не дата", now), "—");
});
