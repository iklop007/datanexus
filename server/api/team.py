# -*- coding: utf-8 -*-
"""团队管理 API：成员、任务看板（拖拽）、方案评审、培养计划、分享、排班。"""
import time

import app
from app import route, ok, ApiError

STATUS_FLOW = ["todo", "doing", "review", "done"]
STATUS_NAME = {"todo": "待办", "doing": "进行中", "review": "评审中", "done": "已完成"}


def _team():
    return app.store.get("team", {})


@route("GET", "/api/team/overview")
def overview(ctx, conn):
    t = _team()
    members = t.get("members", [])
    tasks = t.get("tasks", [])
    for task in tasks:
        owner = app.store.find(members, "id", task.get("owner_id"))
        task["owner_name"] = owner["name"] if owner else "未分配"
    return ok({
        "members": members,
        "groups": t.get("groups", []),
        "tasks": tasks,
        "reviews": t.get("reviews", []),
        "growth": t.get("growth", []),
        "shares": t.get("shares", []),
        "oncall": t.get("oncall", []),
    })


@route("POST", "/api/team/tasks")
def create_task(ctx, conn):
    body = ctx.json or {}
    title = (body.get("title") or "").strip()
    if not title:
        raise ApiError(400, "任务标题必填")
    task = {"id": "t%d" % int(time.time()), "title": title,
            "status": body.get("status") or "todo",
            "priority": body.get("priority") or "P2",
            "owner_id": body.get("owner_id") or "m1",
            "due": body.get("due") or "2027-01-31",
            "project": body.get("project") or "日常迭代",
            "tags": body.get("tags") or []}
    t = _team()
    t["tasks"] = t.get("tasks", []) + [task]
    app.store.set("team", t)
    return ok(task)


@route("POST", "/api/team/tasks/:id/move")
def move_task(ctx, conn):
    body = ctx.json or {}
    to = body.get("status")
    if to not in STATUS_FLOW:
        raise ApiError(400, "非法状态: %s" % to)
    t = _team()
    task = app.store.find(t.get("tasks", []), "id", ctx.params["id"])
    if not task:
        raise ApiError(404, "任务不存在")
    task["status"] = to
    if to == "done":
        task["done_at"] = int(time.time() * 1000)
    app.store.set("team", t)
    return ok({"id": task["id"], "status": to, "label": STATUS_NAME[to]})


@route("POST", "/api/team/reviews/:id/status")
def review_status(ctx, conn):
    body = ctx.json or {}
    to = body.get("status")
    if to not in ("待评审", "评审中", "已通过", "需修改"):
        raise ApiError(400, "非法评审状态")
    t = _team()
    r = app.store.find(t.get("reviews", []), "id", ctx.params["id"])
    if not r:
        raise ApiError(404, "评审不存在")
    r["status"] = to
    app.store.set("team", t)
    return ok(r)


@route("POST", "/api/team/reviews/:id/comment")
def review_comment(ctx, conn):
    body = ctx.json or {}
    text = (body.get("text") or "").strip()
    if not text:
        raise ApiError(400, "评审意见不能为空")
    t = _team()
    r = app.store.find(t.get("reviews", []), "id", ctx.params["id"])
    if not r:
        raise ApiError(404, "评审不存在")
    r.setdefault("comments", []).append({"who": body.get("who") or "m1", "text": text})
    app.store.set("team", t)
    return ok(r)
