/* API 客户端：统一封装 REST 与 SSE 流式请求。 */
const API = {
  async request(method, path, body) {
    const opts = { method, headers: {} };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(path, opts);
    const data = await res.json();
    if (data.code !== 0) {
      const err = new Error(data.msg || "请求失败");
      err.status = data.code;
      throw err;
    }
    return data.data;
  },
  get(path) { return this.request("GET", path); },
  post(path, body = {}) { return this.request("POST", path, body); },
  del(path) { return this.request("DELETE", path); },

  /* SSE 流式请求（POST body + 事件回调） */
  async sse(path, body, handlers) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.msg || "SSE 连接失败");
      err.status = data.code;
      throw err;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    const dispatch = (event, payload) => {
      const h = handlers[event];
      if (h) h(payload);
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) >= 0) {
        const chunk = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        let event = "message", data = "";
        for (const line of chunk.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (data) {
          try { dispatch(event, JSON.parse(data)); } catch (e) { dispatch(event, data); }
        }
      }
    }
  },

  /* 长连接 SSE（EventSource 等价，支持 POST 用不了，GET 直接传） */
  eventStream(path, handlers) {
    const es = new EventSource(path);
    for (const [ev, h] of Object.entries(handlers)) {
      es.addEventListener(ev, (e) => {
        try { h(JSON.parse(e.data)); } catch (_) { h(e.data); }
      });
    }
    es.onerror = () => {};
    return es;
  },
};
