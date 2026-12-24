/* 平台总览 */
App.register("overview", (el) => {
  el.innerHTML = `
    <div class="grid kpi" id="ov-kpi"></div>
    <div class="grid g23" style="margin-top:14px">
      <div class="card">
        <div class="card-title">近 24 小时数据流量趋势
          <span class="sub">离线 ETL 产出 · 实时事件流（分钟粒度）</span></div>
        <div id="ov-trend" style="height:270px"></div>
      </div>
      <div class="card">
        <div class="card-title">数仓分层存储分布 <span class="link" data-goto="warehouse">进入数仓建模 →</span></div>
        <div id="ov-layer" style="height:180px"></div>
        <div id="ov-layer-legend" style="margin-top:6px"></div>
      </div>
    </div>
    <div class="grid g3" style="margin-top:14px">
      <div class="card">
        <div class="card-title">数据服务调用 TOP6 <span class="link" data-goto="services">全部服务 →</span></div>
        <div id="ov-svc" style="height:210px"></div>
      </div>
      <div class="card">
        <div class="card-title">任务运行状态 <span class="link" data-goto="dev">数据开发 →</span></div>
        <div id="ov-task" style="height:210px"></div>
      </div>
      <div class="card">
        <div class="card-title">最近告警 <span class="link" data-goto="stability">稳定性中心 →</span></div>
        <div id="ov-alerts"></div>
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="card-title">数据链路健康 <span class="sub">管道运行状态（模拟引擎实时驱动）</span></div>
      <div class="table-wrap"><table class="tbl" id="ov-pipes">
        <thead><tr><th>管道</th><th>类型</th><th>调度</th><th>状态</th><th>最近运行</th><th>负责人</th><th>SLA</th></tr></thead>
        <tbody></tbody>
      </table></div>
    </div>`;

  let pipes = [];
  const renderKpi = (d) => {
    const kpis = d.kpi;
    document.getElementById("ov-kpi").innerHTML = kpis.map((k) => `
      <div class="card kpi-card">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value">${k.fmt === "money" ? FMT.moneyFull(k.value) : FMT.int(k.value)}
          <span class="unit">${k.unit}</span></div>
        <div class="kpi-delta ${k.trend}">${k.trend === "up" ? "▲" : "▼"} ${Math.abs(k.delta)}%
          <span>较昨日</span></div>
      </div>`).join("");
  };

  const renderTrend = (d) => {
    const h = d.history;
    const labels = h.minutely.ts.slice(-48).map((t) => FMT.time(t).slice(6));
    Charts.area(document.getElementById("ov-trend"), [
      { name: "订单量 / 分钟", data: h.minutely.orders.slice(-48), color: C.series[0] },
      { name: "UV / 分钟", data: h.minutely.uv.slice(-48), color: C.series[2] },
    ], { labels });
  };

  const renderLayer = (d) => {
    Charts.donut(document.getElementById("ov-layer"), d.layers, { legend: false });
    document.getElementById("ov-layer-legend").innerHTML = d.layers.map((l) => `
      <span style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;font-size:11px;color:var(--text-2)">
        <i style="width:8px;height:8px;border-radius:3px;background:${l.color}"></i>
        ${l.name} 层 · ${l.tables} 张表 · ${l.value} GB
      </span>`).join("");
  };

  const renderSvc = (d) => {
    Charts.hbar(document.getElementById("ov-svc"), d.svc_top, { color: C.series[5] });
  };

  const renderTask = (d) => {
    const names = { success: "成功", running: "运行中", failed: "失败", paused: "已暂停", idle: "待调度" };
    const order = ["success", "running", "failed", "paused", "idle"];
    const data = order.filter((k) => d.pl_status[k]).map((k) => ({
      name: names[k], value: d.pl_status[k],
      color: { success: C.ok, running: C.series[0], failed: C.crit, paused: "#5d6a82", idle: "#3a4560" }[k],
    }));
    Charts.donut(document.getElementById("ov-task"), data, { legend: false });
  };

  const renderAlerts = (d) => {
    const box = document.getElementById("ov-alerts");
    box.innerHTML = d.open_alerts.length ? d.open_alerts.map((a) => `
      <div style="padding:8px 0;border-bottom:1px dashed var(--border-soft);display:flex;gap:8px;align-items:flex-start">
        ${H.tag(a.level, a.level === "P1" ? "tag-crit" : a.level === "P2" ? "tag-warn" : "tag-info")}
        <div style="min-width:0">
          <div style="font-size:12px;color:var(--text)">${a.title}</div>
          <div style="font-size:11px;color:var(--text-3);margin-top:2px">${FMT.rel(a.time)} · ${H.statusTag(a.status)}</div>
        </div>
      </div>`).join("")
      : H.empty("当前无未关闭告警 ✔");
  };

  const renderPipes = () => {
    document.querySelector("#ov-pipes tbody").innerHTML = pipes.map((p) => `
      <tr class="clickable" data-id="${p.id}">
        <td><strong>${p.name}</strong></td>
        <td>${H.tag(p.type)}</td>
        <td class="muted">${p.schedule}</td>
        <td>${H.statusDot(p.status)} ${H.statusTag(p.status)}</td>
        <td class="muted">${p.last_run ? FMT.rel(p.last_run) : "—"}</td>
        <td>${p.owner}</td>
        <td class="muted">${p.sla}</td>
      </tr>`).join("");
    document.querySelectorAll("#ov-pipes tbody tr").forEach((tr) => {
      tr.addEventListener("click", () => { location.hash = "#/dev"; });
    });
  };

  const off = App.on("snapshot", (s) => {
    if (!s || !s.pipelines) return;
    pipes = s.pipelines.map((p) => ({
      id: p.id, name: p.name, type: p.type, schedule: { CDC: "实时", 实时: "实时", 离线: "按调度" }[p.type],
      status: p.status, last_run: Date.now(), owner: "—", sla: "—",
    }));
    renderPipes();
  });

  API.get("/api/overview").then((d) => {
    renderKpi(d);
    renderTrend(d);
    renderLayer(d);
    renderSvc(d);
    renderTask(d);
    renderAlerts(d);
  }).catch((e) => App.toast("总览加载失败: " + e.message, "err"));

  document.querySelectorAll("[data-goto]").forEach((n) => {
    n.addEventListener("click", () => { location.hash = "#/" + n.dataset.goto; });
  });

  return off;
});
