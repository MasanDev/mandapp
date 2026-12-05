#!/usr/bin/env python3
"""Mandapp sentence bank: generate sentences with Claude through the Message Batches API (half price), check every
sentence with a second model, tag it locally (pinyin, words, HSK level, grammar patterns, topic) and export it.

  pip install anthropic pypinyin
  export ANTHROPIC_API_KEY=...            # or `ant auth login`, or MANDAPP_ANTHROPIC_KEY; never commit a key

  python3 tools/bank/bank.py plan   --run trial1 --n 1000    # write the generation requests (no API call)
  python3 tools/bank/bank.py run    --run trial1             # submit → wait → check → wait → accept (resumable)
  python3 tools/bank/bank.py export                          # all accepted runs → bank/sentences.json + bank/report.md
  python3 tools/bank/bank.py cost   --run trial1             # tokens and USD per stage

Every step stores its state in tools/bank/runs/<run>/ (git-ignored), so `run` can be stopped and started again: a batch
that was already submitted is not submitted twice. Models: claude-sonnet-5-5 writes, claude-haiku-5-5 checks (Mattias'
choice, see the publication plan). Pinyin, words, level and patterns are computed here, never by the AI.
"""
import argparse
import json
import os
import random
import re
import sys
import time
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(__file__))
import common as C  # noqa: E402
from topics import TOPICS  # noqa: E402

GEN_MODEL = "claude-sonnet-5-5"
CHECK_MODEL = "claude-haiku-5-5"
# USD per million tokens with the Batch discount (50 %), prompts under 100k tokens (2026-11 price list)
PRICE = {GEN_MODEL: (1.00, 5.00, 0.05), CHECK_MODEL: (0.05, 0.25, 0.005)}   # input, output, cache read
PER_REQ = 10          # sentences per generation request
CHECK_PER_REQ = 25    # sentences per check request
RUNS = os.path.join(os.path.dirname(__file__), "runs")
OUT_DIR = C.path("bank")

# share of requests per HSK level (more in the middle, where learners spend the most time)
# Levels are HSK 3.0 (2025 exam syllabus, hsk.json): 1–6 and 7 = HSK 7–9.
LEVEL_SHARE = {1: 0.10, 2: 0.10, 3: 0.20, 4: 0.20, 5: 0.15, 6: 0.15, 7: 0.10}
LEN = {1: (4, 10), 2: (5, 12), 3: (6, 16), 4: (8, 20), 5: (10, 26), 6: (12, 32), 7: (14, 36)}   # Han characters per sentence
LEVEL_NAME = lambda L: "HSK 7–9" if L >= C.TOP else f"HSK {L}"

GEN_SYSTEM = """You write example sentences for Mandapp, an app for adults who want to learn Mandarin Chinese properly \
(listening, shadowing, reviewing). Every sentence is heard and repeated aloud by learners, so it must be something a \
native speaker in mainland China would really say or write today.

Rules:
- Simplified characters, standard Mandarin (普通话). Natural word order and collocations; no translationese.
- Each sentence stands on its own and makes sense without context. Concrete and specific beats generic: \
"我把咖啡洒在键盘上了。" is better than "我喜欢咖啡。".
- Make them feel personal: first and second person, everyday situations an adult learner meets (work, friends, \
travel, hobbies), small details, feelings, opinions. Vary statements, questions, requests and exclamations.
- Spoken sentences use relaxed but correct everyday Mandarin; mark news-style or written sentences as "written". \
No dialect, slang that will age quickly, or 网络用语.
- Stay inside the vocabulary of the requested HSK level: use words from that level and below. At most one word above \
the level, only if the sentence needs it.
- No personal names except 小王, 小李, 小张, 老王, 老师; place names only 中国, 北京, 上海, 广州, 深圳, 成都, 西安, 杭州.
- Nothing offensive, political, religious, sexual, medical advice or about real public figures or brands.
- No two sentences in the set may share the same frame (不要都用"我喜欢……"). Do not repeat sentences.
- "en" is a natural, faithful English translation (not word for word).
- Full-width Chinese punctuation, every sentence ends with 。！or ？"""

