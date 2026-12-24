# -*- coding: utf-8 -*-
"""数据开发 API：管道列表/详情/日志、手动运行、暂停恢复、新建任务。"""
import time

import app
from app import route, ok, ApiError


def _with_runtime(p):
    d = {k: v for k, v in p.items() if not k.startswith("_")}
    d["logs"] = list(p.get("_logs", []))
    d["progress"] = app.sim._pl_progress(p)
    d["running"] = p.get("status") == "running"
    if p.get("status") == "running":
        d["elapsed_s"] = round(time.time() - p.get("_started", time.time()), 1)
    return d


@route("GET", "/api/pipelines")
def pipelines(ctx, conn):
    out = [_with_runtime(p) for p in app.store.get("pipelines", [])]
    # 运行实例历史（每管道最近5次）
    for d, p in zip(out, app.store.get("pipelines", [])):
        runs = p.get("run_history", [])
        d["run_history"] = runs[-8:][::-1]
    return ok({"list": out})


@route("GET", "/api/pipelines/:id")
def pipeline_detail(ctx, conn):
    p = app.store.find(app.store.get("pipelines", []), "id", ctx.params["id"])
    if not p:
        raise ApiError(404, "管道不存在")
    return ok(_with_runtime(p))


@route("POST", "/api/pipelines/:id/run")
def run(ctx, conn):
    p = app.store.find(app.store.get("pipelines", []), "id", ctx.params["id"])
    if not p:
        raise ApiError(404, "管道不存在")
    if p.get("status") == "running":
        raise ApiError(409, "任务运行中，请稍候")
    app.sim.manual_run(ctx.params["id"])
    return ok({"msg": "已触发手动运行", "pipeline_id": ctx.params["id"]})


@route("POST", "/api/pipelines/:id/toggle")
def toggle(ctx, conn):
    p = app.store.find(app.store.get("pipelines", []), "id", ctx.params["id"])
    if not p:
        raise ApiError(404, "管道不存在")
    p["paused"] = not p.get("paused", False)
    p["status"] = "paused" if p["paused"] else "success"
    app.store.set("pipelines", app.store.get("pipelines", []))
    return ok({"paused": p["paused"]})


@route("POST", "/api/pipelines")
def create(ctx, conn):
    body = ctx.json or {}
    name = (body.get("name") or "").strip()
    if not name:
        raise ApiError(400, "任务名称必填")
    pl = {"id": "pl_%d" % int(time.time()), "name": name,
          "type": body.get("type") or "离线", "engine": body.get("engine") or "Spark SQL",
          "schedule": body.get("schedule") or "每天", "interval_sec": 120,
          "base_duration": 6, "fail_rate": 0.02,
          "owner": body.get("owner") or "周子墨", "owner_id": "m1",
          "node": body.get("node") or "spark-01",
          "target_table": body.get("target_table"), "base_rows": 0,
          "sla": body.get("sla") or "产出延迟 <= 30min",
          "desc": body.get("desc") or "新建任务，待补充描述。",
          "dag_stages": [{"name": "读取源表", "layer": "source"},
                         {"name": "清洗与加工", "layer": "dwd"},
                         {"name": "写入目标表", "layer": "dws"}],
          "status": "idle", "paused": False, "last_run": 0,
          "today_runs": 0, "today_fail": 0}
    app.store.set("pipelines", app.store.get("pipelines", []) + [pl])
    return ok(pl)
