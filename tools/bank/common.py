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
TOP = 7   # HSK 7–9 (one vocabulary band in the 2025 syllabus)
NUM = re.compile(r"^[一二三四五六七八九十百千万两零几]+$")


def path(*p):
    return os.path.join(ROOT, *p)


@lru_cache(None)
def hsk():
    """word -> HSK 3.0 level 1–7 (hsk.json: the 2025 exam syllabus, 7 = HSK 7–9; see tools/hsk/build_hsk.py).
    Paired connectives written as one entry (因为……所以……, only in the old HSK 2.0 list) count as two words."""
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
    """Lowest HSK 3.0 level (1–7, 7 = HSK 7–9) at which every word is known; 8 = outside the lists. Also the coverage
    at each level."""
    ws = [w for w in han_words(zh) if w not in names]
    cov = {}
    for L in range(1, TOP + 1):
        K = known_upto(L)
        k = sum(1 for w in ws if known_word(w, K))
        cov[L] = k / len(ws) if ws else 1.0
    level = next((L for L in range(1, TOP + 1) if cov[L] >= 1.0), TOP + 1)
    return level, cov, ws


_TONE = {"a": "āáǎàa", "e": "ēéěèe", "i": "īíǐìi", "o": "ōóǒòo", "u": "ūúǔùu", "ü": "ǖǘǚǜü"}


def pinyin_numbers(zh):
    """Numbered pinyin per character with WRITTEN tones, like the app's packs ('wo3 hai2 mei2 chi1 ne5'); the app applies
    tone sandhi itself (MA.sandhi), so 一 is yi1 and 不 is bu4 here. Multi-character words with one reading in CC-CEDICT
    use that reading; everything else comes from pypinyin (MIT), which picks readings by context (看 kan4, 吧 ba5)."""
    from pypinyin import lazy_pinyin, Style
    d = cedict()
    toks = segment(zh)
    out = []
    for k, w in enumerate(toks):
        if not HAN.search(w):
            continue
        prev = toks[k - 1].strip() if k else ""
        nxt = toks[k + 1] if k + 1 < len(toks) else ""
        readings = {p.lower().replace("u:", "ü") for p, _ in d.get(w, []) if p[:1].islower()}
        if len(w) > 1 and len(readings) == 1 and len(next(iter(readings)).split()) == len(w):
            syl = next(iter(readings)).split()
        else:
            syl = lazy_pinyin(w, style=Style.TONE3, neutral_tone_with_five=True, errors=lambda x: ["?"] * len(x))
            syl = [x.replace("v", "ü") for x in syl]
        if len(w) == 1:
            syl = [single_reading(w, prev, nxt, syl[0])]
        # reduplicated verbs (看看, 谈谈, 教教): the second syllable is neutral
        if len(w) == 1 and prev == w and out and w in AA_VERBS:
            syl = [syl[0][:-1] + "5"]
        elif len(w) == 2 and w[0] == w[1] and w[0] in AA_VERBS:
            syl = [single_reading(w[0], prev, nxt, syl[0]), syl[0][:-1] + "5"]
        if len(w) > 1 and w.endswith("得") and syl[-1] in ("de2", "dei3") and w not in ("觉得", "记得", "值得", "懂得", "获得", "取得", "难得", "免得", "舍得", "晓得", "显得", "使得", "不得", "只得", "省得", "认得"):
            syl[-1] = "de5"
        for end, t in (("那儿", "na4"), ("这儿", "zhe4"), ("哪儿", "na3")):
            if w.endswith(end) and len(syl) == len(w):
                syl[-2:] = [t, "r5"]
        if len(w) == 2 and w[0] == "得" and w[1] in "直很太真非不好快慢手要满" and syl[0] == "de2" and prev and HAN.match(prev[-1]) and prev not in SUBJ:
            syl[0] = "de5"   # the segmenter sometimes glues 得 to the next word (冻|得直|发抖)
        if len(w) > 1 and w.endswith("了") and syl[-1] == "liao3" and (w[-2] not in "得不" or len(w) > 2) and w not in ("了了", "知了", "不得了", "了不得", "受不了", "免不了", "少不了", "大不了", "忘不了", "来不了", "去不了", "走不了"):
            syl[-1] = "le5"   # 到了, 好了: the particle
        if w == "得了":   # 得了感冒 de2 le5; 算了吧/得了 at the end de2 liao3
            syl = ["de2", "le5" if HAN.match(nxt[:1] or "x") else "liao3"]
        if w == "还是":
            syl = ["hai2", "shi4"]
        for c, x in zip(w, syl):
            if c == "一":
                x = "yi1"
            elif c == "不":
                x = "bu4"
            out.append(x if x[-1:].isdigit() else x + "5")
    return " ".join(out)


AA_VERBS = set("看听说想试谈聊走问找等学写读讲教尝玩坐逛转查算猜练聊商量摸闻洗擦扫修跑跳动笑")
SUBJ = {"我", "你", "他", "她", "它", "我们", "你们", "他们", "她们", "咱们", "大家", "谁", "就", "也", "还", "都", "总", "又", "可", "真", "非", "必须", "还是", "可能", "恐怕", "肯定", "大概", "一定", "只好", "总是", "今天", "明天", "今晚", "晚上", "现在", "马上", "先", "又", "也许", "看来"}


def single_reading(c, prev, nxt, guess):
    """Context rules for one-character words that pypinyin gets wrong in the trial run (2026-12-05)."""
    if c == "得":   # 我得走了 / ，得先… dei3 'must'; 跑得快 / 长得高 de5
        return "dei3" if prev in SUBJ or prev in ("", "觉得", "所以", "那", "那么", "就是") or prev[-1:] in "，。！？；：" else "de5"
    if c == "了":   # 得了 / 不了 / 受不了 liao3, otherwise the particle le5
        return "liao3" if prev in ("得", "不", "受不", "免不", "少不", "忘不") else "le5"
    if c == "中":   # 中了病毒 / 中奖 zhong4
        return "zhong4" if nxt[:1] in ("了", "奖", "毒", "过") else guess
    if c == "假":   # 放假 / 请假 jia4
        return "jia4" if prev[-1:] in ("放", "请", "休", "天") or nxt[:1] in ("期", "日") else guess
    if c == "长":   # 长得 / 长大 / 长高 zhang3, otherwise 'long' chang2 (太长了, 很长)
        if nxt[:1] == "了" and prev in ("头发", "指甲", "胡子", "个子", "孩子", "草", "树"):
            return "zhang3"   # 头发长了 'the hair has grown'
        return "zhang3" if nxt[:1] in ("得", "高", "胖", "出", "成") and prev not in ("很", "太", "真", "多", "这么", "那么", "比较", "挺", "更", "最") else "chang2"
    if c == "曲":   # 钢琴曲 / 歌曲 qu3 (弯曲 is a word of its own)
        return "qu3"
    if c == "教":   # teach jiao1 (教室, 教育 are words of their own)
        return "jiao1"
    if c == "地" and prev and nxt:   # adverbial 地 between words (慢慢地走) de5; 地 at the start is a noun di4
        return "de5" if guess in ("de5", "di4") and nxt[:1] not in ("上", "下", "方", "图", "铁", "址") else guess
    return guess


def match_patterns(zh, max_level=TOP):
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