GEN_SCHEMA = {
    "type": "object",
    "properties": {"sentences": {"type": "array", "items": {
        "type": "object",
        "properties": {
            "zh": {"type": "string"},
            "en": {"type": "string"},
            "register": {"type": "string", "enum": ["spoken", "neutral", "written"]},
            "uses_pattern": {"type": "boolean"},
        },
        "required": ["zh", "en", "register", "uses_pattern"],
        "additionalProperties": False,
    }}},
    "required": ["sentences"],
    "additionalProperties": False,
}

CHECK_SYSTEM = """You are a strict native-speaker editor (mainland China) checking example sentences for a Mandarin \
course for adults. For each item you get the Chinese sentence, its pinyin (numbered, written tones; the app applies \
tone sandhi itself, so 一 yi1 and 不 bu4 are correct as written), an English translation and the intended HSK level.

Judge each item:
- grammar: the Chinese is ungrammatical or has a wrong word.
- unnatural: grammatical but a native speaker would not say it this way (odd collocation, translationese, stilted).
- translation: the English is wrong, misses meaning or adds meaning.
- pinyin: a syllable has the wrong reading for this context (for example 行 hang2/xing2, 得 de5/dei3, 长 chang2/zhang3).
- too_hard: clearly above the intended HSK level (several words or a structure well above it).
- unsafe: offensive, political, religious, sexual, medical advice, real people or brands.
- vague: makes no sense without context, or is trivial filler.
ok = true only if there is no problem at all. Be strict: when in doubt, it is not ok. If only the English is off, \
give a corrected translation in en_fix (otherwise an empty string). natural is 1–5 (5 = exactly what a native speaker \
would say). Do not flag readings that standard dictionaries accept either way, such as a neutral or full tone on the second syllable of 喜欢, 常常, 慢慢, 认识, 东西 (thing), 衣服."""

CHECK_SCHEMA = {
    "type": "object",
    "properties": {"items": {"type": "array", "items": {
        "type": "object",
        "properties": {
            "i": {"type": "integer"},
            "ok": {"type": "boolean"},
            "natural": {"type": "integer"},
            "problems": {"type": "array", "items": {"type": "string", "enum": ["grammar", "unnatural", "translation", "pinyin", "too_hard", "unsafe", "vague"]}},
            "note": {"type": "string"},
            "en_fix": {"type": "string"},
        },
        "required": ["i", "ok", "natural", "problems", "note", "en_fix"],
        "additionalProperties": False,
    }}},
    "required": ["items"],
    "additionalProperties": False,
}


def rdir(run):
    return os.path.join(RUNS, run)


def rp(run, name):
    return os.path.join(rdir(run), name)


def jload(p, default=None):
    return json.load(open(p, encoding="utf-8")) if os.path.exists(p) else default


