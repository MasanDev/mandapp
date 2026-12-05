"""Shared helpers for the sentence bank: HSK list, CC-CEDICT, grammar patterns, segmentation, pinyin and tagging.

Everything here is local and deterministic (no AI): pinyin, words, HSK level and grammar patterns are computed from the
data files in the repo, so the AI only writes sentences and translations.
"""
import hashlib
import json
import os
import re
from functools import lru_cache

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
HAN = re.compile(r"[㐀-鿿]")
FUNC = set("的了是在我你他她它们不也都很就和吗呢吧啊着过一个这那有没但")
NUM = re.compile(r"^[一二三四五六七八九十百千万两零几]+$")


def path(*p):
    return os.path.join(ROOT, *p)


@lru_cache(None)
def hsk():
    """word -> HSK level 1–6 (hsk.json, HSK 2.0). Paired connectives (因为……所以……) count as two words."""
    raw = json.load(open(path("hsk.json"), encoding="utf-8"))
    out = {}
    for k, v in raw.items():
        for w in (re.split(r"…+", k) if "…" in k else [k]):
            if w and (w not in out or v < out[w]):
                out[w] = v
    return out


@lru_cache(None)
def cedict():
    """simplified -> list of (pinyin, gloss). The repo's cedict.txt: simplified<TAB>traditional<TAB>pinyin<TAB>gloss."""
    d = {}
    for line in open(path("cedict.txt"), encoding="utf-8"):
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.rstrip("\n").split("\t")
        if len(parts) < 4:
            continue
        simp, py, gloss = parts[0].strip(), parts[2].strip(), parts[3].strip()
        d.setdefault(simp, []).append((py, gloss))
    return d


@lru_cache(None)
def patterns():
    """Grammar patterns from modules/grammar-patterns.js: list of dicts id, hsk, name, en, re (compiled)."""
    src = open(path("modules", "grammar-patterns.js"), encoding="utf-8").read()
    out = []
    for m in re.finditer(r"\{\s*id:\s*\"([^\"]+)\",\s*hsk:\s*(\d)\s*,\s*name:\s*\"([^\"]*)\".*?en:\s*\"((?:[^\"\\]|\\.)*)\".*?re:\s*\"((?:[^\"\\]|\\.)*)\"", src):
        rx = json.loads('"' + m.group(5) + '"')
        try:
            out.append({"id": m.group(1), "hsk": int(m.group(2)), "name": m.group(3), "en": json.loads('"' + m.group(4) + '"'), "re": re.compile(rx)})
        except re.error:
            pass
    return out


@lru_cache(None)
def lexicon():
    s = set(cedict()) | set(hsk())
    return s, max(len(w) for w in s)


def segment(zh):
    """Dictionary segmentation (CC-CEDICT + HSK) by dynamic programming: each Han run is split into the words that give
    the highest score, sum of len(word)^2, with HSK words weighted 1.5x. This avoids the classic greedy mistakes
    (这|家公|司 instead of 这|家|公司). Non-Han runs are kept as single tokens."""
    words, maxlen = lexicon()
    H = hsk()
    out, i = [], 0
    while i < len(zh):
        j = i
        if not HAN.match(zh[i]):
            while j < len(zh) and not HAN.match(zh[j]):
                j += 1
            out.append(zh[i:j])
            i = j
            continue
        while j < len(zh) and HAN.match(zh[j]):
            j += 1
        run = zh[i:j]
        best = [0.0] + [-1.0] * len(run)
        back = [0] * (len(run) + 1)
        for e in range(1, len(run) + 1):
            for n in range(1, min(maxlen, e) + 1):
                w = run[e - n:e]
                if n > 1 and w not in words:
                    continue
                sc = best[e - n] + n * n * (1.5 if w in H else 1.0)
                if sc > best[e]:
                    best[e], back[e] = sc, n
        parts, e = [], len(run)
        while e > 0:
            parts.append(run[e - back[e]:e])
            e -= back[e]
        out += parts[::-1]
        i = j
    return out


def han_words(zh):
    return [w for w in segment(zh) if HAN.search(w)]


