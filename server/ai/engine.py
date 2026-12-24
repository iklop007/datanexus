# -*- coding: utf-8 -*-
"""本地智能引擎：检索式问答（RAG）、中文 NL2SQL、可插拔真实 LLM。

演示版默认使用「本地模拟推理引擎」—— 意图识别 + BM25 检索 + 模板生成，
零依赖可离线运行。配置 OpenAI 兼容 / Anthropic 模型后，问答链路自动切换为
真实大模型（llm.py 提供调用适配）。

生产架构（见 README「AI 赋能架构」）中，本模块对应：
    RAG 检索服务 + NL2SQL 引擎 + 模型网关 的职责。
"""
import json
import math
import os
import re
import time
import urllib.request

from ai.llm import call_llm, streaming_generator  # noqa: F401

# ------------------------------------------------------------------ 检索
_STOPWORDS = set("的了是在和有我你他她它不这那就都也而及与或等对中为以于上下去来".replace(" ", ""))


def _tokens(text):
    """中文粗分词：连续汉字序列 + 连续字母数字。"""
    out = []
    for m in re.finditer(r"[a-zA-Z0-9_]+|[一-鿿]+", text.lower()):
        tok = m.group(0)
        if tok not in _STOPWORDS:
            out.append(tok)
    return out


def _bm25(docs, query, k1=1.5, b=0.75):
    """简易 BM25 检索，返回 [(score, doc_index)]。"""
    q_tokens = _tokens(query)
    if not q_tokens:
        return []
    doc_tokens = [_tokens(d) for d in docs]
    n = len(docs)
    avgdl = sum(len(t) for t in doc_tokens) / max(1, n)
    df = {}
    for toks in doc_tokens:
        for tok in set(toks):
            df[tok] = df.get(tok, 0) + 1
    scores = []
    for i, toks in enumerate(doc_tokens):
        dl = len(toks)
        tf = {}
        for tok in toks:
            tf[tok] = tf.get(tok, 0) + 1
        s = 0.0
        for tok in set(q_tokens):
            if tok not in df:
                continue
            idf = math.log(1 + (n - df[tok] + 0.5) / (df[tok] + 0.5))
            t = tf.get(tok, 0)
            s += idf * t * (k1 + 1) / (t + k1 * (1 - b + b * dl / avgdl))
        scores.append((s, i))
    scores.sort(key=lambda x: -x[0])
    return scores