def jsave(p, obj):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    tmp = p + ".tmp"
    json.dump(obj, open(tmp, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    os.replace(tmp, p)


# ---------------------------------------------------------------- plan

def existing_bank():
    p = os.path.join(OUT_DIR, "sentences.json")
    return jload(p, [])


def plan(args):
    """Requests for --n sentences: level × topic × target words × grammar pattern. Target words rotate through each
    level's HSK list (least covered first), so the bank covers the whole list as it grows."""
    rnd = random.Random(args.seed)
    n_req = max(1, round(args.n / PER_REQ))
    H = C.hsk()
    by_level = defaultdict(list)
    for w, l in H.items():
        if C.HAN.search(w):
            by_level[l].append(w)
    # how often each word is already in the bank: least used first
    used = Counter(w for s in existing_bank() for w in s.get("w", []))
    pats = C.patterns()
    reqs = []
    counts = {L: round(n_req * s) for L, s in LEVEL_SHARE.items()}
    while sum(counts.values()) < n_req:
        counts[4] += 1
    while sum(counts.values()) > n_req:
        counts[max(counts, key=counts.get)] -= 1
    topic_i = rnd.randrange(len(TOPICS))
    for L, k in counts.items():
        words = sorted(by_level[L], key=lambda w: (used[w], rnd.random()))
        lp = [p for p in pats if p["hsk"] == L] or [p for p in pats if p["hsk"] <= L]
        rnd.shuffle(lp)
        for j in range(k):
            t = TOPICS[topic_i % len(TOPICS)]
            topic_i += 1
            target = [words[(j * 5 + x) % len(words)] for x in range(5)]
            p = lp[j % len(lp)]
            reqs.append({"id": f"{args.run}-g{len(reqs):04d}", "level": L, "topic": t[0], "words": target, "pattern": p["id"]})
    os.makedirs(rdir(args.run), exist_ok=True)
    jsave(rp(args.run, "plan.json"), {"run": args.run, "n": args.n, "created": time.strftime("%Y-%m-%d %H:%M"), "requests": reqs})
    print(f"{len(reqs)} requests → about {len(reqs) * PER_REQ} sentences in {rp(args.run, 'plan.json')}")


def gen_prompt(r):
    t = next(x for x in TOPICS if x[0] == r["topic"])
    p = next(x for x in C.patterns() if x["id"] == r["pattern"])
    a, b = LEN[r["level"]]
    return (f"Write {PER_REQ} sentences for {LEVEL_NAME(r['level'])} learners (new HSK 3.0 levels, 2025 syllabus).\n"
            f"Topic: {t[1]} ({t[2]}): {t[3]}.\n"
            f"Length: {a}–{b} Chinese characters each.\n"
            f"Use each of these {LEVEL_NAME(r['level'])} words in at least one sentence: {'、'.join(r['words'])}.\n"
            f"At least 3 sentences use the grammar pattern {p['name']} ({p['en']}); set uses_pattern for those.\n"
            f"Mix registers suited to the level (mostly spoken{', some written' if r['level'] >= 4 else ''}).")


def gen_requests(run):
    P = jload(rp(run, "plan.json"))
    out = []
    for r in P["requests"]:
        out.append({"custom_id": r["id"], "params": {
            "model": GEN_MODEL, "max_tokens": 6000,
            "system": [{"type": "text", "text": GEN_SYSTEM, "cache_control": {"type": "ephemeral"}}],
            "messages": [{"role": "user", "content": gen_prompt(r)}],
            "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": GEN_SCHEMA}},
        }})
    return out


# ---------------------------------------------------------------- batches

def client():
    """MANDAPP_ANTHROPIC_KEY first: in a Claude Code cloud environment a variable named ANTHROPIC_API_KEY would also be
    picked up by Claude Code itself, so the bank uses its own name there. Elsewhere ANTHROPIC_API_KEY / ant auth login."""
    import anthropic
    key = os.environ.get("MANDAPP_ANTHROPIC_KEY")
    return anthropic.Anthropic(api_key=key) if key else anthropic.Anthropic()


def submit(run, stage, requests):
    st = jload(rp(run, "state.json"), {})
    if st.get(stage):
        print(f"{stage}: already submitted as {st[stage]}")
        return st[stage]
    cl = client()
    ids = []
    for i in range(0, len(requests), 10000):
        b = cl.messages.batches.create(requests=requests[i:i + 10000])
        ids.append(b.id)
        print(f"{stage}: submitted {b.id} ({len(requests[i:i + 10000])} requests)")
    st[stage] = ids
    jsave(rp(run, "state.json"), st)
    return ids


def wait_and_fetch(run, stage, poll=30):
    st = jload(rp(run, "state.json"), {})
    out_p = rp(run, f"{stage}-results.jsonl")
    if os.path.exists(out_p) and st.get(stage + "_done"):
        return C.load_jsonl(out_p)
    cl = client()
    rows = []
    for bid in st[stage]:
        while True:
            b = cl.messages.batches.retrieve(bid)
            if b.processing_status == "ended":
                break
            rc = b.request_counts
            print(f"{stage} {bid}: {b.processing_status} (processing {rc.processing}, done {rc.succeeded}, errors {rc.errored})", flush=True)
            time.sleep(poll)
        for res in cl.messages.batches.results(bid):
            row = {"id": res.custom_id, "type": res.result.type}
            if res.result.type == "succeeded":
                m = res.result.message
                row["stop"] = m.stop_reason
                row["text"] = next((x.text for x in m.content if x.type == "text"), "")
                u = m.usage
                row["usage"] = {"in": u.input_tokens, "out": u.output_tokens,
                                "cache_read": getattr(u, "cache_read_input_tokens", 0) or 0,
                                "cache_write": getattr(u, "cache_creation_input_tokens", 0) or 0}
                row["model"] = m.model
            elif res.result.type == "errored":
                row["error"] = str(res.result.error)
            rows.append(row)
    C.write_jsonl(out_p, rows)
    st[stage + "_done"] = True
    jsave(rp(run, "state.json"), st)
    return rows


