# -*- coding: utf-8 -*-
"""实时计算 API：Flink 任务、Kafka Topic、实时快照、SSE 订阅。"""
import random
import threading
import time

import app
from app import route, ok
from sse import open_stream, send


@route("GET", "/api/realtime/jobs")
def jobs(ctx, conn):
    sim = app.sim
    jobs = [dict(j) for j in app.store.get("flink_jobs", [])]
    rng = random.Random()
    for j in jobs:
        if j["id"] in sim.down_nodes:
            j["status"] = "RESTARTING"
            j["restarts"] += 1
        if j["status"] == "RUNNING":
            j["cpu"] = round(max(5, j["cpu"] + rng.uniform(-4, 4)), 1)
            j["delay_ms"] = max(100, int(j["delay_ms"] + rng.uniform(-40, 40)))
            j["ck_ms"] = max(200, int(j["ck_ms"] + rng.uniform(-60, 60)))
        j["progress"] = 100
    return ok({"list": jobs})


@route("GET", "/api/realtime/topics")
def topics(ctx, conn):
    snap = app.sim.snapshot()
    return ok({"list": snap["kafka_topics"], "ts": snap["ts"]})


@route("GET", "/api/realtime/snapshot")
def snapshot(ctx, conn):
    return ok(app.sim.snapshot())


@route("GET", "/api/stream/realtime")
def stream(ctx, conn):
    """SSE 实时推送：大屏与实时模块共用。"""
    sim = app.sim
    wfile = open_stream(conn)
    q = sim.broker.subscribe()
    try:
        send(wfile, "snapshot", sim.snapshot())
        send(wfile, "hello", {"msg": "实时通道已建立", "interval_ms": 2000})
        while True:
            try:
                event, data = q.get(timeout=20)
            except Exception:
                send(wfile, "ping", {"ts": int(time.time() * 1000)})
                continue
            try:
                send(wfile, event, data)
            except (BrokenPipeError, ConnectionResetError, OSError):
                break
    finally:
        sim.broker.unsubscribe(q)
    return None
