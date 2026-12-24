# -*- coding: utf-8 -*-
"""AI 工作台 API：智能助手（SSE 流式）、NL2SQL、知识库、Prompt 模板、模型接入、Agent 轨迹。"""
import json
import random
import threading
import time

import app
from app import route, ok, ApiError
from sse import open_stream, send
from ai.engine import RAGEngine, nl2sql, run_sql
from ai.llm import call_llm

rag = None  # 由 init 初始化


def init_rag():
    global rag
    if rag is None:
        rag = RAGEngine(app.store)
    return rag


def _ai():
    return app.store.get("ai", {})


def _now():
    return int(time.time() * 1000)


@route("GET", "/api/ai/overview")
def overview(ctx, conn):
    ai = _ai()
    sim = app.sim
    agents = ai.get("agents", [])
    models = ai.get("models", [])
    for m in models:
        m["tokens_today"] = sim.ai_tokens if m["id"] == "local-sim" else m["metrics"].get("tokens_today", 0)
    return ok({
        "agents": agents,
        "models": models,
        "knowledge_count": len(ai.get("knowledge", [])),
        "prompt_count": len(ai.get("prompts", [])),
        "conversation_count": len(ai.get("conversations", [])),
        "tokens_today": sim.ai_tokens,
        "usage_7d": [{"ts": t, "tokens": v} for t, v in _usage_7d()],
    })


def _usage_7d():
    rng = random.Random(7)
    base = time.time() - 6 * 86400
    out = []
    for i in range(7):
        ts = int((base + i * 86400) * 1000)
        out.append((ts, int(120000 * (0.6 + 0.4 * (i / 6)) * rng.uniform(0.9, 1.1))))
    return out


# ------------------------------------------------------------ 会话
@route("GET", "/api/ai/conversations")
def conversations(ctx, conn):
    return ok({"list": _ai().get("conversations", [])})


@route("POST", "/api/ai/conversations")
def new_conversation(ctx, conn):
    ai = _ai()
    conv = {"id": "c%d" % _now(), "title": "新会话", "messages": [], "updated": _now()}
    ai.setdefault("conversations", []).insert(0, conv)
    app.store.set("ai", ai)
    return ok(conv)


@route("DELETE", "/api/ai/conversations/:id")
def delete_conversation(ctx, conn):
    ai = _ai()
    ai["conversations"] = [c for c in ai.get("conversations", []) if c["id"] != ctx.params["id"]]
    app.store.set("ai", ai)
    return ok({"msg": "已删除"})


# ------------------------------------------------------------ 智能助手（SSE）
INTENT_LABEL = {"query": "数据查询", "metric": "指标口径", "table": "表结构元数据",
                "ops": "平台运维", "general": "知识问答"}