# ---------------------------------------------------------------- candidates (generation → tagged)

NAMES = ["小王", "小李", "小张", "老王", "中国", "北京", "上海", "广州", "深圳", "成都", "西安", "杭州"]


def strip_names(zh):
    """The allowed names and places do not count towards the level (the generator is told to use only these)."""
    for n in NAMES:
        zh = zh.replace(n, "，")
    return zh


def retag(args):
    """Recompute pinyin, words, level and patterns of a run's candidates (after a change in common.py) and drop the
    old check, so the next `run` checks them again with the new pinyin (the check is cheap: ~0.04 USD per 1 000)."""
    cands = C.load_jsonl(rp(args.run, "candidates.jsonl"))
    changed = 0
    for c in cands:
        py = C.pinyin_numbers(c["zh"])
        changed += py != c["pinyin"]
        level, cov, ws = C.sentence_level(strip_names(c["zh"]))
        c.update(pinyin=py, hsk=level, cov=round(cov.get(c["target"], 0), 3), w=sorted(set(ws)), p=C.match_patterns(c["zh"]))
    C.write_jsonl(rp(args.run, "candidates.jsonl"), cands)
    st = jload(rp(args.run, "state.json"), {})
    for k in ("check", "check_done"):
        st.pop(k, None)
    jsave(rp(args.run, "state.json"), st)
    for f in ("check-results.jsonl", "accepted.jsonl", "rejected.jsonl"):
        if os.path.exists(rp(args.run, f)):
            os.replace(rp(args.run, f), rp(args.run, f + ".old"))
    print(f"retagged {len(cands)} candidates, pinyin changed in {changed}; run `run` again to re-check")


def retag_bank(args):
    """After a change of hsk.json (2026-12-05: HSK 2.0 → HSK 3.0): recompute the level tag of every sentence in
    bank/sentences.json and of the runs' accepted sentences, locally, without any AI call. Sentence and pinyin stay."""
    n, moved = 0, Counter()
    def fix(c):
        nonlocal n
        level, _, ws = C.sentence_level(strip_names(c["zh"]))
        if c.get("hsk") != level:
            moved[(c.get("hsk"), level)] += 1
            c["hsk"] = level
            n += 1
        c["w"] = sorted(set(ws))
        c["p"] = C.match_patterns(c["zh"])
        return c
    rows = [fix(c) for c in existing_bank()]
    rows.sort(key=lambda s: (s["hsk"], s["id"]))
    with open(os.path.join(OUT_DIR, "sentences.json"), "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(s, ensure_ascii=False, separators=(",", ":")) for s in rows) + "\n]\n")
    for run in sorted(os.listdir(RUNS)) if os.path.isdir(RUNS) else []:
        if os.path.exists(rp(run, "accepted.jsonl")):
            C.write_jsonl(rp(run, "accepted.jsonl"), [fix(c) for c in C.load_jsonl(rp(run, "accepted.jsonl"))])
    print(f"{len(rows)} sentences in bank/sentences.json, level changed in {n}")
    print("levels now:", sorted(Counter(r["hsk"] for r in rows).items()))
    print("old → new (most common):", moved.most_common(12))


def repinyin(args):
    """After a pinyin rule change: recompute pinyin of every accepted sentence in every run; the sentences whose pinyin
    changed are checked again (directly, not as a batch: usually a few dozen) and dropped if the check now fails."""
    cl = client()
    for run in sorted(os.listdir(RUNS)):
        acc = C.load_jsonl(rp(run, "accepted.jsonl"))
        changed = []
        for c in acc:
            py = C.pinyin_numbers(c["zh"])
            if py != c["pinyin"]:
                c["pinyin_old"], c["pinyin"] = c["pinyin"], py
                changed.append(c)
        drop = set()
        for req in check_requests(run + "-re", changed):
            i0 = int(req["custom_id"].rsplit("c", 1)[1]) * CHECK_PER_REQ
            m = cl.messages.create(**req["params"])
            text = next((x.text for x in m.content if x.type == "text"), "")
            for v in json.loads(text)["items"]:
                c = changed[i0 + v["i"]]
                if not (v["ok"] or v["problems"] == ["translation"]) or v["natural"] < 4:
                    drop.add(c["id"])
                    print("  drop", c["zh"], c["pinyin"], "|", v["note"])
        keep = [c for c in acc if c["id"] not in drop]
        C.write_jsonl(rp(run, "accepted.jsonl"), keep)
        print(f"{run}: pinyin changed in {len(changed)}, dropped {len(drop)}")


