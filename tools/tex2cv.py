#!/usr/bin/env python3
"""Convert the LaTeX CV (russell.cls: \\cvsection, \\cventry, \\cvhonor, \\cvskill)
into al-folio's _data/cv.yml, so the web CV mirrors the PDF.

Usage: tex2cv.py <dir containing resume.tex> <output cv.yml>

Only what resume.tex actually \\input-s is converted, in that order. Commented
lines and \\begin{comment}...\\end{comment} blocks are skipped, exactly as LaTeX
would skip them.
"""
import re
import sys
from pathlib import Path

import yaml

# How each \cvhonor section is shown. Default: grouped by date, "{a} ({b})".
# a, b, c, d are the four \cvhonor arguments (award, event, location, date).
HONOR_STYLE = {
    "Teaching Experiences": ("grouped", "{a} — {b}, {c}"),
    "Extracurricular Activities": ("entries", None),  # title=b (role), institution=a
}
DEFAULT_HONOR_STYLE = ("grouped", "{a} ({b})")

# \cventry{a}{b}{location}{date}{items}: the PDF prints b in bold above a, so b is the
# heading by default. Education reads better the al-folio way: degree (a) as the heading,
# school (b) beside the building icon.
ENTRY_HEADING_FIRST = {"Education"}

LIST_ENVS = ("cvitems", "itemize", "enumerate")


# ---------------------------------------------------------------- reading
def strip_comments(s: str) -> str:
    s = re.sub(r"\\begin\{comment\}.*?\\end\{comment\}", "", s, flags=re.S)
    lines = []
    for line in s.splitlines():
        m = re.search(r"(?<!\\)%", line)
        lines.append(line[: m.start()] if m else line)
    return "\n".join(lines)


def read_group(s: str, i: int, open_ch="{", close_ch="}"):
    """s[i] == open_ch. Return (content, index after the closing char)."""
    assert s[i] == open_ch, (s[i : i + 30], open_ch)
    depth, j = 0, i
    while j < len(s):
        c = s[j]
        if c == "\\":
            j += 2
            continue
        if c == open_ch:
            depth += 1
        elif c == close_ch:
            depth -= 1
            if depth == 0:
                return s[i + 1 : j], j + 1
        j += 1
    raise ValueError("unbalanced group near: " + s[i : i + 60])


def read_args(s: str, i: int, n: int):
    args = []
    while len(args) < n:
        while i < len(s) and s[i].isspace():
            i += 1
        if s[i] == "[":  # optional argument: skip
            _, i = read_group(s, i, "[", "]")
            continue
        arg, i = read_group(s, i)
        args.append(arg)
    return args, i


def command_arg(src: str, name: str):
    m = re.search(r"\\" + name + r"\s*\{", src)
    if not m:
        return None
    return read_args(src, m.end() - 1, 1)[0][0]


# ---------------------------------------------------------------- text
def latex_to_html(t: str) -> str:
    t = t.strip()
    # links first, before braces are stripped
    out, i = [], 0
    while True:
        m = re.compile(r"\\href\s*\{").search(t, i)
        if not m:
            out.append(t[i:])
            break
        out.append(t[i : m.start()])
        url, j = read_group(t, m.end() - 1)
        while t[j].isspace():
            j += 1
        text, j = read_group(t, j)
        out.append(f'<a href="{url.strip()}">{latex_to_html(text)}</a>')
        i = j
    t = "".join(out)
    t = re.sub(r"\\url\{([^}]*)\}", r'<a href="\1">\1</a>', t)

    # font-awesome icons and spacing commands
    t = re.sub(r"\\fa[A-Za-z]*(\[[^\]]*\])?(\{[^}]*\})?", "", t)
    t = re.sub(r"\\[vh]space\*?\{[^}]*\}", "", t)
    t = re.sub(r"\\textcolor\{[^}]*\}", "", t)

    # simple formatting with one argument (repeat for nesting)
    for _ in range(4):
        t = re.sub(r"\\textbf\{([^{}]*)\}", r"<b>\1</b>", t)
        t = re.sub(r"\\(?:textit|emph)\{([^{}]*)\}", r"<i>\1</i>", t)
        t = re.sub(r"\\text(?:rm|sf|tt|sc|up)\{([^{}]*)\}", r"\1", t)

    t = t.replace("\\LaTeX", "LaTeX").replace("\\TeX", "TeX")
    t = re.sub(r"\$\\(mid)\$", "|", t)
    t = re.sub(r"\$([^$]*)\$", r"\1", t)
    t = t.replace("---", "—").replace("--", "–")
    t = t.replace("``", "“").replace("''", "”").replace("`", "‘")
    t = re.sub(r"\\([&%$#_])", r"\1", t)
    t = re.sub(r"\\[!,;:]", "", t)
    t = t.replace("~", " ").replace("\\\\", " ")
    t = re.sub(r"\\[A-Za-z]+\*?", "", t)  # any command we do not know
    t = t.replace("{", "").replace("}", "")
    return re.sub(r"\s+", " ", t).strip()


