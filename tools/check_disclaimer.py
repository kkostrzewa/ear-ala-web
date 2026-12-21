#!/usr/bin/env python3
"""Fail if a user-facing file lacks the sentence "This project is not legal advice."

Run before every commit: python3 tools/check_disclaimer.py
"""
import sys
from pathlib import Path

SENTENCE = "This project is not legal advice."
FILES = ["README.md", "NOTICE", "site/index.html", "ARCHITECTURE.md"]

root = Path(__file__).resolve().parent.parent
missing = [f for f in FILES if SENTENCE not in (root / f).read_text(encoding="utf-8")]
if missing:
    sys.exit(f"disclaimer sentence missing from: {', '.join(missing)}")
print("disclaimer present in " + ", ".join(FILES))
