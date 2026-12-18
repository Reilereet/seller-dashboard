// Чистые функции дашборда: расчёты, фильтры, сортировка, форматирование.
// Не трогают DOM, поэтому покрыты тестами (node --test).

const rubFormat = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

export const formatRub = (n) => `${rubFormat.format(Math.round(n))}\u00a0₽`;

export function formatPct(x, { digits = 1, sign = false } = {}) {
  if (!Number.isFinite(x)) return "—";
  const s = (x * 100).toFixed(digits).replace(".", ",").replace("-", "\u2212");
  return `${sign && x > 0 ? "+" : ""}${s}%`;
}

export function pluralRu(n, [one, few, many]) {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

export const sum = (arr) => arr.reduce((s, x) => s + x, 0);

export const LOW_STOCK_DAYS = 7;

/** Метрики товара за период: продажи, выручка, маржа, на сколько дней хватит остатка. */
export function productMetrics(p, days = p.sales_30d.length) {
  const units = sum(p.sales_30d);
  const perDay = units / days;
  const daysOfStock = perDay > 0 ? p.stock / perDay : Infinity;
  let status = "ok";
  if (p.stock === 0) status = "out";
  else if (daysOfStock < LOW_STOCK_DAYS) status = "low";
  return {
    ...p,
    units,
    revenue: units * p.price,
    margin: p.price - p.cost,
    marginPct: p.price > 0 ? (p.price - p.cost) / p.price : NaN,
    priceChange: p.price - p.prev_price,
    priceChangePct: p.prev_price > 0 ? (p.price - p.prev_price) / p.prev_price : NaN,
    daysOfStock,
    status,
  };
}

export function kpis(rows) {
  const revenue = sum(rows.map((r) => r.revenue));
  const grossProfit = sum(rows.map((r) => r.units * r.margin));
  return {
    revenue,
    units: sum(rows.map((r) => r.units)),
    grossProfit,
    marginPct: revenue > 0 ? grossProfit / revenue : NaN, // взвешена по выручке, а не простое среднее
    total: rows.length,
    out: rows.filter((r) => r.status === "out").length,
    low: rows.filter((r) => r.status === "low").length,
    priceChanged: rows.filter((r) => r.priceChange !== 0).length,
  };
}

/** Выручка по дням: сумма по товарам продаж за день × цена. */
export function dailyRevenue(rows) {
  if (!rows.length) return [];
  const days = rows[0].sales_30d.length;
  return Array.from({ length: days }, (_, d) => sum(rows.map((r) => r.sales_30d[d] * r.price)));
}

const norm = (s) => String(s).toLowerCase().replaceAll("ё", "е").trim();

export function filterRows(rows, { query = "", status = "all" } = {}) {
  const q = norm(query);
  return rows.filter((r) => {
    if (status === "changed" ? r.priceChange === 0 : status !== "all" && r.status !== status) return false;
    if (!q) return true;
    return [r.name, r.sku, r.barcode, r.category].some((f) => norm(f).includes(q));
  });
}

/** Устойчивая сортировка: при равных значениях сохраняется исходный порядок. */
export function sortRows(rows, key, dir = "asc") {
  const k = dir === "desc" ? -1 : 1;
  return rows
    .map((r, i) => [r, i])
    .sort(([a, ia], [b, ib]) => {
      const x = a[key];
      const y = b[key];
      const c = typeof x === "string" ? x.localeCompare(y, "ru") : x - y;
      return c !== 0 && !Number.isNaN(c) ? c * k : ia - ib;
    })
    .map(([r]) => r);
}

export const topBy = (rows, key, n = 5) => sortRows(rows, key, "desc").slice(0, n);

/** Проверка и разбор status.json из wb-stock-sync. Понятная ошибка вместо падения на чужом файле. */
export function syncSummary(status) {
  const run = status && status.last_run;
  if (!run || typeof run !== "object") {
    throw new Error("в файле нет last_run — это не status.json сервиса остатков");
  }
  for (const field of ["started_at", "pushed_ok", "pushed_failed_count"]) {
    if (!(field in run)) throw new Error(`в last_run нет поля ${field}`);
  }
  const failed = run.pushed_failed_count ?? 0;
  const invalid = (run.skipped_validation || []).length;
  let health = "ok";
  if (run.error || run.file_status === "missing") health = "error";
  else if (failed > 0 || invalid > 0 || run.stocks_source === "cache_fallback") health = "warn";
  return {
    startedAt: run.started_at,
    duration: run.duration_seconds ?? null,
    source: run.stocks_source || "unknown",
    ok: run.pushed_ok,
    failed,
    failedItems: run.pushed_failed || [],
    invalid,
    invalidItems: run.skipped_validation || [],
    duplicates: (run.duplicate_barcodes || []).length,
    unchanged: run.skipped_unchanged ?? 0,
    zeroOut: Boolean(run.is_zero_out_run),
    error: run.error || "",
    health,
  };
}

export function timeAgo(iso, now = new Date()) {
  const sec = Math.round((now - new Date(iso)) / 1000);
  if (!Number.isFinite(sec)) return "—";
  if (sec < 60) return "только что";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} ${pluralRu(min, ["минуту", "минуты", "минут"])} назад`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} ${pluralRu(h, ["час", "часа", "часов"])} назад`;
  const d = Math.round(h / 24);
  return `${d} ${pluralRu(d, ["день", "дня", "дней"])} назад`;
}
