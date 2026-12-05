"""Build hsk.json (word -> HSK 3.0 level) from the HSK 3.0 vocabulary of the 2025 exam syllabus.

Source list: HSKBoost, "HSK 3.0 Study Resources", vocabulary/hsk-3.0-all.json
(https://github.com/hskboost/hsk-3.0-resources), CC BY 4.0. The word scope and levels are those of the official
《HSK 考试大纲》(新版HSK考试大纲, Center for Language Education and Cooperation / Chinese Testing International, November
2025), which follows the 9-level 《国际中文教育中文水平等级标准》(GF 0025-2021). This is the list the new HSK exams use
from December 2026. Checked 2026-12-05 against two independent extractions of the same syllabus
(kuibinlin/hsk-learning-resources and bezlant/hsk-3-vocabulary): identical words and levels.

Changes made here: one entry per written form at its lowest level; levels 7, 8 and 9 share one vocabulary band in the
syllabus and are stored as 7 ("HSK 7–9"); four longer variants that the syllabus prints in place of a listed word at
higher levels (有一点儿, 有时候, 差一点儿, 要不然) get the level of the short form.

Usage: python3 -I tools/hsk/build_hsk.py path/to/hsk-3.0-all.json   (writes hsk.json in the repo root)
"""
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ALIASES = {"有一点儿": "有点儿", "有时候": "有时", "差一点儿": "差点儿", "要不然": "要不"}


def level(s):
    m = re.match(r"\s*(\d)", str(s))
    return min(7, int(m.group(1))) if m else None


def main(src):
    items = json.load(open(src, encoding="utf-8"))["items"]
    out = {}
    for x in items:
        w, l = x["hanzi"].strip(), level(x["level"])
        if w and l and (w not in out or l < out[w]):
            out[w] = l
    for long, short in ALIASES.items():
        if long not in out and short in out:
            out[long] = out[short]
    rows = sorted(out.items(), key=lambda kv: (kv[1], kv[0]))
    with open(os.path.join(ROOT, "hsk.json"), "w", encoding="utf-8") as f:
        f.write("{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + str(v) for k, v in rows) + "}\n")
    from collections import Counter
    print(len(rows), "words", sorted(Counter(out.values()).items()))


if __name__ == "__main__":
    main(sys.argv[1])
