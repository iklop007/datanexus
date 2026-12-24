# -*- coding: utf-8 -*-
"""数据存储层。

设计说明
--------
演示版本以 JSON 文件模拟生产环境中的持久化存储（MySQL / Doris / 对象存储）。
- ``data/*.json``          : 种子数据（数仓表目录、指标、管道、团队等）
- ``data/state.json``      : 运行时可变状态（任务看板、告警处理、知识库、会话等）
                            首次启动自动以种子数据初始化，之后每次变更即落盘，
                            保证重启后交互结果不丢失。

生产架构（见 README「架构设计」）中，本层对应：
    元数据中心 (Atlas-like) + 业务库 (MySQL) + 指标引擎 (Doris) 的持久化职责。
"""
import json
import threading
from collections import deque
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data"
STATE_FILE = DATA_DIR / "state.json"

# 需要跨重启保留可变状态的数据集合（key -> 种子文件名）
MUTABLE_KEYS = [
    "team", "stability", "ai", "pipelines", "services",
    "metrics", "warehouse_tables",
]


class Store:
    """线程安全的种子数据 + 可变状态仓库。"""

    def __init__(self):
        self._lock = threading.RLock()
        self.db = {}          # 合并后的数据集合（seed 被 state 覆盖）
        self.live = {}        # 纯内存运行态（历史序列、实时缓冲等）
        self._load()

    # ------------------------------------------------------------------ 加载
    def _load(self):
        for f in sorted(DATA_DIR.glob("*.json")):
            if f.name == STATE_FILE.name:
                continue
            with open(f, encoding="utf-8") as fp:
                self.db[f.stem] = json.load(fp)

        state = {}
        if STATE_FILE.exists():
            try:
                state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError):
                state = {}
        for key, value in state.items():
            self.db[key] = value

    # ------------------------------------------------------------------ 读写
    def get(self, key, default=None):
        return self.db.get(key, default)

    def set(self, key, value, persist=True):
        """写入集合。persist=True 时同步落盘（仅限 MUTABLE_KEYS）。"""
        with self._lock:
            self.db[key] = value
            if persist and key in MUTABLE_KEYS:
                self._flush()

    def mutate(self, key, fn, persist=True):
        """在同一把锁内原子地读取-修改-写回，并落盘。"""
        with self._lock:
            value = fn(self.db.get(key))
            self.db[key] = value
            if persist and key in MUTABLE_KEYS:
                self._flush()
            return value

    def _flush(self):
        state = {k: self.db[k] for k in MUTABLE_KEYS if k in self.db}
        tmp = STATE_FILE.with_suffix(".tmp")

        def default(o):
            if isinstance(o, deque):
                return list(o)
            raise TypeError("不可序列化类型: %s" % type(o))

        tmp.write_text(json.dumps(state, ensure_ascii=False, indent=1, default=default),
                       encoding="utf-8")
        tmp.replace(STATE_FILE)

    # ------------------------------------------------------------------ 工具
    @staticmethod
    def find(items, key, value):
        for it in items or []:
            if it.get(key) == value:
                return it
        return None
