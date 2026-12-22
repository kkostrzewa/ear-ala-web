#!/usr/bin/env python3
"""Make the integers in the OCaml that Catala generated safe for JavaScript.

Catala writes a number as `integer_of_int N` whenever N fits OCaml's native
63-bit integers. js_of_ocaml has 32-bit integers and truncates a larger N
($25,000,000 is 2500000000 cents), so those become `integer_of_string "N"`,
which is exact. Numbers that fit 32 bits are left alone.

Usage: fix_integers.py GEN_DIR  (rewrites GEN_DIR/ear/*.ml in place)
"""
import re
import sys
from pathlib import Path

LIMIT = 2**31  # js_of_ocaml integers run from -LIMIT to LIMIT - 1
CALL = re.compile(r"\binteger_of_int\s+(?:\(\s*(-?\d+)\s*\)|(\d+))")


def fix(source: str) -> tuple[str, int]:
    """The source with its large integers made exact, and how many there were."""
    count = 0

    def replace(m: re.Match) -> str:
        nonlocal count
        n = int(m[1] or m[2])
        if -LIMIT <= n < LIMIT:
            return m[0]
        count += 1
        return f'integer_of_string "{n}"'

    return CALL.sub(replace, source), count


def main() -> None:
    total = 0
    for path in sorted(Path(sys.argv[1], "ear").glob("*.ml")):
        fixed, count = fix(path.read_text())
        if count:
            path.write_text(fixed)
            total += count
    print(f"{total} integers beyond 32 bits made exact")


if __name__ == "__main__":
    main()
