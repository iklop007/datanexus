# -*- coding: utf-8 -*-
"""架构文档 API：微服务注册表、DDD 领域模型、从0到1路线图。"""
import app
from app import route, ok


@route("GET", "/api/arch/overview")
def overview(ctx, conn):
    arch = app.store.get("arch", {})
    return ok(arch)


@route("GET", "/api/arch/microservices")
def microservices(ctx, conn):
    arch = app.store.get("arch", {})
    svcs = arch.get("microservices", [])
    # 调用拓扑：网关 -> 服务；服务 -> 数据层
    links = [{"source": "api-gateway", "target": s["name"]} for s in svcs if s["role"] != "API 网关"]
    for s in svcs:
        if s["name"] in ("data-service", "warehouse-console", "realtime-platform", "quality-engine"):
            links.append({"source": s["name"], "target": "doris-cluster"})
        if s["name"] in ("pipeline-scheduler", "realtime-platform"):
            links.append({"source": s["name"], "target": "kafka-cluster"})
        if s["name"] == "ai-platform":
            links.append({"source": s["name"], "target": "model-gateway"})
    nodes = [{"id": s["name"], **s} for s in svcs]
    extra = [{"id": "doris-cluster", "name": "doris-cluster", "role": "OLAP 引擎", "tech": "Doris 2.1",
              "status": "online", "instances": 8, "version": "v2.1.4", "api_count": 0,
              "desc": "实时 OLAP 查询引擎：ADS/DWS 层存储，物化视图加速。"},
             {"id": "kafka-cluster", "name": "kafka-cluster", "role": "消息总线", "tech": "Kafka 3.7",
              "status": "online", "instances": 9, "version": "v3.7.0", "api_count": 0,
              "desc": "全链路消息总线：CDC 事件流、埋点流、实时宽表输出。"},
             {"id": "model-gateway", "name": "model-gateway", "role": "模型网关", "tech": "LiteLLM 风格网关",
              "status": "online", "instances": 2, "version": "v1.0.0", "api_count": 3,
              "desc": "统一 LLM 接入与配额治理：本地引擎 / OpenAI 兼容 / Claude。"}]
    return ok({"nodes": nodes + extra, "links": links})


@route("GET", "/api/arch/ddd")
def ddd(ctx, conn):
    return ok(app.store.get("arch", {}).get("ddd", []))


@route("GET", "/api/arch/roadmap")
def roadmap(ctx, conn):
    rm = app.store.get("arch", {}).get("roadmap", [])
    total = sum(len(p["items"]) for p in rm)
    done = sum(1 for p in rm for it in p["items"] if it.get("done"))
    return ok({"phases": rm, "total": total, "done": done})
