# -*- coding: utf-8 -*-
"""数仓建模 API：分层统计、表目录、表详情、血缘图。"""
import app
from app import route, ok, ApiError

LAYERS = ["ODS", "DWD", "DWS", "ADS"]


@route("GET", "/api/warehouse/stats")
def stats(ctx, conn):
    tables = app.store.get("warehouse_tables", [])
    layer_stats = {}
    for t in tables:
        s = layer_stats.setdefault(t["layer"], {"tables": 0, "size": 0.0, "rows": 0, "quality": []})
        s["tables"] += 1
        s["size"] += t["size_gb"]
        s["rows"] += t["rows"]
        s["quality"].append(t["quality"])
    layers = []
    for name in LAYERS:
        s = layer_stats.get(name)
        if not s:
            continue
        layers.append({"name": name, "tables": s["tables"], "size_gb": round(s["size"], 1),
                       "rows": int(s["rows"]),
                       "quality": round(sum(s["quality"]) / len(s["quality"]), 1)})
    domains = {}
    for t in tables:
        d = domains.setdefault(t["domain"], {"tables": 0, "size": 0.0})
        d["tables"] += 1
        d["size"] += t["size_gb"]
    domain_list = [{"name": k, "tables": v["tables"], "size_gb": round(v["size"], 1)}
                   for k, v in sorted(domains.items(), key=lambda kv: -kv[1]["size"])]
    return ok({"layers": layers, "domains": domain_list})


@route("GET", "/api/warehouse/tables")
def tables(ctx, conn):
    q = (ctx.q("q") or "").strip().lower()
    layer = ctx.q("layer")
    domain = ctx.q("domain")
    rows = app.store.get("warehouse_tables", [])
    live_rows = app.store.live.get("table_rows", {})
    out = []
    for t in rows:
        if layer and t["layer"] != layer:
            continue
        if domain and t["domain"] != domain:
            continue
        if q and q not in (t["name"] + t["cn_name"] + t["desc"] + t["domain"] + t["subject"]).lower():
            continue
        item = {k: t[k] for k in ("id", "name", "cn_name", "layer", "domain", "subject", "engine",
                                  "partition", "size_gb", "quality", "refresh", "owner", "desc")}
        item["rows"] = live_rows.get(t["id"], t["rows"])
        out.append(item)
    return ok({"list": out, "total": len(out)})


@route("GET", "/api/warehouse/tables/:id")
def table_detail(ctx, conn):
    tid = ctx.params["id"]
    t = app.store.find(app.store.get("warehouse_tables", []), "id", tid)
    if not t:
        raise ApiError(404, "表不存在: " + tid)
    live_rows = app.store.live.get("table_rows", {})
    detail = dict(t)
    detail["rows"] = live_rows.get(tid, t["rows"])
    # 血缘（上下游引用解析为表名）
    def resolve(refs):
        out = []
        for r in refs or []:
            node = app.store.find(app.store.get("warehouse_tables", []), "id", r)
            out.append({"id": r, "name": node["cn_name"] if node else r,
                        "layer": node["layer"] if node else "外部"})
        return out
    detail["upstream_nodes"] = resolve(t.get("upstream"))
    detail["downstream_nodes"] = resolve(t.get("downstream"))
    return ok(detail)


@route("GET", "/api/warehouse/lineage/:id")
def lineage(ctx, conn):
    tid = ctx.params["id"]
    tables = app.store.get("warehouse_tables", [])
    t = app.store.find(tables, "id", tid)
    if not t:
        raise ApiError(404, "表不存在: " + tid)
    nodes, edges = [], []

    def add_node(tid2):
        for n in nodes:
            if n["id"] == tid2:
                return
        tt = app.store.find(tables, "id", tid2)
        nodes.append({"id": tid2, "name": tt["cn_name"] if tt else tid2,
                      "layer": tt["layer"] if tt else "外部",
                      "table": tid2})

    def walk_up(tid2, depth=0):
        if depth > 2:
            return
        tt = app.store.find(tables, "id", tid2)
        if not tt:
            return
        for up in tt.get("upstream", []):
            if up.startswith(("MySQL:", "Kafka:")):
                nodes.append({"id": up, "name": up, "layer": "外部", "table": up})
                edges.append({"source": up, "target": tid2})
            else:
                walk_up(up, depth + 1)
                edges.append({"source": up, "target": tid2})

    def walk_down(tid2, depth=0):
        if depth > 2:
            return
        tt = app.store.find(tables, "id", tid2)
        if not tt:
            return
        for dn in tt.get("downstream", []):
            if dn.startswith("数据服务:"):
                nodes.append({"id": dn, "name": dn, "layer": "应用", "table": dn})
                edges.append({"source": tid2, "target": dn})
            else:
                walk_down(dn, depth + 1)
                edges.append({"source": tid2, "target": dn})

    walk_up(tid)
    walk_down(tid)
    add_node(tid)
    # 去重边
    seen, unique_edges = set(), []
    for e in edges:
        key = e["source"] + "->" + e["target"]
        if key not in seen:
            seen.add(key)
            unique_edges.append(e)
    return ok({"nodes": nodes, "edges": unique_edges})
