"""Confere o manifesto contra o repositório:  py tests/storage/test_manifest.py"""
import json, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]


def parse(text):
    return json.loads(text[text.index("= {") + 2:text.rindex("};") + 1])


def generate(*options):
    out = subprocess.run([sys.executable, str(ROOT / "ferramentas/gerar_manifesto.py"), "--tela", *options], capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        raise SystemExit(out.stderr.strip())
    return parse(out.stdout)


m = parse((ROOT / "js/module-manifest.js").read_text(encoding="utf-8"))
errors = []
listed = set(m["core"]["assets"] + m["shared"])
for item in m["extras"] + m["modules"]:
    listed.update(item["assets"])

# As fichas mudaram e o gerador não foi rodado
fresh = generate()
if {k: v for k, v in fresh.items() if k != "sizes"} != {k: v for k, v in m.items() if k != "sizes"}:
    errors.append("manifesto antigo: rodar py ferramentas/gerar_manifesto.py")
for a, size in m["sizes"].items():
    p = ROOT / (a[2:] or "index.html")
    if not p.is_file():
        errors.append("não existe: " + a)
    elif abs(p.stat().st_size - size) > max(4096, size * 0.05):
        errors.append("tamanho desatualizado: " + a)
for p in ROOT.glob("js/**/*.js"):
    a = "./" + p.relative_to(ROOT).as_posix()
    if a not in listed and "/_" not in a:
        errors.append("fora do manifesto: " + a)

html = (ROOT / "index.html").read_text(encoding="utf-8")
for a in re.findall(r'<script[^>]+src="(\./[^"]+)"', html):
    if a not in listed:
        errors.append("script do index.html fora do manifesto: " + a)
    if any(a in x.get("assets", []) for x in m["modules"]):
        errors.append("módulo baixável não pode ter <script> no index.html: " + a)
precached = set(m["core"]["assets"] + m["shared"] + [a for e in m["extras"] for a in e["assets"]])
for a in re.findall(r'<(?:script|link)[^>]+(?:src|href)="(\./[^"]+)"', html):
    if a not in precached:
        errors.append("usado na abertura e fora do precache: " + a)

for item in m["modules"] + m["core"]["modules"]:
    for a in item["startup"]:
        if a not in m["core"]["assets"]:
            errors.append("carregado na abertura e fora do núcleo: " + a)
    source = "".join((ROOT / a[2:]).read_text(encoding="utf-8") for a in item["scripts"] or [a for a in m["core"]["assets"] if f"/modulos/{item['id']}/" in a])
    name = item["global"]
    if name and not re.search(rf"(window|root|globalThis)\.{name} *=", source):
        errors.append(f'{item["id"]}: nenhum script dele define window.{name}')

# O módulo de exemplo tem de caber no manifesto sem mexer em mais nada
example = generate("--modelo")
new = [x for x in example["modules"] if x["id"] not in {y["id"] for y in m["modules"]}]
if len(new) != 1 or new[0]["id"] != "exemplo":
    errors.append("o módulo de js/modulos/_modelo não gerou uma entrada no manifesto")
print("\n".join(errors) or "manifesto ok")
raise SystemExit(1 if errors else 0)