def split_newlines(t: str):
    return [p for p in (latex_to_html(x) for x in re.split(r"\\newline", t)) if p]


# ---------------------------------------------------------------- lists
ENV_RE = re.compile(r"\\(begin|end)\{(" + "|".join(LIST_ENVS) + r")\}")


def find_env(s: str, start=0):
    """First top-level list env in s[start:]: (begin_idx, inner_start, inner_end, end_idx)."""
    m = re.compile(r"\\begin\{(" + "|".join(LIST_ENVS) + r")\}").search(s, start)
    if not m:
        return None
    inner = m.end()
    if inner < len(s) and s[inner] == "[":
        _, inner = read_group(s, inner, "[", "]")
    depth = 0
    for e in ENV_RE.finditer(s, m.start()):
        depth += 1 if e.group(1) == "begin" else -1
        if depth == 0:
            return m.start(), inner, e.start(), e.end()
    raise ValueError("unclosed list near: " + s[m.start() : m.start() + 60])


def parse_items(body: str):
    """Split a list body on top-level \\item; return [(html, children)]."""
    cuts, depth_env, depth_brace, i = [], 0, 0, 0
    while i < len(body):
        c = body[i]
        if c == "\\":
            m = ENV_RE.match(body, i)
            if m:
                depth_env += 1 if m.group(1) == "begin" else -1
                i = m.end()
                continue
            if body.startswith("\\item", i) and not body[i + 5 : i + 6].isalpha():
                if depth_env == 0 and depth_brace == 0:
                    cuts.append(i)
                i += 5
                continue
            i += 2
            continue
        if c == "{":
            depth_brace += 1
        elif c == "}":
            depth_brace -= 1
        i += 1
    items = []
    for k, cut in enumerate(cuts):
        chunk = body[cut + 5 : cuts[k + 1] if k + 1 < len(cuts) else len(body)]
        children, text = [], chunk
        env = find_env(chunk)
        while env:
            b, ins, ine, e = env
            children += parse_items(chunk[ins:ine])
            text = text.replace(chunk[b:e], " ")
            env = find_env(chunk, e)
        text = text.strip()
        if text.startswith("{") and text.endswith("}"):
            text = text[1:-1]
        items.append((latex_to_html(text), children))
    return items


def render_items(items):
    out = []
    for text, children in items:
        if children:
            text += "<ul>" + "".join(f"<li>{t}</li>" for t in render_items(children)) + "</ul>"
        out.append(text)
    return out


def body_items(body: str):
    env = find_env(body)
    return render_items(parse_items(body[env[1] : env[2]])) if env else []


# ---------------------------------------------------------------- sections
CMD_RE = re.compile(r"\\(cvsection|cventry|cvhonor|cvskill)(?![A-Za-z])|\\begin\{cvparagraph\}")


def parse_file(src: str):
    """Yield (section title, kind, payload) events in document order."""
    src = strip_comments(src)
    for m in CMD_RE.finditer(src):
        name = m.group(1)
        if name == "cvsection":
            yield ("section", read_args(src, m.end(), 1)[0][0])
        elif name == "cventry":
            yield ("entry", read_args(src, m.end(), 5)[0])
        elif name == "cvhonor":
            yield ("honor", read_args(src, m.end(), 4)[0])
        elif name == "cvskill":
            yield ("skill", read_args(src, m.end(), 2)[0])
        else:
            end = src.index("\\end{cvparagraph}", m.end())
            yield ("paragraph", src[m.end() : end])


