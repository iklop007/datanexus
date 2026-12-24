/* 数仓建模 */
App.register("warehouse", (el) => {
  el.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="card-title">数仓分层体系
        <span class="sub">ODS 贴源 → DWD 明细 → DWS 汇总 → ADS 应用 · 点击层节点筛选</span></div>
      <div class="layer-flow" id="wh-flow"></div>
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="search-box">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">${ICONS.search}</svg>
          <input class="input" id="wh-q" placeholder="搜索表名 / 主题 / 描述…">
        </div>
        <div class="tabs" style="border:none;margin:0" id="wh-layer-tabs">
          <div class="tab active" data-layer="">全部</div>
          <div class="tab" data-layer="ODS">ODS</div>
          <div class="tab" data-layer="DWD">DWD</div>
          <div class="tab" data-layer="DWS">DWS</div>
          <div class="tab" data-layer="ADS">ADS</div>
        </div>
        <div class="spacer"></div>
        <select class="select" id="wh-domain" style="width:130px">
          <option value="">全部数据域</option>
        </select>
        <button class="btn" id="wh-norm">📐 建模规范</button>
      </div>
      <div class="table-wrap">
        <table class="tbl" id="wh-tbl">
          <thead><tr>
            <th>表名</th><th>中文名</th><th>层级</th><th>数据域</th><th>主题</th>
            <th class="num">行数</th><th class="num">大小</th><th>质量</th><th>刷新</th><th>负责人</th>
          </tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <div id="wh-total" style="margin-top:10px;font-size:11px;color:var(--text-3)"></div>
    </div>`;

  let stats = null, filter = { layer: "", domain: "", q: "" };

  const renderFlow = () => {
    const names = { ODS: "贴源层", DWD: "明细层", DWS: "汇总层", ADS: "应用层" };
    const descs = { ODS: "CDC 实时同步\n不加工不建模", DWD: "清洗 · 标准化\n维度建模", DWS: "主题域汇总\n公共粒度", ADS: "看板 · 画像\nAPI 服务" };
    const flow = document.getElementById("wh-flow");
    if (!stats) return;
    flow.innerHTML = ["ODS", "DWD", "DWS", "ADS"].map((l, i) => {
      const s = stats.layers.find((x) => x.name === l) || { tables: 0, size_gb: 0, quality: 0 };
      const arrow = i < 3 ? `<div class="layer-arrow"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 3" style="stroke-dashoffset:0"><path d="M4 12h14M13 5l7 7-7 7"/></svg></div>` : "";
      return `
        <div class="layer-node" data-layer="${l}">
          <div class="ln-name" style="color:var(--${l.toLowerCase()})">${l}</div>
          <div class="ln-desc">${names[l]}<br>${descs[l].replace("\n", "<br>")}</div>
          <div class="ln-count" style="color:var(--${l.toLowerCase()})">${s.tables}</div>
          <div class="ln-desc">${s.size_gb} GB · 质量 ${s.quality}%</div>
        </div>${arrow}`;
    }).join("");
    flow.querySelectorAll(".layer-node").forEach((n) => {
      n.addEventListener("click", () => setLayer(n.dataset.layer));
    });
  };

  const setLayer = (l) => {
    filter.layer = l;
    document.querySelectorAll("#wh-layer-tabs .tab").forEach((t) => t.classList.toggle("active", t.dataset.layer === l));
    document.querySelectorAll("#wh-flow .layer-node").forEach((n) => {
      n.style.borderColor = n.dataset.layer === l ? "rgba(56,189,248,.55)" : "";
      n.style.boxShadow = n.dataset.layer === l ? "0 0 18px rgba(56,189,248,.2)" : "";
    });
    load();
  };

  const renderTbl = (list) => {
    document.querySelector("#wh-tbl tbody").innerHTML = list.map((t) => `
      <tr class="clickable" data-id="${t.id}">
        <td class="mono">${t.name}</td>
        <td><strong>${t.cn_name}</strong></td>
        <td>${H.tag(t.layer, "tag-layer-" + t.layer)}</td>
        <td>${t.domain}</td>
        <td class="muted">${t.subject}</td>
        <td class="num">${FMT.rows(t.rows)}</td>
        <td class="num muted">${t.size_gb} GB</td>
        <td><span style="color:${t.quality >= 97 ? "var(--ok)" : t.quality >= 94 ? "var(--warn)" : "var(--crit)"}">${t.quality}%</span></td>
        <td class="muted">${t.refresh}</td>
        <td>${t.owner}</td>
      </tr>`).join("");
    document.querySelectorAll("#wh-tbl tbody tr").forEach((tr) => {
      tr.addEventListener("click", () => openDetail(tr.dataset.id));
    });
    document.getElementById("wh-total").textContent = `共 ${list.length} 张表 · 覆盖 交易/用户/商品/营销/供应链 五大数据域`;
  };

  const load = async () => {
    const qs = new URLSearchParams();
    if (filter.layer) qs.set("layer", filter.layer);
    if (filter.domain) qs.set("domain", filter.domain);
    if (filter.q) qs.set("q", filter.q);
    try {
      const d = await API.get("/api/warehouse/tables?" + qs.toString());
      renderTbl(d.list);
    } catch (e) { App.toast(e.message, "err"); }
  };

  /* 表详情抽屉 */
  const openDetail = async (id) => {
    App.drawer('<div class="empty">加载中…</div>', { title: "表详情" });
    try {
      const [t, lineage] = await Promise.all([
        API.get("/api/warehouse/tables/" + id),
        API.get("/api/warehouse/lineage/" + id),
      ]);
      const body = App.drawer(`
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap">
          ${H.tag(t.layer, "tag-layer-" + t.layer)} ${H.tag(t.domain)} ${H.tag(t.engine)} ${H.tag(t.refresh, "tag-info")}
          <span class="spacer" style="flex:1"></span>
          <span style="font-size:11px;color:var(--text-3)">负责人：${t.owner} · 质量 ${t.quality}%</span>
        </div>
        <div style="font-size:12.8px;color:var(--text-2);line-height:1.75;margin-bottom:16px">${t.desc}</div>

        <div class="card-title" style="font-size:12.5px">关键字段
          <span class="sub">${t.fields.length} 个字段</span></div>
        <div class="table-wrap" style="margin-bottom:16px">
          <table class="tbl"><thead><tr><th>字段</th><th>类型</th><th>注释</th></tr></thead>
          <tbody>${t.fields.map((f) => `<tr><td class="mono">${f.name}</td><td class="mono" style="color:#ffd97a">${f.type}</td><td class="muted">${f.comment}</td></tr>`).join("")}</tbody></table>
        </div>

        <div class="card-title" style="font-size:12.5px">表血缘
          <span class="sub">上游 → 本表 → 下游</span></div>
        <div id="wh-lineage" style="height:230px;margin-bottom:16px"></div>

        <div class="card-title" style="font-size:12.5px">建表 DDL
          <button class="btn sm ghost" id="wh-copy-ddl">复制</button></div>
        <div class="mono-block" style="margin-bottom:16px">${t.ddl.replace(/</g, "&lt;")}</div>

        <div class="card-title" style="font-size:12.5px">质量监控
          <span class="sub">规则通过率</span></div>
        ${(t.quality_rules || []).map((r) => `
          <div style="margin-bottom:10px">
            <div class="bar-label"><span>${r.name}（阈值 ${r.threshold}）</span><span style="color:${r.pass_rate >= 98 ? "var(--ok)" : "var(--warn)"}">${r.pass_rate}%</span></div>
            <div class="progress thin"><i style="width:${r.pass_rate}%;background:${r.pass_rate >= 98 ? "linear-gradient(90deg,#0ca30c,#38bdf8)" : "linear-gradient(90deg,#fab219,#ec835a)"}"></i></div>
          </div>`).join("")}
      `, { title: `${t.cn_name} <span class="mono" style="font-size:12px;color:var(--brand)">${t.name}</span>` });
      Charts.graph(body.querySelector("#wh-lineage"), lineage.nodes, lineage.edges);
      body.querySelector("#wh-copy-ddl").addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(t.ddl);
          App.toast("DDL 已复制");
        } catch (e) { App.toast("复制失败", "err"); }
      });
    } catch (e) {
      App.toast(e.message, "err");
      App.closeDrawer();
    }
  };

  /* 建模规范 */
  document.getElementById("wh-norm").addEventListener("click", () => {
    App.modal(`
      <div style="font-size:12.5px;color:var(--text-2);line-height:1.9">
        <p style="font-weight:600;color:var(--text);margin-bottom:6px">📐 数仓建模规范 2.0（节选）</p>
        <p><b style="color:var(--brand)">分层职责</b>：ODS 不加工不建模；DWD 完成清洗与维度建模；DWS 只做公共粒度汇总；ADS 面向具体应用。</p>
        <p><b style="color:var(--brand)">建模原则</b>：星型模型为主，避免雪花过度；缓慢变化维统一 SCD Type2（代理键 + 起止日期）；指标口径沉淀在指标平台，代码层不得私建口径。</p>
        <p><b style="color:var(--brand)">命名规范</b>：表名小写下划线 ods_/dwd_/dws_/ads_ 前缀；金额字段 DECIMAL 不允许 FLOAT；枚举值中文化。</p>
        <p><b style="color:var(--brand)">质量底线</b>：核心链路表必须有唯一性/空值率/对账三类规则，通过率 &lt; 98% 自动拦截下游。</p>
      </div>`, { title: "建模规范", okText: "知道了" });
  });

  let debounce;
  document.getElementById("wh-q").addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { filter.q = e.target.value.trim(); load(); }, 300);
  });
  document.querySelectorAll("#wh-layer-tabs .tab").forEach((t) => {
    t.addEventListener("click", () => setLayer(t.dataset.layer));
  });
  document.getElementById("wh-domain").addEventListener("change", (e) => {
    filter.domain = e.target.value;
    load();
  });

  Promise.all([API.get("/api/warehouse/stats"), API.get("/api/warehouse/tables")]).then(([s, d]) => {
    stats = s;
    const domains = s.domains.map((x) => x.name);
    const sel = document.getElementById("wh-domain");
    sel.innerHTML = '<option value="">全部数据域</option>' +
      domains.map((x) => `<option value="${x}">${x}</option>`).join("");
    renderFlow();
    renderTbl(d.list);
  }).catch((e) => App.toast(e.message, "err"));

  return () => {};
});
