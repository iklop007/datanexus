/* 数据开发：管道列表 + DAG + 运行日志 */
App.register("dev", (el) => {
  el.innerHTML = `
    <div class="grid g13">
      <div class="card">
        <div class="card-title">数据管道
          <button class="btn sm primary" id="dev-new">+ 新建任务</button></div>
        <div id="dev-list"></div>
      </div>
      <div class="card">
        <div class="card-title" id="dev-detail-title">选择左侧管道查看详情</div>
        <div id="dev-detail">
          <div class="empty">← 点击左侧管道查看 DAG、运行日志与实例历史</div>
        </div>
      </div>
    </div>`;

  let current = null, timer = null;

  const typeIcon = { CDC: "🔄", 实时: "⚡", 离线: "📦" };

  const renderList = (list) => {
    document.getElementById("dev-list").innerHTML = list.map((p) => `
      <div class="dev-item ${current === p.id ? "active" : ""}" data-id="${p.id}">
        <div class="di-head">
          <span class="di-icon">${typeIcon[p.type] || "📦"}</span>
          <div style="min-width:0;flex:1">
            <div class="di-name">${p.name}</div>
            <div class="di-meta">${p.type} · ${p.engine} · ${p.schedule}</div>
          </div>
          ${H.statusDot(p.status)}
        </div>
        ${p.status === "running" ? `<div class="progress thin" style="margin:8px 0 4px"><i style="width:${p.progress}%"></i></div>` : ""}
        <div class="di-foot">
          <span>${H.statusTag(p.status)}</span>
          <span style="margin-left:auto;color:var(--text-3);font-size:10.5px">${p.last_run ? "上次运行 " + FMT.rel(p.last_run) : "等待首次调度"}</span>
        </div>
      </div>`).join("") || H.empty("暂无管道");
    document.querySelectorAll(".dev-item").forEach((n) => {
      n.addEventListener("click", () => { current = n.dataset.id; openDetail(); renderList(list); });
    });
  };

  const openDetail = async () => {
    if (!current) return;
    document.getElementById("dev-detail").innerHTML = '<div class="empty">加载中…</div>';
    try {
      const p = await API.get("/api/pipelines/" + current);
      renderDetail(p);
      startTimer();
    } catch (e) { App.toast(e.message, "err"); }
  };

  const renderDetail = (p) => {
    document.getElementById("dev-detail-title").innerHTML =
      `${p.name} <span class="sub">${p.type} · ${p.engine}</span>`;
    const stages = p.dag_stages || [];
    const dagHtml = stages.length ? `
      <div style="display:flex;align-items:stretch;margin-bottom:16px">
        ${stages.map((s, i) => `
          ${i > 0 ? `<div class="layer-arrow" style="width:18px"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h14M13 5l7 7-7 7"/></svg></div>` : ""}
          <div class="agent-step ${s.status === "done" ? "done" : ""} ${s.status === "active" ? "active" : ""}"
               style="border-color:${s.status === "done" ? "rgba(12,163,12,.4)" : s.status === "active" ? "rgba(56,189,248,.5)" : ""}">
            <div class="as-icon">${s.status === "done" ? "✅" : s.status === "active" ? "⏳" : "⬜"}</div>
            <div class="as-name">${s.name}</div>
            <div class="as-desc">${s.layer.toUpperCase()}</div>
          </div>`).join("")}
      </div>` : "";
    document.getElementById("dev-detail").innerHTML = `
      <div style="display:flex;gap:10px;margin-bottom:14px;flex-wrap:wrap">
        ${H.tag(p.type)} ${H.tag(p.schedule, "tag-info")} ${H.statusTag(p.status)}
        ${p.paused ? H.tag("已暂停", "tag-gray") : ""}
        <span class="spacer" style="flex:1"></span>
        <button class="btn sm ${p.paused ? "primary" : ""}" id="dev-toggle">${p.paused ? "▶ 恢复调度" : "⏸ 暂停调度"}</button>
        <button class="btn sm primary" id="dev-run" ${p.status === "running" ? "disabled" : ""}>▶ 手动运行</button>
      </div>
      <div class="card-title" style="font-size:12.5px">任务 DAG
        <span class="sub">${p.status === "running" ? "运行中 · 已用时 " + (p.elapsed_s || 0).toFixed(0) + "s" : "上次耗时 " + (p.last_duration || p.base_duration) + "s"}</span></div>
      ${dagHtml}
      <div class="grid g2" style="margin-bottom:16px">
        <div>
          <div class="card-title" style="font-size:12.5px">任务信息</div>
          <div style="font-size:12px;color:var(--text-2);line-height:2">
            <div>说明：${p.desc}</div>
            <div>负责人：${p.owner} ｜ 节点：<span class="mono" style="color:#8fd3ff">${p.node || "—"}</span></div>
            <div>SLA：${p.sla} ｜ 今日运行 <b style="color:var(--ok)">${p.today_runs || 0}</b> 次 / 失败 <b style="color:var(--crit)">${p.today_fail || 0}</b> 次</div>
          </div>
        </div>
        <div>
          <div class="card-title" style="font-size:12.5px">近 8 次运行实例
            <span class="sub">${p.status === "running" ? "● 当前第 " + (p.run_seq || 1) + " 次" : ""}</span></div>
          <div id="dev-history" style="font-size:11.5px;color:var(--text-2);line-height:1.9">
            ${(p.run_history || []).map((r) => `<div>#${r.seq} <span class="mono">${r.time}</span> ${H.statusTag(r.status)} <span class="muted">${r.duration}s</span></div>`).join("") || '<div class="muted">暂无历史实例</div>'}
          </div>
        </div>
      </div>
      <div class="card-title" style="font-size:12.5px">运行日志
        <span class="sub">${p.running ? "实时刷新中" : "最近一次运行"}</span></div>
      <div class="term" id="dev-term">${(p.logs || []).map((l) => renderLogLine(l)).join("")}</div>
    `;
    document.getElementById("dev-run").addEventListener("click", async () => {
      try {
        await API.post("/api/pipelines/" + p.id + "/run");
        App.toast("已触发手动运行");
        setTimeout(openDetail, 400);
      } catch (e) { App.toast(e.message, "err"); }
    });
    document.getElementById("dev-toggle").addEventListener("click", async () => {
      try {
        await API.post("/api/pipelines/" + p.id + "/toggle");
        App.toast("调度状态已更新");
        openDetail();
      } catch (e) { App.toast(e.message, "err"); }
    });
  };

  const renderLogLine = (l) => {
    let cls = "l-info";
    if (l.includes("ERROR")) cls = "l-error";
    else if (l.includes("WARN")) cls = "l-warn";
    return `<div class="log-line ${cls}">${l.replace(/</g, "&lt;")}</div>`;
  };

  const startTimer = () => {
    if (timer) clearInterval(timer);
    timer = setInterval(async () => {
      if (!current || !document.getElementById("dev-term")) return;
      try {
        const p = await API.get("/api/pipelines/" + current);
        if (!document.getElementById("dev-term")) return;
        if (p.status === "running" || (p.logs || []).length > 0) {
          const term = document.getElementById("dev-term");
          const html = (p.logs || []).map(renderLogLine).join("");
          if (term.innerHTML !== html) {
            term.innerHTML = html + '<div class="cursor">▊</div>';
            term.scrollTop = term.scrollHeight;
          }
        }
        if (p.status !== "running") {
          const badge = document.querySelector("#dev-detail-title .sub");
          if (badge) badge.textContent = p.type + " · " + p.engine + " · 最近运行 " + (p.last_run ? FMT.rel(p.last_run) : "—");
        }
      } catch (e) {}
    }, 1500);
  };

  document.getElementById("dev-new").addEventListener("click", async () => {
    const ok = await App.modal(`
      <div class="field"><label>任务名称 <span class="req">*</span></label>
        <input class="input" id="f-name" placeholder="例如：ODS → DWD 用户行为 ETL"></div>
      <div class="grid g2">
        <div class="field"><label>任务类型</label>
          <select class="select" id="f-type"><option>离线</option><option>实时</option><option>CDC</option></select></div>
        <div class="field"><label>调度周期</label>
          <select class="select" id="f-sched"><option>每天</option><option>每小时</option><option>每 5 分钟</option><option>实时</option></select></div>
      </div>
      <div class="field"><label>目标表</label>
        <input class="input" id="f-target" placeholder="例如：dwd_fact_user_behavior"></div>
      <div class="field"><label>任务说明</label>
        <textarea class="textarea" id="f-desc" placeholder="描述数据加工逻辑与 SLA 要求…"></textarea></div>
    `, {
      title: "新建数据任务",
      okText: "创建任务",
      onOk(box) {
        const name = box.querySelector("#f-name").value.trim();
        if (!name) { App.toast("任务名称必填", "err"); return false; }
        return API.post("/api/pipelines", {
          name, type: box.querySelector("#f-type").value,
          schedule: box.querySelector("#f-sched").value,
          target_table: box.querySelector("#f-target").value.trim() || null,
          desc: box.querySelector("#f-desc").value.trim() || "新建任务，待补充描述。",
        });
      },
    });
    if (ok) { App.toast("任务已创建 ✔"); refreshList(); }
  });

  const refreshList = async () => {
    try {
      const d = await API.get("/api/pipelines");
      renderList(d.list);
    } catch (e) { App.toast(e.message, "err"); }
  };
  refreshList();

  const off = App.on("snapshot", (s) => {
    if (!s || !s.pipelines) return;
    const list = s.pipelines.map((p) => ({
      id: p.id, name: p.name, type: p.type,
      engine: p.type === "CDC" ? "Flink CDC" : p.type === "实时" ? "Flink SQL" : "Spark SQL",
      schedule: p.type === "离线" ? "按调度" : "实时",
      status: p.status, progress: p.progress,
      last_run: null,
    }));
    if (!current) renderList(list);
  });

  return () => { clearInterval(timer); off(); };
});
