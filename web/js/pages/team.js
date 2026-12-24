/* 团队管理：成员 / 任务看板（拖拽）/ 方案评审 / 人才培养 / 分享排班 */
App.register("team", (el) => {
  el.innerHTML = `
    <div class="tabs" id="tm-tabs">
      <div class="tab active" data-tab="board">📋 任务看板</div>
      <div class="tab" data-tab="members">👥 团队成员</div>
      <div class="tab" data-tab="review">📑 方案评审</div>
      <div class="tab" data-tab="growth">🌱 人才培养</div>
    </div>
    <div id="tm-body"></div>`;

  let data = null;
  const body = () => document.getElementById("tm-body");
  const load = async () => {
    data = await API.get("/api/team/overview");
    renderBoard();
  };

  /* ---------------- 任务看板 ---------------- */
  const COLS = [
    { id: "todo", name: "待办", color: "#5d6a82" },
    { id: "doing", name: "进行中", color: "#3987e5" },
    { id: "review", name: "评审中", color: "#c98500" },
    { id: "done", name: "已完成", color: "#0ca30c" },
  ];

  const renderBoard = () => {
    const members = data.members;
    const ownerName = (id) => {
      const m = members.find((x) => x.id === id);
      return m ? m.name : "未分配";
    };
    body().innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
        <div style="font-size:12px;color:var(--text-2)">
          共 ${data.tasks.length} 个任务 · 拖拽卡片改变状态（自动持久化）
          <span style="color:var(--text-3)">· 值班：本周 <b style="color:var(--text)">${data.oncall[0].primary}</b> 主值 / ${data.oncall[0].backup} 备值</span>
        </div>
        <button class="btn primary sm" id="tm-new-task">+ 新建任务</button>
      </div>
      <div class="kanban">
        ${COLS.map((c) => `
          <div class="kb-col" data-col="${c.id}">
            <div class="kb-head"><i style="width:8px;height:8px;border-radius:50%;background:${c.color}"></i>
              ${c.name}<span class="cnt">${data.tasks.filter((t) => t.status === c.id).length}</span></div>
            ${data.tasks.filter((t) => t.status === c.id).map((t) => `
              <div class="kb-card" draggable="true" data-id="${t.id}">
                <div class="k-title">${t.title}</div>
                <div class="k-meta">
                  <span class="pri ${t.priority}">${t.priority}</span>
                  <span>${t.project}</span>
                  <span>👤 ${ownerName(t.owner_id)}</span>
                  <span style="margin-left:auto">${t.due}</span>
                </div>
              </div>`).join("") || '<div class="empty" style="padding:18px 0;font-size:11px">拖拽到此</div>'}
          </div>`).join("")}
      </div>`;

    /* 拖拽逻辑 */
    let dragId = null;
    document.querySelectorAll(".kb-card").forEach((card) => {
      card.addEventListener("dragstart", (e) => {
        dragId = card.dataset.id;
        card.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
      });
      card.addEventListener("dragend", () => {
        card.classList.remove("dragging");
        document.querySelectorAll(".kb-col").forEach((c) => c.classList.remove("dragover"));
      });
    });
    document.querySelectorAll(".kb-col").forEach((col) => {
      col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("dragover"); });
      col.addEventListener("dragleave", () => col.classList.remove("dragover"));
      col.addEventListener("drop", async (e) => {
        e.preventDefault();
        col.classList.remove("dragover");
        if (!dragId) return;
        const task = data.tasks.find((t) => t.id === dragId);
        if (!task || task.status === col.dataset.col) return;
        const r = await API.post(`/api/team/tasks/${dragId}/move`, { status: col.dataset.col });
        task.status = col.dataset.col;
        App.toast(`任务已移至「${r.label}」✔`);
        renderBoard();
      });
    });

    document.getElementById("tm-new-task").addEventListener("click", async () => {
      const ok = await App.modal(`
        <div class="field"><label>任务标题 <span class="req">*</span></label><input class="input" id="f-title" placeholder="例如：营销域数仓模型评审"></div>
        <div class="grid g2">
          <div class="field"><label>优先级</label>
            <select class="select" id="f-pri"><option>P2</option><option>P1</option><option>P0</option></select></div>
          <div class="field"><label>负责人</label>
            <select class="select" id="f-owner">${data.members.map((m) => `<option value="${m.id}">${m.name}</option>`).join("")}</select></div>
        </div>
        <div class="grid g2">
          <div class="field"><label>截止日期</label><input class="input" id="f-due" type="date" value="2027-01-15"></div>
          <div class="field"><label>关联项目</label>
            <select class="select" id="f-proj"><option>数仓建设</option><option>实时计算</option><option>指标平台</option><option>稳定性</option><option>AI 赋能</option><option>团队管理</option></select></div>
        </div>
      `, { title: "新建任务", okText: "创建", onOk(box) {
        const title = box.querySelector("#f-title").value.trim();
        if (!title) { App.toast("任务标题必填", "err"); return false; }
        return API.post("/api/team/tasks", {
          title, priority: box.querySelector("#f-pri").value,
          owner_id: box.querySelector("#f-owner").value,
          due: box.querySelector("#f-due").value,
          project: box.querySelector("#f-proj").value,
        });
      }});
      if (ok) { App.toast("任务已创建 ✔"); load(); }
    });
  };

  /* ---------------- 团队成员 ---------------- */
  const renderMembers = () => {
    body().innerHTML = `
      <div class="grid g3">
        ${data.groups.map((g) => `
          <div class="card">
            <div class="card-title">${g.name} <span class="sub">组长：${g.lead} · ${g.count} 人</span></div>
            <div style="font-size:11.5px;color:var(--text-3);margin-bottom:12px">🎯 ${g.focus}</div>
            ${data.members.filter((m) => m.group === g.name).map((m) => `
              <div class="member-card" style="margin-bottom:10px">
                <div class="mb-head">
                  <div class="mb-avatar" style="background:linear-gradient(135deg,${m.color},${m.color}99)">${m.name[0]}</div>
                  <div>
                    <div class="mb-name">${m.name} <span class="tag tag-gray" style="margin-left:4px">${m.level}</span></div>
                    <div class="mb-title">${m.title} · 司龄 ${m.years} 年</div>
                  </div>
                </div>
                <div class="mb-skills">${m.skills.map((s) => `<span class="tag tag-info">${s}</span>`).join("")}</div>
                <div style="font-size:11px;color:var(--text-3);margin-top:8px;line-height:1.6">${m.desc}</div>
                <div style="margin-top:8px">
                  <div class="bar-label"><span>当前负载（${m.load} 个任务）</span><span>${m.load * 20}%</span></div>
                  <div class="progress thin"><i style="width:${m.load * 20}%"></i></div>
                </div>
              </div>`).join("")}
          </div>`).join("")}
      </div>`;
  };

  /* ---------------- 方案评审 ---------------- */
  const renderReview = () => {
    const authorName = (id) => { const m = data.members.find((x) => x.id === id); return m ? m.name : id; };
    body().innerHTML = `
      <div class="card-title">设计评审 <span class="sub">方案评审与意见跟踪</span></div>
      <div class="grid g2" style="margin-top:12px">
        ${data.reviews.map((r) => `
          <div class="review-card">
            <div class="rv-title">${r.title} ${H.statusTag(r.status)}
              <span style="margin-left:auto;font-size:11px;color:var(--text-3)">${r.date} · ${authorName(r.author_id)} 提交</span>
            </div>
            <div class="rv-doc">${r.doc}</div>
            <div style="font-size:11px;color:var(--text-3);margin-top:6px">
              评审人：${r.reviewers.map(authorName).join("、")}
            </div>
            <div class="rv-comments">
              ${r.comments.map((c) => `<div class="rv-comment">💬 <b>${authorName(c.who)}</b>：${c.text}</div>`).join("")
                || '<div class="rv-comment" style="color:var(--text-3)">暂无评审意见</div>'}
            </div>
            <div style="margin-top:9px;display:flex;gap:8px">
              <input class="input" placeholder="补充评审意见…" data-rv-id="${r.id}" style="flex:1">
              <button class="btn sm" data-rv-submit="${r.id}">发表</button>
              ${r.status === "评审中" ? `<button class="btn sm primary" data-rv-pass="${r.id}">通过</button>` : ""}
              ${r.status === "待评审" ? `<button class="btn sm primary" data-rv-start="${r.id}">开始评审</button>` : ""}
            </div>
          </div>`).join("")}
      </div>`;
    document.querySelectorAll("[data-rv-submit]").forEach((b) => {
      b.addEventListener("click", async () => {
        const inp = document.querySelector(`[data-rv-id="${b.dataset.rvSubmit}"]`);
        const text = inp.value.trim();
        if (!text) { App.toast("请输入评审意见", "err"); return; }
        await API.post("/api/team/reviews/" + b.dataset.rvSubmit + "/comment", { text });
        App.toast("意见已发表 ✔");
        inp.value = "";
        renderReview();
      });
    });
    document.querySelectorAll("[data-rv-pass],[data-rv-start]").forEach((b) => {
      b.addEventListener("click", async () => {
        const to = b.dataset.rvPass ? "已通过" : "评审中";
        await API.post("/api/team/reviews/" + (b.dataset.rvPass || b.dataset.rvStart) + "/status", { status: to });
        App.toast("评审状态更新：→ " + to);
        load();
      });
    });
  };

  /* ---------------- 人才培养 ---------------- */
  const renderGrowth = () => {
    const memberName = (id) => { const m = data.members.find((x) => x.id === id); return m ? m.name : id; };
    body().innerHTML = `
      <div class="grid g2">
        ${data.growth.map((g) => `
          <div class="review-card">
            <div class="rv-title">${memberName(g.member_id)}
              <span class="tag tag-violet">导师：${g.mentor}</span>
              <span style="margin-left:auto;font-size:12px;color:var(--brand)">${g.progress}%</span>
            </div>
            <div style="font-size:11.5px;color:var(--text-2);margin:8px 0">🎯 ${g.goal}</div>
            <div class="progress"><i style="width:${g.progress}%"></i></div>
            <div style="margin-top:10px">
              ${g.milestones.map((m2) => `
                <div style="font-size:11.5px;padding:4px 0;color:${m2.done ? "var(--ok)" : "var(--text-3)"}">
                  ${m2.done ? "✅" : "⬜"} ${m2.name}</div>`).join("")}
            </div>
          </div>`).join("")}
        <div class="review-card">
          <div class="rv-title">📣 内部分享</div>
          ${data.shares.map((s) => `
            <div style="padding:9px 0;border-bottom:1px dashed var(--border-soft)">
              <div style="font-size:12.3px;color:var(--text)">${s.title}</div>
              <div style="font-size:10.5px;color:var(--text-3);margin-top:3px">
                ${memberName(s.speaker_id)} · ${s.date} · ${s.attendees || 0} 人参加 ${H.statusTag(s.status)}</div>
            </div>`).join("")}
          <div style="font-size:11px;color:var(--text-3);margin-top:10px;line-height:1.8">
            💡 培养机制：导师制 + 里程碑跟踪 + 定期技术分享 + 评审主讲人轮换，
            覆盖「建模方法论 → 性能调优 → 架构全局视角 → AI 工程化」能力路径。
          </div>
        </div>
      </div>`;
  };

  const TABS = { board: renderBoard, members: renderMembers, review: renderReview, growth: renderGrowth };
  document.querySelectorAll("#tm-tabs .tab").forEach((t) => {
    t.addEventListener("click", () => {
      document.querySelectorAll("#tm-tabs .tab").forEach((x) => x.classList.toggle("active", x === t));
      body().innerHTML = '<div class="empty">加载中…</div>';
      TABS[t.dataset.tab]();
    });
  });

  load().catch((e) => App.toast(e.message, "err"));
  return () => {};
});
