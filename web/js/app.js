/* 应用框架：导航、路由、布局、通用组件、全局实时通道。 */
const ICONS = {
  overview: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
  warehouse: '<path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 13h.01M9 17h.01M15 9h.01M15 13h.01M15 17h.01"/>',
  dev: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  realtime: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
  screen: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  services: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  metrics: '<path d="M3 3v18h18M18 17V9M13 17V5M8 17v-3"/>',
  ai: '<path d="M12 3a5 5 0 0 1 5 5c2.8.5 5 2.9 5 5.8 0 3.2-2.4 5.7-5.5 5.7H8.5A5.5 5.5 0 0 1 3 14c0-2.9 2.2-5.3 5-5.8a5 5 0 0 1 4-5.2zM8 15h.01M12 15h.01M16 15h.01"/>',
  stability: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  team: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  arch: '<path d="M12 2l10 5v10l-10 5L2 17V7zM12 22V12M2 7l10 5 10-5"/>',
  docs: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
};

const NAV = [
  { group: "数据总览", items: [
    { id: "overview", label: "平台总览", icon: "overview" },
  ]},
  { group: "数据建设", items: [
    { id: "warehouse", label: "数仓建模", icon: "warehouse" },
    { id: "dev", label: "数据开发", icon: "dev" },
    { id: "realtime", label: "实时计算", icon: "realtime" },
    { id: "screen", label: "实时大屏", icon: "screen", tag: "LIVE" },
    { id: "services", label: "数据服务", icon: "services" },
    { id: "metrics", label: "指标平台", icon: "metrics" },
  ]},
  { group: "智能应用", items: [
    { id: "ai", label: "AI 工作台", icon: "ai", tag: "AI" },
  ]},
  { group: "工程效能", items: [
    { id: "stability", label: "稳定性中心", icon: "stability" },
    { id: "team", label: "团队管理", icon: "team" },
  ]},
  { group: "中台架构", items: [
    { id: "arch", label: "架构与领域模型", icon: "arch" },
    { id: "docs", label: "开源文档", icon: "docs" },
  ]},
];

