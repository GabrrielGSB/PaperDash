"""Confere o manifesto contra o repositório:  py tests/storage/test_manifest.py"""
import json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parents[2]
text = (ROOT / "js/module-manifest.js").read_text(encoding="utf-8")
m = json.loads(text[text.index("= {") + 2:text.rindex("};") + 1])
errors = []
listed = set(m["core"]["assets"] + m["shared"])
for item in m["extras"] + m["modules"]:
    listed.update(item["assets"])
for a, size in m["sizes"].items():
    p = ROOT / (a[2:] or "index.html")
    if not p.is_file():
        errors.append("não existe: " + a)
    elif abs(p.stat().st_size - size) > max(4096, size * 0.05):
        errors.append("tamanho desatualizado: " + a)
for p in ROOT.glob("js/**/*.js"):
    a = "./" + p.relative_to(ROOT).as_posix()
    if a not in listed:
        errors.append("fora do manifesto: " + a)
for a in re.findall(r'<script[^>]+src="(\./[^"]+)"', (ROOT / "index.html").read_text(encoding="utf-8")):
    if a not in listed:
        errors.append("script do index.html fora do manifesto: " + a)
    if any(a in x.get("assets", []) for x in m["modules"]):
        errors.append("módulo baixável não pode ter <script> no index.html: " + a)
app = (ROOT / "js/app.js").read_text(encoding="utf-8")
ids = set(re.findall(r'^    id: "([a-z0-9]+)",', app[app.index("const MODULES"):app.index("\n];", app.index("const MODULES"))], re.M))
for item in m["modules"]:
    if item["id"] not in ids:
        errors.append("id sem aba em MODULES: " + item["id"])
    for a in item.get("boot", []):
        if a not in item["assets"] and a not in m["shared"]:
            errors.append("boot fora dos assets: " + a)
precached = set(m["core"]["assets"] + m["shared"] + [a for e in m["extras"] for a in e["assets"]])
for a in re.findall(r'<(?:script|link)[^>]+(?:src|href)="(\./[^"]+)"', (ROOT / "index.html").read_text(encoding="utf-8")):
    if a not in precached:
        errors.append("usado na abertura e fora do precache: " + a)
print("\n".join(errors) or "manifesto ok")
raise SystemExit(1 if errors else 0)