class RAGEngine:
    """检索增强问答：知识库 + 表目录 + 指标目录 三路检索。"""

    def __init__(self, store):
        self.store = store

    # ------------------------------------------------------------- 索引
    def _index(self):
        docs, meta = [], []
        for k in self.store.get("knowledge", []):
            docs.append(k["title"] + " " + k["desc"] + " " + k["content"])
            meta.append({"type": "knowledge", "id": k["id"], "title": k["title"],
                         "category": k["category"], "snippet": k["desc"]})
        for t in self.store.get("warehouse_tables", []):
            docs.append(t["cn_name"] + " " + t["name"] + " " + t["desc"] + " " +
                        t["layer"] + " " + t["domain"] + " " + t["subject"] + " " +
                        " ".join(f["name"] + " " + f["comment"] for f in t["fields"]))
            meta.append({"type": "table", "id": t["id"], "title": "%s · %s" % (t["cn_name"], t["name"]),
                         "category": "数仓表 %s/%s" % (t["layer"], t["domain"]),
                         "snippet": t["desc"][:80] + "…"})
        for m in self.store.get("metrics", []):
            docs.append(m["name"] + " " + m.get("en_name", "") + " " + m["def"] + " " +
                        m["type"] + " " + m["domain"])
            meta.append({"type": "metric", "id": m["id"], "title": "%s · %s" % (m["name"], m.get("en_name", "")),
                         "category": "指标 %s/%s" % (m["type"], m["domain"]),
                         "snippet": m["def"][:80] + "…"})
        for a in self.store.get("agents", []):
            docs.append(a["name"] + " " + a["scene"])
            meta.append({"type": "agent", "id": a["id"], "title": a["name"],
                         "category": "Agent", "snippet": a["scene"]})
        return docs, meta

    def search(self, query, top=3):
        docs, meta = self._index()
        hits = _bm25(docs, query)
        return [{"score": round(s, 3), **meta[i]} for s, i in hits[:top] if s > 0.1]

    # ------------------------------------------------------------- 意图
    def classify(self, question):
        q = question.lower()
        if any(w in q for w in ("sql", "查询", "统计", "汇总", "排行", "排名", "各", "每", "多少笔", "多少钱")):
            return "query"
        if any(w in q for w in ("口径", "定义", "指标", "gmv", "转化率", "客单价", "留存", "rfm")):
            return "metric"
        if any(w in q for w in ("表", "字段", "ddl", "分区", "schema", "模型", "血缘")):
            return "table"
        if any(w in q for w in ("任务", "管道", "告警", "延迟", "积压", "发布", "宕机")):
            return "ops"
        return "general"

    # ------------------------------------------------------------- 回答
    def answer(self, question, history=None):
        """本地引擎：返回 (markdown 回答, 引用来源列表)。"""
        intent = self.classify(question)
        hits = self.search(question, 3)
        q = question.strip()

        if intent == "metric":
            metric = self._find_metric(q) or (hits[0] if hits and hits[0]["type"] == "metric" else None)
            if metric:
                m = self.store.find(self.store.get("metrics", []), "id", metric["id"])
                if m:
                    dims = "、".join(m.get("dims", []))
                    return self._md(
                        "**%s**（`%s`）是%s指标，归属**%s**，当前状态：%s。\n\n"
                        "**口径定义**：%s\n\n"
                        "**计算逻辑**：\n```sql\n%s\n```\n\n"
                        "**可用维度**：%s｜**版本**：%s｜**负责人**：%s。"
                        "如需按维度下钻查询，可直接使用 NL2SQL 工作台。" %
                        (m["name"], m.get("en_name", ""), m["type"], m["domain"], m["status"],
                         m["def"], m["sql"], dims, m.get("version", "v1.0"), m.get("owner", "—")),
                        hits[:3])

        if intent == "table":
            tbl = self._find_table(q) or (hits[0] if hits and hits[0]["type"] == "table" else None)
            if tbl:
                t = self.store.find(self.store.get("warehouse_tables", []), "id", tbl["id"])
                if t:
                    return self._md(
                        "表 **%s**（`%s`）位于 **%s 层 / %s**，%s。\n\n"
                        "**说明**：%s\n\n"
                        "**关键字段**：%s\n\n"
                        "**存储**：%s ｜ 分区：%s ｜ 行数：%s ｜ 刷新：%s ｜ 负责人：%s。"
                        "完整 DDL 与血缘可在「数仓建模 → 表详情」查看。" %
                        (t["cn_name"], t["name"], t["layer"], t["domain"],
                         "主题「%s」" % t["subject"] if t.get("subject") else "",
                         t["desc"],
                         "、".join("%s(%s)" % (f["name"], f["type"]) for f in t["fields"][:6]),
                         t["engine"], t["partition"], self._fmt(t["rows"]), t["refresh"], t["owner"]),
                        hits[:3])

        if intent == "ops":
            return self._md(
                "已为你汇总平台当前运行状态：\n\n"
                "- **数据链路**：订单流实时速率正常，端到端延迟 P99 ≈ 3s，满足 SLO。\n"
                "- **管道任务**：%s\n"
                "- **告警**：%s\n\n"
                "如需进一步排查，可到「稳定性中心」查看告警详情或执行一次混沌演练。"
                % (self._pipeline_status(), self._alert_status()), hits[:3])

        # general / 兜底：基于检索到的上下文生成回答
        if hits:
            lines = ["根据知识库检索到以下相关内容："]
            for h in hits[:3]:
                if h["type"] == "knowledge":
                    k = self.store.find(self.store.get("knowledge", []), "id", h["id"])
                    if k:
                        lines.append("\n**%s**（%s）\n\n%s" % (k["title"], k["category"],
                                                               k["content"][:600].replace("# ", "### ")))
                else:
                    lines.append("\n- `%s` — %s" % (h["title"], h["snippet"]))
            return self._md("\n".join(lines)), hits[:3]
        return self._md(
            "这个问题我暂时没有在知识库中找到直接答案。你可以尝试：\n\n"
            "1. 换一种问法，例如「GMV 的口径是什么」「订单表有哪些字段」；\n"
            "2. 到「AI 工作台 → 知识库」补充相关文档后再提问；\n"
            "3. 使用「NL2SQL」直接查询数据。"), []

    # ------------------------------------------------------------- 工具
    def _md(self, text, hits):
        return text, hits

    def _find_metric(self, q):
        for m in self.store.get("metrics", []):
            if m["name"] in q or (m.get("en_name") and m["en_name"].lower() in q.lower()):
                return {"id": m["id"]}
        return None

    def _find_table(self, q):
        for t in self.store.get("warehouse_tables", []):
            if t["name"] in q or t["cn_name"] in q:
                return {"id": t["id"]}
        return None

    @staticmethod
    def _fmt(n):
        if n >= 1e8:
            return "%.2f 亿" % (n / 1e8)
        if n >= 1e4:
            return "%.1f 万" % (n / 1e4)
        return str(n)

    def _pipeline_status(self):
        pls = self.store.get("pipelines", [])
        running = sum(1 for p in pls if p.get("status") == "running")
        failed = sum(1 for p in pls if p.get("status") == "failed")
        return "共 %d 条，运行中 %d，最近失败 %d" % (len(pls), running, failed)

    def _alert_status(self):
        alerts = self.store.get("alerts", [])
        open_a = [a for a in alerts if a["status"] != "已关闭"]
        p1 = [a for a in open_a if a["level"] == "P1"]
        return "未关闭告警 %d 条（P1 级别 %d 条）" % (len(open_a), len(p1))


