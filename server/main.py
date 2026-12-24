# -*- coding: utf-8 -*-
"""DataNexus 数据中台（开源演示版）— 服务入口。

启动：  python3 server/main.py [端口]
默认：  http://127.0.0.1:8765

零第三方依赖：仅需 Python 3.8+。
可选增强：`pip install anthropic` 后在「AI 工作台 → 模型接入」启用真实大模型。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import app as app_mod            # noqa: E402
import api as api_mod            # noqa: F401,E402  导入即注册路由
from store import Store          # noqa: E402
from simulator import Simulator  # noqa: E402
from ai.engine import RAGEngine  # noqa: E402

BANNER = r"""
  ____        _    _   _
 |  _ \  __ _| |_ | \ | | _____  ___   _ ___
 | | | |/ _` | __||  \| |/ _ \ \/ / | | / __|
 | |_| | (_| | |_ | |\  |  __/>  <| |_| \__ \
 |____/ \__,_|\__||_| \_|\___/_/\_\\__,_|___/
  数据中台 · DataNexus Open-Source Demo
  ─────────────────────────────────────────────
  数仓分层 · 实时计算 · 数据服务 · 指标体系 · AI 赋能
"""


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765

    app_mod.store = Store()
    app_mod.sim = Simulator(app_mod.store)
    app_mod.sim.start()
    RAGEngine(app_mod.store)  # 预热索引

    httpd = app_mod.run_server(port)
    print(BANNER)
    print("  ✔ 数据链路模拟引擎已启动（订单流 / 埋点流 / 管道调度 / 告警引擎）")
    print("  ✔ 智能引擎已就绪（RAG 检索 + NL2SQL + 可插拔大模型）")
    print("  ✔ 状态持久化：server/data/state.json")
    print("  ─────────────────────────────────────────────")
    print("  ▸ 控制台   http://127.0.0.1:%d" % port)
    print("  ▸ 实时大屏 http://127.0.0.1:%d/#/screen" % port)
    print("  ▸ API 文档 http://127.0.0.1:%d/#/docs" % port)
    print("  ─────────────────────────────────────────────")
    print("  按 Ctrl+C 停止服务\n")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n  已停止服务，再见！")


if __name__ == "__main__":
    main()
