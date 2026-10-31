"""Per-session usage report from Claude Code transcripts (read-only).

Usage: python scripts/usage_report.py [N_LATEST=5] [PROJECT_DIR]
Prints, per session and model: requests, cache read/write, output tokens, plus tool and
sub-agent call counts. Compare before/after a task; no cost estimate (prices change).
"""
import collections, glob, json, os, sys

n = int(sys.argv[1]) if len(sys.argv) > 1 else 5
d = sys.argv[2] if len(sys.argv) > 2 else os.path.expanduser("~/.claude/projects/E--SmartApartment")
for f in sorted(glob.glob(os.path.join(d, "*.jsonl")), key=os.path.getmtime)[-n:]:
    use = collections.defaultdict(lambda: [0, 0, 0, 0])
    tools, agents = collections.Counter(), collections.Counter()
    for line in open(f, encoding="utf8"):
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        msg = rec.get("message") or {}
        u = msg.get("usage")
        if rec.get("type") == "assistant" and u and str(msg.get("model", "")).startswith("claude"):
            a = use[msg["model"]]
            a[0] += 1
            a[1] += u.get("cache_read_input_tokens", 0)
            a[2] += u.get("cache_creation_input_tokens", 0)
            a[3] += u.get("output_tokens", 0)
        for b in msg.get("content") if isinstance(msg.get("content"), list) else []:
            if b.get("type") == "tool_use":
                tools[b["name"]] += 1
                if b["name"] in ("Agent", "Task"):
                    agents[b["input"].get("subagent_type")] += 1
    print(f"## {os.path.basename(f)[:8]} {os.path.getsize(f) // 1024} KB")
    for m, (r, cr, cw, o) in use.items():
        print(f"  {m}: req {r}, cacheR {cr / 1e6:.1f}M (avg ctx {cr // max(r, 1) // 1000}K), cacheW {cw // 1000}K, out {o // 1000}K")
    print(f"  Bash {tools['Bash'] + tools['PowerShell']}, agents {dict(agents)}")
