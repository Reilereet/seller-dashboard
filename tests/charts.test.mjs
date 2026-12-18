import { test } from "node:test";
import assert from "node:assert/strict";
import { barChart, escapeXml, lineChart, linearScale, linePoints, niceTicks, sparkline } from "../js/charts.js";

test("линейная шкала переводит значения в пиксели", () => {
  const s = linearScale([0, 100], [200, 0]);
  assert.equal(s(0), 200);
  assert.equal(s(50), 100);
  assert.equal(linearScale([5, 5], [0, 10])(5), 0); // вырожденный домен не делит на ноль
});

test("красивые деления оси", () => {
  assert.deepEqual(niceTicks(320000), [0, 100000, 200000, 300000, 400000]);
  assert.deepEqual(niceTicks(9), [0, 5, 10]);
  assert.deepEqual(niceTicks(0), [0, 1]);
});

test("точки линии укладываются в область графика", () => {
  const pts = linePoints([0, 5, 10], { width: 100, height: 50, pad: 5 });
  assert.equal(pts.length, 3);
  assert.deepEqual(pts[0], [5, 45]);
  assert.deepEqual(pts[2], [95, 5]);
});

test("подписи экранируются: текст из данных не становится разметкой", () => {
  assert.equal(escapeXml(`<script>"x" & 'y'</script>`), "&lt;script&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/script&gt;");
  const svg = barChart([{ label: "<img onerror=alert(1)>", value: 10 }]);
  assert.ok(!svg.includes("<img"));
});

test("графики возвращают SVG с нужными элементами", () => {
  const svg = lineChart([1, 3, 2], ["1", "2", "3"], { title: "Выручка" });
  assert.match(svg, /^<svg viewBox="0 0 720 260"/);
  assert.equal((svg.match(/class="dot"/g) || []).length, 3);
  assert.match(sparkline([1, 2, 3]), /<polyline points="/);
});
