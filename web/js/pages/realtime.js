/* 实时计算：Flink 任务、Kafka 监控、实时趋势 */
App.register("realtime", (el) => {
  el.innerHTML = `
    <div class="grid g4" id="rt-kpi"></div>
    <div class="card" style="margin-top:14px">
      <div class="card-title">实时事件速率 <span class="sub">Kafka 消息吞吐（2s 刷新）</span>
        <span class="link" id="rt-goto-screen">进入实时大屏 →</span></div>
      <div id="rt-trend" style="height:200px"></div>
    </div>
    <div class="grid g2" style="margin-top:14px">
      <div class="card">
        <div class="card-title">Flink 作业 <span class="sub">K8s 部署 · 状态实时刷新</span></div>
        <div class="table-wrap"><table class="tbl" id="rt-jobs">
          <thead><tr><th>作业</th><th>类型</th><th>状态</th><th class="num">并行度</th><th class="num">CPU</th><th class="num">延迟</th><th>背压</th><th class="num">吞吐</th><th class="num">CK 耗时</th><th class="num">重启</th></tr></thead>
          <tbody></tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-title">Kafka Topics <span class="sub">积压与消费速率</span></div>
        <div class="table-wrap"><table class="tbl" id="rt-topics">
          <thead><tr><th>Topic</th><th>说明</th><th class="num">分区</th><th class="num">消息速率</th><th class="num">积压 Lag</th><th>健康</th></tr></thead>
          <tbody></tbody>
        </table></div>
      </div>
    </div>
    <div class="card" style="margin-top:14px">
      <div class="card-title">最新订单事件 <span class="sub">Kafka: trade_order · 实时</span></div>
      <div id="rt-orders" style="display:grid;grid-template-columns:repeat(3,1fr);gap:0 18px"></div>
    </div>`;

  const renderKpi = (s) => {
    const kpis = [
      { label: "实时事件速率", value: s.kafka_topics.reduce((a, t) => a + t.msgs_in, 0), unit: "条/s", color: C.series[0] },
      { label: "今日 GMV", value: s.today.gmv, unit: "元", money: true, color: C.series[2] },
      { label: "今日订单", value: s.today.orders, unit: "笔", color: C.series[4] },
      { label: "Flink 运行作业", value: s.flink_jobs.filter((j) => j.status === "RUNNING").length + "/" + s.flink_jobs.length, unit: "", color: C.series[5] },
    ];
    document.getElementById("rt-kpi").innerHTML = kpis.map((k) => `
      <div class="card kpi-card">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value" style="color:${k.color};-webkit-text-fill-color:${k.color}">${k.money ? FMT.money(k.value) : FMT.int(k.value)}<span class="unit">${k.unit}</span></div>
      </div>`).join("");
  };

  let trendData = [];
  const renderTrend = () => {
    const el2 = document.getElementById("rt-trend");
    if (!el2) return;
    const chart = echarts.getInstanceByDom(el2) || Charts.make(el2, {});
    const ts = trendData.map((d) => new Date(d[0]).toTimeString().slice(0, 8));
    chart.setOption({
      backgroundColor: "transparent",
      grid: { left: 8, right: 12, top: 14, bottom: 4, containLabel: true },
      tooltip: Charts.tooltip({ trigger: "axis" }),
      xAxis: { type: "category", boundaryGap: false, data: ts, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: C.text2, fontSize: 10.5 }, splitLine: { show: false } },
      yAxis: { type: "value", ...Charts.axisStyle(), splitNumber: 3 },
      series: [
        { name: "订单流速率 (条/s)", type: "line", smooth: 0.4, symbol: "none", data: trendData.map((d) => d[1]),
          lineStyle: { width: 2, color: C.series[0] }, areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: C.series[0] + "3d" }, { offset: 1, color: C.series[0] + "05" }]) } },
        { name: "GMV 速率 (元/s)", type: "line", smooth: 0.4, symbol: "none", data: trendData.map((d) => Math.round(d[2])),
          lineStyle: { width: 2, color: C.series[2] } },
      ],
      legend: Charts.legendStyle(),
      animationDuration: 200,
    });
  };

  const backpressure = { low: ["tag-ok", "低"], medium: ["tag-warn", "中"], high: ["tag-crit", "高"], "-": ["tag-gray", "—"] };
  const renderJobs = (s) => {
    document.querySelector("#rt-jobs tbody").innerHTML = s.flink_jobs.map((j) => `
      <tr>
        <td><strong>${j.name}</strong><div class="muted" style="font-size:10.5px">${j.id} · ${j.version}</div></td>
        <td>${H.tag(j.type)}</td>
        <td>${H.statusDot(j.status)} ${H.statusTag(j.status)}</td>
        <td class="num">${j.parallelism}</td>
        <td class="num"><div style="display:flex;align-items:center;gap:6px;justify-content:flex-end"><div class="progress thin" style="width:44px"><i style="width:${j.cpu}%;background:${j.cpu > 80 ? "var(--crit)" : "linear-gradient(90deg,#38bdf8,#7c6cf6)"}"></i></div>${j.cpu}%</div></td>
        <td class="num">${j.delay_ms ? j.delay_ms + "ms" : "—"}</td>
        <td>${H.tag(backpressure[j.backpressure][1], backpressure[j.backpressure][0])}</td>
        <td class="num">${j.throughput ? FMT.int(j.throughput) + "/s" : "—"}</td>
        <td class="num muted">${j.ck_ms ? j.ck_ms + "ms" : "—"}</td>
        <td class="num ${j.restarts ? "muted" : ""}">${j.restarts}</td>
      </tr>`).join("");
  };

  const renderTopics = (s) => {
    document.querySelector("#rt-topics tbody").innerHTML = s.kafka_topics.map((t) => {
      const ok = t.lag < Math.max(t.msgs_in * 3, 50);
      return `
      <tr>
        <td class="mono">${t.name}</td>
        <td class="muted">${t.desc}</td>
        <td class="num">${t.partitions}</td>
        <td class="num">${FMT.int(t.msgs_in)}/s</td>
        <td class="num" style="color:${ok ? "var(--ok)" : "var(--crit)"}">${t.lag}</td>
        <td>${H.statusDot(ok ? "run" : "warn")} ${ok ? H.tag("健康", "tag-ok") : H.tag("积压", "tag-warn")}</td>
      </tr>`;
    }).join("");
  };

  const renderOrders = (s) => {
    const box = document.getElementById("rt-orders");
    if (!box) return;
    box.innerHTML = s.orders_recent.map((o) => `
      <div class="order-row">
        <span class="o-id">${o.order_id.slice(-10)}</span>
        <span class="o-prov">${o.province} · ${o.channel}</span>
        <span class="o-amount">¥${o.amount}</span>
        <span class="o-st">${o.status === "已支付" ? H.tag("已支付", "tag-ok") : H.tag("待支付", "tag-warn")}</span>
      </div>`).join("");
  };

  const off = App.on("snapshot", (s) => {
    if (!s) return;
    renderKpi(s);
    renderJobs(s);
    renderTopics(s);
    renderOrders(s);
    trendData.push([s.ts, Math.round(s.trend[s.trend.length - 1] ? s.trend[s.trend.length - 1][1] : 0),
      Math.round(s.trend[s.trend.length - 1] ? s.trend[s.trend.length - 1][2] : 0)]);
    if (trendData.length > 60) trendData.shift();
    renderTrend();
  });

  document.getElementById("rt-goto-screen").addEventListener("click", () => { location.hash = "#/screen"; });

  return off;
});
