/* 架构文档：中台架构 / 微服务拓扑 / DDD 领域模型 / 从0到1路线图 + 开源文档 */
App.register("arch", (el) => {
  el.innerHTML = `
    <div class="tabs" id="ar-tabs">
      <div class="tab active" data-tab="overview">🏗️ 总体架构</div>
      <div class="tab" data-tab="micro">🕸️ 微服务治理</div>
      <div class="tab" data-tab="ddd">🧩 领域模型 DDD</div>
      <div class="tab" data-tab="roadmap">🗺️ 从 0 到 1</div>
    </div>
    <div id="ar-body"></div>`;

  let arch = null;
  const body = () => document.getElementById("ar-body");
  const load = async () => {
    arch = await API.get("/api/arch/overview");
    renderOverview();
  };

  /* ---------------- 总体架构 ---------------- */
  const renderOverview = () => {
    body().innerHTML = `
      <div class="card">
        <div class="card-title">数据中台总体架构
          <span class="sub">生产参考架构：Java / SpringCloud + Flink / Kafka + Doris（本演示以轻量引擎模拟整条链路）</span></div>
        <div id="ar-diagram"></div>
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card">
          <div class="card-title">核心能力矩阵 <span class="sub">与岗位职责的映射</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>能力域</th><th>技术栈</th><th>本平台落地</th></tr></thead>
            <tbody>
              <tr><td><strong>离线数仓</strong></td><td>Spark / HDFS / Doris</td><td>ODS-DWD-DWS-ADS 分层建模</td></tr>
              <tr><td><strong>实时计算</strong></td><td>Flink / Kafka</td><td>CDC 同步 + 实时宽表 + 大屏</td></tr>
              <tr><td><strong>数据服务</strong></td><td>SpringCloud 网关</td><td>API 治理 / 调试 / 限流熔断</td></tr>
              <tr><td><strong>指标体系</strong></td><td>指标平台</td><td>原子/派生/复合三层口径沉淀</td></tr>
              <tr><td><strong>AI 赋能</strong></td><td>LLM / RAG / Agent</td><td>智能助手 / NL2SQL / 编排</td></tr>
              <tr><td><strong>稳定性</strong></td><td>SLO / 混沌工程</td><td>SLO 面板 / 演练注入 / 灰度发布</td></tr>
              <tr><td><strong>团队管理</strong></td><td>—</td><td>看板 / 评审 / 培养计划 / 排班</td></tr>
            </tbody>
          </table></div>
        </div>
        <div class="card">
          <div class="card-title">技术选型说明</div>
          <div style="font-size:12px;color:var(--text-2);line-height:2">
            <p><b style="color:var(--brand)">OLAP</b>：Doris（极速查询 + 物化视图，服务大屏与自助分析）。</p>
            <p><b style="color:var(--brand)">实时</b>：Flink 1.18 on K8s（双流 join、CDC 采集、Checkpoint 保障）。</p>
            <p><b style="color:var(--brand)">消息</b>：Kafka 3.7（全链路解耦，积压监控告警）。</p>
            <p><b style="color:var(--brand)">服务化</b>：Spring Cloud Gateway + Nacos（中台/SOA 架构，API 统一治理）。</p>
            <p><b style="color:var(--brand)">AI</b>：RAG 检索增强 + 模型网关（本地引擎兜底，可插拔 Claude / DeepSeek 等）。</p>
            <p><b style="color:var(--brand)">本仓库定位</b>：以 <b>Python 3 标准库</b>实现可运行的轻量全栈演示（零依赖），
            完整复刻生产链路的<b>数据模型、调度语义与交互体验</b>，便于演示、教学与二次开发。</p>
          </div>
        </div>
      </div>`;
    drawArchDiagram();
  };

  /* 用 SVG 绘制分层架构图 */
  const drawArchDiagram = () => {
    const svgNS = "http://www.w3.org/2000/svg";
    const wrap = document.getElementById("ar-diagram");
    const w = 1000, h = 340;
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", "100%");
    const defs = document.createElementNS(svgNS, "defs");
    defs.innerHTML = `
      <linearGradient id="g-blue" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity=".9"/><stop offset="1" stop-color="#8b5cf6" stop-opacity=".9"/></linearGradient>
      <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#5d6a82"/></marker>`;
    svg.appendChild(defs);

    const box = (x, y, w2, h2, title, sub, fill, rx = 8) => {
      const g = document.createElementNS(svgNS, "g");
      g.innerHTML = `
        <rect x="${x}" y="${y}" width="${w2}" height="${h2}" rx="${rx}"
          fill="${fill}" stroke="rgba(148,163,184,.2)" stroke-width="1"/>
        <text x="${x + w2 / 2}" y="${y + h2 / 2 - 2}" text-anchor="middle" fill="#eef2f8" font-size="12" font-weight="600">${title}</text>
        <text x="${x + w2 / 2}" y="${y + h2 / 2 + 15}" text-anchor="middle" fill="#5d6a82" font-size="10">${sub}</text>`;
      svg.appendChild(g);
      return g;
    };
    const line = (x1, y1, x2, y2, dash) => {
      const p = document.createElementNS(svgNS, "path");
      p.setAttribute("d", `M${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`);
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", "#5d6a82");
      p.setAttribute("stroke-width", "1.4");
      p.setAttribute("marker-end", "url(#arrow)");
      if (dash) p.setAttribute("stroke-dasharray", "4 3");
      svg.appendChild(p);
    };

    /* 第1层：数据源 */
    box(30, 20, 150, 52, "业务数据库 MySQL", "订单 / 支付 / 用户 / 库存", "rgba(57,135,229,.12)");
    box(210, 20, 150, 52, "客户端埋点", "曝光 / 点击 / 行为事件", "rgba(213,81,129,.12)");
    box(390, 20, 150, 52, "外部系统", "营销投放 / 供应链", "rgba(93,106,130,.14)");
    /* 第2层：接入 */
    box(560, 20, 190, 52, "Flink CDC 接入层", "binlog 捕获 · 埋点解析", "rgba(25,158,112,.14)");
    box(790, 20, 180, 52, "Kafka 消息总线", "trade_order / user_event", "rgba(201,133,0,.13)");
    /* 第3层：数仓 */
    box(30, 130, 190, 90, "离线数仓 Spark", "ODS → DWD → DWS → ADS", "rgba(57,135,229,.12)");
    box(250, 130, 190, 90, "实时数仓 Flink", "双流 join · 实时宽表", "rgba(25,158,112,.14)");
    box(470, 130, 190, 90, "OLAP 引擎 Doris", "物化视图 · 秒级查询", "rgba(201,133,0,.13)");
    box(690, 130, 280, 90, "指标平台 & 数据服务网关", "原子/派生/复合指标 · API 治理", "rgba(139,92,246,.14)");
    /* 第4层：应用 */
    box(30, 268, 300, 52, "经营大屏 / BI 报表", "实时大屏 · 自助分析", "rgba(56,189,248,.1)");
    box(370, 268, 300, 52, "业务应用", "推荐 / 营销 / 风控 / 客服", "rgba(213,81,129,.1)");
    box(710, 268, 260, 52, "AI 智能应用", "智能助手 / NL2SQL / Agent", "linearGradient url(#g-blue)");
    /* AI 旁路 */
    box(790, 130, 180, 40, "模型网关", "LLM 路由 / 配额", "rgba(56,189,248,.12)", 6);

    /* 连线 */
    line(105, 72, 655, 20); line(285, 72, 700, 20); line(465, 72, 720, 20);
    line(655, 72, 880, 20);
    line(880, 72, 125, 130); line(880, 72, 345, 130); line(880, 72, 565, 130);
    line(125, 220, 565, 130);
    line(345, 220, 830, 130);
    line(565, 220, 830, 130);
    line(830, 220, 180, 268); line(830, 220, 520, 268); line(830, 220, 840, 268);
    line(840, 170, 880, 170);
    /* 标注 */
    const label = (x, y, t) => {
      const tx = document.createElementNS(svgNS, "text");
      tx.setAttribute("x", x); tx.setAttribute("y", y);
      tx.setAttribute("fill", "#5d6a82"); tx.setAttribute("font-size", "9.5");
      tx.textContent = t;
      svg.appendChild(tx);
    };
    label(870, 96, "全链路解耦"); label(230, 122, "分层建模");
    label(300, 258, "秒级 → 分钟级"); label(880, 148, "RAG 检索增强");
    wrap.appendChild(svg);
  };

  /* ---------------- 微服务治理 ---------------- */
  const renderMicro = async () => {
    body().innerHTML = '<div class="empty">加载中…</div>';
    const d = await API.get("/api/arch/microservices");
    body().innerHTML = `
      <div class="grid g32">
        <div class="card">
          <div class="card-title">服务注册表 <span class="sub">SpringCloud 体系</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>服务</th><th>职责</th><th>技术栈</th><th class="num">实例</th><th>状态</th></tr></thead>
            <tbody>${d.nodes.map((n) => `
              <tr>
                <td class="mono">${n.name}</td>
                <td>${n.role}</td>
                <td class="muted">${n.tech}</td>
                <td class="num">${n.instances}</td>
                <td>${n.status === "online" ? H.statusDot("run") + " " + H.tag("online", "tag-ok")
                  : H.statusDot("warn") + " " + H.tag("降级", "tag-warn")}</td>
              </tr>`).join("")}</tbody>
          </table></div>
        </div>
        <div class="card">
          <div class="card-title">调用拓扑 <span class="sub">可拖拽缩放</span></div>
          <div id="ar-topo" style="height:420px"></div>
        </div>
      </div>`;
    Charts.graph(document.getElementById("ar-topo"), d.nodes, d.links, { symbolSize: 26 });
  };

  /* ---------------- DDD ---------------- */
  const renderDdd = () => {
    const roleColor = { 核心域: "var(--crit)", 支撑域: "var(--brand)" };
    body().innerHTML = `
      <div class="card" style="margin-bottom:14px">
        <div class="card-title">领域驱动设计 · 限界上下文地图
          <span class="sub">事件风暴产出 → 限界上下文 → 聚合与领域事件</span></div>
        <div id="ar-ddd" style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px"></div>
      </div>
      <div class="card">
        <div class="card-title">上下文映射关系</div>
        <div id="ar-ddd-rel"></div>
      </div>`;
    document.getElementById("ar-ddd").innerHTML = arch.ddd.map((c) => `
      <div class="card" style="border-top:3px solid ${c.color}">
        <div class="card-title">${c.name}
          <span style="font-size:10px;color:${roleColor[c.role] || "var(--text-3)"}">${c.role}</span></div>
        <div style="font-size:11.5px;color:var(--text-2);min-height:40px;line-height:1.6">${c.desc}</div>
        <div style="font-size:11px;color:var(--text-3);margin:8px 0 6px">聚合</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px">${c.aggregates.map((a) => `<span class="tag" style="color:${c.color};border-color:${c.color}44;background:${c.color}18">${a}</span>`).join("")}</div>
        <div style="font-size:11px;color:var(--text-3);margin:10px 0 6px">领域事件</div>
        <div style="font-size:11px;line-height:2;color:var(--text-2)">
          ${c.events.map((e) => `<div>⚡ ${e}</div>`).join("")}
        </div>
        <div style="font-size:10.5px;color:var(--text-3);margin-top:8px">协作：${c.relates.join(" · ")}</div>
      </div>`).join("");
    const pairs = new Set();
    arch.ddd.forEach((c) => {
      c.relates.forEach((r) => {
        const other = arch.ddd.find((x) => x.name === r);
        if (other) pairs.add([c.name, other.name].sort().join(" ↔ "));
      });
    });
    document.getElementById("ar-ddd-rel").innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:10px">
        ${[...pairs].map((p) => `<span class="tag tag-violet" style="padding:6px 12px">${p}</span>`).join("")}
      </div>
      <div style="font-size:11px;color:var(--text-3);margin-top:12px;line-height:1.8">
        💡 领域事件通过 Kafka 总线在上下文间流转（发布/订阅），例如「订单已支付」触发库存扣减与营销核销；
        数仓 ODS 层消费同一事件流，实现业务与数据领域的一致性建模。
      </div>`;
  };

  /* ---------------- 路线图 ---------------- */
  const renderRoadmap = async () => {
    body().innerHTML = '<div class="empty">加载中…</div>';
    const d = await API.get("/api/arch/roadmap");
    const pct = Math.round(d.done / d.total * 100);
    body().innerHTML = `
      <div class="card" style="margin-bottom:14px">
        <div class="card-title">建设总进度 <span class="sub">${d.done}/${d.total} 项里程碑完成</span></div>
        <div style="display:flex;align-items:center;gap:14px">
          <div class="progress" style="flex:1;height:9px"><i style="width:${pct}%"></i></div>
          <b style="font-size:16px;color:var(--brand)">${pct}%</b>
        </div>
      </div>
      <div class="timeline">
        ${d.phases.map((p) => `
          <div class="tl-item ${p.items.every((i) => i.done) ? "done" : ""}">
            <div class="tl-title">${p.phase} · ${p.period}　${p.title}
              ${p.items.every((i) => i.done) ? H.tag("已完成", "tag-ok") : H.tag("进行中", "tag-info")}</div>
            <div class="tl-desc">${p.summary}</div>
            <div style="margin-top:9px;display:flex;flex-wrap:wrap;gap:8px">
              ${p.items.map((i) => `<span class="tag ${i.done ? "tag-ok" : "tag-gray"}">${i.done ? "✅" : "⬜"} ${i.name}</span>`).join("")}
            </div>
          </div>`).join("")}
      </div>
      <div style="font-size:11px;color:var(--text-3);margin-top:14px;line-height:1.8">
        💡 「从 0 到 1」建设路径：<b>数仓基建 → 实时化与指标体系 → 中台化与稳定性 → AI 赋能</b>，
        每一步先打通核心链路（交易域），再横向复制到全业务域。
      </div>`;
  };

  const TABS = { overview: renderOverview, micro: renderMicro, ddd: renderDdd, roadmap: renderRoadmap };
  document.querySelectorAll("#ar-tabs .tab").forEach((t) => {
    t.addEventListener("click", () => {
      document.querySelectorAll("#ar-tabs .tab").forEach((x) => x.classList.toggle("active", x === t));
      body().innerHTML = '<div class="empty">加载中…</div>';
      TABS[t.dataset.tab]();
    });
  });

  load().catch((e) => App.toast(e.message, "err"));
  return () => {};
});

/* 开源文档页：项目 README 的站内展示 */
App.register("docs", (el) => {
  el.innerHTML = `
    <div class="card">
      <div class="card-title">DataNexus 数据中台 · 开源演示版 <span class="sub">v1.0.0 · Apache-2.0</span></div>
      <div style="font-size:13px;color:var(--text-2);line-height:2.1">
        <p><b style="color:var(--brand)">项目定位</b>：完整覆盖「大数据平台建设 + AI 工程化落地 + 团队管理 + 稳定性」岗位能力的可运行全栈演示项目。
        生产架构以 <b>Java/SpringCloud + Flink/Kafka + Doris</b> 为参考（详见架构页），本仓库以 <b>Python 3 标准库</b>（零第三方依赖）
        实现同构的轻量演示引擎，<code>python3 server/main.py</code> 一键启动。</p>

        <p><b style="color:var(--brand)">功能地图</b></p>
        <table class="tbl" style="margin-bottom:12px"><tbody>
          <tr><td><strong>平台总览</strong></td><td>KPI 看板、24h 流量趋势、分层存储、链路健康</td></tr>
          <tr><td><strong>数仓建模</strong></td><td>ODS/DWD/DWS/ADS 分层、表目录、DDL、血缘图、质量规则</td></tr>
          <tr><td><strong>数据开发</strong></td><td>管道调度（实时/离线/CDC）、任务 DAG、运行日志、补数</td></tr>
          <tr><td><strong>实时计算</strong></td><td>Flink 作业监控、Kafka 积压、实时大屏（SSE）</td></tr>
          <tr><td><strong>数据服务</strong></td><td>API 目录、在线调试、限流熔断、调用统计</td></tr>
          <tr><td><strong>指标平台</strong></td><td>原子/派生/复合指标、口径管理、指标地图</td></tr>
          <tr><td><strong>AI 工作台</strong></td><td>RAG 智能助手（SSE 流式）、NL2SQL、Agent 编排、Prompt 模板、知识库、模型接入</td></tr>
          <tr><td><strong>稳定性中心</strong></td><td>SLO/错误预算、告警处理、灰度发布、混沌演练（真实注入）、链路追踪</td></tr>
          <tr><td><strong>团队管理</strong></td><td>任务看板（拖拽持久化）、方案评审、培养计划、排班</td></tr>
        </tbody></table>

        <p><b style="color:var(--brand)">快速开始</b></p>
        <div class="mono-block" style="margin-bottom:12px"># 启动（需 Python 3.8+，零依赖）
python3 server/main.py
# 或一键脚本
./start.sh
# 访问 http://127.0.0.1:8765（大屏：/#/screen）</div>

        <p><b style="color:var(--brand)">可选增强</b>：pip install anthropic 后，在「AI 工作台 → 模型接入」配置
        ANTHROPIC_API_KEY 或 OpenAI 兼容服务（DeepSeek/Qwen/GLM），智能助手即切换为真实大模型；未配置时本地引擎兜底。</p>

        <p><b style="color:var(--brand)">目录结构</b></p>
        <div class="mono-block">data-center/
├── server/          # 后端：HTTP 框架 · 模拟引擎 · RAG/NL2SQL · 业务 API（零依赖）
│   ├── main.py      #   入口
│   ├── simulator.py #   数据链路模拟引擎（订单流/管道调度/告警/混沌注入）
│   ├── ai/          #   RAG 检索 · NL2SQL · 可插拔 LLM 适配
│   ├── api/         #   全部 REST/SSE 接口
│   └── data/        #   种子数据 + 状态持久化（state.json）
├── web/             # 前端：vanilla JS SPA + ECharts（本地 vendor，无构建）
├── tests/smoke.py   # 冒烟测试
└── docs/            # 架构设计与路线图文档</div>
      </div>
    </div>`;
});