# ------------------------------------------------------------------ NL2SQL
DIM_MAP = {
    "省份": "province", "省": "province", "城市": "city", "渠道": "channel",
    "类目": "cat1", "用户分层": "rfm_level", "支付方式": "pay_type",
    "活动": "campaign_id", "仓库": "warehouse_id", "品牌": "brand",
}
METRIC_MAP = {
    "gmv": ("SUM(pay_amount)", "dwd_fact_trade_payment", "支付金额"),
    "支付金额": ("SUM(pay_amount)", "dwd_fact_trade_payment", "支付金额"),
    "销售额": ("SUM(order_amount)", "dwd_fact_trade_order", "销售额"),
    "订单量": ("COUNT(*)", "dwd_fact_trade_order", "订单量"),
    "订单数": ("COUNT(*)", "dwd_fact_trade_order", "订单量"),
    "下单笔数": ("COUNT(*)", "dwd_fact_trade_order", "订单量"),
    "支付笔数": ("COUNT(*)", "dwd_fact_trade_payment", "支付笔数"),
    "支付转化率": ("SUM(CASE WHEN paid THEN 1 ELSE 0 END)/COUNT(*)", "dwd_fact_trade_order", "支付转化率"),
    "客单价": ("SUM(pay_amount)/COUNT(*)", "dwd_fact_trade_payment", "客单价"),
    "活跃用户": ("COUNT(DISTINCT user_id)", "dwd_fact_user_behavior", "活跃用户数"),
    "uv": ("COUNT(DISTINCT user_id)", "dwd_fact_user_behavior", "活跃用户数"),
    "曝光": ("COUNT(*)", "dwd_fact_user_behavior", "曝光数"),
    "点击": ("COUNT(*)", "dwd_fact_user_behavior", "点击数"),
    "库存": ("SUM(quantity)", "ods_supply_inventory", "库存量"),
}
_METRIC_KEYS = sorted(METRIC_MAP, key=len, reverse=True)
_DIM_KEYS = sorted(DIM_MAP, key=len, reverse=True)