const ROUTES = {};
const App = {
  route: null,
  listeners: {},   // 页面间全局事件
  snapshot: null,
  _cleanup: null,

  /* 注册页面 */
  register(id, render) { ROUTES[id] = render; },

  /* 全局事件：on 返回注销函数 */
  on(ev, fn) {
    (this.listeners[ev] = this.listeners[ev] || []).push(fn);
    return () => {
      this.listeners[ev] = (this.listeners[ev] || []).filter((f) => f !== fn);
    };
  },
  emit(ev, data) { (this.listeners[ev] || []).forEach((f) => f(data)); },

  /* 渲染布局 */
  renderShell() {
    const nav = document.getElementById("nav");
    nav.innerHTML = NAV.map((g) => `
      <div class="nav-group">
        <div class="nav-group-title">${g.group}</div>
        ${g.items.map((it) => `
          <div class="nav-item" data-route="${it.id}">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[it.icon]}</svg>
            <span>${it.label}</span>
            ${it.tag ? `<span class="nav-tag">${it.tag}</span>` : ""}
          </div>`).join("")}
      </div>`).join("");
    nav.querySelectorAll(".nav-item").forEach((el) => {
      el.addEventListener("click", () => { location.hash = "#/" + el.dataset.route; });
    });
    document.getElementById("btnFullscreen").addEventListener("click", () => { location.hash = "#/screen"; });
    document.getElementById("btnNotify").addEventListener("click", () => this.toggleAlertPop());
    document.getElementById("alertPop").addEventListener("click", (e) => {
      if (e.target.closest(".pop-item")) { this.toggleAlertPop(false); location.hash = "#/stability"; }
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#alertPop") && !e.target.closest("#btnNotify")) {
        document.getElementById("alertPop").style.display = "none";
      }
    });
  },

  /* 路由 */
  navigate() {
    const hash = location.hash.replace(/^#\//, "") || "overview";
    const [routeId] = hash.split("/");
    this.route = routeId;
    // 清理旧页面：注销事件、销毁图表
    if (this._cleanup) { try { this._cleanup(); } catch (e) {} this._cleanup = null; }
    Charts._charts.forEach((c) => { try { c.dispose(); } catch (e) {} });
    Charts._charts.clear();
    document.querySelectorAll(".nav-item").forEach((el) => {
      el.classList.toggle("active", el.dataset.route === routeId);
    });
    const it = NAV.flatMap((g) => g.items).find((x) => x.id === routeId);
    document.getElementById("crumb").innerHTML = it
      ? `${it.label} <span class="crumb-sub">/ ${it.label} · DataNexus</span>` : "";
    document.getElementById("page").innerHTML = "";
    document.getElementById("overlay").style.display = "none";
    document.getElementById("drawer").style.display = "none";
    document.getElementById("modal").style.display = "none";
    document.getElementById("main").style.display = routeId === "screen" ? "none" : "";
    document.getElementById("sidebar").style.display = routeId === "screen" ? "none" : "";
    const render = ROUTES[routeId];
    if (render) this._cleanup = render(document.getElementById("page"));
    else this.page404();
  },
  page404() {
    document.getElementById("page").innerHTML = `<div class="empty"><h3 style="margin-bottom:6px">页面不存在</h3><a href="#/overview">返回总览</a></div>`;
  },

  /* ---------- 通用组件 ---------- */
  drawer(html, opts = {}) {
    const overlay = document.getElementById("overlay");
    const drawer = document.getElementById("drawer");
    drawer.innerHTML = `
      <div class="drawer-head">
        <div class="drawer-title">${opts.title || ""}</div>
        <button class="drawer-close">✕</button>
      </div>
      <div class="drawer-body">${html}</div>`;
    drawer.style.display = "flex";
    overlay.style.display = "block";
    drawer.querySelector(".drawer-close").addEventListener("click", () => this.closeDrawer());
    overlay.onclick = () => this.closeDrawer();
    return drawer;
  },
  closeDrawer() {
    document.getElementById("drawer").style.display = "none";
    document.getElementById("overlay").style.display = "none";
    document.getElementById("drawer").innerHTML = "";
  },
  modal(html, opts = {}) {
    const overlay = document.getElementById("overlay");
    const modal = document.getElementById("modal");
    modal.innerHTML = `<div class="modal">
        <div class="modal-title">${opts.title || ""}</div>${html}
        <div class="modal-foot">
          <button class="btn" data-act="cancel">取消</button>
          <button class="btn primary" data-act="ok">${opts.okText || "确定"}</button>
        </div>
      </div>`;
    modal.style.display = "flex";
    overlay.style.display = "block";
    overlay.onclick = () => this.closeModal();
    const box = modal.querySelector(".modal");
    box.addEventListener("click", (e) => e.stopPropagation());
    return new Promise((resolve) => {
      modal.querySelector("[data-act=cancel]").onclick = () => { this.closeModal(); resolve(null); };
      modal.querySelector("[data-act=ok]").onclick = () => {
        const result = opts.onOk ? opts.onOk(box) : true;
        if (result !== false) { this.closeModal(); resolve(result || true); }
      };
    });
  },
  closeModal() {
    document.getElementById("modal").style.display = "none";
    document.getElementById("overlay").style.display = "none";
    document.getElementById("modal").innerHTML = "";
  },
  toast(msg, type = "ok") {
    const wrap = document.getElementById("toasts");
    const el = document.createElement("div");
    el.className = "toast " + type;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = "opacity .3s"; }, 2600);
    setTimeout(() => el.remove(), 2950);
  },
  async confirm(msg, okText = "确定") {
    return this.modal(`<div style="color:var(--text-2);font-size:13px;line-height:1.7">${msg}</div>`,
      { title: "确认操作", okText });
  },

  /* 告警弹层 */
  async toggleAlertPop(force) {
    const pop = document.getElementById("alertPop");
    const show = force !== undefined ? force : pop.style.display === "none";
    if (!show) { pop.style.display = "none"; return; }
    pop.style.display = "block";
    pop.innerHTML = '<div class="empty" style="padding:24px 0">加载中…</div>';
    try {
      const st = await API.get("/api/stability/overview");
      const open = st.alerts.filter((a) => a.status !== "已关闭");
      document.getElementById("alertDot").style.display = open.length ? "block" : "none";
      pop.innerHTML = open.length ? open.map((a) => `
        <div class="pop-item" data-id="${a.id}">
          <div class="p-title"><span class="tag ${a.level === "P1" ? "tag-crit" : a.level === "P2" ? "tag-warn" : "tag-info"}">${a.level}</span> ${a.title}</div>
          <div class="p-desc">${a.content}</div>
          <div class="p-desc" style="margin-top:2px;color:var(--text-3)">${FMT.rel(a.time)} · ${a.status}</div>
        </div>`).join("")
        : '<div class="empty" style="padding:24px 0">✔ 当前无未关闭告警</div>';
    } catch (e) {
      pop.innerHTML = '<div class="empty" style="padding:24px 0">加载失败</div>';
    }
  },

  /* 全局实时通道：SSE 快照广播 */
  startRealtime() {
    API.eventStream("/api/stream/realtime", {
      hello: (d) => {
        document.getElementById("sseStatus").textContent = "实时通道：已连接 · 2s 推送";
      },
      snapshot: (d) => {
        this.snapshot = d;
        this.emit("snapshot", d);
      },
    });
    setInterval(() => {
      const el = document.getElementById("sseStatus");
      if (el) el.textContent = "实时通道：已连接 · 2s 推送";
    }, 30000);
  },
};

