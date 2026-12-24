/* 图表层：ECharts 主题化封装。
   配色遵循 dataviz 规范：分类色固定顺序（CVD 校验通过）、
   状态色独立、细线弱网格、悬浮 tooltip 全量配置。 */
const C = {
  series: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#9085e9", "#e66767"],
  ok: "#0ca30c", warn: "#fab219", serious: "#ec835a", crit: "#d03b3b",
  text: "#97a3ba", text2: "#5d6a82", grid: "rgba(148,163,184,0.08)",
  axis: "rgba(148,163,184,0.25)",
};

const Charts = {
  init() {
    this._charts = new Map();
    this._resize = () => this._charts.forEach((c) => c.resize());
    window.addEventListener("resize", this._resize);
  },
  make(el, option) {
    if (!el) return null;
    const chart = echarts.init(el, null, { renderer: "canvas" });
    chart.setOption(this._base(option));
    this._charts.set(el, chart);
    return chart;
  },
  resizeAll() { this._resize(); },
  dispose(el) {
    if (!el) return;
    const c = this._charts.get(el);
    if (c) { c.dispose(); this._charts.delete(el); }
  },

  /* 基础 option 装饰 */
  _base(o) {
    const base = {
      backgroundColor: "transparent",
      textStyle: { fontFamily: "inherit" },
      color: C.series,
      animationDuration: 500,
    };
    return Object.assign(base, o);
  },
  tooltip(extra = {}) {
    return Object.assign({
      backgroundColor: "rgba(18,22,31,.96)",
      borderColor: "rgba(148,163,184,.25)",
      borderWidth: 1,
      textStyle: { color: "#eef2f8", fontSize: 12 },
      extraCssText: "box-shadow: 0 8px 24px rgba(2,6,16,.5); border-radius:8px;",
      confine: true,
    }, extra);
  },
  axisStyle() {
    return {
      axisLine: { lineStyle: { color: C.axis } },
      axisTick: { show: false },
      axisLabel: { color: C.text2, fontSize: 10.5 },
      splitLine: { lineStyle: { color: C.grid } },
    };
  },
  legendStyle(top = 0) {
    return {
      top, right: 0, itemWidth: 10, itemHeight: 10, itemGap: 16,
      textStyle: { color: C.text, fontSize: 11 },
      icon: "roundRect",
    };
  },
  /* 面积/折线 */
  line(el, series, opts = {}) {
    return this.make(el, {
      grid: { left: 8, right: 12, top: opts.legend === false ? 12 : 30, bottom: 4, containLabel: true },
      legend: opts.legend === false ? undefined : this.legendStyle(),
      tooltip: this.tooltip({ trigger: "axis" }),
      xAxis: { type: "category", boundaryGap: false, data: opts.labels, ...this.axisStyle() },
      yAxis: { type: "value", ...this.axisStyle(), splitNumber: 4,
               axisLabel: { color: C.text2, fontSize: 10.5, formatter: opts.yFmt } },
      series: series.map((s, i) => Object.assign({
        type: "line", smooth: 0.35, symbol: "none",
        lineStyle: { width: 2 }, areaStyle: { opacity: 0 },
      }, s, { color: s.color || C.series[i % C.series.length] })),
    });
  },
  /* 面积图（渐变填充） */
  area(el, series, opts = {}) {
    return this.make(el, {
      grid: { left: 8, right: 12, top: opts.legend === false ? 12 : 30, bottom: 4, containLabel: true },
      legend: opts.legend === false ? undefined : this.legendStyle(),
      tooltip: this.tooltip({ trigger: "axis" }),
      xAxis: { type: "category", boundaryGap: false, data: opts.labels, ...this.axisStyle() },
      yAxis: { type: "value", ...this.axisStyle(), splitNumber: 4,
               axisLabel: { color: C.text2, fontSize: 10.5, formatter: opts.yFmt } },
      series: series.map((s, i) => {
        const color = s.color || C.series[i % C.series.length];
        return Object.assign({
          type: "line", smooth: 0.35, symbol: "none",
          lineStyle: { width: 2, color },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: color + "3d" }, { offset: 1, color: color + "05" },
            ]),
          },
        }, s);
      }),
    });
  },
  /* 柱状 */
  bar(el, series, opts = {}) {
    return this.make(el, {
      grid: { left: 8, right: 12, top: opts.legend === false ? 12 : 30, bottom: 4, containLabel: true },
      legend: opts.legend === false ? undefined : this.legendStyle(),
      tooltip: this.tooltip({ trigger: "axis", axisPointer: { type: "shadow" } }),
      xAxis: { type: "category", data: opts.labels, ...this.axisStyle() },
      yAxis: { type: "value", ...this.axisStyle(), splitNumber: 4,
               axisLabel: { color: C.text2, fontSize: 10.5, formatter: opts.yFmt } },
      series: series.map((s, i) => Object.assign({
        type: "bar", barWidth: 12, itemStyle: { borderRadius: [3, 3, 0, 0] },
      }, s, { color: s.color || C.series[i % C.series.length] })),
    });
  },
  /* 横向条形（TOP 排行） */
  hbar(el, data, opts = {}) {
    const color = opts.color || C.series[0];
    return this.make(el, {
      grid: { left: 8, right: 30, top: 8, bottom: 4, containLabel: true },
      tooltip: this.tooltip({ trigger: "axis", axisPointer: { type: "shadow" } }),
      xAxis: { type: "value", ...this.axisStyle(), splitNumber: 3 },
      yAxis: { type: "category", inverse: true,
               data: data.map((d) => d.name),
               axisLabel: { color: C.text, fontSize: 11 } },
      series: [{
        type: "bar", barWidth: 9,
        data: data.map((d, i) => ({
          value: d.value,
          itemStyle: {
            borderRadius: [0, 3, 3, 0],
            color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
              { offset: 0, color: color + "55" }, { offset: 1, color },
            ]),
          },
        })),
        label: { show: true, position: "right", color: C.text, fontSize: 10.5 },
      }],
    });
  },
  /* 环形图 */
  donut(el, data, opts = {}) {
    return this.make(el, {
      tooltip: this.tooltip({ trigger: "item" }),
      legend: opts.legend === false ? undefined : Object.assign(
        this.legendStyle(), { bottom: 0, orient: "horizontal", top: undefined }),
      series: [{
        type: "pie", radius: ["58%", "78%"], center: ["50%", opts.legend === false ? "50%" : "44%"],
        padAngle: 2, itemStyle: { borderRadius: 6, borderColor: "#12161f", borderWidth: 2 },
        label: { show: opts.legend === false, color: C.text, fontSize: 10.5 },
        data: data.map((d, i) => ({ name: d.name, value: d.value,
          itemStyle: { color: d.color || C.series[i % C.series.length] } })),
      }],
    });
  },
  /* 仪表盘 */
  gauge(el, value, opts = {}) {
    return this.make(el, {
      series: [{
        type: "gauge", startAngle: 210, endAngle: -30, min: 90, max: 100,
        radius: "95%", center: ["50%", "60%"],
        progress: { show: true, width: 9, itemStyle: { color: opts.color || C.series[2] } },
        axisLine: { lineStyle: { width: 9, color: [[1, "rgba(148,163,184,.14)"]] } },
        pointer: { show: false },
        axisTick: { show: false }, splitLine: { show: false },
        axisLabel: { show: false },
        title: { show: true, offsetCenter: [0, "38%"], color: C.text2, fontSize: 11 },
        detail: {
          offsetCenter: [0, "8%"], color: "#eef2f8", fontSize: 21, fontWeight: 700,
          formatter: (v) => v.toFixed(2),
        },
        data: [{ value, name: opts.name || "" }],
      }],
    });
  },
  /* 雷达（技能） */
  radar(el, indicators, series) {
    return this.make(el, {
      tooltip: this.tooltip(),
      radar: {
        indicator: indicators,
        radius: "65%",
        axisName: { color: C.text, fontSize: 11 },
        splitArea: { areaStyle: { color: ["transparent"] } },
        splitLine: { lineStyle: { color: C.grid } },
        axisLine: { lineStyle: { color: C.grid } },
      },
      series: [{
        type: "radar",
        data: [{ value: series, name: "能力评估",
          areaStyle: { color: "rgba(56,189,248,.18)" },
          lineStyle: { color: "#38bdf8", width: 2 },
          itemStyle: { color: "#38bdf8" } }],
      }],
    });
  },
  /* 关系图（血缘/拓扑） */
  graph(el, nodes, links, opts = {}) {
    const layerColor = { ODS: "#3987e5", DWD: "#199e70", DWS: "#c98500", ADS: "#d55181",
                         外部: "#5d6a82", 应用: "#8b5cf6" };
    return this.make(el, {
      tooltip: this.tooltip({ trigger: "item", formatter: (p) => p.dataType === "edge" ? "" :
        "<b>" + p.data.name + "</b><br/>" + (p.data.table || "") }),
      series: [{
        type: "graph", layout: "force",
        force: { repulsion: 240, edgeLength: [70, 130], gravity: 0.08 },
        roam: true, draggable: true,
        label: { show: true, color: "#cfe2f7", fontSize: 10.5, position: "bottom", distance: 4,
                 formatter: (p) => p.data.short || p.data.name },
        edgeSymbol: ["none", "arrow"], edgeSymbolSize: 6,
        lineStyle: { color: "rgba(148,163,184,.35)", width: 1, curveness: 0.06 },
        data: nodes.map((n) => ({
          name: n.id, short: n.name, table: n.table || "",
          symbolSize: opts.symbolSize || 22,
          itemStyle: { color: layerColor[n.layer] || C.series[0],
                       shadowBlur: 10, shadowColor: "rgba(2,6,16,.5)" },
        })),
        links: links.map((l) => ({ source: l.source, target: l.target })),
      }],
    });
  },
  /* 表格热力（自定义 div 渲染，不依赖 ECharts） */
  heatmapGrid(el, data, opts = {}) {
    if (!el) return;
    const max = Math.max(...data.map((d) => d.v), 1);
    el.classList.add("hm-grid");
    el.innerHTML = data.map((d) => {
      const ratio = d.v / max;
      const color = ratio > 0.85 ? "#d03b3b" : ratio > 0.6 ? "#ec835a" : ratio > 0.35 ? "#c98500" : "#199e70";
      return `<div class="hm-cell" style="background:${color}${Math.round(18 + ratio * 62).toString(16)}"
        title="${d.label}: ${d.v}"><span>${d.label}</span><b>${d.v}</b></div>`;
    }).join("");
  },
};

