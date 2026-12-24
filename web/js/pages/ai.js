/* AI 工作台：智能助手 / NL2SQL / Agent / Prompt / 知识库 / 模型接入 */
App.register("ai", (el) => {
  el.innerHTML = `
    <div class="grid g4" id="ai-stats"></div>
    <div class="card" style="margin-top:14px;padding:0">
      <div class="tabs" style="padding:0 16px" id="ai-tabs">
        <div class="tab active" data-tab="chat">💬 数据智能助手</div>
        <div class="tab" data-tab="nl2sql">⌨️ NL2SQL 工作台</div>
        <div class="tab" data-tab="agent">🤖 Agent 编排</div>
        <div class="tab" data-tab="prompt">📝 Prompt 模板库</div>
        <div class="tab" data-tab="kb">📚 知识库</div>
        <div class="tab" data-tab="model">🔌 模型接入</div>
      </div>
      <div id="ai-body" style="padding:16px"></div>
    </div>`;

  const body = () => document.getElementById("ai-body");
  let convId = null, busy = false;

  /* ---------------- 智能助手 ---------------- */
  const renderChat = async () => {
    const convs = await API.get("/api/ai/conversations");
    body().innerHTML = `
      <div class="grid g13" style="gap:14px">
        <div style="border-right:1px solid var(--border-soft);padding-right:14px;min-height:480px">
          <button class="btn primary" style="width:100%;justify-content:center" id="ai-newconv">+ 新会话</button>
          <div id="ai-convs" style="margin-top:12px"></div>
        </div>
        <div style="display:flex;flex-direction:column;height:560px">
          <div id="ai-msgs" style="flex:1;overflow-y:auto;padding:2px 8px"></div>
          <div class="ai-suggest" id="ai-suggest"></div>
          <div style="display:flex;gap:9px;margin-top:10px">
            <textarea class="textarea" id="ai-input" style="flex:1;min-height:44px;max-height:90px"
              placeholder="问我任何数据问题，例如：GMV 的口径是什么？ / 订单表有哪些字段？ / 近7天支付转化率怎么样？"></textarea>
            <button class="btn primary" id="ai-send" style="flex:none;height:44px">发送 ↵</button>
          </div>
        </div>
      </div>`;

    const renderConvs = () => {
      document.getElementById("ai-convs").innerHTML = convs.list.map((c) => `
        <div class="dev-item ${c.id === convId ? "active" : ""}" data-id="${c.id}">
          <div class="di-name" style="font-size:12px">${c.title}</div>
          <div class="di-meta">${c.messages.length} 条消息 · ${FMT.rel(c.updated)}</div>
        </div>`).join("") || H.empty("暂无会话");
      document.querySelectorAll("#ai-convs .dev-item").forEach((n) => {
        n.addEventListener("click", () => { convId = n.dataset.id; renderConvs(); renderMsgs(); });
      });
    };

    const renderMsgs = () => {
      const conv = convs.list.find((c) => c.id === convId);
      const box = document.getElementById("ai-msgs");
      if (!conv || !conv.messages.length) {
        box.innerHTML = `
          <div class="empty" style="padding-top:120px">
            <div style="font-size:22px;margin-bottom:10px">🧠</div>
            你好，我是<b>数据智能助手</b><br><br>
            我可以：<br>· 回答指标口径（GMV / 转化率 / 客单价…）<br>· 查询表结构与字段<br>· 解读平台运行状态<br>· 基于知识库检索问答
          </div>`;
        return;
      }
      box.innerHTML = conv.messages.map((m) => `
        <div class="chat-msg ${m.role}">
          <div class="c-avatar">${m.role === "user" ? "我" : "AI"}</div>
          <div>
            <div class="chat-bubble">${mdInline(m.content)}</div>
            <div class="chat-meta">
              <span>${m.model || ""}</span>
              <span>${FMT.time(m.ts)}</span>
              ${m.role === "assistant" ? `
                <span class="chat-fb ${m.feedback === "like" ? "on" : ""}" data-fb="like">👍</span>
                <span class="chat-fb ${m.feedback === "dislike" ? "on" : ""}" data-fb="dislike">👎</span>` : ""}
            </div>
            ${m.role === "assistant" && m.citations && m.citations.length ? `
              <div class="chat-cite">${m.citations.map((c) => `<span class="cite-item" data-cite="${c.id}">📎 ${c.title}（${c.category}）</span>`).join("")}</div>` : ""}
          </div>
        </div>`).join("");
      box.scrollTop = box.scrollHeight;
      box.querySelectorAll("[data-fb]").forEach((b) => {
        b.addEventListener("click", async () => {
          await API.post("/api/ai/feedback", { conversation_id: conv.id, feedback: b.dataset.fb });
          b.classList.add("on");
          App.toast("感谢反馈！");
        });
      });
    };

    const suggests = [
      "GMV 的口径是什么？", "支付转化率怎么算？", "订单表有哪些字段？",
      "Doris 查询优化有哪些最佳实践？", "当前平台有哪些告警？", "RFM 用户分层是什么？",
    ];
    document.getElementById("ai-suggest").innerHTML = suggests.map((s) =>
      `<span class="tag tag-info" style="cursor:pointer;margin:0 6px 6px 0">${s}</span>`).join("");
    document.querySelectorAll("#ai-suggest .tag").forEach((t) => {
      t.addEventListener("click", () => { document.getElementById("ai-input").value = t.textContent; });
    });

    document.getElementById("ai-newconv").addEventListener("click", async () => {
      const c = await API.post("/api/ai/conversations");
      convs.list.unshift(c);
      convId = c.id;
      renderConvs(); renderMsgs();
    });

    const send = async () => {
      if (busy) return;
      const input = document.getElementById("ai-input");
      const q = input.value.trim();
      if (!q) return;
      busy = true;
      document.getElementById("ai-send").disabled = true;
      // 本地追加用户消息
      let conv = convs.list.find((c) => c.id === convId);
      if (!conv) { conv = await API.post("/api/ai/conversations"); convs.list.unshift(conv); convId = conv.id; }
      conv.messages.push({ role: "user", content: q, ts: Date.now() });
      renderConvs(); renderMsgs();
      input.value = "";

      // 追加 AI 占位
      const box = document.getElementById("ai-msgs");
      const placeholder = document.createElement("div");
      placeholder.className = "chat-msg ai";
      placeholder.innerHTML = `
        <div class="c-avatar">AI</div><div>
          <div class="chat-bubble" style="min-width:200px">
            <span id="ai-intent-tag" class="tag tag-violet">意图识别中…</span>
            <span id="ai-retr-tag" class="tag tag-gray" style="margin-left:6px;display:none"></span>
            <div id="ai-stream" style="margin-top:8px"></div>
          </div>
        </div>`;
      box.appendChild(placeholder);
      box.scrollTop = box.scrollHeight;

      let answer = "";
      let citations = [];
      try {
        await API.sse("/api/ai/chat", { question: q, conversation_id: convId }, {
          intent: (d) => {
            const t = document.getElementById("ai-intent-tag");
            if (t) { t.textContent = "意图：" + d.label; t.className = "tag tag-ok"; }
          },
          retrieval: (d) => {
            const t = document.getElementById("ai-retr-tag");
            if (t && d.hits.length) {
              t.textContent = "检索命中 " + d.hits.length + " 条";
              t.style.display = "";
            }
            citations = d.hits;
          },
          delta: (d) => {
            answer += d.text;
            const s = document.getElementById("ai-stream");
            if (s) { s.innerHTML = mdInline(answer); box.scrollTop = box.scrollHeight; }
          },
          done: (d) => {
            conv.title = conv.title === "新会话" ? q.slice(0, 18) : conv.title;
            conv.messages.push({ role: "assistant", content: answer, ts: Date.now(),
              citations, model: d.model });
            conv.updated = Date.now();
            renderConvs();
            placeholder.innerHTML = "";
            renderMsgs();
          },
        });
      } catch (e) {
        App.toast("回答失败: " + e.message, "err");
        placeholder.remove();
      }
      busy = false;
      document.getElementById("ai-send").disabled = false;
    };
    document.getElementById("ai-send").addEventListener("click", send);
    document.getElementById("ai-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
    });

    renderConvs(); renderMsgs();
  };

  /* 轻量 markdown（粗体/代码块/行内代码） */
  const mdInline = (t) => {
    return String(t)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/```(sql)?\n?([\s\S]*?)```/g, "<pre>$2</pre>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
      .replace(/\n/g, "<br>");
  };

  /* ---------------- NL2SQL ---------------- */
  const renderNl2sql = () => {
    body().innerHTML = `
      <div class="grid g2">
        <div>
          <div class="card-title" style="font-size:12.5px">需求描述
            <span class="sub">支持指标 + 维度 + 时间范围 + 排行</span></div>
          <textarea class="textarea" id="n2s-q" style="min-height:110px"
            placeholder="示例：查询近7天各省份的支付金额排行 TOP10"></textarea>
          <div style="display:flex;gap:9px;margin-top:12px">
            <button class="btn primary" id="n2s-gen">⚡ 生成 SQL</button>
            <button class="btn" id="n2s-run">▶ 生成并执行</button>
          </div>
          <div id="n2s-parse" style="margin-top:14px;font-size:11.5px;color:var(--text-3)"></div>
        </div>
        <div>
          <div class="card-title" style="font-size:12.5px">生成的 SQL
            <span class="sub" id="n2s-meta"></span></div>
          <div class="mono-block" id="n2s-sql" style="min-height:120px;color:var(--text-3)">-- SQL 将在这里生成</div>
          <div class="card-title" style="font-size:12.5px;margin-top:14px">执行结果
            <span class="sub" id="n2s-elapsed"></span></div>
          <div id="n2s-result"><div class="empty" style="padding:24px 0">尚未执行</div></div>
        </div>
      </div>
      <div class="card-title" style="font-size:12.5px;margin-top:16px">💡 试试这些查询</div>
      <div id="n2s-suggest" style="display:flex;flex-wrap:wrap"></div>`;
    const suggests = [
      "查询今天的支付金额", "近30天各渠道的订单量", "查询近7天支付转化率按省份",
      "客单价按渠道排行", "今天活跃用户数", "近7天各省份的支付金额排行 TOP10",
    ];
    document.getElementById("n2s-suggest").innerHTML = suggests.map((s) =>
      `<span class="tag tag-info" style="cursor:pointer;margin:0 6px 6px 0">${s}</span>`).join("");
    document.querySelectorAll("#n2s-suggest .tag").forEach((t) => {
      t.addEventListener("click", () => { document.getElementById("n2s-q").value = t.textContent; });
    });

    const renderSql = (sql) => {
      document.getElementById("n2s-sql").innerHTML = sql
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/^--.*$/gm, (m) => `<span class="cm">${m}</span>`)
        .replace(/\b(SELECT|FROM|WHERE|GROUP BY|ORDER BY|LIMIT|AND|SUM|COUNT|CASE|WHEN|THEN|ELSE|END|AS|DESC|INTERVAL|CURRENT_DATE)\b/g,
          (m) => `<span class="kw">${m}</span>`);
    };
    const renderResult = (r) => {
      document.getElementById("n2s-elapsed").textContent = r.elapsed_ms + "ms（演示环境安全执行）";
      document.getElementById("n2s-result").innerHTML = `
        <div class="table-wrap"><table class="tbl"><thead><tr>
          ${r.columns.map((c) => `<th>${c}</th>`).join("")}</tr></thead>
          <tbody>${r.rows.map((row) => `<tr>${row.map((v) => `<td class="num">${v}</td>`).join("")}</tr>`).join("")}</tbody>
        </table></div>`;
    };
    const gen = async (run) => {
      const q = document.getElementById("n2s-q").value.trim();
      if (!q) { App.toast("请输入查询需求", "err"); return; }
      try {
        const r = await API.post(run ? "/api/ai/nl2sql/run" : "/api/ai/nl2sql", { question: q });
        renderSql(r.sql);
        document.getElementById("n2s-meta").textContent =
          `指标：${r.metric} · 维度：${r.dim} · 置信度 ${Math.round((r.confidence || 0.8) * 100)}%`;
        document.getElementById("n2s-parse").innerHTML =
          `<span class="tag tag-ok">解析成功</span> 识别指标「${r.metric}」，维度「${r.dim}」，来源表 <span class="mono" style="color:#8fd3ff">${r.table}</span>`;
        if (run) renderResult(r);
      } catch (e) { App.toast(e.message, "err"); }
    };
    document.getElementById("n2s-gen").addEventListener("click", () => gen(false));
    document.getElementById("n2s-run").addEventListener("click", () => gen(true));
  };

  /* ---------------- Agent 编排 ---------------- */
  const renderAgent = async () => {
    const d = await API.get("/api/ai/overview");
    const agents = d.agents;
    body().innerHTML = `
      <div id="ag-list">
        ${agents.map((a) => `
          <div class="card" style="margin-bottom:14px">
            <div class="card-title">${a.name}
              <span class="sub">${a.scene} · 今日运行 ${a.runs_today} · 平均 ${a.avg_ms}ms</span>
              ${a.status === "online" ? H.tag("online", "tag-ok") : H.tag("offline", "tag-gray")}
            </div>
            <div class="agent-flow" id="ag-flow-${a.id}">
              ${a.steps.map((s, i) => `
                ${i > 0 ? `<div class="layer-arrow" style="width:20px"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"><path d="M4 12h14M13 5l7 7-7 7"/></svg></div>` : ""}
                <div class="agent-step" title="${s.desc}">
                  <div class="as-icon">${{ intent: "🎯", retrieval: "🔍", llm: "🧠", verify: "✅", exec: "⚙️" }[s.type] || "•"}</div>
                  <div class="as-name">${s.name}</div>
                  <div class="as-desc">${s.desc}</div>
                </div>`).join("")}
            </div>
            <div style="margin-top:12px;display:flex;justify-content:flex-end">
              <button class="btn sm primary" data-run="${a.id}">▶ 模拟运行一次</button>
            </div>
            <div class="ag-run" id="ag-run-${a.id}" style="display:none;margin-top:12px"></div>
          </div>`).join("")}
      </div>
      <div style="font-size:11px;color:var(--text-3);line-height:1.8">
        💡 Agent 编排说明：意图识别 → 知识检索（RAG）→ 生成 → 校验 → 执行，各步骤由模型网关统一调度；
        演示环境以本地引擎模拟步骤轨迹，接入真实模型后各步骤将真实调用 LLM。
      </div>`;
    document.querySelectorAll("[data-run]").forEach((b) => {
      b.addEventListener("click", async () => {
        const id = b.dataset.run;
        const wrap = document.getElementById("ag-run-" + id);
        wrap.style.display = "block";
        wrap.innerHTML = '<div class="empty" style="padding:16px">Agent 运行中…</div>';
        const steps = document.querySelectorAll(`#ag-flow-${id} .agent-step`);
        // 逐步点亮
        for (let i = 0; i < steps.length; i++) {
          await new Promise((r) => setTimeout(r, 500));
          steps[i].classList.add("active");
        }
        const run = await API.get(`/api/ai/agents/${id}/runs`);
        wrap.innerHTML = `
          <div style="background:var(--panel-2);border:1px solid var(--border-soft);border-radius:10px;padding:14px 16px">
            <div style="font-size:12px;color:var(--text-2);margin-bottom:10px">❓ 本次问题：<b style="color:var(--text)">${run.question}</b></div>
            <div class="timeline">
              ${run.steps.map((s, i) => `
                <div class="tl-item done" style="animation-delay:${i * 120}ms">
                  <div class="tl-title">${i + 1}. ${s.name}
                    <span class="tag tag-ok" style="margin-left:8px">${FMT.duration(s.dur_ms)}</span></div>
                  <div class="tl-desc">${s.detail}</div>
                </div>`).join("")}
            </div>
            <div style="margin-top:12px;padding:10px 12px;border-left:3px solid var(--brand);background:rgba(56,189,248,.06);border-radius:0 8px 8px 0">
              <b style="font-size:12px;color:var(--brand)">归因结论：</b>
              <span style="font-size:12px;color:var(--text-2)">${run.conclusion}</span>
              <div style="font-size:10.5px;color:var(--text-3);margin-top:4px">总耗时 ${FMT.duration(run.total_ms)} · 轨迹 ID ${run.id}</div>
            </div>
          </div>`;
        steps.forEach((s) => { s.classList.remove("active"); s.classList.add("done"); });
        setTimeout(() => steps.forEach((s) => s.classList.remove("done")), 3000);
      });
    });
  };

  /* ---------------- Prompt 模板 ---------------- */
  const renderPrompt = async () => {
    const d = await API.get("/api/ai/prompts");
    body().innerHTML = `
      <div class="grid g2">${d.list.map((p) => `
        <div class="prompt-card">
          <div style="display:flex;align-items:center;gap:8px">
            <b style="font-size:13px">${p.name}</b> ${H.tag(p.scene, "tag-violet")}
            <span style="margin-left:auto;font-size:10.5px;color:var(--text-3)">更新于 ${p.updated}</span>
          </div>
          <div style="font-size:11.5px;color:var(--text-2);margin-top:7px">${p.desc}</div>
          <div class="mono-block" style="margin-top:10px;max-height:120px;overflow:hidden">${p.template.replace(/</g, "&lt;")}</div>
          <button class="btn sm ghost" style="margin-top:10px" data-edit="${p.id}">✏️ 编辑模板</button>
        </div>`).join("")}</div>
      <div style="font-size:11px;color:var(--text-3);margin-top:12px;line-height:1.8">
        💡 模板使用 <span class="mono">&#123;&#123;变量&#125;&#125;</span> 插槽注入检索上下文 / 表结构 / 指标口径，由模型网关在运行时渲染。
      </div>`;
    document.querySelectorAll("[data-edit]").forEach((b) => {
      b.addEventListener("click", async () => {
        const p = d.list.find((x) => x.id === b.dataset.edit);
        const ok = await App.modal(`
          <div class="field"><label>模板名称</label><input class="input" value="${p.name}" disabled></div>
          <div class="field"><label>模板内容（支持 &#123;&#123;变量&#125;&#125; 插槽）</label>
            <textarea class="textarea" id="f-tpl" style="min-height:180px;font-family:var(--mono)">${p.template.replace(/</g, "&lt;")}</textarea></div>
        `, { title: "编辑 Prompt 模板", okText: "保存", onOk(box) {
          const tpl = box.querySelector("#f-tpl").value.replace(/&lt;/g, "<");
          return API.post("/api/ai/prompts/" + p.id, { template: tpl });
        }});
        if (ok) App.toast("模板已保存 ✔");
      });
    });
  };

  /* ---------------- 知识库 ---------------- */
  const renderKb = async () => {
    const d = await API.get("/api/ai/knowledge");
    body().innerHTML = `
      <div class="toolbar">
        <div class="search-box">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">${ICONS.search}</svg>
          <input class="input" id="kb-q" placeholder="检索知识库（BM25）…">
        </div>
        <div class="spacer"></div>
        <span style="font-size:11px;color:var(--text-3)">${d.list.length} 篇文档 · 分块 8 · 向量化 bge-large-zh-v1.5（演示口径）</span>
        <button class="btn primary sm" id="kb-add">+ 新增文档</button>
      </div>
      <div id="kb-hits" style="display:none;margin-bottom:12px"></div>
      <div id="kb-list">
        ${d.list.map((k) => `
          <div class="kb-doc">
            <div class="kd-title">📄 ${k.title}
              ${H.tag(k.category, "tag-info")}
              <span style="margin-left:auto;font-size:10.5px;color:var(--text-3)">${k.updated}</span>
            </div>
            <div class="kd-desc">${k.desc}</div>
            <div style="margin-top:8px;display:flex;gap:8px">
              <button class="btn sm ghost" data-view="${k.id}">查看全文</button>
              <button class="btn sm danger" data-del="${k.id}">删除</button>
            </div>
          </div>`).join("")}
      </div>`;
    document.querySelectorAll("[data-view]").forEach((b) => {
      b.addEventListener("click", () => {
        const k = d.list.find((x) => x.id === b.dataset.view);
        App.drawer(`<div style="font-size:12.8px;line-height:1.9;color:var(--text-2);white-space:pre-wrap">${k.content}</div>`,
          { title: `${k.title} <span class="sub">${k.category}</span>` });
      });
    });
    document.querySelectorAll("[data-del]").forEach((b) => {
      b.addEventListener("click", async () => {
        const k = d.list.find((x) => x.id === b.dataset.del);
        if (!await App.confirm(`确认删除文档「${k.title}」？`)) return;
        await API.del("/api/ai/knowledge/" + k.id);
        App.toast("已删除");
        renderKb();
      });
    });
    document.getElementById("kb-add").addEventListener("click", async () => {
      const ok = await App.modal(`
        <div class="field"><label>文档标题 <span class="req">*</span></label><input class="input" id="f-title" placeholder="例如：新人数据开发指南"></div>
        <div class="field"><label>分类</label>
          <select class="select" id="f-cat"><option>业务口径</option><option>数仓规范</option><option>SQL 最佳实践</option><option>架构文档</option></select></div>
        <div class="field"><label>内容 <span class="req">*</span></label>
          <textarea class="textarea" id="f-content" style="min-height:160px" placeholder="粘贴文档内容，保存后自动分块与向量化…"></textarea></div>
      `, { title: "新增知识库文档", okText: "保存并入库", onOk(box) {
        const title = box.querySelector("#f-title").value.trim();
        const content = box.querySelector("#f-content").value.trim();
        if (!title || !content) { App.toast("标题与内容必填", "err"); return false; }
        return API.post("/api/ai/knowledge", { title, content, category: box.querySelector("#f-cat").value });
      }});
      if (ok) { App.toast("文档已入库，可立即被智能助手检索 ✔"); renderKb(); }
    });
    let debounce;
    document.getElementById("kb-q").addEventListener("input", (e) => {
      clearTimeout(debounce);
      debounce = setTimeout(async () => {
        const q = e.target.value.trim();
        const box2 = document.getElementById("kb-hits");
        if (!q) { box2.style.display = "none"; box2.innerHTML = ""; return; }
        const r = await API.post("/api/ai/knowledge/search", { query: q });
        box2.style.display = "block";
        box2.innerHTML = `
          <div class="card-title" style="font-size:12px">检索结果 <span class="sub">命中 ${r.hits.length} 条</span></div>
          ${r.hits.map((h) => `<div class="kb-doc" style="margin-bottom:8px;border-color:rgba(56,189,248,.3)">
            <div class="kd-title">${h.title} <span class="tag tag-ok">相关度 ${(h.score * 100).toFixed(0)}%</span></div>
            <div class="kd-desc">${h.snippet}</div></div>`).join("") || H.empty("未命中，尝试其他关键词")}`;
      }, 300);
    });
  };

  /* ---------------- 模型接入 ---------------- */
  const renderModel = async () => {
    const d = await API.get("/api/ai/models");
    body().innerHTML = `
      <div id="md-list">${d.list.map((m) => `
        <div class="kb-doc">
          <div class="kd-title" style="justify-content:space-between">
            <span>${m.id === "local-sim" ? "🧩" : m.id === "anthropic" ? "🟠" : "🔗"} ${m.name}
              ${m.enabled ? H.tag("已启用", "tag-ok") : H.tag("未启用", "tag-gray")}</span>
            <span style="font-size:10.5px;color:var(--text-3);font-weight:400">今日 tokens：${FMT.int(m.tokens_today)}</span>
          </div>
          <div class="kd-desc" style="margin-top:6px">${m.desc}</div>
          <div style="margin-top:10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            ${m.id !== "local-sim" ? `<button class="btn sm" data-cfg="${m.id}">⚙️ 配置</button>` : ""}
            ${m.enabled
              ? `<button class="btn sm danger" data-off="${m.id}">停用</button>`
              : `<button class="btn sm primary" data-on="${m.id}">启用</button>`}
            ${m.id !== "local-sim" ? Object.entries(m.config).filter(([k]) => k !== "api_key").map(([k, v]) =>
              `<span class="tag tag-gray"><span class="mono">${k}</span>: ${v}</span>`).join("") : ""}
            ${m.config && m.config.api_key ? `<span class="tag tag-ok">🔑 ${m.config.api_key}</span>` : ""}
          </div>
        </div>`).join("")}</div>
      <div style="font-size:11px;color:var(--text-3);margin-top:12px;line-height:1.8">
        💡 <b>本地模拟引擎</b>始终兜底：真实模型调用失败或未配置时，问答自动降级到本地检索式引擎，保证可用。<br>
        💡 Anthropic 接入需 <span class="mono">ANTHROPIC_API_KEY</span>（或在此配置）；OpenAI 兼容服务支持 DeepSeek / Qwen / GLM 等。<br>
        💡 生产建议安装官方 SDK：<span class="mono">pip install anthropic</span>。
      </div>`;
    document.querySelectorAll("[data-on],[data-off],[data-cfg]").forEach((b) => {
      b.addEventListener("click", async () => {
        const m = d.list.find((x) => x.id === b.dataset.on || x.id === b.dataset.off || x.id === b.dataset.cfg);
        if (b.dataset.on) {
          if (m.id !== "local-sim" && !m.config.api_key) {
            App.toast("请先完成模型配置（API Key）", "warn");
            return;
          }
          await API.post("/api/ai/models/" + m.id, { enabled: true });
          App.toast(m.name + " 已启用 ✔");
        } else if (b.dataset.off) {
          await API.post("/api/ai/models/" + m.id, { enabled: false });
          App.toast("已停用，将使用本地引擎");
        } else {
          const fields = m.id === "anthropic"
            ? `模型 ID：<input class="input" id="c-model" value="${m.config.model}" placeholder="claude-opus-5">
               <div class="field" style="margin-top:12px"><label>API Key（留空则读取环境变量 ANTHROPIC_API_KEY）</label>
               <input class="input" id="c-key" type="password" placeholder="sk-ant-…"></div>
               <div class="field"><label>max_tokens</label><input class="input" id="c-max" value="${m.config.max_tokens || 2048}"></div>`
            : `<div class="field"><label>Base URL</label><input class="input" id="c-base" value="${m.config.base_url || ""}" placeholder="https://api.deepseek.com/v1"></div>
               <div class="field"><label>模型 ID</label><input class="input" id="c-model" value="${m.config.model || ""}" placeholder="deepseek-chat"></div>
               <div class="field"><label>API Key</label><input class="input" id="c-key" type="password" placeholder="sk-…"></div>
               <div class="field"><label>temperature</label><input class="input" id="c-temp" value="${m.config.temperature ?? 0.3}"></div>`;
          const ok = await App.modal(`<div class="field"><label>${m.name} 配置</label></div>${fields}`,
            { title: "⚙️ 模型配置", okText: "保存配置", onOk(box) {
              const cfg = { model: box.querySelector("#c-model").value.trim() };
              const key = box.querySelector("#c-key").value.trim();
              if (key) cfg.api_key = key;
              if (box.querySelector("#c-base")) cfg.base_url = box.querySelector("#c-base").value.trim();
              if (box.querySelector("#c-max")) cfg.max_tokens = parseInt(box.querySelector("#c-max").value, 10) || 2048;
              if (box.querySelector("#c-temp")) cfg.temperature = parseFloat(box.querySelector("#c-temp").value) || 0.3;
              return API.post("/api/ai/models/" + m.id, { config: cfg });
            }});
          if (ok) App.toast("配置已保存（Key 已加密存储）✔");
        }
        renderModel();
      });
    });
  };

  /* ---------------- Tab 切换 ---------------- */
  const TABS = { chat: renderChat, nl2sql: renderNl2sql, agent: renderAgent,
                 prompt: renderPrompt, kb: renderKb, model: renderModel };
  document.querySelectorAll("#ai-tabs .tab").forEach((t) => {
    t.addEventListener("click", () => {
      document.querySelectorAll("#ai-tabs .tab").forEach((x) => x.classList.toggle("active", x === t));
      body().innerHTML = '<div class="empty">加载中…</div>';
      TABS[t.dataset.tab]().catch((e) => App.toast(e.message, "err"));
    });
  });

  API.get("/api/ai/overview").then((d) => {
    const stats = [
      { label: "在线 Agent", value: d.agents.filter((a) => a.status === "online").length + "/" + d.agents.length, desc: "编排步骤可视化" },
      { label: "知识库文档", value: d.knowledge_count, desc: "RAG 检索源" },
      { label: "Prompt 模板", value: d.prompt_count, desc: "插槽化复用" },
      { label: "今日 Token", value: FMT.int(d.tokens_today), desc: "本地引擎累计" },
    ];
    document.getElementById("ai-stats").innerHTML = stats.map((s, i) => `
      <div class="card kpi-card">
        <div class="kpi-label">${s.label}</div>
        <div class="kpi-value" style="font-size:20px;color:${C.series[i + 1]};-webkit-text-fill-color:${C.series[i + 1]}">${s.value}</div>
        <div class="kpi-delta" style="font-size:10.5px;color:var(--text-3)">${s.desc}</div>
      </div>`).join("");
    renderChat();
  }).catch((e) => App.toast(e.message, "err"));

  return () => {};
});