/* 常用 HTML 片段工具 */
const H = {
  tag(html, cls) { return `<span class="tag ${cls || "tag-type"}">${html}</span>`; },
  statusTag(s) {
    const map = {
      success: ["tag-ok", "成功"], running: ["tag-info", "运行中"], failed: ["tag-crit", "失败"],
      paused: ["tag-gray", "已暂停"], idle: ["tag-gray", "待调度"],
      online: ["tag-ok", "在线"], offline: ["tag-gray", "离线"], grayscale: ["tag-warn", "灰度中"],
      已发布: ["tag-ok", "已发布"], 开发中: ["tag-violet", "开发中"], 已下线: ["tag-gray", "已下线"],
      待处理: ["tag-crit", "待处理"], 处理中: ["tag-warn", "处理中"], 已关闭: ["tag-gray", "已关闭"],
      RUNNING: ["tag-ok", "RUNNING"], RESTARTING: ["tag-crit", "RESTARTING"], FAILED: ["tag-crit", "FAILED"],
      已全量: ["tag-ok", "已全量"], 灰度中: ["tag-warn", "灰度中"], 已回滚: ["tag-gray", "已回滚"], 准备中: ["tag-info", "准备中"],
      已通过: ["tag-ok", "已通过"], 需修改: ["tag-warn", "需修改"], 评审中: ["tag-info", "评审中"], 待评审: ["tag-gray", "待评审"],
      未开始: ["tag-gray", "未开始"], 演练中: ["tag-crit", "演练中"], 已完成: ["tag-ok", "已完成"],
      原子指标: ["tag-layer-ODS", "原子"], 派生指标: ["tag-layer-DWS", "派生"], 复合指标: ["tag-layer-ADS", "复合"],
      已结束: ["tag-gray", "已结束"], 即将开始: ["tag-info", "即将开始"], 已预约: ["tag-violet", "已预约"],
      ok: ["tag-ok", "OK"], error: ["tag-crit", "ERROR"],
    };
    const t = map[s] || ["tag-gray", s];
    return H.tag(t[1], t[0]);
  },
  statusDot(s) {
    const map = { success: "run", running: "run", failed: "fail", idle: "idle", paused: "off", RUNNING: "run", RESTARTING: "warn", FAILED: "fail", ok: "run", error: "fail" };
    return `<span class="status-dot ${map[s] || "idle"}"></span>`;
  },
  empty(text) { return `<div class="empty"><svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 13h8"/></svg>${text || "暂无数据"}</div>`; },
};

/* 启动 */
window.addEventListener("DOMContentLoaded", () => {
  Charts.init();
  App.renderShell();
  window.addEventListener("hashchange", () => App.navigate());
  App.navigate();
  App.startRealtime();
  setInterval(() => App.toggleAlertPop(true), 45000); // 后台刷新告警
});
