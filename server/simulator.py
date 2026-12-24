# -*- coding: utf-8 -*-
"""数据链路模拟引擎。

以线程化方式模拟生产环境的整条链路，让演示版在没有真实集群的情况下
具备真实的行为特征：

    业务库/埋点 -> Flink CDC -> Kafka -> Flink ETL -> 数仓(ODS/DWD/DWS/ADS)
         -> 指标引擎 -> 数据服务(API) / 实时大屏

- 订单流 / 埋点流：持续产生事件写入 Topic 缓冲，驱动实时指标滚动窗口
- 管道调度器：按（压缩后的）调度周期执行离线/实时管道，产出仿真日志
- 告警引擎：低概率触发质量/稳定性告警
- 混沌演练：延迟注入 / 节点宕机 / 流量突增，真实影响 API 与任务状态
- 历史回填：以固定随机种子生成近 24h 分钟级 + 近 7d 天级序列（可复现）
"""
import math
import random
import threading
import time
from collections import deque

from sse import Broker

PROVINCES = ["广东", "江苏", "浙江", "山东", "河南", "四川", "湖北", "福建", "湖南", "安徽",
             "河北", "北京", "上海", "陕西", "江西", "重庆", "辽宁", "云南", "广西", "山西",
             "贵州", "天津", "黑龙江", "吉林", "内蒙古", "新疆", "甘肃", "海南", "宁夏", "青海"]
CHANNELS = ["APP", "小程序", "H5", "线下POS", "第三方"]
EVENT_TYPES = ["page_view", "product_click", "add_cart", "search", "share", "order_confirm"]
SECONDS_PER_DAY = 86400