/* 热力网格样式 */
const _hmCss = document.createElement("style");
_hmCss.textContent = `
.hm-grid { display: grid; grid-template-columns: repeat(12, 1fr); gap: 3px; }
.hm-cell { aspect-ratio: 1.15; border-radius: 4px; display: flex; flex-direction: column;
  align-items: center; justify-content: center; font-size: 9px; color: rgba(238,242,248,.85);
  min-width: 0; overflow: hidden; }
.hm-cell b { font-size: 10px; font-weight: 700; }
.hm-cell span { font-size: 8.5px; opacity: .8; white-space: nowrap; }
`;
document.head.appendChild(_hmCss);

/* 格式化工具 */
const FMT = {
  money(v) {
    if (v >= 1e8) return (v / 1e8).toFixed(2) + " 亿";
    if (v >= 1e4) return (v / 1e4).toFixed(1) + " 万";
    return String(Math.round(v));
  },
  moneyFull(v) {
    return v.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  },
  int(v) { return (v ?? 0).toLocaleString("zh-CN"); },
  rows(v) {
    if (v >= 1e8) return (v / 1e8).toFixed(2) + " 亿";
    if (v >= 1e4) return (v / 1e4).toFixed(1) + " 万";
    return String(v);
  },
  size(v) {
    if (v >= 1024) return (v / 1024).toFixed(1) + " TB";
    return v + " GB";
  },
  time(ts) {
    if (!ts) return "—";
    const d = new Date(ts);
    return d.toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  },
  timeFull(ts) {
    const d = new Date(ts);
    return d.toLocaleString("zh-CN", { hour12: false });
  },
  clock(ts) {
    const d = new Date(ts);
    return d.toTimeString().slice(0, 8);
  },
  rel(ts) {
    const diff = Date.now() - ts;
    if (diff < 60e3) return Math.floor(diff / 1e3) + " 秒前";
    if (diff < 3600e3) return Math.floor(diff / 60e3) + " 分钟前";
    if (diff < 86400e3) return Math.floor(diff / 3600e3) + " 小时前";
    return Math.floor(diff / 86400e3) + " 天前";
  },
  duration(ms) {
    if (ms < 1000) return ms + " ms";
    return (ms / 1000).toFixed(1) + " s";
  },
};
