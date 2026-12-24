/* 指标平台：三层指标体系、口径、指标地图 */
App.register("metrics", (el) => {
  el.innerHTML = `
    <div class="grid g3" id="mt-stats"></div>
    <div class="card" style="margin-top:14px">
      <div class="toolbar">
        <div class="search-box">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">${ICONS.search}</svg>
          <input class="input" id="mt-q" placeholder="搜索指标名称 / 口径…">
        </div>
        <div class="tabs" style="border:none;margin:0" id="mt-tabs">
          <div class="tab active" data-t="">全部</div>
          <div class="tab" data-t="原子指标">原子指标</div>
          <div class="tab" data-t="派生指标">派生指标</div>
          <div class="tab" data-t="复合指标">复合指标</div>
        </div>
        <div class="spacer"></div>
        <button class="btn primary sm" id="mt-new">+ 新建指标</button>
        <button class="btn sm" id="mt-map">🗺 指标地图</button>
      </div>
      <div id="mt-list" class="grid g3"></div>
    </div>`;

  let metrics = [], filter = { t: "", q: "" };

  const typeDesc = {
    原子指标: "最细粒度、不可再拆的业务度量", 派生指标: "原子指标 + 统计周期 + 修饰词",
    复合指标: "多指标组合计算（比率/加权）",
  };

  const renderStats = (stat, total) => {
    const items = [
      { label: "指标总数", value: total, color: C.series[0], desc: "口径全部沉淀在指标平台" },
      { label: "原子指标", value: stat["原子指标"] || 0, color: C.series[2], desc: typeDesc["原子指标"] },
      { label: "派生指标", value: stat["派生指标"] || 0, color: C.series[3], desc: typeDesc["派生指标"] },
      { label: "复合指标", value: stat["复合指标"] || 0, color: C.series[4], desc: typeDesc["复合指标"] },
    ];
    document.getElementById("mt-stats").innerHTML = items.map((it, i) => `
      <div class="card kpi-card">
        <div class="kpi-label">${it.label}</div>
        <div class="kpi-value" style="color:${it.color};-webkit-text-fill-color:${it.color}">${it.value}</div>
        <div class="kpi-delta" style="font-size:10.5px;color:var(--text-3)">${it.desc}</div>
      </div>`).join("");
  };

  const renderList = () => {
    const list = metrics.filter((m) =>
      (!filter.t || m.type === filter.t) &&
      (!filter.q || (m.name + m.en_name + m.def + m.domain).toLowerCase().includes(filter.q)));
    document.getElementById("mt-list").innerHTML = list.map((m) => `
      <div class="metric-card" data-id="${m.id}">
        <div class="mc-name">${m.name}
          ${H.tag(m.type, m.type === "原子指标" ? "tag-layer-ODS" : m.type === "派生指标" ? "tag-layer-DWS" : "tag-layer-ADS")}
          ${H.statusTag(m.status)}
        </div>
        <div class="mc-def">${m.def}</div>
        <div class="mc-meta">
          <span>${m.domain}</span><span>·</span><span>${m.version}</span><span>·</span><span>${m.owner}</span>
          <span style="margin-left:auto">${m.dims.length} 个维度</span>
        </div>
      </div>`).join("") || H.empty("没有匹配的指标");
    document.querySelectorAll(".metric-card").forEach((c) => {
      c.addEventListener("click", () => openDetail(c.dataset.id));
    });
  };

  const openDetail = async (id) => {
    try {
      const m = await API.get("/api/metrics/" + id);
      const up = m.upstream.map((u) => u.name || u.id).join("、") || "无";
      const down = m.downstream.map((d) => d.name).join("、") || "无下游派生";
      App.drawer(`
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap">
          ${H.tag(m.type, m.type === "原子指标" ? "tag-layer-ODS" : m.type === "派生指标" ? "tag-layer-DWS" : "tag-layer-ADS")}
          ${H.tag(m.domain)} ${H.statusTag(m.status)} ${H.tag(m.version, "tag-violet")}
          <span style="font-size:11px;color:var(--text-3)">负责人：${m.owner}</span>
        </div>

        <div class="card-title" style="font-size:12.5px">口径定义</div>
        <div style="font-size:12.8px;color:var(--text-2);line-height:1.8;margin-bottom:16px">${m.def}</div>

        <div class="card-title" style="font-size:12.5px">计算逻辑</div>
        <div class="mono-block" style="margin-bottom:16px">${m.sql}</div>

        <div class="grid g2" style="margin-bottom:16px">
          <div>
            <div class="card-title" style="font-size:12.5px">血缘关系</div>
            <div style="font-size:12px;line-height:2.1;color:var(--text-2)">
              <div>上游指标：<span style="color:var(--text)">${up}</span></div>
              <div>下游指标：<span style="color:var(--text)">${down}</span></div>
              <div>来源表：<span class="mono" style="color:#8fd3ff">${m.table || "—"}</span></div>
            </div>
          </div>
          <div>
            <div class="card-title" style="font-size:12.5px">可用维度</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              ${m.dims.map((d) => H.tag(d, "tag-info")).join("")}
            </div>
          </div>
        </div>

        <div class="card-title" style="font-size:12.5px">近 7 日趋势（演示）</div>
        <div id="mt-trend" style="height:160px"></div>
      `, { title: `${m.name} <span class="mono" style="font-size:12px;color:var(--brand)">${m.en_name}</span>` });
      const body = document.querySelector(".drawer");
      const labels = ["12/18", "12/19", "12/20", "12/21", "12/22", "12/23", "12/24"];
      Charts.area(body.querySelector("#mt-trend"), [{ name: m.name, data: m.trend || [] }], { labels, legend: false });
    } catch (e) { App.toast(e.message, "err"); }
  };

  document.getElementById("mt-new").addEventListener("click", async () => {
    const ok = await App.modal(`
      <div class="field"><label>指标名称 <span class="req">*</span></label>
        <input class="input" id="f-name" placeholder="例如：近7日复购用户数"></div>
      <div class="grid g2">
        <div class="field"><label>指标类型</label>
          <select class="select" id="f-type"><option>原子指标</option><option>派生指标</option><option>复合指标</option></select></div>
        <div class="field"><label>数据域</label>
          <select class="select" id="f-domain"><option>交易域</option><option>用户域</option><option>商品域</option><option>营销域</option><option>供应链域</option></select></div>
      </div>
      <div class="field"><label>维度（逗号分隔）</label>
        <input class="input" id="f-dims" placeholder="时间, 省份, 渠道"></div>
      <div class="field"><label>口径定义 <span class="req">*</span></label>
        <textarea class="textarea" id="f-def" placeholder="例如：近 7 天支付次数 >= 2 的用户数，按用户维度去重…"></textarea></div>
    `, {
      title: "新建指标",
      okText: "创建指标",
      onOk(box) {
        const name = box.querySelector("#f-name").value.trim();
        const def = box.querySelector("#f-def").value.trim();
        if (!name || !def) { App.toast("名称与口径定义必填", "err"); return false; }
        return API.post("/api/metrics", {
          name, type: box.querySelector("#f-type").value,
          domain: box.querySelector("#f-domain").value,
          dims: box.querySelector("#f-dims").value || "时间",
          def,
        });
      },
    });
    if (ok) { App.toast("指标已创建（状态：开发中）✔"); refresh(); }
  });

  document.getElementById("mt-map").addEventListener("click", async () => {
    try {
      const d = await API.get("/api/metrics/map");
      App.drawer(`
        <div class="card-title" style="font-size:12.5px">指标地图
          <span class="sub">指标 → 维度 → 数仓表 全链路映射（可拖拽缩放）</span></div>
        <div style="font-size:11.5px;color:var(--text-3);margin-bottom:8px">
          <span style="color:var(--ods)">● 指标</span>　<span style="color:var(--text-2)">● 维度</span>　<span style="color:var(--ads)">● 数仓表</span>
        </div>
        <div id="mt-map-graph" style="height:420px"></div>
      `, { title: "🗺 指标地图" });
      const nodes = d.nodes.map((n) => ({
        id: n.id, name: n.name, table: n.type,
        layer: n.kind === "metric" ? "ODS" : n.kind === "table" ? "ADS" : "外部",
        symbolSize: n.kind === "metric" ? 18 : n.kind === "table" ? 26 : 10,
      }));
      Charts.graph(document.querySelector("#mt-map-graph"), nodes, d.edges, {});
    } catch (e) { App.toast(e.message, "err"); }
  });

  let debounce;
  document.getElementById("mt-q").addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { filter.q = e.target.value.trim().toLowerCase(); renderList(); }, 300);
  });
  document.querySelectorAll("#mt-tabs .tab").forEach((t) => {
    t.addEventListener("click", () => {
      filter.t = t.dataset.t;
      document.querySelectorAll("#mt-tabs .tab").forEach((x) => x.classList.toggle("active", x === t));
      renderList();
    });
  });

  const refresh = async () => {
    try {
      const d = await API.get("/api/metrics");
      metrics = d.list;
      renderStats(d.stat, d.total);
      renderList();
    } catch (e) { App.toast(e.message, "err"); }
  };
  refresh();

  return () => {};
});
