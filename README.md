# DataNexus 数据中台（开源演示版）

<div align="center">

**数仓分层建模 · 实时计算 · 数据服务 · 指标体系 · AI 大模型工程化 · 稳定性建设 · 团队管理**

一个开箱即运行的全栈数据中台演示项目，完整覆盖大数据平台负责人岗位的核心能力域。

`Python 3.8+` ｜ 零第三方依赖 ｜ Apache-2.0

</div>

---

## ✨ 为什么是它

本项目围绕**大数据平台 / 数据仓库 / 实时计算 + AI 工程化落地**的完整能力域设计：

| 能力域 | 平台落地 |
|---|---|
| 数仓建设 | ODS → DWD → DWS → ADS 分层建模、表目录 / DDL / 血缘图 / 质量规则、五大数据域 21 张模型 |
| 数据开发 | 离线 ETL（Spark）/ 实时加工（Flink）/ CDC 同步三类管道、任务 DAG、调度、运行日志、补数 |
| 实时计算 | Flink 作业监控（背压 / Checkpoint / 重启）、Kafka 积压监控、SSE 驱动的实时经营大屏 |
| 数据服务 | API 目录与治理（限流 / 熔断 / 鉴权）、在线调试、调用统计 |
| 指标平台 | 原子 / 派生 / 复合三层指标体系、口径沉淀、指标地图 |
| AI 赋能 | RAG 智能助手（SSE 流式 + 引用溯源）、中文 NL2SQL（生成 + 执行）、Agent 编排可视化、Prompt 模板库、知识库、可插拔真实大模型（Claude / DeepSeek / Qwen…） |
| 稳定性 | SLO / 错误预算、告警处理、灰度发布、**混沌演练（真实注入故障）**、链路追踪 |
| 团队管理 | 任务看板（拖拽持久化）、方案评审、人才培养计划、值班排班 |
| 中台 / 架构 | 总体架构图、SpringCloud 微服务注册表与调用拓扑、DDD 限界上下文、从 0 到 1 路线图 |

**演示特性**：内置数据链路模拟引擎（订单流 / 埋点流 / 管道调度 / 告警引擎）持续运行，
页面数据实时刷新；混沌演练注入的故障会真实影响 API 延迟与任务状态——可交互，可体验。

## 🚀 快速开始

```bash
# 一键启动（需要 Python 3.8+，无任何第三方依赖）
./start.sh

# 或手动启动
python3 server/main.py [端口]     # 默认 8765
```

打开浏览器访问：

| 页面 | 地址 |
|---|---|
| 平台总览 | http://127.0.0.1:8765 |
| 实时大屏 | http://127.0.0.1:8765/#/screen |
| AI 工作台 | http://127.0.0.1:8765/#/ai |
| 稳定性中心 | http://127.0.0.1:8765/#/stability |

冒烟测试（46 项接口全量校验）：

```bash
python3 tests/smoke.py
```

## 🧠 接入真实大模型（可选）

默认使用内置的**本地模拟推理引擎**（意图识别 + BM25 检索 + 模板生成，零依赖可离线运行）。
在「AI 工作台 → 模型接入」配置后，智能助手自动切换为真实大模型：

- **Anthropic Claude**：设置环境变量 `ANTHROPIC_API_KEY`（或在页面配置），默认模型 `claude-opus-5`；
  安装官方 SDK 体验更佳：`pip install anthropic`（未安装时自动回退标准库直连）。
- **OpenAI 兼容服务**：配置 Base URL + 模型 ID + Key，支持 DeepSeek / Qwen / GLM 等。

真实模型调用失败时**自动降级**到本地引擎，演示永不断链。

## 🏗️ 架构设计

生产参考架构（本仓库以轻量引擎同构模拟整条链路）：

```mermaid
flowchart LR
    subgraph SRC[数据源]
        A1[(MySQL 业务库)]
        A2[客户端埋点]
    end
    subgraph INT[接入层]
        B1[Flink CDC]
        B2[Kafka 消息总线]
    end
    subgraph WH[数仓与计算]
        C1[离线 Spark<br/>ODS→DWD→DWS→ADS]
        C2[实时 Flink<br/>双流 Join]
        C3[(Doris OLAP)]
    end
    subgraph SVC[服务与智能层]
        D1[指标平台]
        D2[数据服务网关<br/>SpringCloud]
        D3[AI 平台<br/>RAG / NL2SQL / Agent]
    end
    subgraph APP[应用层]
        E1[经营大屏 / BI]
        E2[业务应用]
        E3[智能助手]
    end
    A1 --> B1 --> B2 --> C2 --> C3
    A2 --> B2 --> C1 --> C3
    C3 --> D1 --> D2
    C3 --> D3
    D2 --> E1 & E2
    D3 --> E3
```

**本仓库分层**：

```
data-center/
├── server/               # 后端（Python 标准库，零依赖）
│   ├── main.py           #   服务入口（REST + SSE + 静态资源）
│   ├── app.py            #   HTTP 框架：路由 / 请求上下文 / SPA 回退
│   ├── simulator.py      #   数据链路模拟引擎：订单流 · 管道调度 · 告警 · 混沌注入
│   ├── store.py          #   存储层：种子数据 + 变更落盘（state.json）
│   ├── ai/               #   智能引擎：RAG 检索 · NL2SQL · 可插拔 LLM 适配
│   ├── api/              #   业务接口：总览 / 数仓 / 开发 / 实时 / 服务 / 指标 /
│   │                     #             稳定性 / 团队 / 架构 / AI
│   └── data/             #   种子数据（数仓模型 / 指标口径 / 团队 / 知识库…）
├── web/                  # 前端（vanilla JS SPA + ECharts 本地 vendor，无构建步骤）
│   ├── index.html        #   单页入口
│   ├── css/app.css       #   设计系统（深色数据平台主题）
│   └── js/               #   框架（路由/组件）+ 12 个页面模块
├── tests/smoke.py        # 冒烟测试（46 项）
└── docs/                 # 架构设计 / 路线图
```

详细设计见 [docs/architecture.md](docs/architecture.md)，建设路线见 [docs/roadmap.md](docs/roadmap.md)。

## 🧪 核心交互演示路径

1. **实时大屏**：观察 SSE 驱动的 GMV / 订单 / 渠道分布实时刷新。
2. **混沌演练**：稳定性中心 → 混沌演练 → 注入「数据服务延迟」，再到数据服务 → 调试，
   体验 API 变慢与熔断告警；注入「节点宕机」，观察对应 Flink 任务 RESTARTING。
3. **智能助手**：提问「GMV 的口径是什么」，体验 意图识别 → RAG 检索 → 流式回答 → 引用溯源。
4. **NL2SQL**：「查询近7天各省份的支付金额排行 TOP10」→ 生成 SQL → 执行出结果。
5. **任务看板**：拖拽卡片跨列，刷新页面后状态依然保留（自动持久化）。
6. **发布变更**：灰度 10% → 25% → 50% → 全量，或一键回滚。

## 🗺️ Roadmap

- [x] 数仓基建（分层建模 / 元数据 / 血缘 / 质量）
- [x] 实时化与指标体系（Flink / Kafka / 三层指标 / 数据服务）
- [x] 中台化与稳定性（微服务拓扑 / SLO / 混沌演练）
- [x] AI 赋能（RAG 助手 / NL2SQL / Agent 编排 / 模型接入）
- [ ] 指标异动归因 Agent 自动化
- [ ] 知识库评审文档自动入库

## 📄 License

[Apache License 2.0](LICENSE) — 可自由用于学习、演示与二次开发。
