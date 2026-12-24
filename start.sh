#!/usr/bin/env bash
# DataNexus 数据中台 · 一键启动脚本
cd "$(dirname "$0")"

PORT="${1:-8765}"

command -v python3 >/dev/null 2>&1 || { echo "❌ 未找到 python3（需要 Python 3.8+）"; exit 1; }

echo "🚀 正在启动 DataNexus 数据中台（端口 $PORT）…"

# 服务就绪后自动打开浏览器（前台运行服务，Ctrl+C 停止）
( for i in $(seq 1 40); do
    if curl -s -o /dev/null "http://127.0.0.1:$PORT/api/overview"; then
      ( open "http://127.0.0.1:$PORT" 2>/dev/null || xdg-open "http://127.0.0.1:$PORT" 2>/dev/null ) &
      exit 0
    fi
    sleep 0.5
  done
  echo "⚠️ 服务启动超时，请检查日志"
) &

exec python3 server/main.py "$PORT"
