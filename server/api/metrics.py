# -*- coding: utf-8 -*-
"""指标平台 API：指标目录、详情、新建、指标地图。"""
import time

import app
from app import route, ok, ApiError

TYPE_ORDER = {"原子指标": 0, "派生指标": 1, "复合指标": 2}


@route("GET", "/api/metrics")
def metrics(ctx, conn):
    q = (ctx.q("q") or "").strip().lower()
    mtype = ctx.q("type")
    items = app.store.get("metrics", [])
    out = []
    for m in items:
        if mtype and m["type"] != mtype:
            continue
        if q and q not in (m["name"] + m.get("en_name", "") + m["def"] + m["domain"]).lower():
            continue
        out.append(m)
    out.sort(key=lambda m: (TYPE_ORDER.get(m["type"], 9), m["name"]))
    stat = {}
    for m in items:
        stat[m["type"]] = stat.get(m["type"], 0) + 1
    return ok({"list": out, "total": len(items), "stat": stat})


@route("GET", "/api/metrics/map")
def metric_map(ctx, conn):
    """指标地图：指标 -> 维度 -> 数仓表 的映射关系。"""
    items = app.store.get("metrics", [])
    nodes, edges = [], []
    for m in items:
        nodes.append({"id": m["id"], "name": m["name"], "kind": "metric",
                      "type": m["type"], "domain": m["domain"]})
        for d in m.get("dims", []):
            did = "dim:" + d
            if not any(n["id"] == did for n in nodes):
                nodes.append({"id": did, "name": d, "kind": "dim", "type": "维度", "domain": "—"})
            edges.append({"source": m["id"], "target": did})
        if m.get("table"):
            if not any(n["id"] == m["table"] for n in nodes):
                t = app.store.find(app.store.get("warehouse_tables", []), "id", m["table"])
                nodes.append({"id": m["table"], "name": t["cn_name"] if t else m["table"],
                              "kind": "table", "type": t["layer"] if t else "数仓表",
                              "domain": t["domain"] if t else "—"})
            edges.append({"source": m["table"], "target": m["id"]})
    return ok({"nodes": nodes, "edges": edges})


@route("GET", "/api/metrics/:id")
def metric_detail(ctx, conn):
    m = app.store.find(app.store.get("metrics", []), "id", ctx.params["id"])
    if not m:
        raise ApiError(404, "指标不存在")
    d = dict(m)
    d["upstream"] = [app.store.find(app.store.get("metrics", []), "id", um) or {"id": um}
                     for um in m.get("upstream_metrics", [])]
    d["downstream"] = [x for x in app.store.get("metrics", [])
                       if m["id"] in x.get("upstream_metrics", [])]
    d["table_ref"] = app.store.find(app.store.get("warehouse_tables", []), "id", m.get("table"))
    return ok(d)


@route("POST", "/api/metrics")
def create_metric(ctx, conn):
    body = ctx.json or {}
    name = (body.get("name") or "").strip()
    if not name:
        raise ApiError(400, "指标名称必填")
    m = {"id": "m_%d" % int(time.time()), "name": name,
         "en_name": body.get("en_name") or "metric_%d" % int(time.time()),
         "type": body.get("type") or "原子指标",
         "domain": body.get("domain") or "交易域",
         "status": "开发中", "owner": body.get("owner") or "周子墨",
         "owner_id": "m1", "version": "v0.1",
         "dims": (body.get("dims") or "时间").replace("，", ",").split(","),
         "def": body.get("def") or "口径待补充。",
         "sql": body.get("sql") or "-- 计算逻辑待补充",
         "table": body.get("table") or "",
         "upstream_metrics": [], "trend": []}
    app.store.set("metrics", app.store.get("metrics", []) + [m])
    return ok(m)
