"""Генерирует синтетические демо-данные для дашборда (воспроизводимо, seed=42).

    python scripts/make_demo_data.py

data/demo-catalog.json -- товары с ценой, себестоимостью, остатком и продажами за 30 дней;
data/demo-status.json  -- сводка прохода в формате status.json из wb-stock-sync.
"""
import json
import math
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

random.seed(42)
OUT = Path(__file__).resolve().parent.parent / "data"
END = date(2026, 12, 17)
DAYS = 30

# название -> себестоимость, ₽ (порядок цен близок к реальному рынку)
CATEGORIES = {
    "Мотозапчасти": {"Свеча зажигания": 180, "Цепь приводная": 1350, "Трос сцепления": 260, "Колодки тормозные": 420,
                     "Фильтр воздушный": 390, "Звезда ведущая": 650, "Грипсы": 520, "Рычаг тормоза": 480,
                     "Зеркало": 310, "Подножка": 870},
    "Экипировка": {"Перчатки мото": 1100, "Шлем кроссовый": 4800, "Очки кроссовые": 1400, "Наколенники": 1600,
                   "Черепаха защитная": 3900, "Мотоботы": 6200, "Джерси": 1300, "Штаны кроссовые": 3100},
    "Масла и химия": {"Масло 2T": 420, "Масло 4T 10W-40": 560, "Смазка цепи": 330, "Очиститель карбюратора": 240,
                      "Герметик": 190, "Тормозная жидкость DOT4": 210},
    "Аксессуары": {"Сумка на бак": 1250, "Держатель телефона": 450, "Чехол на мотоцикл": 980, "Брелок": 90,
                   "Наклейки набор": 120, "Замок дисковый": 760},
}

products = []
n = 0
for category, items in CATEGORIES.items():
    for name, cost in items.items():
        n += 1
        markup = random.uniform(1.45, 2.2)
        price = int(round(cost * markup / 10) * 10)
        changed = random.random() < 0.3
        prev_price = int(round(price * random.uniform(0.85, 1.12) / 10) * 10) if changed else price
        popularity = random.uniform(0.2, 6.0) * (3000 / (price + 600))
        trend = random.uniform(-0.015, 0.025)
        sales = []
        for d in range(DAYS):
            weekend = 1.25 if (END - timedelta(days=DAYS - 1 - d)).weekday() >= 5 else 1.0
            lam = max(0.0, popularity * weekend * (1 + trend * d))
            # пуассоновский шум без numpy
            k, p, l = 0, 1.0, math.exp(-lam)
            while True:
                p *= random.random()
                if p <= l:
                    break
                k += 1
            sales.append(k)
        stock = random.choice([0, 0, 2, 3, 5, 8, 12, 20, 35, 60, 120])
        products.append({
            "sku": f"PL-{100 + n}",
            "barcode": f"4600000{n:06d}",
            "name": name,
            "category": category,
            "stock": stock,
            "price": price,
            "prev_price": prev_price,
            "cost": cost,
            "sales_30d": sales,
        })

catalog = {
    "generated_for": "демо-данные, сгенерированы scripts/make_demo_data.py",
    "period_end": END.isoformat(),
    "days": DAYS,
    "products": products,
}

start = datetime(2026, 12, 17, 9, 0, 3, tzinfo=timezone.utc)
failed = [
    {"barcode": products[4]["barcode"], "amount": products[4]["stock"], "error": "нет карточки с этим баркодом в кабинете продавца"},
    {"barcode": products[17]["barcode"], "amount": products[17]["stock"], "error": "HTTP 429: banned for repeated 429, исчерпаны повторы"},
]
status = {
    "service_started_at": "2026-12-17T06:00:00+00:00",
    "mode": "continuous",
    "next_run_at": "2026-12-17T09:01:03+00:00",
    "last_run": {
        "started_at": start.isoformat(),
        "finished_at": (start + timedelta(seconds=41.3)).isoformat(),
        "duration_seconds": 41.3,
        "file_status": "ok",
        "is_zero_out_run": False,
        "warehouse_id": "507",
        "total_rows_in_file": len(products) + 3,
        "total_targets": len(products),
        "skipped_unchanged": len(products) - 14,
        "stocks_source": "wb",
        "wb_read_error": "",
        "cache_stale_count": 0,
        "pushed_ok": 12,
        "pushed_failed_count": len(failed),
        "pushed_failed": failed,
        "skipped_validation": [
            {"line_no": 7, "raw": "4600000000099;н/д", "reason": "остаток не является целым числом"},
            {"line_no": 19, "raw": "4600000000123;-3", "reason": "отрицательный остаток"},
        ],
        "duplicate_barcodes": [{"barcode": products[2]["barcode"], "values": [5, 6], "used": 6}],
        "error": "",
    },
}

(OUT / "demo-catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=1), encoding="utf-8")
(OUT / "demo-status.json").write_text(json.dumps(status, ensure_ascii=False, indent=1), encoding="utf-8")
print(len(products), "товаров")
