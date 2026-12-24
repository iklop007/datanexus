# -*- coding: utf-8 -*-
"""稳定性中心 API：SLO、告警、发布变更、混沌演练、链路追踪。"""
import time

import app
from app import route, ok, ApiError


@route("GET", "/api/stability/overview")
def overview(ctx, conn):
    st = app.store.get("stability", {})
    alerts = st.get("alerts", [])
    open_alerts = [a for a in alerts if a["status"] != "已关闭"]
    deploys = st.get("deploys", [])
    chaos = st.get("chaos", [])
    sim = app.sim
    return ok({
        "slo": st.get("slo", []),
        "alerts": alerts,
        "open_count": len(open_alerts),
        "p1_count": len([a for a in open_alerts if a["level"] == "P1"]),
        "deploys": deploys,
        "chaos": chaos,
        "chaos_active": {"latency_ms": sim.latency_inject_ms,
                         "down_nodes": sorted(sim.down_nodes),
                         "surge": time.time() < sim.surge_until},
        "traces": st.get("traces", []),
    })


@route("POST", "/api/stability/alerts/:id/ack")
def ack(ctx, conn):
    st = app.store.get("stability", {})
    a = app.store.find(st.get("alerts", []), "id", ctx.params["id"])
    if not a:
        raise ApiError(404, "告警不存在")
    owner = (ctx.json or {}).get("owner") or "周子墨"
    a["status"] = "处理中"
    a["owner"] = owner
    a["ack_time"] = int(time.time() * 1000)
    app.store.set("stability", st)
    return ok(a)


@route("POST", "/api/stability/alerts/:id/close")
def close(ctx, conn):
    st = app.store.get("stability", {})
    a = app.store.find(st.get("alerts", []), "id", ctx.params["id"])
    if not a:
        raise ApiError(404, "告警不存在")
    a["status"] = "已关闭"
    a["close_time"] = int(time.time() * 1000)
    app.store.set("stability", st)
    return ok(a)


@route("POST", "/api/stability/deploys/:id/advance")
def deploy_advance(ctx, conn):
    st = app.store.get("stability", {})
    d = app.store.find(st.get("deploys", []), "id", ctx.params["id"])
    if not d:
        raise ApiError(404, "发布单不存在")
    action = (ctx.json or {}).get("action", "next")
    steps = d.get("history", [])
    now = time.strftime("%H:%M")
    if action == "rollback":
        d["status"] = "已回滚"
        d["gray_percent"] = 0
        for s in steps:
            if not s["done"] and s["step"] != "回滚":
                s["step"] = "回滚"
                s["done"] = True
                s["time"] = now
                break
        else:
            steps.append({"step": "回滚", "time": now, "done": True})
    else:
        for s in steps:
            if not s["done"]:
                s["done"] = True
                s["time"] = now
                if "10%" in s["step"]:
                    d["gray_percent"] = 10
                    d["status"] = "灰度中"
                elif "25%" in s["step"]:
                    d["gray_percent"] = 25
                elif "50%" in s["step"]:
                    d["gray_percent"] = 50
                elif "全量" in s["step"]:
                    d["gray_percent"] = 100
                    d["status"] = "已全量"
                break
        else:
            d["status"] = "已全量"
            d["gray_percent"] = 100
    app.store.set("stability", st)
    return ok(d)


@route("POST", "/api/stability/chaos/:id/start")
def chaos_start(ctx, conn):
    try:
        app.sim.chaos_start(ctx.params["id"])
    except KeyError:
        raise ApiError(404, "演练不存在")
    return ok({"msg": "故障已注入：观察稳定性中心与实时链路的变化"})


@route("POST", "/api/stability/chaos/:id/stop")
def chaos_stop(ctx, conn):
    try:
        app.sim.chaos_stop(ctx.params["id"])
    except KeyError:
        raise ApiError(404, "演练不存在")
    return ok({"msg": "故障已恢复，演练完成"})


@route("GET", "/api/stability/traces/:id")
def trace_detail(ctx, conn):
    st = app.store.get("stability", {})
    t = app.store.find(st.get("traces", []), "id", ctx.params["id"])
    if not t:
        raise ApiError(404, "链路不存在")
    return ok(t)