def build(root: Path):
    main = strip_comments((root / "resume.tex").read_text(encoding="utf-8"))
    # \name{first}{last}
    m = re.search(r"\\name\s*\{", main)
    (first, last), _ = read_args(main, m.end() - 1, 2)
    def plain(t):
        return re.sub(r"<[^>]+>", "", latex_to_html(t))

    full = f"{plain(first)} {plain(last)}"
    native = command_arg(main, "mothertonguename")
    if native:
        full += f" ({plain(native)})"
    info = [{"name": "Full Name", "value": full}]
    for key, label in (("address", "Affiliation"), ("email", "Email")):
        v = command_arg(main, key)
        if v:
            info.append({"name": label, "value": plain(v)})
    sections = [{"title": "General Information", "type": "map", "contents": info}]

    inputs = re.findall(r"\\input\{([^}]*)\}", main)
    cur = None
    for inp in inputs:
        path = root / (inp if inp.endswith(".tex") else inp + ".tex")
        for kind, payload in parse_file(path.read_text(encoding="utf-8")):
            if kind == "section":
                cur = {"title": latex_to_html(payload), "_rows": []}
                sections.append(cur)
            else:
                cur["_rows"].append((kind, payload))

    out = [sections[0]]
    for sec in sections[1:]:
        rows, title = sec.pop("_rows"), sec["title"]
        kinds = {k for k, _ in rows}
        if not rows:
            continue
        if kinds == {"paragraph"}:
            contents = []
            for _, p in rows:
                env = find_env(p)
                lead = latex_to_html(p[: env[0]] if env else p)
                if env:
                    pts = [t for t, _ in parse_items(p[env[1] : env[2]])]
                    lead = f"{lead.rstrip(':')}: {', '.join(pts)}."
                    tail = latex_to_html(p[env[3] :])
                    if tail:
                        lead += " " + tail
                contents.append(lead)
            out.append({"title": title, "type": "list", "contents": contents})
        elif kinds == {"entry"}:
            contents = []
            for _, (a, b, c, d, body) in rows:
                head, sub = (a, b) if title in ENTRY_HEADING_FIRST else (b, a)
                e = {"title": latex_to_html(head)}
                for k, v in (("institution", sub), ("location", c), ("year", d)):
                    if latex_to_html(v):
                        e[k] = latex_to_html(v)
                desc = body_items(body)
                if desc:
                    e["description"] = desc
                contents.append(e)
            out.append({"title": title, "type": "time_table", "contents": contents})
        elif kinds == {"honor"}:
            style, fmt = HONOR_STYLE.get(title, DEFAULT_HONOR_STYLE)
            if style == "entries":
                contents = [
                    {"title": latex_to_html(b), "institution": latex_to_html(a), "year": latex_to_html(d)}
                    for _, (a, b, c, d) in rows
                ]
            else:
                groups = {}
                for _, (a, b, c, d) in rows:
                    v = {x: latex_to_html(y) for x, y in zip("abcd", (a, b, c, d))}
                    groups.setdefault(v["d"], []).append(fmt.format(**v))
                contents = [{"year": y, "items": items} for y, items in groups.items()]
            out.append({"title": title, "type": "time_table", "contents": contents})
        elif kinds == {"skill"}:
            contents = [{"title": latex_to_html(a), "items": split_newlines(b)} for _, (a, b) in rows]
            out.append({"title": title, "type": "nested_list", "contents": contents})
        else:
            raise SystemExit(f"section {title!r} mixes {sorted(kinds)}; teach tex2cv.py how to show it")
    return out


class Dumper(yaml.SafeDumper):
    pass


def _str(dumper, s):
    return dumper.represent_scalar("tag:yaml.org,2002:str", s)


Dumper.add_representer(str, _str)

HEADER = """\
# GENERATED from the LaTeX CV by tools/tex2cv.py on every push to the CV repo.
# Do not edit by hand: change the LaTeX in Overleaf and push it to GitHub.
"""


def main():
    root, dest = Path(sys.argv[1]), Path(sys.argv[2])
    data = build(root)
    text = yaml.dump(data, Dumper=Dumper, allow_unicode=True, sort_keys=False, width=10**6, indent=2)
    text = re.sub(r"\n(- title:)", r"\n\n\1", text)  # blank line between sections
    dest.write_text(HEADER + "\n" + text, encoding="utf-8")
    print(f"wrote {dest}: {len(data)} sections")


if __name__ == "__main__":
    main()
