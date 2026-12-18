import {
  dailyRevenue, filterRows, formatPct, formatRub, kpis, pluralRu, productMetrics, sortRows,
  syncSummary, timeAgo, topBy,
} from "./lib.js";
import { barChart, escapeXml, lineChart, sparkline } from "./charts.js";

const $ = (id) => document.getElementById(id);
const state = { rows: [], query: "", status: "all", sortKey: "revenue", sortDir: "desc", now: new Date() };

const COLUMNS = [
  { key: "name", label: "Товар" },
  { key: "stock", label: "Остаток" },
  { key: "daysOfStock", label: "Хватит, дней" },
  { key: "price", label: "Цена" },
  { key: "priceChangePct", label: "Изм. цены" },
  { key: "units", label: "Продажи, 30 дн." },
  { key: "revenue", label: "Выручка" },
  { key: "marginPct", label: "Маржа" },
];

async function loadJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

function renderKpis(k, sync) {
  const cards = [
    { label: "Выручка за 30 дней", value: formatRub(k.revenue), note: `${k.units} ${pluralRu(k.units, ["продажа", "продажи", "продаж"])}` },
    { label: "Валовая маржа", value: formatPct(k.marginPct), note: `прибыль до расходов: ${formatRub(k.grossProfit)}` },
    { label: "Нет в наличии", value: `${k.out} из ${k.total}`, note: `ещё ${k.low} заканчиваются` },
    { label: "Обновлено остатков", value: sync ? String(sync.ok) : "—", note: sync ? `${timeAgo(sync.startedAt, state.now)}, не прошло: ${sync.failed}` : "нет данных" },
  ];
  $("kpis").innerHTML = cards.map((c) =>
    `<div class="kpi"><div class="label">${c.label}</div><div class="value">${c.value}</div><div class="note">${escapeXml(c.note)}</div></div>`).join("");
}

function renderChart(values, labels) {
  const wrap = $("revenue-chart");
  wrap.innerHTML = lineChart(values, labels, { title: "Выручка по дням за 30 дней" });
  const svg = wrap.querySelector("svg");
  const dots = [...svg.querySelectorAll(".dot")];
  const tip = $("tooltip");
  const show = (clientX) => {
    const box = svg.getBoundingClientRect();
    const scale = box.width / svg.viewBox.baseVal.width;
    let best = 0;
    dots.forEach((d, i) => {
      const dx = Math.abs(box.left + d.cx.baseVal.value * scale - clientX);
      if (dx < Math.abs(box.left + dots[best].cx.baseVal.value * scale - clientX)) best = i;
    });
    dots.forEach((d, i) => d.classList.toggle("active", i === best));
    const d = dots[best];
    const card = wrap.parentElement.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = `${labels[best]}: ${formatRub(values[best])}`;
    tip.style.left = `${box.left - card.left + d.cx.baseVal.value * scale}px`;
    tip.style.top = `${box.top - card.top + d.cy.baseVal.value * scale}px`;
  };
  svg.addEventListener("pointermove", (e) => show(e.clientX));
  svg.addEventListener("pointerleave", () => { tip.hidden = true; dots.forEach((d) => d.classList.remove("active")); });
}

function renderSync(sync, error = "") {
  const el = $("sync");
  if (!sync) { el.innerHTML = `<p class="error-box">${escapeXml(error || "нет данных")}</p>`; return; }
  const healthText = { ok: "Всё в порядке", warn: "Есть проблемы", error: "Ошибка прохода" }[sync.health];
  const source = { wb: "реальные остатки WB", cache_fallback: "локальный кэш (WB недоступен)" }[sync.source] || sync.source;
  const issues = [
    ...sync.failedItems.slice(0, 5).map((f) => `<li><b>${escapeXml(f.barcode)}</b>: ${escapeXml(f.error)}</li>`),
    ...sync.invalidItems.slice(0, 5).map((v) => `<li>строка ${escapeXml(v.line_no)}: ${escapeXml(v.reason)}</li>`),
  ];
  el.innerHTML = `<div class="sync health-${sync.health}">
      <span class="sync-health"><span class="dotmark"></span>${healthText}</span>
      <dl>
        <dt>Последний проход</dt><dd>${timeAgo(sync.startedAt, state.now)}</dd>
        <dt>Длительность</dt><dd>${sync.duration ?? "—"} с</dd>
        <dt>Сравнение с</dt><dd>${escapeXml(source)}</dd>
        <dt>Обновлено</dt><dd>${sync.ok}</dd>
        <dt>Без изменений</dt><dd>${sync.unchanged}</dd>
        <dt>Не прошло</dt><dd>${sync.failed}</dd>
        <dt>Плохих строк в файле</dt><dd>${sync.invalid}</dd>
      </dl>
      ${issues.length ? `<ul class="issues">${issues.join("")}</ul>` : ""}
      ${sync.error ? `<p class="error-box">${escapeXml(sync.error)}</p>` : ""}
      ${error ? `<p class="error-box">${escapeXml(error)}</p>` : ""}
    </div>`;
}

