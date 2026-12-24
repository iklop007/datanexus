/* 实时大屏：全屏 SSE 驱动 */
App.register("screen", (el) => {
  el.classList.add("screen-page");
  el.innerHTML = `
    <button class="screen-exit" id="scr-exit">✕ 退出大屏</button>
    <div class="screen">
      <div class="screen-head">
        <h1>DATA NEXUS 实时经营大屏</h1>
        <div class="s-time" id="scr-time"></div>
      </div>
      <div class="screen-kpis">
        <div class="screen-kpi"><div class="sk-label">今日 GMV（元）</div><div class="sk-value" id="sk-gmv">—</div><div class="sk-sub" id="sk-gmv-sub">实时累计</div></div>
        <div class="screen-kpi"><div class="sk-label">今日订单量</div><div class="sk-value" id="sk-orders">—</div><div class="sk-sub" id="sk-orders-sub">笔</div></div>
        <div class="screen-kpi"><div class="sk-label">今日活跃用户</div><div class="sk-value" id="sk-uv">—</div><div class="sk-sub">UV</div></div>
        <div class="screen-kpi"><div class="sk-label">支付转化率</div><div class="sk-value" id="sk-pay">—</div><div class="sk-sub">较昨日 +0.8pp</div></div>
        <div class="screen-kpi"><div class="sk-label">实时事件速率</div><div class="sk-value" id="sk-rate">—</div><div class="sk-sub">条 / 秒</div></div>
      </div>
      <div class="screen-grid">
        <div>
          <div class="screen-panel" style="margin-bottom:14px">
            <div class="sp-title">📈 实时 GMV 与订单速率</div>
            <div id="scr-trend" style="height:250px"></div>
          </div>
          <div class="screen-panel">
            <div class="sp-title">🏆 省份销售 TOP10</div>
            <div id="scr-prov" style="height:300px"></div>
          </div>
        </div>
        <div>
          <div class="screen-panel" style="margin-bottom:14px">
            <div class="sp-title">🧭 渠道分布</div>
            <div id="scr-channel" style="height:230px"></div>
          </div>
          <div class="screen-panel">
            <div class="sp-title">🛒 实时订单流</div>
            <div class="scroll-orders" id="scr-orders"></div>
          </div>
        </div>
      </div>
      <div class="screen-panel" style="margin-top:14px">
        <div class="sp-title">⚡ FLINK 作业健康度（点击暂停/恢复演示）</div>
        <div id="scr-jobs" style="display:flex;gap:10px;flex-wrap:wrap"></div>
      </div>
    </div>`;

  let trend = [];
  const firstTime = Date.now();

  const animateNum = (id, val, fmt, suffix = "") => {
    const el2 = document.getElementById(id);
    if (!el2) return;
    const target = fmt(val) + suffix;
    if (el2.dataset.v === target) return;
    el2.dataset.v = target;
    // 数字滚动动画
    const cur = parseInt(String(el2.textContent).replace(/[^\d]/g, "") || "0", 10);
    const to = Math.round(val);
    if (Math.abs(cur - to) < 1) { el2.textContent = target; return; }
    const steps = 12;
    let i = 0;
    const step = (to - cur) / steps;
    clearInterval(el2._anim);
    el2._anim = setInterval(() => {
      i++;
      el2.textContent = fmt(cur + step * i) + suffix;
      if (i >= steps) { el2.textContent = target; clearInterval(el2._anim); }
    }, 40);
  };

  const renderTrend = () => {
    const el2 = document.getElementById("scr-trend");
    if (!el2) return;
    const chart = echarts.getInstanceByDom(el2) || Charts.make(el2, {});
    chart.setOption({
      backgroundColor: "transparent",
      color: C.series,
      grid: { left: 8, right: 16, top: 30, bottom: 4, containLabel: true },
      tooltip: Charts.tooltip({ trigger: "axis" }),
      legend: Charts.legendStyle(),
      xAxis: { type: "category", boundaryGap: false,
        data: trend.map((d) => new Date(d[0]).toTimeString().slice(0, 8)),
        axisLine: { show: false }, axisTick: { show: false },
        axisLabel: { color: C.text2, fontSize: 10.5 }, splitLine: { show: false } },
      yAxis: [{ type: "value", ...Charts.axisStyle(), splitNumber: 3, name: "GMV/秒", nameTextStyle: { color: C.text2, fontSize: 10 } }],
      series: [
        { name: "GMV 速率", type: "line", smooth: 0.4, symbol: "none",
          data: trend.map((d) => Math.round(d[2])),
          lineStyle: { width: 2.5, color: "#38bdf8" },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: "rgba(56,189,248,.32)" }, { offset: 1, color: "rgba(56,189,248,.02)" }]) } },
        { name: "订单速率", type: "line", smooth: 0.4, symbol: "none", yAxisIndex: 0,
          data: trend.map((d) => d[1]),
          lineStyle: { width: 2, color: C.series[3] } },
      ],
      animationDuration: 200,
    });
  };

  let ordersShown = new Set();
  const renderOrders = (s) => {
    const box = document.getElementById("scr-orders");
    if (!box) return;
    s.orders_recent.forEach((o) => {
      if (ordersShown.has(o.order_id)) return;
      ordersShown.add(o.order_id);
      const row = document.createElement("div");
      row.className = "order-row";
      row.innerHTML = `
        <span class="o-id">${o.order_id.slice(-12)}</span>
        <span class="o-prov">${o.province} · ${o.channel}</span>
        <span class="o-amount">¥${o.amount}</span>
        <span class="o-st">${o.status === "已支付" ? '<span style="color:var(--ok)">已支付</span>' : '<span style="color:var(--warn)">待支付</span>'}</span>`;
      box.prepend(row);
      while (box.children.length > 14) box.removeChild(box.lastChild);
    });
    if (ordersShown.size > 500) ordersShown = new Set();
  };

  const renderJobs = (s) => {
    const box = document.getElementById("scr-jobs");
    if (!box) return;
    box.innerHTML = s.flink_jobs.map((j) => {
      const ok = j.status === "RUNNING";
      return `<div style="flex:1;min-width:180px;background:rgba(13,17,27,.7);border:1px solid ${ok ? "rgba(12,163,12,.3)" : "rgba(208,59,59,.4)"};border-radius:10px;padding:10px 13px">
        <div style="display:flex;justify-content:space-between;font-size:11.5px">
          <span style="font-weight:600">${j.name}</span>
          <span class="status-dot ${ok ? "run" : "fail"}"></span>
        </div>
        <div style="font-size:10px;color:var(--text-3);margin-top:4px">延迟 ${j.delay_ms || 0}ms · 吞吐 ${FMT.int(j.throughput)}/s · CK ${j.ck_ms || 0}ms</div>
        <div class="progress thin" style="margin-top:7px"><i style="width:${j.cpu}%;background:${ok ? "linear-gradient(90deg,#0ca30c,#38bdf8)" : "var(--crit)"}"></i></div>
      </div>`;
    }).join("");
  };

  const renderChannel = (s) => {
    const el2 = document.getElementById("scr-channel");
    if (!el2) return;
    const data = s.channel_dist.map((c, i) => ({ name: c.name, value: c.value, color: C.series[i % C.series.length] }));
    const chart = echarts.getInstanceByDom(el2) || Charts.make(el2, {});
    chart.setOption({
      backgroundColor: "transparent", color: C.series,
      tooltip: Charts.tooltip({ trigger: "item" }),
      legend: { bottom: 0, itemWidth: 9, itemHeight: 9, textStyle: { color: C.text, fontSize: 10.5 }, icon: "roundRect" },
      series: [{ type: "pie", radius: ["55%", "76%"], center: ["50%", "42%"],
        padAngle: 2, itemStyle: { borderRadius: 6, borderColor: "#0b0f19", borderWidth: 2 },
        label: { show: false }, data }],
      animationDuration: 300,
    });
  };

  const renderProv = (s) => {
    const el2 = document.getElementById("scr-prov");
    if (!el2) return;
    const data = s.province_top.map((p) => ({ name: p.name, value: p.value }));
    const chart = echarts.getInstanceByDom(el2) || Charts.make(el2, {});
    chart.setOption({
      backgroundColor: "transparent",
      grid: { left: 8, right: 34, top: 6, bottom: 4, containLabel: true },
      tooltip: Charts.tooltip({ trigger: "axis", axisPointer: { type: "shadow" } }),
      xAxis: { type: "value", ...Charts.axisStyle(), splitNumber: 3 },
      yAxis: { type: "category", inverse: true, data: data.map((d) => d.name),
        axisLabel: { color: "#cfe2f7", fontSize: 11 } },
      series: [{ type: "bar", barWidth: 10, data: data.map((d) => ({
        value: d.value,
        itemStyle: { borderRadius: [0, 3, 3, 0],
          color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
            { offset: 0, color: "rgba(139,92,246,.35)" }, { offset: 1, color: "#8b5cf6" }]) },
      })),
      label: { show: true, position: "right", color: C.text, fontSize: 10.5, formatter: (p) => FMT.money(p.value) } }],
      animationDuration: 300,
    });
  };

  const off = App.on("snapshot", (s) => {
    if (!s) return;
    document.getElementById("scr-time").textContent =
      new Date(s.ts).toLocaleString("zh-CN", { hour12: false }) + " · 引擎运行 " + FMT.duration(s.uptime * 1000);
    animateNum("sk-gmv", s.today.gmv, (v) => Math.round(v).toLocaleString("zh-CN"));
    animateNum("sk-orders", s.today.orders, (v) => v.toLocaleString("zh-CN"));
    animateNum("sk-uv", s.today.uv, (v) => v.toLocaleString("zh-CN"));
    document.getElementById("sk-pay").textContent = (s.today.pay_rate * 100).toFixed(2) + "%";
    animateNum("sk-rate", s.kafka_topics.reduce((a, t) => a + t.msgs_in, 0), (v) => Math.round(v).toString());
    trend.push([s.ts, Math.round(s.trend[s.trend.length - 1]?.[1] || 0), Math.round(s.trend[s.trend.length - 1]?.[2] || 0)]);
    if (trend.length > 80) trend.shift();
    renderTrend();
    renderOrders(s);
    renderJobs(s);
    renderChannel(s);
    renderProv(s);
  });

  document.getElementById("scr-exit").addEventListener("click", () => { location.hash = "#/overview"; });

  return off;
});
