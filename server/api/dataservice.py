# -*- coding: utf-8 -*-
"""数据服务 API：服务目录、服务详情、在线调试调用。"""
import random
import time

import app
from app import route, ok, ApiError


@route("GET", "/api/services")
def services(ctx, conn):
    svcs = app.store.get("services", [])
    sim = app.sim
    down = {s for s in sim.down_nodes if s.startswith("svc_")}
    groups = {}
    for s in svcs:
        item = dict(s)
        if item["id"] in down:
            item["status"] = "offline"
        item.pop("callers", None)
        groups.setdefault(item["group"], []).append(item)
    return ok({"groups": groups, "total": len(svcs)})


@route("GET", "/api/services/:id")
def detail(ctx, conn):
    s = app.store.find(app.store.get("services", []), "id", ctx.params["id"])
    if not s:
        raise ApiError(404, "服务不存在")
    s = dict(s)
    s["today_calls"] = s["qps"] * 86400
    s["error_rate"] = 0.12 if s["status"] == "online" else 2.4
    # 近24h QPS 序列
    rng = random.Random(42)
    qps24 = [round(s["qps"] * rng.uniform(0.82, 1.18)) for _ in range(24)]
    s["qps_24h"] = qps24
    s["latency_24h"] = [round(s["avg_ms"] * rng.uniform(0.8, 1.6), 1) for _ in range(24)]
    return ok(s)


@route("POST", "/api/services/:id/invoke")
def invoke(ctx, conn):
    s = app.store.find(app.store.get("services", []), "id", ctx.params["id"])
    if not s:
        raise ApiError(404, "服务不存在")
    sim = app.sim
    # 混沌演练延迟注入 / 服务宕机
    if s["id"] in sim.down_nodes:
        raise ApiError(503, "服务不可用（混沌演练注入：节点宕机）")
    latency = s["avg_ms"] / 1000 + sim.latency_inject_ms / 1000
    time.sleep(min(latency, 1.5))
    body = ctx.json or {}
    rng = random.Random()
    data = dict(s["response_example"]["data"])
    # 用请求参数微调返回
    if "top" in body:
        try:
            topn = int(body["top"])
        except (TypeError, ValueError):
            topn = 5
        data = [{"rank": i + 1, "name": "示例商品 %d" % (i + 1),
                 "value": round(rng.uniform(100000, 900000), 2)} for i in range(topn)]
    if s["id"] == "svc_realtime_screen":
        snap = sim.snapshot()
        data = {"gmv": snap["today"]["gmv"], "orders": snap["today"]["orders"],
                "uv": snap["today"]["uv"], "pay_rate": snap["today"]["pay_rate"],
                "trend": snap["trend"][-20:]}
    return ok({
        "service": s["name"], "path": s["path"], "version": s["version"],
        "elapsed_ms": round((s["avg_ms"] + sim.latency_inject_ms) * rng.uniform(0.9, 1.3), 1),
        "trace_id": "TRACE-%06x" % rng.randint(0, 0xFFFFFF),
        "data": data,
        "hint": "演示环境：返回数据由本地模拟引擎按口径生成",
    })