function renderRestock() {
  const need = sortRows(state.rows.filter((r) => r.status !== "ok"), "daysOfStock", "asc").slice(0, 8);
  $("restock").innerHTML = need.map((r) => {
    const perDay = r.units / r.sales_30d.length;
    const left = r.stock === 0 ? "нет на складе" : `хватит на ${Math.floor(r.daysOfStock)} ${pluralRu(Math.floor(r.daysOfStock), ["день", "дня", "дней"])}`;
    return `<li><span>${escapeXml(r.name)}</span><span class="left">${left} · ${perDay.toFixed(1).replace(".", ",")} шт/день</span></li>`;
  }).join("") || "<li>Всего хватает</li>";
}

function renderHead() {
  $("thead").innerHTML = COLUMNS.map((c) => {
    const sort = state.sortKey === c.key ? (state.sortDir === "asc" ? "ascending" : "descending") : "none";
    return `<th scope="col" aria-sort="${sort}"><button type="button" data-key="${c.key}">${c.label}</button></th>`;
  }).join("");
}

function cell(r) {
  const badge = r.status === "out" ? `<span class="badge out">нет</span>` : r.status === "low" ? `<span class="badge low">мало</span>` : "";
  const change = r.priceChange === 0 ? "—"
    : `<span class="${r.priceChange > 0 ? "up" : "down"}">${formatPct(r.priceChangePct, { sign: true })}</span>`;
  const days = Number.isFinite(r.daysOfStock) ? Math.floor(r.daysOfStock) : "∞";
  return `<tr>
    <td>${escapeXml(r.name)}<div class="sku">${escapeXml(r.sku)} · ${escapeXml(r.category)}</div></td>
    <td>${r.stock} ${badge}</td>
    <td>${days}</td>
    <td>${formatRub(r.price)}</td>
    <td>${change}</td>
    <td>${sparkline(r.sales_30d)} ${r.units}</td>
    <td>${formatRub(r.revenue)}</td>
    <td>${formatPct(r.marginPct)}</td>
  </tr>`;
}

function renderTable() {
  renderHead();
  const shown = sortRows(filterRows(state.rows, state), state.sortKey, state.sortDir);
  $("tbody").innerHTML = shown.map(cell).join("") || `<tr><td colspan="${COLUMNS.length}">Ничего не найдено</td></tr>`;
  $("count").textContent = `Показано ${shown.length} ${pluralRu(shown.length, ["товар", "товара", "товаров"])} из ${state.rows.length}`;
}

function setupControls() {
  let t;
  $("search").addEventListener("input", (e) => {
    clearTimeout(t);
    t = setTimeout(() => { state.query = e.target.value; renderTable(); }, 120);
  });
  $("status-filter").addEventListener("change", (e) => { state.status = e.target.value; renderTable(); });
  $("thead").addEventListener("click", (e) => {
    const key = e.target.closest("button")?.dataset.key;
    if (!key) return;
    state.sortDir = state.sortKey === key && state.sortDir === "desc" ? "asc" : "desc";
    state.sortKey = key;
    renderTable();
  });
  const toggle = $("theme-toggle");
  const syncToggle = () => {
    const dark = document.documentElement.dataset.theme === "dark";
    toggle.setAttribute("aria-pressed", String(dark));
    toggle.textContent = dark ? "Светлая тема" : "Тёмная тема";
  };
  toggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch (e) { /* хранилище недоступно -- не страшно */ }
    syncToggle();
  });
  syncToggle();
  $("status-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      state.now = new Date();
      const sync = syncSummary(JSON.parse(await file.text()));
      renderSync(sync);
      renderKpis(kpis(state.rows), sync);
    } catch (err) {
      renderSync(null, `Не удалось прочитать ${file.name}: ${err.message}`);
    }
  });
}

async function main() {
  try {
    const [catalog, status] = await Promise.all([loadJson("data/demo-catalog.json"), loadJson("data/demo-status.json")]);
    state.now = new Date(status.next_run_at || Date.now()); // демо-данные «застывшие» во времени
    state.rows = catalog.products.map((p) => productMetrics(p));
    const end = new Date(catalog.period_end);
    const labels = Array.from({ length: catalog.days }, (_, i) => {
      const d = new Date(end); d.setDate(end.getDate() - (catalog.days - 1 - i));
      return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
    });
    $("period").textContent = `Период: ${labels[0]} — ${labels[labels.length - 1]} · демо-данные`;
    const sync = syncSummary(status);
    renderKpis(kpis(state.rows), sync);
    renderChart(dailyRevenue(state.rows), labels);
    renderSync(sync);
    renderRestock();
    $("top").innerHTML = barChart(topBy(state.rows, "revenue").map((r) => ({ label: r.name, value: r.revenue })), { format: formatRub });
    setupControls();
    renderTable();
  } catch (err) {
    $("period").textContent = `Не удалось загрузить данные: ${err.message}`;
  }
}

main();
