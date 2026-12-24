# -*- coding: utf-8 -*-
"""DataNexus 冒烟测试：覆盖全部 REST 接口与 SSE 通道。

用法：
    python3 tests/smoke.py [host] [port]
默认针对 http://127.0.0.1:8765（请先启动服务：python3 server/main.py）。
"""
import http.client
import json
import socket
import sys
import time
import urllib.error
import urllib.request

HOST = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1"
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8765
BASE = "http://%s:%d" % (HOST, PORT)

PASS, FAIL = 0, 0


def call(method, path, body=None, raw=False):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as r:
        content = r.read().decode("utf-8")
        return content if raw else json.loads(content)


def check(name, fn):
    global PASS, FAIL
    try:
        fn()
        PASS += 1
        print("  ✔", name)
    except Exception as e:
        FAIL += 1
        print("  ✘", name, "→", e)


def expect_ok(name, method, path, body=None, valid=None):
    def run():
        d = call(method, path, body)
        assert d["code"] == 0, "code=%s msg=%s" % (d["code"], d.get("msg"))
        if valid:
            valid(d["data"])
    check(name, run)


def main():
    print("DataNexus 冒烟测试 → %s\n" % BASE)

    print("[总览]")
    expect_ok("GET /api/overview", "GET", "/api/overview",
              valid=lambda d: assert_true(d["kpi"] and len(d["kpi"]) == 6, "KPI 数量异常"))

    print("[数仓建模]")
    expect_ok("GET /api/warehouse/stats", "GET", "/api/warehouse/stats")
    expect_ok("GET /api/warehouse/tables?layer=DWS", "GET", "/api/warehouse/tables?layer=DWS",
              valid=lambda d: assert_true(d["total"] == 5, "DWS 层应为 5 张表"))
    expect_ok("GET /api/warehouse/tables/ads_gmv_dashboard", "GET", "/api/warehouse/tables/ads_gmv_dashboard",
              valid=lambda d: assert_true(d.get("ddl") and d.get("fields"), "表详情缺 DDL/字段"))
    expect_ok("GET /api/warehouse/lineage/ads_gmv_dashboard", "GET", "/api/warehouse/lineage/ads_gmv_dashboard",
              valid=lambda d: assert_true(d["nodes"] and d["edges"], "血缘图为空"))

    print("[数据开发]")
    expect_ok("GET /api/pipelines", "GET", "/api/pipelines",
              valid=lambda d: assert_true(len(d["list"]) >= 8, "管道数量异常"))
    expect_ok("GET /api/pipelines/pl_dwd_orders_etl", "GET", "/api/pipelines/pl_dwd_orders_etl")
    expect_ok("POST /api/pipelines/pl_cdc_trade/run", "POST", "/api/pipelines/pl_cdc_trade/run")
    expect_ok("POST /api/pipelines/pl_cdc_trade/toggle", "POST", "/api/pipelines/pl_cdc_trade/toggle")
    expect_ok("POST /api/pipelines (新建)", "POST", "/api/pipelines",
              body={"name": "冒烟测试任务", "type": "离线", "schedule": "每天"})

    print("[实时计算]")
    expect_ok("GET /api/realtime/jobs", "GET", "/api/realtime/jobs")
    expect_ok("GET /api/realtime/topics", "GET", "/api/realtime/topics")
    expect_ok("GET /api/realtime/snapshot", "GET", "/api/realtime/snapshot",
              valid=lambda d: assert_true("today" in d and "trend" in d, "快照结构异常"))

    print("[数据服务]")
    expect_ok("GET /api/services", "GET", "/api/services")
    expect_ok("GET /api/services/svc_gmv_query", "GET", "/api/services/svc_gmv_query")
    expect_ok("POST /api/services/svc_gmv_query/invoke", "POST", "/api/services/svc_gmv_query/invoke",
              body={"dt": "2026-12-24"},
              valid=lambda d: assert_true("trace_id" in d, "调试调用缺 trace_id"))

    print("[指标平台]")
    expect_ok("GET /api/metrics", "GET", "/api/metrics",
              valid=lambda d: assert_true(d["total"] >= 15, "指标数量异常"))
    expect_ok("GET /api/metrics/m_gmv", "GET", "/api/metrics/m_gmv")
    expect_ok("GET /api/metrics/map", "GET", "/api/metrics/map",
              valid=lambda d: assert_true(d["nodes"] and d["edges"], "指标地图为空"))
    expect_ok("POST /api/metrics (新建)", "POST", "/api/metrics",
              body={"name": "冒烟测试指标", "type": "原子指标", "domain": "交易域", "def": "测试口径"})

    print("[稳定性中心]")
    expect_ok("GET /api/stability/overview", "GET", "/api/stability/overview")
    expect_ok("GET /api/stability/traces/TRACE-9f2a1c", "GET", "/api/stability/traces/TRACE-9f2a1c")
    expect_ok("POST 告警认领", "POST", "/api/stability/alerts/ALT000320/ack", body={"owner": "测试"})
    expect_ok("POST 发布推进", "POST", "/api/stability/deploys/d1/advance", body={"action": "next"})
    expect_ok("POST 混沌演练注入", "POST", "/api/stability/chaos/ch1/start")
    expect_ok("POST 混沌演练恢复", "POST", "/api/stability/chaos/ch1/stop")

    print("[团队管理]")
    expect_ok("GET /api/team/overview", "GET", "/api/team/overview")
    expect_ok("POST /api/team/tasks (新建)", "POST", "/api/team/tasks", body={"title": "冒烟测试任务"})
    expect_ok("POST /api/team/tasks/t1/move", "POST", "/api/team/tasks/t1/move", body={"status": "doing"})
    expect_ok("POST 评审通过", "POST", "/api/team/reviews/r2/status", body={"status": "已通过"})
    expect_ok("POST 评审意见", "POST", "/api/team/reviews/r1/comment", body={"text": "冒烟测试意见"})

    print("[架构文档]")
    expect_ok("GET /api/arch/overview", "GET", "/api/arch/overview")
    expect_ok("GET /api/arch/microservices", "GET", "/api/arch/microservices")
    expect_ok("GET /api/arch/roadmap", "GET", "/api/arch/roadmap")

    print("[AI 工作台]")
    expect_ok("GET /api/ai/overview", "GET", "/api/ai/overview")
    expect_ok("GET /api/ai/conversations", "GET", "/api/ai/conversations")
    expect_ok("POST /api/ai/nl2sql", "POST", "/api/ai/nl2sql",
              body={"question": "查询近7天各省份的支付金额排行 TOP10"},
              valid=lambda d: assert_true("SELECT" in d["sql"].upper(), "SQL 生成失败"))
    expect_ok("POST /api/ai/nl2sql/run", "POST", "/api/ai/nl2sql/run",
              body={"question": "查询今天各渠道的订单量"},
              valid=lambda d: assert_true(d["rows"], "执行结果为空"))
    expect_ok("GET /api/ai/knowledge", "GET", "/api/ai/knowledge")
    expect_ok("GET /api/ai/prompts", "GET", "/api/ai/prompts")
    expect_ok("GET /api/ai/models", "GET", "/api/ai/models")
    expect_ok("GET /api/ai/agents/ag1/runs", "GET", "/api/ai/agents/ag1/runs")
    expect_ok("POST 知识检索", "POST", "/api/ai/knowledge/search", body={"query": "GMV 口径"})
    expect_ok("POST /api/ai/knowledge (新增)", "POST", "/api/ai/knowledge",
              body={"title": "冒烟测试文档", "content": "测试内容"})

    print("[SSE 通道]")
    def read_sse(method, path, body=None, window_s=4):
        """读取 SSE 流 window_s 秒后断开（长连接不会自行关闭）。"""
        conn = http.client.HTTPConnection(HOST, PORT, timeout=6)
        payload = json.dumps(body).encode() if body is not None else None
        headers = {"Content-Type": "application/json"} if payload else {}
        conn.request(method, path, body=payload, headers=headers)
        resp = conn.getresponse()
        data, deadline = b"", time.time() + window_s
        while time.time() < deadline:
            try:
                chunk = resp.read1(4096)
            except (socket.timeout, TimeoutError, OSError):
                break
            if chunk:
                data += chunk
            else:
                time.sleep(0.05)
        conn.close()
        return data.decode("utf-8")

    def sse_chat():
        raw = read_sse("POST", "/api/ai/chat", {"question": "GMV 的口径是什么"})
        assert "event: intent" in raw, "缺 intent 事件"
        assert "event: retrieval" in raw, "缺 retrieval 事件"
        assert "event: delta" in raw, "缺 delta 事件"
        assert "event: done" in raw, "缺 done 事件"
    check("POST /api/ai/chat (流式四事件)", sse_chat)

    def sse_realtime():
        raw = read_sse("GET", "/api/stream/realtime")
        assert "event: snapshot" in raw, "缺 snapshot 事件"
    check("GET /api/stream/realtime (快照)", sse_realtime)

    print("\n结果：%d 通过 / %d 失败" % (PASS, FAIL))
    sys.exit(1 if FAIL else 0)


def assert_true(cond, msg):
    if not cond:
        raise AssertionError(msg)


if __name__ == "__main__":
    main()