def known_word(w, K):
    """Same rule as modules/coverage.js knownWord: in K, a function character, a number, or a compound of known parts."""
    if w in K or (len(w) == 1 and w in FUNC) or NUM.match(w):
        return True
    if len(w) < 2 or len(w) > 6:
        return False
    ok = [True] + [False] * len(w)
    for i in range(1, len(w) + 1):
        for j in range(i):
            if ok[j] and i - j < len(w):
                x = w[j:i]
                if x in K or (len(x) == 1 and x in FUNC) or NUM.match(x):
                    ok[i] = True
                    break
    return ok[len(w)]


@lru_cache(None)
def known_upto(level, min_char=1):
    """The words a learner at HSK `level` knows: HSK ≤ level plus every character found in at least `min_char` of those
    words. The app's coverage rule uses 2 (modules/coverage.js); tagging uses 1, because the HSK list has few single
    characters (杯 only as 杯子, 空 only inside words) and the stricter rule would put 两杯咖啡 at HSK 4."""
    K = {w for w, l in hsk().items() if l <= level}
    seen = {}
    for w in K:
        if len(w) > 1:
            for c in set(w):
                seen[c] = seen.get(c, 0) + 1
    K |= {c for c, n in seen.items() if n >= min_char and HAN.match(c)}
    return frozenset(K)


def sentence_level(zh, names=()):
    """Lowest HSK level (1–6) at which every word is known; 7 = above HSK 6. Also the coverage at each level."""
    ws = [w for w in han_words(zh) if w not in names]
    cov = {}
    for L in range(1, 7):
        K = known_upto(L)
        k = sum(1 for w in ws if known_word(w, K))
        cov[L] = k / len(ws) if ws else 1.0
    level = next((L for L in range(1, 7) if cov[L] >= 1.0), 7)
    return level, cov, ws


_TONE = {"a": "āáǎàa", "e": "ēéěèe", "i": "īíǐìi", "o": "ōóǒòo", "u": "ūúǔùu", "ü": "ǖǘǚǜü"}


def pinyin_numbers(zh):
    """Numbered pinyin per character with WRITTEN tones, like the app's packs ('wo3 hai2 mei2 chi1 ne5'); the app applies
    tone sandhi itself (MA.sandhi), so 一 is yi1 and 不 is bu4 here. Multi-character words with one reading in CC-CEDICT
    use that reading; everything else comes from pypinyin (MIT), which picks readings by context (看 kan4, 吧 ba5)."""
    from pypinyin import lazy_pinyin, Style
    d = cedict()
    out = []
    for w in segment(zh):
        if not HAN.search(w):
            continue
        readings = {p.lower().replace("u:", "ü") for p, _ in d.get(w, []) if p[:1].islower()}
        if len(w) > 1 and len(readings) == 1 and len(next(iter(readings)).split()) == len(w):
            syl = next(iter(readings)).split()
        else:
            syl = lazy_pinyin(w, style=Style.TONE3, neutral_tone_with_five=True, errors=lambda x: ["?"] * len(x))
            syl = [x.replace("v", "ü") for x in syl]
        for c, x in zip(w, syl):
            if c == "一":
                x = "yi1"
            elif c == "不":
                x = "bu4"
            elif w == "得":
                x = "de5"
            elif c == "儿" and len(w) > 1 and x in ("er5", "er2"):
                x = "r5"
            out.append(x if x[-1:].isdigit() else x + "5")
    return " ".join(out)


def match_patterns(zh, max_level=6):
    return [p["id"] for p in patterns() if p["hsk"] <= max_level and p["re"].search(zh)]


def sid(zh):
    """Stable id from the sentence text."""
    return "s" + hashlib.sha1(zh.encode("utf-8")).hexdigest()[:12]


def normalize(zh):
    zh = zh.strip().replace(" ", "")
    zh = zh.replace(",", "，").replace("?", "？").replace("!", "！").replace(";", "；").replace(":", "：")
    return zh


def load_jsonl(p):
    if not os.path.exists(p):
        return []
    return [json.loads(l) for l in open(p, encoding="utf-8") if l.strip()]


def write_jsonl(p, rows):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
