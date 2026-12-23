#!/usr/bin/env python3
"""Extract the quoted regulation text, commentary, code and sync status from
the ear-ala model into site/data/law.js, for the "Read the rules" and
"Questions for legal review" pages and for linking the trace to the text.

Usage: extract_law.py MODEL_DIR OUT_JS

It relies on ear-ala's conventions (see its PLAN.md and tools/sync_check.py):
each quoted paragraph is under a "#### § <cite>" heading and is the first
paragraph after it; each Part directory has a sync.toml.

The quote is copied exactly as it appears in the model. This script does not
edit regulation text.
"""
import json
import re
import subprocess
import sys
import tomllib
from pathlib import Path

HEADING = re.compile(r"^(#{1,6}) (.+?)\s*$")
INCLUDE = re.compile(r"^> Include:\s*(\S+)\s*$")
FENCE = re.compile(r"^```(\S*)\s*$")

# Files to show, in reading order. Included files are expanded in place.
ROOTS = [
    "ear/part_734/s734_3.catala_en",
    "ear/part_734/s734_4.catala_en",
    "ear/part_734/s734_9.catala_en",
    "ear/part_734/s734_13.catala_en",
    "ear/part_736/s736_2.catala_en",
    "ear/part_738/s738_4.catala_en",
    "ear/part_738/supp1_738_country_chart.catala_en",
    "ear/part_740/s740_2.catala_en",
    "ear/part_740/s740_3.catala_en",
    "ear/part_740/s740_4.catala_en",
    "ear/part_742/s742_4.catala_en",
    "ear/part_742/s742_6.catala_en",
    "ear/part_742/supp4_742_countries.catala_en",
    "ear/part_746/s746_8.catala_en",
    "ear/part_746/supp3_746_countries.catala_en",
    "ear/part_772/s772_1.catala_en",
]


def expand(path: Path):
    """Yield (file, line_no, line) with "> Include:" expanded in place."""
    for no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        m = INCLUDE.match(line)
        if m:
            yield from expand(path.parent / m.group(1))
        else:
            yield path, no, line


def parse(model: Path, root: str):
    """Return a list of blocks for one root file.

    Block kinds:
      heading   {level, text}                 '#'..'###' headings
      paragraph {cite, heading, quote, notes, code, file, line}
                                               '#### § cite' headings
    Text and code that are not under a '#### §' heading go into the 'notes'
    and 'code' of the preceding heading block.
    """
    blocks, cur = [], None
    fence, fence_kind, fence_buf = False, None, []
    text_buf: list[str] = []

    def flush_text():
        nonlocal text_buf
        if cur is None:
            text_buf = []
            return
        paras = "\n".join(text_buf).strip()
        text_buf = []
        if not paras:
            return
        chunks = [c.strip() for c in re.split(r"\n\s*\n", paras) if c.strip()]
        chunks = [c for c in chunks if not c.startswith("> ")]  # Module/Using lines
        if cur["kind"] == "paragraph" and cur["quote"] is None and chunks:
            cur["quote"] = chunks.pop(0)
        cur["notes"].extend(chunks)

    for f, no, line in expand(model / root):
        if fence:
            if line.strip() == "```":
                cur and cur["code"].append({"kind": fence_kind, "text": "\n".join(fence_buf)})
                fence = False
            else:
                fence_buf.append(line)
            continue
        m = FENCE.match(line)
        if m and m.group(1):
            flush_text()
            fence, fence_kind, fence_buf = True, m.group(1), []
            continue
        h = HEADING.match(line)
        if h:
            flush_text()
            level, text = len(h.group(1)), h.group(2)
            rel = str(f.relative_to(model))
            if level == 4 and text.startswith("§ "):
                cur = {"kind": "paragraph", "cite": text[2:], "heading": text,
                       "quote": None, "notes": [], "code": [], "file": rel, "line": no}
            else:
                cur = {"kind": "heading", "level": level, "text": text,
                       "notes": [], "code": [], "file": rel, "line": no}
            blocks.append(cur)
            continue
        text_buf.append(line)
    flush_text()
    return blocks


def manifests(model: Path):
    out = {}
    for p in sorted(model.glob("ear/*/sync.toml")):
        data = tomllib.loads(p.read_text(encoding="utf-8"))
        for para in data.get("paragraph", []):
            out[para["cite"]] = {k: para.get(k) for k in (
                "status", "in_force", "in_force_source", "text_hash",
                "code_reviewed_against", "reviewed_by", "drafting_notes", "guidance")}
    return out


def git(model: Path, *args):
    return subprocess.run(["git", "-C", str(model), *args], capture_output=True,
                          text=True, check=True).stdout.strip()


def main():
    model, out = Path(sys.argv[1]), Path(sys.argv[2])
    sync = manifests(model)
    docs = []
    for root in ROOTS:
        blocks = parse(model, root)
        for b in blocks:
            if b["kind"] == "paragraph":
                b["sync"] = sync.get(b["cite"])
        docs.append({"file": root, "title": blocks[0]["text"] if blocks else root,
                     "blocks": blocks})
    readme = (model / "README.md").read_text(encoding="utf-8")
    q = re.search(r"^## Questions for legal review\n(.*?)(?=^## )", readme, re.S | re.M)
    version = (model / "VERSION.md").read_text(encoding="utf-8")
    m = re.search(r"as\s+of\s+(\d{4}-\d{2}-\d{2})", version)
    data = {
        "model_commit": git(model, "rev-parse", "HEAD"),
        "model_commit_date": git(model, "log", "-1", "--format=%cs"),
        "snapshot_date": m.group(1) if m else None,
        "docs": docs,
        # The curated list in ear-ala's README, copied as written.
        "readme_questions": q.group(1).strip() if q else None,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("// Generated by tools/extract_law.py from the ear-ala model. Do not edit.\n"
                   "window.EAR_LAW = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n",
                   encoding="utf-8")
    n = sum(1 for d in docs for b in d["blocks"] if b["kind"] == "paragraph")
    missing = [b["cite"] for d in docs for b in d["blocks"]
               if b["kind"] == "paragraph" and not b["quote"]]
    if missing:
        sys.exit(f"paragraphs with no quote: {missing}")
    print(f"{out}: {n} quoted paragraphs, model {data['model_commit'][:7]}")


if __name__ == "__main__":
    main()
