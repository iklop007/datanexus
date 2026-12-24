/* 数据服务：API 目录 + 在线调试 */
App.register("services", (el) => {
  el.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="card-title">数据服务网关 <span class="sub">统一鉴权 · 限流 · 熔断 · 灰度</span></div>
      <div id="svc-stats" class="grid g4"></div>
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="tabs" style="border:none;margin:0" id="svc-tabs"></div>
        <div class="spacer"></div>
        <span style="font-size:11px;color:var(--text-3)" id="svc-count"></span>
      </div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>服务</th><th>分组</th><th>方法</th><th>路径</th><th>版本</th><th class="num">QPS</th><th class="num">P99</th><th>限流</th><th>状态</th><th></th></tr></thead>
        <tbody id="svc-tbody"></tbody>
      </table></div>
    </div>`;

  let services = [], group = "";

  const methodColor = { GET: "tag-info", POST: "tag-ok" };

  const renderStats = () => {
    const online = services.filter((s) => s.status === "online");
    const qps = online.reduce((a, s) => a + s.qps, 0);
    const avg = services.reduce((a, s) => a + s.avg_ms, 0) / Math.max(1, services.length);
    const stats = [
      { label: "在线服务", value: online.length + " / " + services.length },
      { label: "总 QPS", value: FMT.int(qps) },
      { label: "平均延迟", value: avg.toFixed(0) + " ms" },
      { label: "错误率", value: "0.12%" },
    ];
    document.getElementById("svc-stats").innerHTML = stats.map((s) => `
      <div class="card kpi-card" style="padding:12px 14px">
        <div class="kpi-label">${s.label}</div>
        <div class="kpi-value" style="font-size:20px">${s.value}</div>
      </div>`).join("");
  };

  const renderTabs = () => {
    const groups = [...new Set(services.map((s) => s.group))];
    document.getElementById("svc-tabs").innerHTML =
      `<div class="tab ${group === "" ? "active" : ""}" data-g="">全部</div>` +
      groups.map((g) => `<div class="tab ${group === g ? "active" : ""}" data-g="${g}">${g}</div>`).join("");
    document.querySelectorAll("#svc-tabs .tab").forEach((t) => {
      t.addEventListener("click", () => { group = t.dataset.g; renderTabs(); renderTable(); });
    });
  };

  const renderTable = () => {
    const list = services.filter((s) => !group || s.group === group);
    document.getElementById("svc-tbody").innerHTML = list.map((s) => `
      <tr class="clickable" data-id="${s.id}">
        <td><strong>${s.name}</strong></td>
        <td>${s.group}</td>
        <td>${H.tag(s.method, methodColor[s.method] || "tag-type")}</td>
        <td class="mono">${s.path}</td>
        <td class="muted">${s.version}</td>
        <td class="num">${FMT.int(s.qps)}</td>
        <td class="num muted">${s.p99_ms} ms</td>
        <td class="muted">${s.rate_limit}</td>
        <td>${H.statusTag(s.status)}</td>
        <td><button class="btn sm ghost" data-debug="${s.id}">🔧 调试</button></td>
      </tr>`).join("");
    document.getElementById("svc-count").textContent = `共 ${list.length} 个服务`;
    document.querySelectorAll("#svc-tbody tr").forEach((tr) => {
      tr.addEventListener("click", (e) => {
        if (e.target.closest("[data-debug]")) return;
        openDetail(tr.dataset.id);
      });
    });
    document.querySelectorAll("[data-debug]").forEach((b) => {
      b.addEventListener("click", (e) => { e.stopPropagation(); openDebug(b.dataset.debug); });
    });
  };

  const openDetail = async (id) => {
    try {
      const s = await API.get("/api/services/" + id);
      App.drawer(`
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap">
          ${H.tag(s.method, methodColor[s.method])} ${H.tag(s.version, "tag-violet")} ${H.statusTag(s.status)}
          ${H.tag("限流 " + s.rate_limit)} ${H.tag("鉴权 " + s.auth, "tag-info")}
        </div>
        <div style="font-size:12.8px;color:var(--text-2);line-height:1.75;margin-bottom:16px">${s.desc}</div>

        <div class="card-title" style="font-size:12.5px">请求参数</div>
        <div class="table-wrap" style="margin-bottom:16px">
          <table class="tbl"><thead><tr><th>参数</th><th>类型</th><th>必填</th><th>示例</th><th>说明</th></tr></thead>
          <tbody>${s.params.map((p) => `<tr>
            <td class="mono">${p.name}</td><td class="mono" style="color:#ffd97a">${p.type}</td>
            <td>${p.required ? H.tag("必填", "tag-crit") : H.tag("可选", "tag-gray")}</td>
            <td class="mono" style="color:#8fd3ff">${p.example}</td><td class="muted">${p.desc}</td>
          </tr>`).join("")}</tbody></table>
        </div>

        <div class="card-title" style="font-size:12.5px">响应示例</div>
        <div class="mono-block" style="margin-bottom:16px">${JSON.stringify(s.response_example, null, 2)}</div>

        <div class="grid g2">
          <div>
            <div class="card-title" style="font-size:12.5px">近 24h QPS</div>
            <div id="svc-qps" style="height:140px"></div>
          </div>
          <div>
            <div class="card-title" style="font-size:12.5px">调用方分布</div>
            <div id="svc-callers" style="height:140px"></div>
          </div>
        </div>
      `, { title: `${s.name} <span class="mono" style="font-size:12px;color:var(--brand)">${s.path}</span>` });
      const body = document.querySelector(".drawer");
      Charts.area(body.querySelector("#svc-qps"), [{ name: "QPS", data: s.qps_24h }], { legend: false, labels: Array.from({ length: 24 }, (_, i) => i + ":00") });
      Charts.donut(body.querySelector("#svc-callers"), s.callers.map((c, i) => ({ name: c.name, value: c.calls, color: C.series[i % C.series.length] })));
      body.querySelector("#svc-debug-btn")?.addEventListener("click", () => {});
    } catch (e) { App.toast(e.message, "err"); }
  };

  const openDebug = async (id) => {
    const s = services.find((x) => x.id === id);
    if (!s) return;
    App.drawer(`
      <div class="card-title" style="font-size:12.5px">在线调试 <span class="sub">${s.path}</span></div>
      <div id="dbg-params">
        ${s.params.map((p) => `
          <div class="field"><label>${p.name}（${p.desc}）${p.required ? '<span class="req">*</span>' : ""}</label>
            <input class="input" data-param="${p.name}" value="${p.example}" placeholder="${p.example}"></div>`).join("")}
      </div>
      <div style="display:flex;gap:10px;align-items:center">
        <button class="btn primary" id="dbg-go">▶ 发起调用</button>
        <span id="dbg-status" style="font-size:11px;color:var(--text-3)"></span>
      </div>
      <div class="card-title" style="font-size:12.5px;margin-top:18px">响应结果</div>
      <div class="mono-block" id="dbg-result" style="min-height:140px;color:var(--text-3)">// 点击「发起调用」查看结果</div>
    `, { title: `🔧 调试 · ${s.name}` });
    const body = document.querySelector(".drawer");
    body.querySelector("#dbg-go").addEventListener("click", async () => {
      const params = {};
      body.querySelectorAll("[data-param]").forEach((inp) => { params[inp.dataset.param] = inp.value.trim(); });
      const statusEl = body.querySelector("#dbg-status");
      const resultEl = body.querySelector("#dbg-result");
      statusEl.textContent = "请求中…";
      resultEl.textContent = "// 请求中…";
      try {
        const r = await API.post("/api/services/" + id + "/invoke", params);
        statusEl.innerHTML = `<span style="color:var(--ok)">200 OK</span> · ${r.elapsed_ms}ms · <span class="mono" style="color:#8fd3ff">${r.trace_id}</span>`;
        resultEl.innerHTML = JSON.stringify(r.data, null, 2);
        if (r.hint) App.toast(r.hint);
      } catch (e) {
        statusEl.innerHTML = `<span style="color:var(--crit)">${e.status || "ERR"}</span> · ${e.message}`;
        resultEl.textContent = "// " + e.message;
      }
    });
  };

  API.get("/api/services").then((d) => {
    services = Object.values(d.groups).flat();
    renderStats();
    renderTabs();
    renderTable();
  }).catch((e) => App.toast(e.message, "err"));

  return () => {};
});