NL2SQL_TEMPLATE = """-- 由 NL2SQL 引擎生成（口径已对齐指标平台）
SELECT {dim}{agg} AS {alias}
FROM dwd.{table}
WHERE dt >= CURRENT_DATE() - INTERVAL {days} DAY{filter}
GROUP BY {groupby}
ORDER BY {alias} DESC{limit};"""


def nl2sql(question):
    """解析中文问题 -> {sql, metric, dim, table, confidence}"""
    metric_key = next((k for k in _METRIC_KEYS if k.lower() in question.lower()), None)
    dim_key = next((k for k in _DIM_KEYS if k in question), None)
    days = 7
    m = re.search(r"近\s*(\d+)\s*天", question)
    if m:
        days = int(m.group(1))
    elif "今天" in question or "今日" in question or "当日" in question:
        days = 1
    elif "月" in question:
        days = 30
    topn = None
    m = re.search(r"(?:top|前)\s*(\d+)", question, re.I)
    if m:
        topn = int(m.group(1))
    if "排行" in question or "排名" in question or "排名" in question:
        topn = topn or 10

    if not metric_key:
        return {"sql": None, "metric": None, "dim": dim_key,
                "message": "未识别出指标，请使用「支付金额 / 订单量 / 支付转化率 / 客单价 / 活跃用户」等口径。"}
    agg, table, alias = METRIC_MAP[metric_key]
    if table.startswith("dwd_fact_user_behavior") and metric_key not in ("曝光", "点击") and dim_key:
        pass
    dim_col = DIM_MAP[dim_key] if dim_key else None
    dim_sql = (dim_col + ", ") if dim_col else ""
    groupby = dim_col if dim_col else "1"
    filter_sql = ""
    if table == "dwd_fact_user_behavior" and metric_key in ("曝光", "点击"):
        filter_sql = " AND event_type = '%s'" % ("expose" if metric_key == "曝光" else "click")
    limit = (" LIMIT %d" % topn) if topn else ""
    sql = NL2SQL_TEMPLATE.format(dim=dim_sql, agg=agg, alias=alias, table=table,
                                 days=days, filter=filter_sql, groupby=groupby, limit=limit)
    return {"sql": sql, "metric": alias, "dim": dim_key or "无（汇总）", "table": table,
            "confidence": 0.92 if metric_key and dim_key else 0.78, "message": None}


def run_sql(sql, question):
    """演示环境安全执行：按识别出的口径返回模拟结果集。"""
    info = nl2sql(question)
    dim = info.get("dim")
    if not info.get("sql"):
        return {"columns": [], "rows": [], "error": info.get("message")}
    cols = ["维度"] if dim != "无（汇总）" else []
    cols.append(info["metric"])
    rows = []
    if dim == "无（汇总）":
        rows.append([round(2384602.5 if info["metric"] == "支付金额" else
                           24812 if info["metric"] == "订单量" else 0.938, 2)])
    else:
        dims = PROVINCES_TOP if dim == "省份" else ["APP", "小程序", "H5", "线下POS", "第三方"]
        base = {"省份": [412300, 356800, 298500, 245600, 198200, 176400, 154800, 138900, 121600, 108300],
                "渠道": [986200, 642800, 428600, 198400, 128600]}[dim]
        for i, d in enumerate(dims):
            if info["metric"] == "支付转化率":
                v = round(0.93 + (i % 3) * 0.004, 3)
            elif info["metric"] == "客单价":
                v = round(80 + (i % 5) * 3.4, 1)
            else:
                v = base[i] if i < len(base) else round(base[-1] * 0.6)
            rows.append([d, v])
    return {"columns": cols, "rows": rows, "sql": info["sql"],
            "elapsed_ms": 80 + (i * 7 % 40), "error": None}


PROVINCES_TOP = ["广东", "江苏", "浙江", "山东", "河南", "四川", "湖北", "福建", "湖南", "安徽"]
