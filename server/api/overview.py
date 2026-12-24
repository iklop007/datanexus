# -*- coding: utf-8 -*-
"""总览 API：KPI、历史趋势、存储分布、链路健康。"""
import time

import app
from app import route, ok

LAYER_COLORS = {"ODS": "#3987e5", "DWD": "#199e70", "DWS": "#c98500", "ADS": "#d55181"}


@route("GET", "/api/overview")
def overview(ctx, conn):
    sim = app.sim
    snap = sim.snapshot()
    tables = app.store.get("warehouse_tables", [])
    pipelines = app.store.get("pipelines", [])
    services = app.store.get("services", [])

    # 分层存储分布
    layer_size = {}
    for t in tables:
        layer_size[t["layer"]] = layer_size.get(t["layer"], 0) + t["size_gb"]
    layers = [{"name": k, "value": round(layer_size.get(k, 0), 1),
               "tables": sum(1 for t in tables if t["layer"] == k),
               "color": LAYER_COLORS[k]} for k in ["ODS", "DWD", "DWS", "ADS"]]

    # 任务状态
    pl_status = {}
    for p in pipelines:
        pl_status[p.get("status", "idle")] = pl_status.get(p.get("status", "idle"), 0) + 1

    # 数据服务 TOP
    svc_top = sorted(services, key=lambda s: -s["qps"])[:6]
    svc_top = [{"name": s["name"], "value": s["qps"], "status": s["status"]} for s in svc_top]

    # 最近告警
    alerts = app.store.get("alerts", [])
    open_alerts = [a for a in alerts if a["status"] != "已关闭"][:5]

    kpi = [
        {"key": "gmv", "label": "今日 GMV", "value": snap["today"]["gmv"],
         "unit": "元", "fmt": "money", "delta": 12.6, "trend": "up"},
        {"key": "orders", "label": "今日订单量", "value": snap["today"]["orders"],
         "unit": "笔", "fmt": "int", "delta": 8.2, "trend": "up"},
        {"key": "uv", "label": "今日活跃用户", "value": snap["today"]["uv"],
         "unit": "人", "fmt": "int", "delta": 5.4, "trend": "up"},
        {"key": "pay_rate", "label": "支付转化率", "value": round(snap["today"]["pay_rate"] * 100, 2),
         "unit": "%", "fmt": "float", "delta": 0.8, "trend": "up"},
        {"key": "rt", "label": "实时事件速率", "value": round(sum(t["msgs_in"] for t in snap["kafka_topics"])),
         "unit": "条/s", "fmt": "int", "delta": 3.1, "trend": "up"},
        {"key": "svc_qps", "label": "数据服务 QPS", "value": sum(s["qps"] for s in services if s["status"] == "online"),
         "unit": "", "fmt": "int", "delta": -2.4, "trend": "down"},
    ]

    return ok({
        "kpi": kpi,
        "history": sim.history,
        "layers": layers,
        "pl_status": pl_status,
        "svc_top": svc_top,
        "open_alerts": open_alerts,
        "pipelines": [{"id": p["id"], "name": p["name"], "type": p["type"], "status": p.get("status", "idle"),
                       "schedule": p["schedule"], "last_run": p.get("last_run", 0),
                       "owner": p["owner"], "sla": p["sla"]} for p in pipelines],
        "ts": int(time.time() * 1000),
    })
