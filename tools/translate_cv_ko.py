#!/usr/bin/env python3
"""Update _data/cv_ko.yml so it mirrors the (generated) English _data/cv.yml.

Claude translates only what changed: wording that already exists in the current
Korean file is reused, and the result must keep the English file's structure
exactly (checked below) before it is written.

Usage:
  translate_cv_ko.py --english _data/cv.yml --korean _data/cv_ko.yml \
      [--previous-english old_cv.yml] [--glossary tools/cv_ko_glossary.md]
Needs ANTHROPIC_API_KEY.
"""
import argparse
import re
import sys
from pathlib import Path

import anthropic
import yaml

MODEL = "claude-opus-5-5"

SYSTEM = """\
You maintain the Korean version of an academic CV website (al-folio). The English CV \
data is YAML generated from the owner's LaTeX CV; the Korean YAML must mirror it so the \
/ko/cv/ page shows the same CV in natural Korean, the way a Korean academic CV is written."""

INSTRUCTIONS = """\
Write the complete new Korean YAML file for <new_english>.

- Keep the structure of <new_english> exactly: the same sections in the same order, the \
same `type` values, the same number of entries in every section, the same keys in every \
entry, and list items in the same order.
- Translate the human-readable text. Leave as they are: URLs, HTML tags and attributes, \
email addresses, numbers and scores, course codes (e.g. CS322), and people's names.
- Where <current_korean> already translates the same content, reuse its wording exactly. \
Write new wording only for content that is new or changed (compare with \
<previous_english> when it is given).
- Use the terms in <glossary>.
- Translate faithfully: do not add, drop, or embellish information.

Reply with the YAML only: no code fences, no commentary."""

HEADER = """\
# Korean CV, kept in sync with _data/cv.yml by tools/translate_cv_ko.py.
# Changes arrive as pull requests; edit wording there or in tools/cv_ko_glossary.md.
"""


def structure_errors(en, ko):
    """Return a list of ways ko's shape differs from en's (empty when they match)."""
    errs = []
    if not isinstance(ko, list) or len(ko) != len(en):
        return [f"expected {len(en)} sections, got {len(ko) if isinstance(ko, list) else type(ko).__name__}"]
    for i, (e, k) in enumerate(zip(en, ko)):
        where = f"section {i + 1} ({e.get('title')})"
        if not isinstance(k, dict) or k.get("type") != e.get("type"):
            errs.append(f"{where}: type differs")
            continue
        ec, kc = e.get("contents") or [], k.get("contents") or []
        if len(ec) != len(kc):
            errs.append(f"{where}: {len(ec)} entries in English, {len(kc)} in Korean")
            continue
        for j, (x, y) in enumerate(zip(ec, kc)):
            if isinstance(x, dict) != isinstance(y, dict):
                errs.append(f"{where} entry {j + 1}: shape differs")
            elif isinstance(x, dict):
                if set(x) != set(y):
                    errs.append(f"{where} entry {j + 1}: keys {sorted(x)} vs {sorted(y)}")
                for key in x:
                    if isinstance(x[key], list) and len(x[key]) != len(y.get(key) or []):
                        errs.append(f"{where} entry {j + 1}: '{key}' has {len(x[key])} items vs {len(y.get(key) or [])}")
        urls = lambda s: sorted(re.findall(r"https?://[^\s\"'<>]+", yaml.safe_dump(s, allow_unicode=True)))
        if urls(e) != urls(k):
            errs.append(f"{where}: links differ")
    return errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--english", required=True)
    ap.add_argument("--korean", required=True)
    ap.add_argument("--previous-english")
    ap.add_argument("--glossary")
    a = ap.parse_args()

    new_en_text = Path(a.english).read_text(encoding="utf-8")
    ko_path = Path(a.korean)
    parts = []
    if a.glossary and Path(a.glossary).exists():
        parts.append(f"<glossary>\n{Path(a.glossary).read_text(encoding='utf-8')}\n</glossary>")
    if a.previous_english and Path(a.previous_english).exists():
        parts.append(f"<previous_english>\n{Path(a.previous_english).read_text(encoding='utf-8')}\n</previous_english>")
    parts.append(f"<current_korean>\n{ko_path.read_text(encoding='utf-8') if ko_path.exists() else ''}\n</current_korean>")
    parts.append(f"<new_english>\n{new_en_text}\n</new_english>")
    parts.append(INSTRUCTIONS)

    client = anthropic.Anthropic()
    with client.beta.messages.stream(
        model=MODEL,
        max_tokens=64000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"effort": "high"},
        system=SYSTEM,
        messages=[{"role": "user", "content": "\n\n".join(parts)}],
    ) as stream:
        msg = stream.get_final_message()

    if msg.stop_reason != "end_turn":
        sys.exit(f"translation stopped early: stop_reason={msg.stop_reason} {getattr(msg, 'stop_details', None)}")
    text = "".join(b.text for b in msg.content if b.type == "text").strip()
    text = re.sub(r"^```(?:ya?ml)?\s*\n|\n```\s*$", "", text)

    try:
        ko = yaml.safe_load(text)
    except yaml.YAMLError as e:
        sys.exit(f"Claude's reply is not valid YAML: {e}")
    errs = structure_errors(yaml.safe_load(new_en_text), ko)
    if errs:
        sys.exit("Korean YAML does not match the English structure:\n  " + "\n  ".join(errs))

    ko_path.write_text(HEADER + "\n" + text.rstrip() + "\n", encoding="utf-8")
    u = msg.usage
    print(f"wrote {ko_path} via {msg.model}: {u.input_tokens} in / {u.output_tokens} out tokens")


if __name__ == "__main__":
    main()
