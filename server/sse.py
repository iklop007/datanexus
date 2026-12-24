# -*- coding: utf-8 -*-
"""SSE (Server-Sent Events) 工具。

演示版用标准库裸写 SSE，对应生产环境中 Kafka -> WebSocket/SSE 网关的
实时推送链路。客户端以 EventSource 订阅，用于实时大屏与智能助手流式输出。
"""
import json
import queue


def open_stream(handler):
    """发送 SSE 响应头，返回可写句柄。"""
    handler.send_response(200)
    handler.send_header("Content-Type", "text/event-stream; charset=utf-8")
    handler.send_header("Cache-Control", "no-cache")
    handler.send_header("Connection", "keep-alive")
    handler.send_header("X-Accel-Buffering", "no")
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.end_headers()
    return handler.wfile


def send(wfile, event, data):
    """发送一条事件。data 为可 JSON 序列化对象。"""
    payload = json.dumps(data, ensure_ascii=False)
    wfile.write(("event: %s\ndata: %s\n\n" % (event, payload)).encode("utf-8"))
    wfile.flush()


def heartbeat(wfile, seq):
    send(wfile, "ping", {"seq": seq})


class Broker:
    """进程内发布订阅中心：模拟器生产快照，SSE 连接消费。"""

    def __init__(self):
        self._subs = []
        self._lock = __import__("threading").RLock()

    def subscribe(self):
        q = queue.Queue(maxsize=64)
        with self._lock:
            self._subs.append(q)
        return q

    def unsubscribe(self, q):
        with self._lock:
            if q in self._subs:
                self._subs.remove(q)

    def publish(self, event, data):
        with self._lock:
            subs = list(self._subs)
        for q in subs:
            try:
                q.put_nowait((event, data))
            except queue.Full:
                pass  # 慢消费者丢弃旧帧，保证实时性

    @property
    def subscriber_count(self):
        return len(self._subs)