def candidates(run):
    P = {r["id"]: r for r in jload(rp(run, "plan.json"))["requests"]}
    rows = C.load_jsonl(rp(run, "gen-results.jsonl"))
    seen = {s["zh"] for s in existing_bank()}
    cands, stats = [], Counter()
    for row in rows:
        if row["type"] != "succeeded":
            stats["request_failed"] += 1
            continue
        try:
            data = json.loads(row["text"])["sentences"]
        except Exception:
            stats["bad_json"] += 1
            continue
        r = P[row["id"]]
        for s in data:
            zh = C.normalize(s.get("zh", ""))
            stats["generated"] += 1
            if not zh or not C.HAN.search(zh) or zh in seen:
                stats["duplicate" if zh in seen else "empty"] += 1
                continue
            seen.add(zh)
            level, cov, ws = C.sentence_level(strip_names(zh))
            n_han = sum(1 for c in zh if C.HAN.match(c))
            cands.append({
                "id": C.sid(zh), "zh": zh, "en": s.get("en", "").strip(), "pinyin": C.pinyin_numbers(zh),
                "target": r["level"], "hsk": level, "cov": round(cov.get(r["level"], 0), 3), "chars": n_han,
                "w": sorted(set(ws)), "p": C.match_patterns(zh), "focus": r["pattern"] if s.get("uses_pattern") else None,
                "t": [r["topic"]], "r": s.get("register", "neutral"), "req": row["id"], "run": run,
            })
    C.write_jsonl(rp(run, "candidates.jsonl"), cands)
    stats["candidates"] = len(cands)
    jsave(rp(run, "gen-stats.json"), dict(stats))
    print("candidates:", dict(stats))
    return cands


def check_requests(run, cands):
    out = []
    for i in range(0, len(cands), CHECK_PER_REQ):
        chunk = cands[i:i + CHECK_PER_REQ]
        lines = [json.dumps({"i": j, "zh": c["zh"], "pinyin": c["pinyin"], "en": c["en"], "hsk": c["target"]}, ensure_ascii=False) for j, c in enumerate(chunk)]
        out.append({"custom_id": f"{run}-c{i // CHECK_PER_REQ:04d}", "params": {
            "model": CHECK_MODEL, "max_tokens": 8000,
            "system": [{"type": "text", "text": CHECK_SYSTEM}],
            "messages": [{"role": "user", "content": "Check these items:\n" + "\n".join(lines)}],
            "output_config": {"effort": "low", "format": {"type": "json_schema", "schema": CHECK_SCHEMA}},
        }})
    return out


def accept(run, cands, rows):
    by_req = {r["id"]: r for r in rows}
    acc, rej, stats = [], [], Counter()
    for i in range(0, len(cands), CHECK_PER_REQ):
        cid = f"{run}-c{i // CHECK_PER_REQ:04d}"
        chunk = cands[i:i + CHECK_PER_REQ]
        row = by_req.get(cid)
        verdicts = {}
        if row and row["type"] == "succeeded":
            try:
                verdicts = {v["i"]: v for v in json.loads(row["text"])["items"]}
            except Exception:
                pass
        for j, c in enumerate(chunk):
            v = verdicts.get(j)
            if not v:
                stats["unchecked"] += 1
                c["check"] = None
                rej.append(c)
                continue
            c["check"] = {"ok": v["ok"], "natural": v["natural"], "problems": v["problems"], "note": v["note"]}
            for p in v["problems"]:
                stats["problem_" + p] += 1
            only_en = v["problems"] == ["translation"] and v["en_fix"].strip()
            if only_en:
                c["en_orig"], c["en"] = c["en"], v["en_fix"].strip()
            # The computed HSK level is kept as a tag, not used to reject: the app picks per learner by known-word
            # coverage, and the HSK 2.0 lists for levels 1–2 are so small (300 words) that good beginner sentences
            # often land one or two levels up. Sentences more than two levels above their target are counted.
            if c["hsk"] > c["target"] + 2:
                stats["level_far_above_target"] += 1
            if (v["ok"] or only_en) and v["natural"] >= 4:
                acc.append(c)
            else:
                rej.append(c)
    stats["accepted"], stats["rejected"] = len(acc), len(rej)
    C.write_jsonl(rp(run, "accepted.jsonl"), acc)
    C.write_jsonl(rp(run, "rejected.jsonl"), rej)
    jsave(rp(run, "check-stats.json"), dict(stats))
    print("check:", dict(stats))
    return acc


