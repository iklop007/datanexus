/* 稳定性中心：SLO / 告警 / 发布 / 混沌演练 / 链路追踪 */
App.register("stability", (el) => {
  el.innerHTML = `
    <div class="tabs" id="st-tabs">
      <div class="tab active" data-tab="slo">🎯 SLO 与告警</div>
      <div class="tab" data-tab="deploy">🚀 发布变更</div>
      <div class="tab" data-tab="chaos">🧪 混沌演练</div>
      <div class="tab" data-tab="trace">🔗 链路追踪</div>
    </div>
    <div id="st-body"></div>`;

  let data = null;
  const body = () => document.getElementById("st-body");

  const load = async () => {
    data = await API.get("/api/stability/overview");
    renderSlo();
  };

  /* ---------------- SLO 与告警 ---------------- */
  const renderSlo = () => {
    body().innerHTML = `
      <div class="grid g4">
        ${data.slo.map((s) => {
          const ok = s.current >= s.target;
          return `<div class="card slo-card">
            <div style="height:120px" id="slo-${s.service.replace(/[^\w]/g, "")}"></div>
            <div class="slo-name">${s.service}</div>
            <div style="font-size:10.5px;color:${ok ? "var(--ok)" : "var(--crit)"};margin-top:3px">
              ${ok ? "✔ 达成 SLO" : "✘ 未达成"} · 错误预算剩余 ${s.budget}%</div>
          </div>`;
        }).join("")}
      </div>
      <div class="card" style="margin-top:14px">
        <div class="card-title">告警中心
          <span class="sub" style="color:${data.open_count ? "var(--crit)" : "var(--ok)"}">
            未关闭 ${data.open_count} 条（P1 ${data.p1_count} 条）</span>
          ${data.chaos_active.down_nodes.length || data.chaos_active.latency_ms ? H.tag("⚡ 混沌演练注入中", "tag-crit") : ""}
        </div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>级别</th><th>告警</th><th>内容</th><th>时间</th><th>状态</th><th>处理人</th><th></th></tr></thead>
          <tbody id="st-alerts"></tbody>
        </table></div>
      </div>`;
    data.slo.forEach((s) => {
      const ok = s.current >= s.target;
      Charts.gauge(document.getElementById("slo-" + s.service.replace(/[^\w]/g, "")), s.current,
        { name: "目标 " + s.target, color: ok ? "#199e70" : "#ec835a" });
    });
    renderAlerts();
  };

  const renderAlerts = () => {
    document.getElementById("st-alerts").innerHTML = data.alerts.map((a) => `
      <tr>
        <td>${H.tag(a.level, a.level === "P1" ? "tag-crit" : a.level === "P2" ? "tag-warn" : "tag-info")}</td>
        <td><strong>${a.title}</strong></td>
        <td style="white-space:normal;min-width:280px;font-size:11.5px">${a.content}</td>
        <td class="muted">${FMT.rel(a.time)}</td>
        <td>${H.statusTag(a.status)}</td>
        <td>${a.owner || '<span class="muted">—</span>'}</td>
        <td>${a.status === "待处理"
          ? `<button class="btn sm primary" data-ack="${a.id}">认领</button>`
          : a.status === "处理中"
            ? `<button class="btn sm" data-close="${a.id}">关闭</button>` : ""}</td>
      </tr>`).join("");
    document.querySelectorAll("[data-ack]").forEach((b) => {
      b.addEventListener("click", async () => {
        await API.post("/api/stability/alerts/" + b.dataset.ack + "/ack", { owner: "周子墨" });
        App.toast("已认领，状态更新为处理中");
        load();
      });
    });
    document.querySelectorAll("[data-close]").forEach((b) => {
      b.addEventListener("click", async () => {
        await API.post("/api/stability/alerts/" + b.dataset.close + "/close");
        App.toast("告警已关闭 ✔");
        load();
      });
    });
  };

  /* ---------------- 发布变更 ---------------- */
  const renderDeploy = () => {
    body().innerHTML = `
      <div class="card">
        <div class="card-title">发布单 <span class="sub">灰度发布 · 可随时回滚</span></div>
        <div id="st-deploys">
          ${data.deploys.map((d) => `
            <div class="deploy-row">
              <div style="flex:1">
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                  <strong>${d.service}</strong>
                  ${H.tag(d.version, "tag-violet")} ${H.tag(d.type, "tag-info")} ${H.statusTag(d.status)}
                  ${d.status === "灰度中" ? `<span style="font-size:12px;color:var(--brand)">灰度 ${d.gray_percent}%</span>` : ""}
                </div>
                <div style="font-size:11.5px;color:var(--text-2);margin-top:4px">${d.desc}</div>
                <div style="font-size:10.5px;color:var(--text-3);margin-top:3px">${d.operator} · ${FMT.time(d.time)}</div>
                <div style="display:flex;gap:14px;margin-top:7px;flex-wrap:wrap">
                  ${d.history.map((h) => `
                    <span style="font-size:10.5px;color:${h.done ? "var(--ok)" : "var(--text-3)"}">
                      ${h.done ? "●" : "○"} ${h.step}${h.time ? " <span style='color:var(--text-3)'>" + h.time + "</span>" : ""}</span>`).join("")}
                </div>
              </div>
              ${d.status === "灰度中" ? `
                <div style="flex:none;display:flex;flex-direction:column;gap:6px">
                  <button class="btn sm primary" data-adv="${d.id}">推进灰度 →</button>
                  <button class="btn sm danger" data-rollback="${d.id}">回滚</button>
                </div>` : d.status === "准备中" ? `
                <button class="btn sm primary" data-adv="${d.id}">开始发布</button>` : ""}
            </div>`).join("")}
        </div>
      </div>`;
    document.querySelectorAll("[data-adv]").forEach((b) => {
      b.addEventListener("click", async () => {
        const r = await API.post("/api/stability/deploys/" + b.dataset.adv + "/advance", { action: "next" });
        App.toast("发布推进 → " + r.status + (r.gray_percent ? "（" + r.gray_percent + "%）" : ""));
        load();
      });
    });
    document.querySelectorAll("[data-rollback]").forEach((b) => {
      b.addEventListener("click", async () => {
        if (!await App.confirm("确认回滚该发布单？流量将立即切回旧版本。")) return;
        await API.post("/api/stability/deploys/" + b.dataset.rollback + "/advance", { action: "rollback" });
        App.toast("已回滚 ✔");
        load();
      });
    });
  };

  /* ---------------- 混沌演练 ---------------- */
  const renderChaos = () => {
    const active = data.chaos_active;
    body().innerHTML = `
      ${active.down_nodes.length || active.latency_ms || active.surge ? `
        <div class="card" style="margin-bottom:14px;border-color:rgba(208,59,59,.45);background:linear-gradient(90deg,rgba(208,59,59,.08),transparent)">
          <div class="card-title" style="color:var(--crit)">⚡ 故障注入中 — 观察下方链路与实时计算页面的变化</div>
          <div style="font-size:12px;color:var(--text-2);line-height:2">
            ${active.latency_ms ? `<div>· 数据服务延迟注入：+${active.latency_ms}ms（可到「数据服务 → 调试」体验）</div>` : ""}
            ${active.down_nodes.length ? `<div>· 节点宕机：${active.down_nodes.join("、")}（对应任务状态已变化）</div>` : ""}
            ${active.surge ? "<div>· 流量突增：订单流量 ×3 持续 60s</div>" : ""}
          </div>
          <div style="margin-top:10px"><button class="btn sm primary" id="ch-recover">🛠 一键恢复</button></div>
        </div>` : ""}
      <div class="grid g3">
        ${data.chaos.map((c) => {
          const running = c.status === "演练中";
          return `<div class="card">
            <div class="card-title">${c.name} ${H.statusTag(c.status)}</div>
            <div style="font-size:11.5px;color:var(--text-2);line-height:1.7;min-height:58px">${c.desc}</div>
            <div style="font-size:10.5px;color:var(--text-3);margin:6px 0 10px">计划时间：${c.plan_time} · 目标：${c.target_node || "数据服务网关"}</div>
            ${c.report ? `<div style="font-size:11.5px;color:var(--ok);background:rgba(12,163,12,.07);border-left:3px solid var(--ok);padding:8px 10px;border-radius:0 6px 6px 0;line-height:1.7">📋 ${c.report}</div>` : ""}
            <div style="margin-top:10px;display:flex;gap:8px">
              ${c.status === "未开始"
                ? `<button class="btn sm danger" data-start="${c.id}">🔥 注入故障</button>`
                : running
                  ? `<button class="btn sm primary" data-stop="${c.id}">🛠 恢复并完成</button>` : ""}
            </div>
          </div>`;
        }).join("")}
      </div>
      <div style="font-size:11px;color:var(--text-3);margin-top:12px;line-height:1.8">
        💡 混沌演练会真实作用于演示引擎：延迟注入使 API 变慢、节点宕机使对应任务失败、流量突增放大事件速率。
        演练结束后自动恢复，验证系统的容错与恢复能力。
      </div>`;
    document.querySelectorAll("[data-start]").forEach((b) => {
      b.addEventListener("click", async () => {
        const r = await API.post("/api/stability/chaos/" + b.dataset.start + "/start");
        App.toast(r.msg, "warn");
        load();
      });
    });
    document.querySelectorAll("[data-stop]").forEach((b) => {
      b.addEventListener("click", async () => {
        await API.post("/api/stability/chaos/" + b.dataset.stop + "/stop");
        App.toast("演练完成，故障已恢复 ✔");
        load();
      });
    });
    const rec = document.getElementById("ch-recover");
    if (rec) rec.addEventListener("click", async () => {
      const running = data.chaos.find((c) => c.status === "演练中");
      if (running) await API.post("/api/stability/chaos/" + running.id + "/stop");
      App.toast("所有故障已恢复 ✔");
      load();
    });
  };

  /* ---------------- 链路追踪 ---------------- */
  const renderTrace = () => {
    body().innerHTML = `
      <div class="card">
        <div class="card-title">最近链路 <span class="sub">点击查看 Span 瀑布</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>Trace ID</th><th>服务</th><th class="num">耗时</th><th>状态</th><th>时间</th><th class="num">Spans</th><th></th></tr></thead>
          <tbody>
            ${data.traces.map((t) => `
              <tr>
                <td class="mono">${t.id}</td>
                <td><strong>${t.service}</strong></td>
                <td class="num" style="color:${t.duration_ms > 500 ? "var(--crit)" : "var(--text-2)"}">${t.duration_ms} ms</td>
                <td>${H.statusTag(t.status)}</td>
                <td class="muted">${FMT.time(t.time)}</td>
                <td class="num muted">${t.spans.length}</td>
                <td><button class="btn sm ghost" data-trace="${t.id}">查看详情</button></td>
              </tr>`).join("")}
          </tbody>
        </table></div>
      </div>`;
    document.querySelectorAll("[data-trace]").forEach((b) => {
      b.addEventListener("click", async () => {
        const t = await API.get("/api/stability/traces/" + b.dataset.trace);
        const maxDur = Math.max(...t.spans.map((s) => s.start_ms + s.dur_ms));
        App.drawer(`
          <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px">
            <span class="mono" style="color:#8fd3ff">${t.id}</span>
            ${H.statusTag(t.status)}
            <span style="margin-left:auto;font-size:11px;color:var(--text-3)">总耗时 ${t.duration_ms}ms · ${FMT.timeFull(t.time)}</span>
          </div>
          <div id="tr-waterfall">
            ${t.spans.map((s, i) => {
              const left = s.start_ms / maxDur * 100;
              const width = Math.max(s.dur_ms / maxDur * 100, 2);
              const err = s.status === "error";
              return `
              <div style="margin-bottom:9px">
                <div style="display:flex;justify-content:space-between;font-size:11.5px">
                  <span style="color:var(--text)">${s.name} <span class="muted">· ${s.service}</span></span>
                  <span class="muted" style="font-family:var(--mono)">${s.dur_ms}ms</span>
                </div>
                <div style="position:relative;height:18px;background:var(--panel-2);border-radius:4px;margin-top:4px">
                  <div style="position:absolute;left:${left}%;width:${width}%;height:100%;border-radius:4px;
                    background:${err ? "linear-gradient(90deg,#d03b3b,#ec835a)" : "linear-gradient(90deg,#199e70,#38bdf8)"};
                    opacity:.85"></div>
                </div>
              </div>`;
            }).join("")}
          </div>
          <div style="font-size:11px;color:var(--text-3);margin-top:14px;line-height:1.8">
            ${t.status === "error"
              ? "⚠️ 该链路中 Doris-BE-03 查询超时，触发熔断降级返回缓存数据，业务无损。"
              : "✔ 全链路正常，各 Span 耗时均在 SLO 范围内。"}
          </div>
        `, { title: "🔗 链路详情 · " + t.service });
      });
    });
  };

  const TABS = { slo: renderSlo, deploy: renderDeploy, chaos: renderChaos, trace: renderTrace };
  document.querySelectorAll("#st-tabs .tab").forEach((t) => {
    t.addEventListener("click", () => {
      document.querySelectorAll("#st-tabs .tab").forEach((x) => x.classList.toggle("active", x === t));
      body().innerHTML = '<div class="empty">加载中…</div>';
      TABS[t.dataset.tab]();
    });
  });

  load().catch((e) => App.toast(e.message, "err"));
  return () => {};
});