class Simulator:
    def __init__(self, store):
        self.store = store
        self.broker = Broker()
        self.rng = random.Random()
        self.backfill = random.Random(20261224)   # 固定种子：历史序列可复现
        self.stop_evt = threading.Event()

        # ---- 实时状态
        self.topics = {t: deque(maxlen=200) for t in
                       ("trade_order", "user_event", "payment_binlog", "inventory_cdc")}
        self.trend = deque(maxlen=120)            # (ts, orders/s, gmv/s)
        self.today = {"gmv": 0.0, "orders": 0, "uv": 0, "paid": 0, "impressions": 0, "clicks": 0}
        self.channel_cnt = {c: 0 for c in CHANNELS}
        self.province_cnt = {p: 0 for p in PROVINCES}
        self.latency_inject_ms = 0                # 混沌演练：延迟注入
        self.down_nodes = set()                   # 混沌演练：宕机节点
        self.surge_until = 0.0                    # 混沌演练：流量突增截止时间
        self.ai_tokens = 0                        # AI 引擎累计 tokens（演示口径）
        self.startup = time.time()
        self._gen_history()

    # ================================================================ 历史回填
    def _gen_history(self):
        now = time.time()
        now_min = now - (now % 60)
        minutes, orders, gmv, uv, qps, latency = [], [], [], [], [], []
        for i in range(1440):
            ts = now_min - (1440 - i) * 60
            k = (ts % SECONDS_PER_DAY) / 3600.0      # 一天中的小时
            # 日内曲线：午间与晚间双峰
            curve = (0.62 + 0.30 * math.sin((k - 9.5) / 24 * 2 * math.pi + 0.6)
                     + 0.22 * math.exp(-((k - 20.5) ** 2) / 1.8))
            base = max(0.15, curve) * 2600
            om = max(1, int(base * self.backfill.uniform(0.9, 1.1)))
            g = om * self.backfill.uniform(72, 96)
            uv_v = int(om * self.backfill.uniform(2.9, 3.6))
            minutes.append(ts * 1000)
            orders.append(om)
            gmv.append(round(g, 0))
            uv.append(uv_v)
            qps.append(round(om * self.backfill.uniform(0.55, 0.75), 1))
            latency.append(round(self.backfill.uniform(28, 46), 1))
        self.history = {
            "minutely": {"ts": minutes, "orders": orders, "gmv": gmv, "uv": uv},
            "qps": {"ts": minutes, "value": qps, "latency": latency},
        }

        days, gmv_d, order_d, uv_d = [], [], [], []
        for i in range(7):
            ts = now_min - (6 - i) * SECONDS_PER_DAY
            f = self.backfill.uniform(0.82, 1.12)
            days.append(ts * 1000)
            gmv_d.append(round(1.82e6 * f))
            order_d.append(round(2.36e4 * f))
            uv_d.append(round(8.9e4 * f))
        self.history["daily"] = {"ts": days, "gmv": gmv_d, "orders": order_d, "uv": uv_d}

    # ================================================================ 事件流
    def _tick_stream(self):
        """每个事件周期：产生订单/埋点事件并更新实时指标。"""
        now = time.time()
        surge = 3.0 if now < self.surge_until else 1.0
        n_orders = int(self.rng.uniform(2, 5) * surge)
        ts = now * 1000
        for _ in range(n_orders):
            province = self.rng.choice(PROVINCES)
            channel = self.rng.choices(CHANNELS, weights=[38, 26, 18, 10, 8])[0]
            amount = round(self.rng.lognormvariate(4.2, 0.55), 2)
            paid = self.rng.random() < 0.938
            ev = {"ts": int(ts), "order_id": "OD%013d" % self.rng.randint(10 ** 12, 10 ** 13),
                  "user_id": "U%09d" % self.rng.randint(10 ** 8, 10 ** 9),
                  "province": province, "channel": channel,
                  "amount": amount, "status": "已支付" if paid else "待支付"}
            self.topics["trade_order"].append(ev)
            self.topics["payment_binlog"].append(
                {"ts": int(ts), "order_id": ev["order_id"], "amount": amount, "paid": paid})
            self.today["gmv"] += amount if paid else 0
            self.today["orders"] += 1
            self.today["paid"] += 1 if paid else 0
            self.today["uv"] += 1 if self.rng.random() < 0.42 else 0
            self.channel_cnt[channel] += 1
            self.province_cnt[province] += 1

        n_events = self.rng.randint(6, 14)
        for _ in range(n_events):
            self.topics["user_event"].append(
                {"ts": int(ts), "user_id": "U%09d" % self.rng.randint(10 ** 8, 10 ** 9),
                 "event": self.rng.choice(EVENT_TYPES), "channel": self.rng.choice(CHANNELS[:4])})
            self.today["impressions"] += 1
            if self.rng.random() < 0.18:
                self.today["clicks"] += 1
        self.trend.append((ts, n_orders / 0.7, self.today["gmv"] / max(1, (now - self.startup))))

    # ================================================================ 管道调度
    def _tick_pipelines(self):
        pipelines = self.store.get("pipelines", [])
        now = time.time()
        changed = False
        for pl in pipelines:
            interval = pl.get("interval_sec", 60)
            if now >= pl.get("_next_run", now + interval) and pl.get("status") != "running":
                self._run_pipeline(pl, now)
                changed = True
        if changed:
            self.store.set("pipelines", pipelines)

    def _run_pipeline(self, pl, now):
        # 节点宕机注入：任务直接失败
        if pl.get("node") in self.down_nodes:
            pl["status"] = "failed"
            pl["last_run"] = int(now * 1000)
            pl["_next_run"] = now + pl.get("interval_sec", 60)
            pl["today_fail"] = pl.get("today_fail", 0) + 1
            self._log(pl, ["ERROR [TaskExecutor] 节点 %s 不可达，任务调度失败 (chaos-node-down)" % pl["node"]])
            return
        pl["status"] = "running"
        pl["_started"] = now
        pl["_next_run"] = now + pl.get("interval_sec", 60) + 600  # 运行期间不重复调度
        logs = deque(maxlen=300)
        logs.append("[%s] INFO  [Scheduler] 触发任务 %s (%s) 第 %d 次运行" %
                    (time.strftime("%H:%M:%S"), pl["name"], pl["type"], pl.get("run_seq", 0) + 1))
        pl["run_seq"] = pl.get("run_seq", 0) + 1
        pl["_logs"] = logs
        pl["duration_ms"] = int(pl.get("base_duration", 8) * 1000 * self.rng.uniform(0.7, 1.4))

    def _tick_pipeline_progress(self):
        """推进运行中管道的日志与状态。"""
        pipelines = self.store.get("pipelines", [])
        now = time.time()
        changed = False
        for pl in pipelines:
            if pl.get("status") != "running" or "_logs" not in pl:
                continue
            elapsed = now - pl["_started"]
            dur_s = pl["duration_ms"] / 1000
            logs = pl["_logs"]
            stage = pl.get("dag_stages", [])
            done_stages = min(len(stage), int(elapsed / max(dur_s, 0.1) * len(stage)) + 1)
            for s in stage[:done_stages]:
                if s.get("status") != "done":
                    s["status"] = "done"
                    logs.append("[%s] INFO  [%s] %s 完成" % (time.strftime("%H:%M:%S"), pl.get("engine", "Spark"), s["name"]))
            if elapsed >= dur_s:
                ok_run = self.rng.random() > pl.get("fail_rate", 0.03)
                pl["status"] = "success" if ok_run else "failed"
                pl["last_run"] = int(now * 1000)
                pl["last_duration"] = round(elapsed, 1)
                pl["today_runs"] = pl.get("today_runs", 0) + 1
                pl["today_fail"] = pl.get("today_fail", 0) + (0 if ok_run else 1)
                pl.pop("_started", None)
                pl["_next_run"] = now + pl.get("interval_sec", 60)
                # 产出写入目标表：行数增长
                target = pl.get("target_table")
                if ok_run and target:
                    rows = self.rng.randint(12000, 90000)
                    store_rows = self.store.live.setdefault("table_rows", {})
                    store_rows[target] = store_rows.get(target, pl.get("base_rows", 0)) + rows
                if not ok_run:
                    logs.append("[%s] ERROR [%s] 任务执行失败: 数据质量校验未通过 (空值率 1.2%% > 阈值 0.5%%)"
                                % (time.strftime("%H:%M:%S"), pl.get("engine", "Spark")))
                logs.append("[%s] INFO  [%s] 任务结束, 耗时 %.1fs, 状态=%s"
                            % (time.strftime("%H:%M:%S"), pl.get("engine", "Spark"), elapsed, pl["status"]))
                changed = True
        if changed:
            self.store.set("pipelines", pipelines)

    def _log(self, pl, lines):
        logs = pl.setdefault("_logs", deque(maxlen=300))
        for ln in lines:
            logs.append(ln)

    def manual_run(self, pipeline_id):
        pl = self.store.find(self.store.get("pipelines", []), "id", pipeline_id)
        if not pl:
            raise KeyError(pipeline_id)
        self._run_pipeline(pl, time.time())
        self.store.set("pipelines", self.store.get("pipelines", []))

    # ================================================================ 告警引擎
    def _tick_alerts(self):
        if self.rng.random() > 0.24:
            return
        alerts = self.store.get("alerts", [])
        now = int(time.time() * 1000)
        templates = [
            ("P2", "数据质量", "dws_trade_user_1d", "分区空值率超阈值 (1.8% > 0.5%)，质量稽核任务已拦截"),
            ("P2", "数据质量", "ods_payment_log", "CDC 同步延迟 128s 超过基线 60s"),
            ("P3", "实时计算", "flink-user-profile", "Checkpoint 耗时 4.2s，接近 5s 告警线"),
            ("P1", "数据服务", "svc_gmv_query", "P99 延迟 892ms 超过 SLO 500ms，触发熔断候选"),
            ("P3", "资源", "Doris-BE-03", "磁盘使用率 82%，接近 85% 水位"),
        ]
        level, svc, target, desc = self.rng.choice(templates)
        alerts.insert(0, {"id": "ALT%06d" % self.rng.randint(100000, 999999),
                          "level": level, "service": svc, "target": target,
                          "title": "%s / %s" % (svc, target), "content": desc,
                          "status": "待处理", "owner": None,
                          "time": now, "ack_time": None, "close_time": None,
                          "auto": True})
        del alerts[40:]
        self.store.set("alerts", alerts)

    # ================================================================ 主循环
    def _loop(self):
        last_event = last_sse = last_alert = time.time()
        while not self.stop_evt.is_set():
            time.sleep(0.35)
            now = time.time()
            if now - last_event >= 0.7:
                last_event = now
                self._tick_stream()
            if now - last_alert >= 18:
                last_alert = now
                self._tick_alerts()
            self._tick_pipelines()
            self._tick_pipeline_progress()
            if now - last_sse >= 2.0:
                last_sse = now
                self.broker.publish("snapshot", self.snapshot())

    def start(self):
        threading.Thread(target=self._loop, daemon=True, name="sim-loop").start()

    # ================================================================ 快照
    def snapshot(self):
        now = time.time()
        pay_rate = self.today["paid"] / max(1, self.today["orders"])
        ctr = self.today["clicks"] / max(1, self.today["impressions"])
        channels = sorted(self.channel_cnt.items(), key=lambda kv: -kv[1])
        provinces = sorted(self.province_cnt.items(), key=lambda kv: -kv[1])[:10]
        trend = [[t, o, g] for t, o, g in self.trend][-60:]
        # 实时任务状态注入（节点宕机）
        jobs = [dict(j) for j in self.store.get("flink_jobs", [])]
        for j in jobs:
            if j["id"] in self.down_nodes:
                j["status"] = "RESTARTING"
        lag_boost = 1.0 if "kafka" in self.down_nodes else 0.0
        topics = []
        for name, buf in self.topics.items():
            meta = self.store.find(self.store.get("kafka_topics", []), "name", name) or {}
            rate = int(len(buf) / 3 * 10 * (3.0 if now < self.surge_until else 1.0))
            topics.append({"name": name, "partitions": meta.get("partitions", 6),
                           "msgs_in": rate, "msgs_out": max(0, int(rate * 0.97)),
                           "lag": int(rate * (0.04 + lag_boost)), "desc": meta.get("desc", "")})
        svc_down = [s for s in self.down_nodes if s.startswith("svc_")]
        services = []
        for svc in self.store.get("services", []):
            if svc["id"] in svc_down:
                svc = dict(svc); svc["status"] = "offline"
            services.append(svc)
        return {
            "ts": int(now * 1000),
            "uptime": int(now - self.startup),
            "today": {"gmv": round(self.today["gmv"]), "orders": self.today["orders"],
                      "uv": self.today["uv"], "pay_rate": round(pay_rate, 4),
                      "ctr": round(ctr, 4), "impressions": self.today["impressions"],
                      "clicks": self.today["clicks"]},
            "trend": trend,
            "channel_dist": [{"name": k, "value": v} for k, v in channels],
            "province_top": [{"name": k, "value": v} for k, v in provinces],
            "orders_recent": list(self.topics["trade_order"])[-12:],
            "flink_jobs": jobs,
            "kafka_topics": topics,
            "services": services,
            "pipelines": [{"id": p["id"], "name": p["name"], "status": p.get("status"),
                           "type": p["type"], "progress": self._pl_progress(p)}
                          for p in self.store.get("pipelines", [])],
            "chaos": {"latency_ms": self.latency_inject_ms, "down_nodes": sorted(self.down_nodes),
                      "surge": now < self.surge_until},
            "ai_tokens": self.ai_tokens,
        }

    def _pl_progress(self, pl):
        if pl.get("status") != "running":
            return 100
        total = max(len(pl.get("dag_stages", [])), 1)
        done = sum(1 for s in pl.get("dag_stages", []) if s.get("status") == "done")
        return round(done / total * 100)

    # ================================================================ 混沌演练
    def _chaos_list(self):
        return self.store.get("stability", {}).get("chaos", [])

    def _save_stability(self):
        self.store.set("stability", self.store.get("stability", {}))

    def chaos_start(self, chaos_id):
        chaos = self.store.find(self._chaos_list(), "id", chaos_id)
        if not chaos:
            raise KeyError(chaos_id)
        ctype = chaos["type"]
        if ctype == "latency":
            self.latency_inject_ms = 800
        elif ctype == "node_down":
            self.down_nodes.add(chaos.get("target_node", "flink-rt-orders"))
        elif ctype == "surge":
            self.surge_until = time.time() + 60
        chaos["status"] = "演练中"
        chaos["progress"] = 100
        self._save_stability()

    def chaos_stop(self, chaos_id):
        chaos = self.store.find(self._chaos_list(), "id", chaos_id)
        if chaos:
            chaos["status"] = "已完成"
            chaos["progress"] = 100
            chaos["report"] = "演练完成：故障注入与恢复过程均已记录，SLO 未击穿，熔断器按预期触发 1 次。"
            self._save_stability()
        self.latency_inject_ms = 0
        self.down_nodes.clear()
        self.surge_until = 0.0