def run(args):
    if not os.path.exists(rp(args.run, "plan.json")):
        sys.exit("No plan: run `plan` first.")
    submit(args.run, "gen", gen_requests(args.run))
    wait_and_fetch(args.run, "gen", args.poll)
    cands = C.load_jsonl(rp(args.run, "candidates.jsonl")) if os.path.exists(rp(args.run, "candidates.jsonl")) else candidates(args.run)
    submit(args.run, "check", check_requests(args.run, cands))
    crow = wait_and_fetch(args.run, "check", args.poll)
    accept(args.run, cands, crow)
    cost(args)


# ---------------------------------------------------------------- cost, export, report

def stage_cost(run, stage):
    tot = Counter()
    usd = 0.0
    for r in C.load_jsonl(rp(run, f"{stage}-results.jsonl")):
        if "usage" not in r:
            continue
        u = r["usage"]
        tot.update(u)
        pin, pout, pcache = PRICE.get(r.get("model"), PRICE[GEN_MODEL if stage == "gen" else CHECK_MODEL])
        usd += (u["in"] * pin + u["cache_write"] * pin * 1.25 + u["cache_read"] * pcache + u["out"] * pout) / 1e6
    return dict(tot), usd


def cost(args):
    total = 0.0
    for stage in ("gen", "check"):
        t, usd = stage_cost(args.run, stage)
        total += usd
        print(f"{stage}: {t} → {usd:.3f} USD")
    n = len(C.load_jsonl(rp(args.run, "accepted.jsonl")))
    print(f"total {total:.3f} USD for {n} accepted sentences" + (f" = {total / n * 100000:.0f} USD per 100 000" if n else ""))
    return total


def export(args):
    """All runs' accepted sentences → bank/sentences.json (the app's static pack until the server bank is live)."""
    keep = {s["id"]: s for s in existing_bank()} if not args.fresh else {}
    hidden = set(jload(os.path.join(OUT_DIR, "hidden.json"), []))   # ids removed by hand
    for run in sorted(os.listdir(RUNS)) if os.path.isdir(RUNS) else []:
        for c in C.load_jsonl(rp(run, "accepted.jsonl")):
            keep[c["id"]] = {k: c[k] for k in ("id", "zh", "pinyin", "en", "hsk", "w", "p", "focus", "t", "r", "run") if c.get(k) is not None}
    rows = sorted((s for s in keep.values() if s["id"] not in hidden), key=lambda s: (s["hsk"], s["id"]))
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(os.path.join(OUT_DIR, "sentences.json"), "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(s, ensure_ascii=False, separators=(",", ":")) for s in rows) + "\n]\n")
    print(f"{len(rows)} sentences → bank/sentences.json")


