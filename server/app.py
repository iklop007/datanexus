# -*- coding: utf-8 -*-
"""HTTP 应用框架：线程化服务器、REST 路由、SSE、静态资源。

演示版基于 Python 标准库实现（零第三方依赖，`python3 server/main.py` 即可运行）。
生产架构中对应 Spring Cloud Gateway + 各微服务的 Web 层职责（见 README）。
"""
import json
import re
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

WEB_DIR = Path(__file__).resolve().parent.parent / "web"

MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".map": "application/json",
}


class ApiError(Exception):
    """业务异常：直接映射为 HTTP 错误响应。"""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def ok(data=None, msg="ok"):
    return {"code": 0, "msg": msg, "data": data}


# --------------------------------------------------------------------- 路由
def _compile(pattern):
    names, rx = [], "^"
    for seg in pattern.split("/"):
        if not seg:
            continue
        if seg.startswith(":"):
            names.append(seg[1:])
            rx += "/([^/]+)"
        elif seg == "*":
            rx += "/.*"
        else:
            rx += "/" + re.escape(seg)
    return names, rx + "$"


class Router:
    def __init__(self):
        self._routes = []  # (method, compiled_regex, handler, param_names)

    def add(self, method, pattern, handler):
        names, rx = _compile(pattern)
        self._routes.append((method.upper(), re.compile(rx), handler, names))

    def match(self, method, path):
        for m, rx, handler, names in self._routes:
            if m != method:
                continue
            mm = rx.match(path)
            if mm:
                return handler, dict(zip(names, mm.groups()))
        return None, None


router = Router()
store = None    # 由 main 注入
sim = None      # 由 main 注入


def route(method, pattern):
    def deco(fn):
        router.add(method, pattern, fn)
        return fn
    return deco


# ------------------------------------------------------------------ 请求上下文
class Ctx:
    __slots__ = ("params", "query", "json", "body", "path")

    def __init__(self, path, params, query, body):
        self.path = path
        self.params = params
        self.query = query
        self.body = body
        try:
            self.json = json.loads(body) if body else {}
        except json.JSONDecodeError:
            self.json = {}

    def q(self, name, default=None):
        v = self.query.get(name, default)
        return v if v is not None else default


def make_handler():
    class AppHandler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "DataNexus/1.0"

        # ---- 日志静默（由 access log 模块可选输出）
        def log_message(self, fmt, *args):
            pass

        # ------------------------------------------------------------ 分发
        def do_GET(self):
            self._dispatch("GET")

        def do_POST(self):
            self._dispatch("POST")

        def do_PUT(self):
            self._dispatch("PUT")

        def do_DELETE(self):
            self._dispatch("DELETE")

        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")
            self.end_headers()

        def _dispatch(self, method):
            parsed = urlparse(self.path)
            path = parsed.path

            # 静态资源
            if method == "GET" and not path.startswith("/api/"):
                return self._serve_static(path)

            # API
            handler, params = router.match(method, path)
            if handler is None:
                return self._send_json({"code": 404, "msg": "接口不存在: " + path}, 404)

            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length).decode("utf-8", "replace") if length else ""
            qs = {k: (v[0] if len(v) == 1 else v) for k, v in parse_qs(parsed.query).items()}
            ctx = Ctx(path, params, qs, body)

            try:
                result = handler(ctx, self)
                if result is not None:  # SSE 等流式 handler 自行接管响应
                    self._send_json(result)
            except ApiError as e:
                self._send_json({"code": e.status, "msg": e.message}, e.status)
            except Exception:
                traceback.print_exc()
                self._send_json({"code": 500, "msg": "服务内部错误"}, 500)

        # ------------------------------------------------------------ 响应
        def _send_json(self, obj, status=200):
            data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(data)

        # ------------------------------------------------------------ 静态
        def _serve_static(self, path):
            if path in ("/", ""):
                path = "/index.html"
            target = (WEB_DIR / path.lstrip("/")).resolve()
            if not str(target).startswith(str(WEB_DIR.resolve())) or not target.is_file():
                # SPA 回退：未知路径交给 index.html 前端路由处理
                target = WEB_DIR / "index.html"
                if not target.is_file():
                    return self._send_json({"code": 404, "msg": "未找到页面"}, 404)
            data = target.read_bytes()
            ctype = MIME.get(target.suffix.lower(), "application/octet-stream")
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-cache" if target.suffix == ".html" else "max-age=3600")
            self.end_headers()
            self.wfile.write(data)

    return AppHandler


def run_server(port):
    httpd = ThreadingHTTPServer(("0.0.0.0", port), make_handler())
    httpd.daemon_threads = True
    return httpd
