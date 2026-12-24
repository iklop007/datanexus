# -*- coding: utf-8 -*-
"""可插拔真实大模型适配层。

- 优先使用官方 `anthropic` SDK（若已安装 `pip install anthropic`）；
- 未安装 SDK 时回退到标准库 urllib 直连 Messages API（OpenAI 兼容协议同理）；
- 全部失败时返回 None，由上层回退到本地模拟引擎，保证演示永不断链。

Anthropic Messages API 要点（2026 年口径）：
- 模型 ID 使用 `claude-opus-5`（默认）；`claude-sonnet-5` / `claude-haiku-4-5` 可选；
- 请求参数不含 temperature/top_p（当前模型已移除采样参数）；
- thinking 参数可省略（默认自适应思考）；响应 content 为分块数组，按 type=="text" 取文本。
"""
import json
import os
import urllib.error
import urllib.request

ANTHROPIC_URL = "https://api.anthropic.com/v1/messages"
TIMEOUT = 30


def _extract_anthropic_text(resp):
    blocks = resp.get("content", [])
    return "\n".join(b.get("text", "") for b in blocks if b.get("type") == "text")


def call_anthropic(model, api_key, messages, max_tokens=2048, system=None):
    """调用 Anthropic Messages API。成功返回文本，失败抛出异常。"""
    payload = {"model": model, "max_tokens": max_tokens, "messages": messages}
    if system:
        payload["system"] = system
    # 优先官方 SDK
    try:
        import anthropic  # noqa: F401  官方 SDK（可选安装）
        client = anthropic.Anthropic(api_key=api_key or None)
        resp = client.messages.create(**payload)
        return _extract_anthropic_text(resp.to_dict() if hasattr(resp, "to_dict") else resp)
    except ImportError:
        pass
    # 标准库直连回退
    req = urllib.request.Request(
        ANTHROPIC_URL, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json",
                 "x-api-key": api_key,
                 "anthropic-version": "2023-06-01"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return _extract_anthropic_text(json.loads(r.read().decode("utf-8")))


def call_openai_compatible(base_url, api_key, model, messages, max_tokens=2048, temperature=None):
    """调用任意 OpenAI 兼容服务（DeepSeek / Qwen / GLM 等）。"""
    url = base_url.rstrip("/") + "/chat/completions"
    payload = {"model": model, "max_tokens": max_tokens,
               "messages": [{"role": m["role"], "content": m["content"]} for m in messages]}
    if temperature is not None:
        payload["temperature"] = temperature
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json",
                 "Authorization": "Bearer " + api_key})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        data = json.loads(r.read().decode("utf-8"))
        return data["choices"][0]["message"]["content"]


def call_llm(store, messages, system=None):
    """按模型配置路由调用。失败返回 (None, error)。"""
    for model_cfg in store.get("models", []):
        if not model_cfg.get("enabled") or model_cfg["id"] == "local-sim":
            continue
        cfg = model_cfg.get("config", {})
        api_key = cfg.get("api_key") or os.environ.get(
            "ANTHROPIC_API_KEY" if model_cfg["id"] == "anthropic" else "LLM_API_KEY", "")
        if not api_key:
            continue
        try:
            if model_cfg["id"] == "anthropic":
                text = call_anthropic(cfg.get("model", "claude-opus-5"), api_key,
                                      messages, cfg.get("max_tokens", 2048), system)
            else:
                text = call_openai_compatible(cfg.get("base_url", ""), api_key,
                                              cfg.get("model", ""), messages,
                                              cfg.get("max_tokens", 2048),
                                              cfg.get("temperature"))
            model_cfg["metrics"]["calls_today"] = model_cfg["metrics"].get("calls_today", 0) + 1
            store.set("models", store.get("models", []))
            return model_cfg["name"] + " · " + cfg.get("model", ""), text
        except (urllib.error.URLError, urllib.error.HTTPError, OSError, ValueError) as e:
            return None, "模型调用失败：%s" % e
    return None, "未启用任何真实模型（在 AI 工作台 → 模型接入 配置）"


def streaming_generator(store, messages, system=None):
    """流式生成器：真实模型失败时回退本地引擎的伪流式输出。"""
    provider, text = call_llm(store, messages, system)
    if text and provider:
        for chunk in text.split("\n"):
            yield chunk + "\n"
        return
    # 本地引擎的流式输出由 ai.py 直接处理（此处兜底一个简单分块）
    for chunk in _chunk_text("（本地引擎）正在检索知识库并组织回答…"):
        yield chunk


def _chunk_text(text, size=4):
    for i in range(0, len(text), size):
        yield text[i:i + size]
