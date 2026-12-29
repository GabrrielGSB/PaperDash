"""Gera js/module-manifest.js a partir das fichas (modulo.json) de cada módulo.

Rodar depois de criar, remover ou mudar o tamanho de arquivos do app, ou de mudar uma ficha:
    py ferramentas/gerar_manifesto.py
Os campos da ficha estão explicados em js/modulos/_modelo/LEIA-ME.md.
Com --tela, mostra o manifesto em vez de gravar; com --modelo também, inclui o módulo de exemplo (usado nos testes).
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
VERSION = "1.16.10"  # versão do app; mude a cada release
TO_SCREEN = "--tela" in sys.argv
WITH_MODEL = TO_SCREEN and "--modelo" in sys.argv

# Campos aceitos: um nome errado na ficha não pode passar em silêncio
FIELDS = {"id", "idAntigo", "tipo", "global", "rotulo", "abas", "scripts", "inicio", "abertura", "nucleo", "compartilhado", "inclui", "painelProprio", "tela", "vendor",
          "cacheBibliotecas", "bibliotecas", "subitens", "arquivos", "leve", "cor", "icone", "dados", "apaga", "usa"}
TAB_FIELDS = {"id", "label", "short", "ordem", "precisaDocumento", "oculta", "icon", "boasVindas"}
REQUIRED = {"baixavel": {"global", "abas", "scripts", "cor", "dados", "apaga"}, "extra": {"rotulo", "cor", "icone", "dados"}, "nucleo": set()}


def fail(message):
    sys.stderr.reconfigure(encoding="utf-8")
    sys.exit("Manifesto não gerado. " + message)


def files(*patterns):
    found = []
    for pattern in patterns:
        hits = sorted(p.relative_to(ROOT).as_posix() for p in ROOT.glob(pattern) if p.is_file())
        if not hits:
            fail("Nenhum arquivo para " + pattern)
        found += hits
    return ["./" + h for h in found]


class Card:
    """Uma ficha e os arquivos da pasta dela."""

    def __init__(self, path):
        self.dir = path.parent.relative_to(ROOT).as_posix()
        self.name = path.relative_to(ROOT).as_posix()
        try:
            self.data = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            fail(f"{self.name}: não é um JSON válido ({e})")
        d = self.data
        kind = d.get("tipo")
        if kind not in REQUIRED:
            fail(f'{self.name}: "tipo" deve ser baixavel, nucleo ou extra')
        for label, extra in (("desconhecido", set(d) - FIELDS), ("faltando", ({"id"} | REQUIRED[kind]) - set(d))):
            if extra:
                fail(f"{self.name}: campo {label}: {', '.join(sorted(extra))}")
        for tab in d.get("abas", []):
            if set(tab) - TAB_FIELDS:
                fail(f"{self.name}: campo desconhecido na aba: {', '.join(sorted(set(tab) - TAB_FIELDS))}")
            if not tab.get("oculta") and not {"id", "label", "short", "ordem", "icon", "boasVindas"} <= set(tab):
                fail(f"{self.name}: a aba precisa de id, label, short, ordem, icon e boasVindas")

    def load(self):
        for field in ("scripts", "inclui", "vendor", "bibliotecas"):
            self.paths(field)  # avisa já se algum não existe
        self.own = files(self.dir + "/**/*.js")
        self.startup = self.paths("abertura")
        self.core = self.startup + self.paths("nucleo")
        self.shared = self.paths("compartilhado")

    def paths(self, field, source=None):
        """Caminhos da ficha: relativos à pasta dela, ou à raiz quando começam por js/ ou vendor/."""
        out = []
        for p in (source or self.data).get(field, []):
            out += files(p if re.match(r"(js|vendor)/", p) else f"{self.dir}/{p}")
        return out

    def common(self):
        d = self.data
        out = {"id": d["id"], "global": d.get("global")}
        if "idAntigo" in d:
            out["formerId"] = d["idAntigo"]
        if "abas" in d:
            out["label"] = d["abas"][0]["label"]
        for field, key in (("inicio", "boot"), ("painelProprio", "ownPanel"), ("tela", "screen"), ("cor", "color"), ("icone", "icon")):
            if field in d:
                out[key] = d[field]
        if "tela" in d:
            out["screen"] = {"bodyClass": d["tela"].get("classe"), "margin": d["tela"].get("margem"), "splitMargin": d["tela"].get("margemDividida")}
        if "arquivos" in d:
            a = d["arquivos"]
            out["files"] = {key: a[field] for field, key in (("um", "one"), ("muitos", "many"), ("titulo", "title"), ("extensoes", "exts"), ("marca", "mark"),
                                                             ("raiz", "root"), ("campos", "fields"), ("icone", "icon")) if field in a}
            if "marca" in a or "campos" in a:
                out["files"]["json"] = True
        out["scripts"] = self.paths("scripts")
        out["startup"] = self.startup
        out["projectKeys"] = d.get("dados", {}).get("porProjeto", [])
        return out

    def stored(self):
        return {"idb": self.data["dados"].get("idb", []), "localStorage": self.data["dados"].get("localStorage", [])}


paths = sorted(p for p in ROOT.glob("js/**/modulo.json") if WITH_MODEL or not p.parent.name.startswith("_"))
cards = [Card(p) for p in paths]
for folder in sorted((ROOT / "js/modulos").iterdir()):
    if folder.is_dir() and not folder.name.startswith("_") and not (folder / "modulo.json").is_file():
        fail(f"js/modulos/{folder.name} não tem modulo.json")

for what, ids in (("módulo", [c.data["id"] for c in cards]), ("aba", [t["id"] for c in cards for t in c.data.get("abas", [])])):
    for one in ids:
        if ids.count(one) > 1:
            fail(f'O id de {what} "{one}" está em mais de uma ficha')
for card in cards:
    card.load()

tabs = []
for card in cards:
    for tab in card.data.get("abas", []):
        w = tab.get("boasVindas", {})
        tabs.append((tab.get("ordem", 9999), {
            "id": tab["id"], "module": card.data["id"], "label": tab["label"], "short": tab.get("short", tab["label"]), "icon": tab.get("icon", ""),
            **({"needsPaper": True} if tab.get("precisaDocumento") else {}), **({"hidden": True} if tab.get("oculta") else {}),
            **({"welcome": {"tip": w["resumo"], **({"name": w["nome"]} if "nome" in w else {}), "about": w["sobre"], "uses": w["destaques"], **({"main": True} if w.get("principal") else {})}} if w else {})}))
tabs.sort(key=lambda t: t[0])
order = {t["module"]: i for i, (_, t) in reversed(list(enumerate(tabs)))}
cards.sort(key=lambda c: order.get(c.data["id"], 9999))

core = ["./", "./index.html", "./boas-vindas.html", "./manifest.webmanifest"] + files(
    "css/**/*.css", "js/module-manifest.js", "js/base/*.js", "js/componentes/*.js",
    "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512-maskable.png", "icons/icon-512.png",
    "vendor/tailwind.min.css", "vendor/fonts/*")
shared = files("vendor/katex/katex.min.*", "vendor/katex/fonts/*.woff2", "vendor/marked/marked.min.js",
               "vendor/dompurify/purify.min.js", "vendor/mermaid/mermaid.min.js", "vendor/html2canvas/html2canvas.min.js",
               "vendor/planegcs/index.js", "vendor/planegcs/sketch/*.js", "vendor/planegcs/planegcs_dist/*.js", "vendor/planegcs/planegcs_dist/*.wasm")
core_data = {"idb": [{"db": "PaperDashDB", "stores": ["papers", "user_states"]}], "localStorage": []}

modules, extras, core_modules = [], [], []
for card in cards:
    d = card.data
    base = card.common()
    core += card.core
    shared += card.shared
    if d["tipo"] == "nucleo":
        core += [f for f in card.own if f not in card.core]
        core_modules.append(base)
        continue
    # O primeiro da lista é o arquivo principal: é por ele que o sw.js sabe se o módulo já estava guardado
    assets = [f for f in card.own if f not in card.core and f not in card.shared]
    main = next((f for f in base["scripts"] if f in assets), None)
    assets = ([main] if main else []) + [f for f in assets if f != main] + card.paths("inclui") + card.paths("vendor")
    if d["tipo"] == "extra":
        extras.append({**base, "label": d["rotulo"], "assets": assets, "data": card.stored(), **({"erases": d["apaga"]} if "apaga" in d else {})})
        continue
    more = {}
    if d.get("leve"):
        more["light"] = True
    if "cacheBibliotecas" in d:
        more.update(libCache=d["cacheBibliotecas"], libAssets=card.paths("bibliotecas"))
    if "subitens" in d:
        more["subitems"] = [{"id": s["id"], "label": s["rotulo"], "cacheName": s["cache"], "color": s["cor"], "icon": s["icone"], "assets": card.paths("vendor", s)} for s in d["subitens"]]
    modules.append({**base, "kind": "downloadable", "assets": assets, "data": card.stored(), "erases": d["apaga"], **more})

every = core + shared + [a for m in extras + modules for a in m["assets"] + m.get("libAssets", []) + [s for i in m.get("subitems", []) for s in i["assets"]]]
twice = sorted({a for a in every if every.count(a) > 1})
if twice:
    fail("Arquivo em dois lugares: " + ", ".join(twice))
for m in modules + extras + core_modules:
    for a in m["scripts"]:
        if a not in every:
            fail(f'{m["id"]}: o script {a} não está em nenhum módulo')
sizes = {a: (ROOT / (a[2:] or "index.html")).stat().st_size for a in every if a != "./js/module-manifest.js"}

manifest = {"version": VERSION, "tabs": [t for _, t in tabs], "core": {"assets": core, "data": core_data, "modules": core_modules}, "shared": shared,
            "extras": extras, "modules": modules, "sizes": sizes}
text = ("// GERADO por ferramentas/gerar_manifesto.py a partir dos modulo.json: não editar à mão.\n"
        "// Fonte única de quais arquivos, abas e dados são de cada módulo (lida pela página, pelas boas-vindas e pelo sw.js).\n"
        "(function (root) {\n  root.PAPERDASH_MODULE_MANIFEST = "
        + json.dumps(manifest, ensure_ascii=False, indent=1) + ";\n})(typeof self !== \"undefined\" ? self : this);\n")
if TO_SCREEN:
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    sys.stdout.write(text)
else:
    (ROOT / "js/module-manifest.js").write_text(text, encoding="utf-8", newline="\n")
    print(len(sizes), "arquivos,", len(modules), "módulos,", len(tabs), "abas")
