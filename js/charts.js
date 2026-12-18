// Графики на SVG без библиотек. Функции возвращают строку SVG, поэтому их легко тестировать.

export const escapeXml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const linearScale = ([d0, d1], [r0, r1]) => (x) => (d1 === d0 ? r0 : r0 + ((x - d0) * (r1 - r0)) / (d1 - d0));

/** «Красивые» деления оси: 0, 50 000, 100 000 … с шагом 1, 2 или 5 × 10^n. */
export function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

export function linePoints(values, { width, height, pad = 0, max } = {}) {
  const top = max ?? Math.max(...values, 0);
  const x = linearScale([0, Math.max(values.length - 1, 1)], [pad, width - pad]);
  const y = linearScale([0, top || 1], [height - pad, pad]);
  return values.map((v, i) => [Number(x(i).toFixed(1)), Number(y(v).toFixed(1))]);
}

const shortRub = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} млн` : n >= 1e3 ? `${Math.round(n / 1e3)} тыс` : String(n));

/** Линейный график с осями и заливкой. Точкам даны data-i для подсказки при наведении. */
export function lineChart(values, labels, { width = 720, height = 260, title = "" } = {}) {
  const padL = 56, padR = 12, padT = 12, padB = 28;
  const ticks = niceTicks(Math.max(...values, 0));
  const max = ticks[ticks.length - 1];
  const x = linearScale([0, Math.max(values.length - 1, 1)], [padL, width - padR]);
  const y = linearScale([0, max], [height - padB, padT]);
  const pts = values.map((v, i) => [x(i), y(v)]);
  const line = pts.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
  const area = `${line} L${x(values.length - 1).toFixed(1)} ${y(0)} L${x(0).toFixed(1)} ${y(0)} Z`;
  const grid = ticks
    .map((t) => `<line class="grid" x1="${padL}" x2="${width - padR}" y1="${y(t)}" y2="${y(t)}"/>` +
      `<text class="tick" x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${shortRub(t)}</text>`)
    .join("");
  const every = Math.ceil(labels.length / 6);
  const xLabels = labels
    .map((l, i) => (i % every === 0 || i === labels.length - 1)
      ? `<text class="tick" x="${x(i).toFixed(1)}" y="${height - 8}" text-anchor="${i === labels.length - 1 ? "end" : "middle"}">${escapeXml(l)}</text>` : "")
    .join("");
  const dots = pts.map(([px, py], i) => `<circle class="dot" data-i="${i}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3"/>`).join("");
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}" class="chart">` +
    `${grid}<path class="area" d="${area}"/><path class="line" d="${line}"/>${dots}${xLabels}</svg>`;
}

export function sparkline(values, { width = 96, height = 24 } = {}) {
  const pts = linePoints(values, { width, height, pad: 2 });
  return `<svg viewBox="0 0 ${width} ${height}" class="spark" aria-hidden="true">` +
    `<polyline points="${pts.map((p) => p.join(",")).join(" ")}"/></svg>`;
}

/** Горизонтальные столбики: [{label, value, note}]. */
export function barChart(items, { width = 360, barHeight = 26, gap = 10, format = String } = {}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  const labelW = 150;
  const w = linearScale([0, max], [0, width - labelW - 70]);
  const height = items.length * (barHeight + gap);
  const rows = items.map((it, i) => {
    const yy = i * (barHeight + gap);
    return `<text class="bar-label" x="0" y="${yy + barHeight / 2 + 5}">${escapeXml(it.label)}</text>` +
      `<rect class="bar" x="${labelW}" y="${yy}" width="${Math.max(w(it.value), 2).toFixed(1)}" height="${barHeight}" rx="4"/>` +
      `<text class="bar-value" x="${(labelW + w(it.value) + 6).toFixed(1)}" y="${yy + barHeight / 2 + 5}">${escapeXml(format(it.value))}</text>`;
  }).join("");
  return `<svg viewBox="0 0 ${width} ${height}" class="bars" role="img" aria-label="Топ товаров по выручке">${rows}</svg>`;
}
