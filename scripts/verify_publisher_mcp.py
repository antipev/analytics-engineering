#!/usr/bin/env python3
"""
Verify the deployed Malloy Publisher MCP natively (no custom RAG dependency).

Checks, against a running Publisher URL:
  * /context/healthz reports healthy package coverage
  * MCP tools/list advertises the native Publisher tools
  * every package's default skill is advertised and fetchable via get_skill
  * get_context enumerates the expected measures from layered models
  * list_reports includes the package README.malloy report
  * named skill set + workflow are served (subscription_b2b)
  * sample read-only execute_query calls return data

Stdlib only; usage:
    python3 scripts/verify_publisher_mcp.py --base-url https://...
"""

import argparse
import json
import sys
import urllib.error
import urllib.request


def parse_body(raw: str) -> dict:
    raw = (raw or "").strip()
    try:
        return json.loads(raw)
    except Exception:
        pass
    payload = None
    for line in raw.splitlines():
        line = line.strip()
        if line.startswith("data:"):
            chunk = line[5:].strip()
            if chunk and chunk != "[DONE]":
                try:
                    payload = json.loads(chunk)
                except Exception:
                    continue
    if payload is None:
        raise ValueError(f"unparseable response: {raw[:300]}")
    return payload


def rpc(base_url: str, method: str, params: dict | None = None, timeout: float = 120.0) -> dict:
    payload = {"jsonrpc": "2.0", "id": 1, "method": method}
    if params is not None:
        payload["params"] = params
    req = urllib.request.Request(
        base_url.rstrip("/") + "/mcp",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json, text/event-stream"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return parse_body(resp.read().decode("utf-8", "replace"))


def tool(base_url: str, name: str, arguments: dict | None = None, timeout: float = 120.0):
    doc = rpc(base_url, "tools/call", {"name": name, "arguments": arguments or {}}, timeout)
    if isinstance(doc, dict) and doc.get("error"):
        raise RuntimeError(f"{name} JSON-RPC error: {json.dumps(doc['error'])[:300]}")
    result = doc.get("result") or {}
    if result.get("isError"):
        raise RuntimeError(f"{name} tool error: {json.dumps(result)[:300]}")
    texts = []
    for item in result.get("content") or []:
        if item.get("type") == "text":
            texts.append(item.get("text", ""))
        elif item.get("type") == "resource":
            texts.append((item.get("resource") or {}).get("text", ""))
    text = "\n".join(t for t in texts if t).strip()
    try:
        return json.loads(text)
    except Exception:
        return {"raw": text}


def http_json(url: str, timeout: float = 60.0):
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return parse_body(resp.read().decode("utf-8", "replace"))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base-url", default=__import__("os").environ.get("SERVICE_URL", ""))
    args = ap.parse_args()
    base = args.base_url.rstrip("/")
    if not base:
        ap.error("--base-url is required (or set SERVICE_URL)")

    failures = []

    def check(label: str, fn):
        try:
            detail = fn()
            print(f"✅ {label}" + (f" — {detail}" if detail else ""))
        except Exception as exc:
            failures.append((label, str(exc)))
            print(f"❌ {label} — {exc}")

    # 1. Health endpoint (startup probe / proxy health)
    def health():
        d = http_json(base + "/context/healthz")
        if d.get("status") != "ok" or d.get("missing"):
            raise AssertionError(f"unhealthy: {json.dumps(d)[:300]}")
        return f"status={d.get('status')} contexts={d.get('contexts_indexed')}/{d.get('contexts_expected')}"

    check("health /context/healthz", health)

    # 2. Native MCP tools
    tools_holder = {}

    def tools_list():
        d = rpc(base, "tools/list", {})
        names = {t.get("name") for t in (d.get("result") or {}).get("tools", [])}
        required = {
            "get_context",
            "execute_query",
            "get_skill",
            "get_skill_set",
            "get_workflow",
            "list_reports",
            "get_status",
            "list_packages",
            "compile_model",
            "reload_package",
        }
        missing = sorted(required - names)
        if missing:
            raise AssertionError(f"missing required tools: {missing}")
        tools_holder["names"] = sorted(names)
        return f"{len(names)} tools including native context/skills/workflow/reports"

    check("MCP tools/list", tools_list)

    # 3. Discover deployed packages/environment
    packages_holder = {}

    def list_packages():
        d = tool(base, "list_packages")
        envs = d.get("environments") or []
        found = {}
        env_name = None
        for env in envs:
            for pkg in env.get("packages") or []:
                name = pkg.get("name")
                if name in {"comics", "jaffle_shop", "subscription_b2b"}:
                    found[name] = env.get("name")
                    env_name = env_name or env.get("name")
        missing = sorted({"comics", "jaffle_shop", "subscription_b2b"} - set(found))
        if missing:
            raise AssertionError(f"missing packages: {missing}")
        if len(set(found.values())) != 1:
            raise AssertionError(f"packages not in one environment: {found}")
        packages_holder.update({"env": env_name, "packages": sorted(found)})
        return f"env={env_name} packages={sorted(found)}"

    check("list_packages", list_packages)

    env = packages_holder.get("env", "workspace")
    scope = lambda pkg: [{"environment": env, "package": pkg}]

    # 4. Package skills (default set)
    required_skills = {
        "comics": "comics-model",
        "jaffle_shop": "jaffle-shop-model",
        "subscription_b2b": "subscription-b2b-model",
    }
    for pkg, skill_name in required_skills.items():
        def skill_check(pkg=pkg, skill_name=skill_name):
            listing = tool(base, "get_skill", {"scopes": scope(pkg)})
            found = {
                s.get("name"): s.get("origin")
                for s in (listing.get("availableSkills") or [])
                if s.get("origin") == "package"
            }
            if skill_name not in found:
                raise AssertionError(f"package skill '{skill_name}' not advertised; found {sorted(found)}")
            fetched = tool(base, "get_skill", {"skill_name": skill_name, "scopes": scope(pkg)})
            skill = fetched.get("skill") or {}
            content = skill.get("content") or ""
            if len(content) < 100:
                raise AssertionError(f"skill '{skill_name}' content empty/short ({len(content)} chars)")
            mermaid = content.count("```mermaid")
            if mermaid < 1:
                raise AssertionError(f"skill '{skill_name}' missing Mermaid diagram(s)")
            return f"{skill_name} ({len(content)} chars, {mermaid} Mermaid blocks)"

        check(f"get_skill {pkg}", skill_check)

    # 5. Model context — all expected measures from layered models
    context_expectations = {
        "comics": ("comics_explore", ["Comic_Count"]),
        "jaffle_shop": ("cafe_bridge_explore", ["cafe_orders.Total_Revenue"]),
        "subscription_b2b": (
            "subscription_b2b_account_revenue_explore",
            ["Total_Annual_Recurring_Revenue_USD"],
        ),
    }
    for pkg, (source, required_measures) in context_expectations.items():
        def context_check(pkg=pkg, source=source, required_measures=required_measures):
            r = tool(
                base,
                "get_context",
                {
                    "scopes": [{"environment": env, "package": pkg, "source": source}],
                    "search_targets": [{"target_type": "measure"}],
                },
            )
            entities = (r.get("sources") or [{}])[0].get("entities") or []
            names = {e.get("name") for e in entities if e.get("entity_type") == "measure"}
            missing = [m for m in required_measures if m not in names]
            if missing:
                raise AssertionError(f"missing measures {missing}; got {sorted(names)[:20]}")
            return f"{source}: expected measures present ({len(names)} measures listed)"

        check(f"get_context {pkg}", context_check)

    # 6. All expected columns/fields can be enumerated for each source
    source_field_expectations = {
        ("comics", "comics_explore"): {"measure": 1, "dimension": 1},
        ("jaffle_shop", "cafe_bridge_explore"): {"measure": 1, "dimension": 1, "join": 1},
        ("subscription_b2b", "subscription_b2b_account_revenue_explore"): {"measure": 1, "dimension": 1, "join": 1},
    }
    for (pkg, source), minimum in source_field_expectations.items():
        def fields_check(pkg=pkg, source=source, minimum=minimum):
            targets = [{"target_type": t} for t in minimum]
            r = tool(
                base,
                "get_context",
                {
                    "scopes": [{"environment": env, "package": pkg, "source": source}],
                    "search_targets": targets,
                },
            )
            entities = (r.get("sources") or [{}])[0].get("entities") or []
            counts = {}
            for e in entities:
                t = e.get("entity_type", "unknown")
                counts[t] = counts.get(t, 0) + 1
            short = {t: counts.get(t, 0) for t, n in minimum.items() if counts.get(t, 0) < n}
            if short:
                raise AssertionError(f"incomplete enumeration {counts}")
            return ", ".join(f"{t}={n}" for t, n in sorted(counts.items()))

        check(f"get_context full {pkg}/{source}", fields_check)

    # 7. Package README reports
    for pkg in ["comics", "jaffle_shop", "subscription_b2b"]:
        def reports_check(pkg=pkg):
            d = tool(base, "list_reports", {"environmentName": env, "packageName": pkg})
            paths = {r.get("path") for r in (d.get("reports") or [])}
            if "README.malloy" not in paths:
                raise AssertionError(f"README.malloy not in list_reports: {sorted(paths)}")
            return f"README.malloy present ({len(paths)} report(s))"

        check(f"list_reports {pkg}", reports_check)

    # 8. Named skill set + workflow (subscription_b2b)
    def workflow_check():
        ss = tool(base, "get_skill_set", {"scopes": scope("subscription_b2b")})
        set_names = {s.get("name") for s in (ss.get("availableSkillSets") or [])}
        if not {"default", "analyst"}.issubset(set_names):
            raise AssertionError(f"skill sets missing: {sorted(set_names)}")
        wl = tool(base, "get_workflow", {"scopes": scope("subscription_b2b")})
        wf_names = {w.get("name") for w in (wl.get("availableWorkflows") or [])}
        if "revenue-review" not in wf_names:
            raise AssertionError(f"workflow revenue-review missing: {sorted(wf_names)}")
        wf = tool(
            base,
            "get_workflow",
            {"workflow": "revenue-review", "scopes": scope("subscription_b2b")},
        )
        workflow = wf.get("workflow") or {}
        if not workflow.get("instructions") or not workflow.get("skillSets"):
            raise AssertionError("revenue-review workflow missing instructions or skill sets")
        return f"analyst/default sets; workflow revenue-review ({len(workflow.get('instructions', ''))} instr chars)"

    check("get_skill_set + get_workflow subscription_b2b", workflow_check)

    # 9. Read-only query verification
    query_checks = [
        ("comics", {"query": "run: comics_explore -> { aggregate: Comic_Count }"}, ["Comic_Count"]),
        (
            "jaffle_shop",
            {
                "query": "run: cafe_bridge_explore -> { where: Stage = 'cafe_orders'; aggregate: cafe_orders.Total_Revenue }"
            },
            ["Total_Revenue"],
        ),
        (
            "subscription_b2b",
            {
                "queryName": "Question_3_Active_Customer_Counts",
                "sourceName": "subscription_b2b_subscription_lines_daily_explore",
            },
            ["Active_Paying_Customers", "Active_Customers_In_Service"],
        ),
    ]
    for pkg, extra, required_cols in query_checks:
        def query_check(pkg=pkg, extra=extra, required_cols=required_cols):
            args = {"environmentName": env, "packageName": pkg, "modelPath": "index.malloy", **extra}
            d = tool(base, "execute_query", args)
            rows = d.get("rows") or []
            if not rows:
                raise AssertionError("execute_query returned no rows")
            missing = [c for c in required_cols if c not in rows[0]]
            if missing:
                raise AssertionError(f"missing columns {missing}; got {list(rows[0])}")
            return f"{len(rows)} row(s): " + ", ".join(f"{c}={rows[0][c]}" for c in required_cols)

        check(f"execute_query {pkg}", query_check)

    print("-" * 78)
    if failures:
        print(f"FAILED {len(failures)} check(s):")
        for label, err in failures:
            print(f"  - {label}: {err}")
        return 1
    print("ALL NATIVE PUBLISHER MCP CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(main())