@route("POST", "/api/ai/chat")
def chat(ctx, conn):
    """流式问答：意图识别 -> RAG 检索 -> 生成（真实模型或本地引擎）。"""
    engine = init_rag()
    body = ctx.json or {}
    question = (body.get("question") or "").strip()
    conv_id = body.get("conversation_id")
    if not question:
        raise ApiError(400, "问题不能为空")
    if len(question) > 500:
        raise ApiError(400, "问题过长（<= 500 字）")

    ai = _ai()
    conv = app.store.find(ai.get("conversations", []), "id", conv_id) if conv_id else None
    if conv is None:
        conv = {"id": "c%d" % _now(), "title": question[:18], "messages": [], "updated": _now()}
        ai.setdefault("conversations", []).insert(0, conv)
    conv["messages"].append({"role": "user", "content": question, "ts": _now()})

    history = [m for m in conv["messages"] if m["role"] in ("user", "assistant")][-8:]
    intent = engine.classify(question)
    hits = engine.search(question, 3)

    wfile = open_stream(conn)
    rng = random.Random()
    sim = app.sim
    tokens_used = 0
    try:
        send(wfile, "intent", {"intent": intent, "label": INTENT_LABEL.get(intent, "问答")})
        time.sleep(0.12)
        send(wfile, "retrieval", {"hits": hits,
                                  "desc": "BM25 检索命中 %d 条（知识库/表目录/指标目录）" % len(hits)})
        time.sleep(0.18)

        # 尝试真实模型
        provider_text = None
        llm_messages = [{"role": "user", "content": q} if m["role"] == "user"
                        else {"role": "assistant", "content": m["content"]}
                        for m, q in [(m, m["content"]) for m in history]]
        system = ("你是数据平台智能助手。仅基于检索上下文回答，引用口径时标注来源；"
                  "检索上下文：" + json.dumps([{k: h[k] for k in ("title", "category", "snippet")}
                                               for h in hits], ensure_ascii=False))
        provider, text = call_llm(app.store, llm_messages, system)
        if text:
            provider_text = text
            tokens_used = len(text) * 2
        else:
            text, _ = engine.answer(question)
            tokens_used = len(text) * 2

        # 分块流式输出
        step = max(2, len(text) // 60)
        for i in range(0, len(text), step):
            send(wfile, "delta", {"text": text[i:i + step]})
            time.sleep(0.018)
        answer_meta = {"model": provider or "本地模拟推理引擎"}
        conv["messages"].append({"role": "assistant", "content": text,
                                 "ts": _now(), "citations": hits,
                                 "model": answer_meta["model"]})
        sim.ai_tokens += tokens_used
        if provider_text is None:
            for m in ai.get("models", []):
                if m["id"] == "local-sim":
                    mm = m.setdefault("metrics", {})
                    mm["tokens_today"] = mm.get("tokens_today", 0) + tokens_used
                    mm["calls_today"] = mm.get("calls_today", 0) + 1
        conv["updated"] = _now()
        app.store.set("ai", ai)
        send(wfile, "done", {"conversation_id": conv["id"], "tokens": tokens_used,
                             "model": answer_meta["model"], "citations": hits})
    except (BrokenPipeError, ConnectionResetError, OSError):
        pass
    return None


@route("POST", "/api/ai/feedback")
def feedback(ctx, conn):
    body = ctx.json or {}
    ai = _ai()
    conv = app.store.find(ai.get("conversations", []), "id", body.get("conversation_id"))
    if conv and conv["messages"]:
        last = conv["messages"][-1]
        last["feedback"] = body.get("feedback")  # like / dislike
        if body.get("comment"):
            last["feedback_comment"] = body["comment"]
        app.store.set("ai", ai)
    return ok({"msg": "感谢反馈"})


# ------------------------------------------------------------ NL2SQL
@route("POST", "/api/ai/nl2sql")
def gen_sql(ctx, conn):
    question = (ctx.json or {}).get("question", "").strip()
    if not question:
        raise ApiError(400, "请输入查询需求")
    info = nl2sql(question)
    if not info.get("sql"):
        raise ApiError(422, info.get("message") or "无法解析")
    return ok(info)


@route("POST", "/api/ai/nl2sql/run")
def run(ctx, conn):
    question = (ctx.json or {}).get("question", "").strip()
    if not question:
        raise ApiError(400, "请输入查询需求")
    result = run_sql(None, question)
    if result.get("error"):
        raise ApiError(422, result["error"])
    sim = app.sim
    sim.ai_tokens += 120
    return ok(result)


# ------------------------------------------------------------ 知识库
@route("GET", "/api/ai/knowledge")
def knowledge(ctx, conn):
    return ok({"list": _ai().get("knowledge", [])})


@route("POST", "/api/ai/knowledge")
def add_knowledge(ctx, conn):
    body = ctx.json or {}
    title = (body.get("title") or "").strip()
    content = (body.get("content") or "").strip()
    if not title or not content:
        raise ApiError(400, "标题与内容必填")
    ai = _ai()
    doc = {"id": "k%d" % _now(), "title": title,
           "category": body.get("category") or "业务口径",
           "updated": time.strftime("%Y-%m-%d"), "desc": content[:60] + ("…" if len(content) > 60 else ""),
           "content": content}
    ai.setdefault("knowledge", []).insert(0, doc)
    app.store.set("ai", ai)
    return ok(doc)


@route("DELETE", "/api/ai/knowledge/:id")
def del_knowledge(ctx, conn):
    ai = _ai()
    ai["knowledge"] = [k for k in ai.get("knowledge", []) if k["id"] != ctx.params["id"]]
    app.store.set("ai", ai)
    return ok({"msg": "已删除"})


@route("POST", "/api/ai/knowledge/search")
def search_knowledge(ctx, conn):
    engine = init_rag()
    q = (ctx.json or {}).get("query", "").strip()
    hits = engine.search(q, 5) if q else []
    return ok({"hits": hits, "chunks": 8, "embedding": "bge-large-zh-v1.5（演示口径）"})


# ------------------------------------------------------------ Prompt 模板
@route("GET", "/api/ai/prompts")
def prompts(ctx, conn):
    return ok({"list": _ai().get("prompts", [])})


@route("POST", "/api/ai/prompts/:id")
def save_prompt(ctx, conn):
    ai = _ai()
    p = app.store.find(ai.get("prompts", []), "id", ctx.params["id"])
    if not p:
        raise ApiError(404, "模板不存在")
    body = ctx.json or {}
    p["template"] = body.get("template", p["template"])
    p["updated"] = time.strftime("%Y-%m-%d")
    app.store.set("ai", ai)
    return ok(p)


# ------------------------------------------------------------ 模型接入
@route("GET", "/api/ai/models")
def models(ctx, conn):
    ai = _ai()
    sim = app.sim
    out = []
    for m in ai.get("models", []):
        mm = dict(m)
        mm["tokens_today"] = sim.ai_tokens if m["id"] == "local-sim" else m["metrics"].get("tokens_today", 0)
        # 脱敏 api_key
        key = mm.get("config", {}).get("api_key", "")
        if key:
            mm["config"] = dict(mm["config"])
            mm["config"]["api_key"] = key[:4] + "****" if len(key) > 6 else "****"
        out.append(mm)
    return ok({"list": out})


@route("POST", "/api/ai/models/:id")
def save_model(ctx, conn):
    ai = _ai()
    m = app.store.find(ai.get("models", []), "id", ctx.params["id"])
    if not m:
        raise ApiError(404, "模型不存在")
    body = ctx.json or {}
    if "enabled" in body:
        m["enabled"] = bool(body["enabled"])
    if body.get("config"):
        for k, v in body["config"].items():
            if v and "****" not in str(v):
                m.setdefault("config", {})[k] = v
    app.store.set("ai", ai)
    key = m.get("config", {}).get("api_key", "")
    m = dict(m)
    m["config"] = dict(m.get("config", {}))
    if key:
        m["config"]["api_key"] = key[:4] + "****"
    return ok(m)


# ------------------------------------------------------------ Agent 轨迹
@route("GET", "/api/ai/agents/:id/runs")
def agent_runs(ctx, conn):
    ag = app.store.find(_ai().get("agents", []), "id", ctx.params["id"])
    if not ag:
        raise ApiError(404, "Agent 不存在")
    rng = random.Random()
    steps = ag.get("steps", [])
    run = {"agent": ag["id"], "id": "run%d" % _now(),
           "question": rng.choice(["GMV 环比下降 5% 是什么原因？",
                                   "广东省支付转化率为什么低于大盘？",
                                   "今日订单量异常波动分析"]),
           "steps": []}
    t = 0
    for s in steps:
        dur = rng.uniform(120, 900)
        t += dur
        detail = {"intent": "意图分类：%s" % s["desc"], "retrieval": "检索 3 条相关文档",
                  "llm": "生成完成（tokens: %d）" % rng.randint(180, 900),
                  "verify": "SQL 语法校验通过", "exec": "查询完成，返回 10 行"}.get(s["type"], s["desc"])
        run["steps"].append({"name": s["name"], "type": s["type"], "dur_ms": int(dur),
                             "status": "done", "detail": detail})
    run["total_ms"] = int(t)
    run["conclusion"] = "维度下钻发现：主要贡献为「数码家电」类目支付转化率下降 3.2pp，"
    run["conclusion"] += "与昨日发布的活动券核销异常相关，建议回滚券配置并观察 30 分钟。"
    return ok(run)