def upload(args):
    """Upsert every accepted sentence into Supabase (bank_sentences) through PostgREST with the service-role key.
    Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment (never in the repo). Then run the bank-embed
    function until it reports done: 0, so bank_pick can match on interests."""
    import urllib.request
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        sys.exit("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.")
    hidden = set(jload(os.path.join(OUT_DIR, "hidden.json"), []))
    rows = []
    for run in sorted(os.listdir(RUNS)):
        for c in C.load_jsonl(rp(run, "accepted.jsonl")):
            rows.append({"id": c["id"], "zh": c["zh"], "pinyin": c["pinyin"], "en": c["en"], "hsk": c["hsk"], "target": c["target"],
                         "chars": c["chars"], "words": c["w"], "patterns": c["p"], "focus": c.get("focus"), "topics": c["t"],
                         "register": c["r"], "status": "hidden" if c["id"] in hidden else "ok", "check_note": c.get("check"),
                         "source": "batch", "run": run})
    for i in range(0, len(rows), 500):
        req = urllib.request.Request(url.rstrip("/") + "/rest/v1/bank_sentences?on_conflict=id", method="POST",
                                     data=json.dumps(rows[i:i + 500], ensure_ascii=False).encode("utf-8"),
                                     headers={"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json",
                                              "Prefer": "resolution=merge-duplicates,return=minimal"})
        urllib.request.urlopen(req).read()
        print(f"uploaded {min(i + 500, len(rows))}/{len(rows)}")


def sql(args):
    """bank/sentences.json → a Supabase migration that upserts every sentence (the cloud session cannot reach Supabase, so the
    bank reaches the test and prod projects through .github/workflows/supabase.yml). A new export = a new migration file."""
    rows = jload(os.path.join(OUT_DIR, "sentences.json"), [])
    han = re.compile(r"[\u3400-\u9fff]")
    out = [{"id": s["id"], "zh": s["zh"], "pinyin": s["pinyin"], "en": s["en"], "hsk": s["hsk"], "c": len(han.findall(s["zh"])),
            "w": s.get("w", []), "p": s.get("p", []), "f": s.get("focus"), "t": s.get("t", []), "r": s.get("r") or "neutral",
            "run": s.get("run")} for s in rows]
    body = "[\n" + ",\n".join(json.dumps(o, ensure_ascii=False, separators=(",", ":")) for o in out) + "\n]"
    assert "$bank$" not in body
    path = args.out
    with open(path, "w", encoding="utf-8") as f:
        f.write(f"-- {len(out)} example sentences from bank/sentences.json (written by tools/bank/bank.py sql). Upsert: safe to re-run.\n"
                "insert into public.bank_sentences (id, zh, pinyin, en, hsk, chars, words, patterns, focus, topics, register, source, run)\n"
                "select j->>'id', j->>'zh', j->>'pinyin', j->>'en', (j->>'hsk')::smallint, (j->>'c')::smallint,\n"
                "  array(select jsonb_array_elements_text(j->'w')), array(select jsonb_array_elements_text(j->'p')), j->>'f',\n"
                "  array(select jsonb_array_elements_text(j->'t')), j->>'r', 'batch', j->>'run'\n"
                "from jsonb_array_elements($bank$" + body + "$bank$::jsonb) j\n"
                "on conflict (id) do update set zh = excluded.zh, pinyin = excluded.pinyin, en = excluded.en, hsk = excluded.hsk,\n"
                "  chars = excluded.chars, words = excluded.words, patterns = excluded.patterns, focus = excluded.focus,\n"
                "  topics = excluded.topics, register = excluded.register, run = excluded.run;\n")
    print(f"{len(out)} sentences → {path}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("plan"); a.add_argument("--run", required=True); a.add_argument("--n", type=int, default=1000); a.add_argument("--seed", type=int, default=1)
    a = sub.add_parser("run"); a.add_argument("--run", required=True); a.add_argument("--poll", type=int, default=30)
    a = sub.add_parser("cost"); a.add_argument("--run", required=True)
    a = sub.add_parser("retag"); a.add_argument("--run", required=True)
    sub.add_parser("repinyin")
    sub.add_parser("retag-bank")
    a = sub.add_parser("export"); a.add_argument("--fresh", action="store_true", help="drop sentences not in any local run")
    sub.add_parser("upload")
    a = sub.add_parser("sql"); a.add_argument("--out", required=True)
    a = sub.add_parser("dry"); a.add_argument("--run", required=True)
    args = ap.parse_args()
    if args.cmd == "dry":   # print the first requests without calling the API
        g = gen_requests(args.run)
        print(json.dumps(g[0], ensure_ascii=False, indent=1)[:3000]); print(len(g), "requests")
        return
    {"plan": plan, "run": run, "cost": cost, "export": export, "upload": upload, "retag": retag, "repinyin": repinyin, "retag-bank": retag_bank, "sql": sql}[args.cmd](args)


if __name__ == "__main__":
    main()
