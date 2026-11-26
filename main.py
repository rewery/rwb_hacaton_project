from __future__ import annotations

import os
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any

import openpyxl
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent
WORKBOOK = ROOT / "Модель_mesh.xlsx"
INDEX = ROOT / "index.html"

app = FastAPI(title="Mesh Delivery Excel Backend", docs_url="/api/docs")
_cache_lock = threading.Lock()
_cache: dict[str, Any] = {"signature": None, "payload": None}


def val(value: Any, default: Any = None) -> Any:
    if value is None:
        return default
    if isinstance(value, (str, int, float, bool)):
        return value
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def number(value: Any, default: float = 0.0) -> float:
    try:
        return float(value) if value is not None else default
    except (TypeError, ValueError):
        return default


def signature() -> str:
    st = WORKBOOK.stat()
    return f"{st.st_mtime_ns}:{st.st_size}"


def sheet_rows(wb, name: str):
    if name not in wb.sheetnames:
        return []
    return list(wb[name].iter_rows(values_only=True))


def build_payload() -> dict[str, Any]:
    if not WORKBOOK.exists():
        raise FileNotFoundError(f"Не найден файл: {WORKBOOK.name}")
    # data_only=True reads formula results calculated and saved by Excel.
    wb = openpyxl.load_workbook(WORKBOOK, data_only=True, read_only=True)
    try:
        # Parameters: title rows 1-3, headers row 4, values in columns A:D.
        params = []
        param_map = {}
        for row in sheet_rows(wb, "Параметры")[4:]:
            if not row or not row[0]:
                continue
            name = str(row[0])
            value = val(row[1])
            unit = val(row[2], "")
            comment = val(row[3], "")
            if value is not None:
                params.append({"name": name, "value": value, "unit": unit, "comment": comment})
                param_map[name] = value

        def p(name, default=0):
            return number(param_map.get(name), default)

        products = []
        product_rows = sheet_rows(wb, "Товары")
        for row in product_rows[3:]:
            if not row or not row[0]:
                continue
            products.append({
                "sku": val(row[0]), "name": val(row[1]), "group": val(row[2]),
                "storage": val(row[3]), "shelf_days": val(row[4], 0),
                "orders_per_day": val(row[5], 0)
            })

        orders = []
        order_rows = sheet_rows(wb, "Заказы")
        route_counts: dict[str, int] = {}
        pvz_counts: dict[str, int] = {}
        for row in order_rows[3:]:
            if not row or row[0] is None:
                continue
            # Columns A:S are the original workbook model. Formulas are read
            # from cached values that Excel writes when it recalculates/saves.
            route = val(row[9], "Не рассчитано") if len(row) > 9 else "Не рассчитано"
            delivery_pvz = val(row[5], "")
            route_counts[str(route)] = route_counts.get(str(route), 0) + 1
            pvz_counts[str(delivery_pvz)] = pvz_counts.get(str(delivery_pvz), 0) + 1
            orders.append({
                "id": val(row[0]), "day": val(row[1]), "sku": val(row[2]),
                "group": val(row[3]), "shelf_days": val(row[4]),
                "delivery_pvz": delivery_pvz, "qty": val(row[6]),
                "returned": bool(number(row[7])), "storage": val(row[8]),
                "route": route, "orders_in_direction": val(row[10]),
                "trips": val(row[11]), "transport": val(row[12]),
                "old_cost": val(row[13]), "new_cost": val(row[14]),
                "saving": val(row[15]), "seller_storage": val(row[16]),
                "pvz_margin": val(row[17])
            })

        # Prefer the workbook's own comparison sheet for headline figures.
        comparison = []
        comparison_rows = sheet_rows(wb, "Сравнение")
        comparison_map = {}
        for row in comparison_rows[4:]:
            if row and row[0] is not None:
                label, value = str(row[0]), val(row[1])
                comparison.append({"label": label, "value": value})
                comparison_map[label] = value

        def metric(label, fallback=0):
            return number(comparison_map.get(label), fallback)

        old_total = metric("Расходы МП — старая схема (всё через хаб)",
                           sum(number(x["old_cost"]) for x in orders))
        new_total = metric("Расходы МП — новая схема (mesh по правилам)",
                           sum(number(x["new_cost"]) for x in orders))
        saving = metric("Экономия, ₽", old_total - new_total)
        saving_pct = metric("Экономия, %", saving / old_total if old_total else 0)
        metrics = {
            "orders": len(orders), "old_total": old_total, "new_total": new_total,
            "saving": saving, "saving_pct": saving_pct, "routes": route_counts,
            "products": len(products)
        }

        returns = []
        for row in sheet_rows(wb, "Возвраты")[4:]:
            if row and row[0] is not None:
                returns.append({"label": val(row[0]), "value": val(row[1])})

        sheets = {}
        for ws in wb.worksheets:
            if ws.title != "Заказы":
                sheets[ws.title] = [[val(c) for c in row] for row in ws.iter_rows(values_only=True)]
        k2 = sheets.get("К2_Панель", [])
        uncomputed = not (len(k2) > 4 and len(k2[4]) > 1 and k2[4][1] is not None)
        pvz = [{"code": code, "orders": count} for code, count in sorted(pvz_counts.items()) if code not in ("", "None")]
        payload = {
            "workbook": WORKBOOK.name,
            "version": signature(),
            "metrics": metrics,
            "products": products,
            "orders": orders,
            "parameters": params,
            "params": {
                "trip_cost": p("Остановок в рейсе") * p("Стоимость одной остановки")
                             + p("Длина рейса") * p("Стоимость километра")
                             + p("Простой курьера за рейс") * p("Час работы курьера"),
                "min_orders": p("Минимум заказов, чтобы рейс поехал"),
                "trip_windows": p("Окон рейсов в день"),
                "hub_cost": p("Хаб + магистраль на заказ"),
            },
            "pvz": pvz,
            "comparison": comparison,
            "returns": returns,
            "sheets": sheets,
            "uncomputed": uncomputed,
        }
        return payload
    finally:
        wb.close()


def get_payload():
    sig = signature()
    with _cache_lock:
        if _cache["signature"] != sig or _cache["payload"] is None:
            try:
                payload = build_payload()
            except PermissionError as exc:
                raise HTTPException(status_code=423, detail="Excel занят другим процессом. Сохраните и закройте книгу, затем обновите страницу.") from exc
            except Exception as exc:
                raise HTTPException(status_code=500, detail=f"Не удалось прочитать Excel: {exc}") from exc
            _cache["signature"] = sig
            _cache["payload"] = payload
        return _cache["payload"]


@app.get("/")
def home():
    if not INDEX.exists():
        raise HTTPException(status_code=404, detail="Не найден index.html")
    return FileResponse(INDEX)


@app.get("/api/data")
def api_data():
    return get_payload()


@app.get("/api/health")
def health():
    return {"ok": True, "workbook_exists": WORKBOOK.exists(), "workbook": WORKBOOK.name}


if __name__ == "__main__":
    import uvicorn
    webbrowser.Timer if False else None
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=False)
