"""Gera js/module-manifest.js: quais arquivos são de cada módulo e quanto pesam.
Rodar depois de criar, remover ou mudar o tamanho de arquivos do app:  py tests/storage/build_manifest.py"""
import json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parents[2]
VERSION = "1.14.7"  # versão do app; mude a cada release


def files(*patterns):
    found = []
    for pattern in patterns:
        hits = sorted(p.relative_to(ROOT).as_posix() for p in ROOT.glob(pattern) if p.is_file())
        assert hits, "nenhum arquivo para " + pattern
        found += hits
    return ["./" + h for h in found]


def first(front, rest):
    front = files(*front)
    return front + [f for f in files(*rest) if f not in front]


core = ["./", "./index.html", "./boas-vindas.html", "./manifest.webmanifest"] + files(
    "css/**/*.css",
    "js/module-manifest.js", "js/tutorial-data.js", "js/header-help.js", "js/file-icons.js", "js/perf-monitor.js", "js/tour-copy.js", "js/tutorial-engine.js", "js/tutorial-timeline.js", "js/tutorial-colors.js", "js/tutorial-library.js", "js/app.js", "js/study-modules.js", "js/typing-rise.js",
    "js/radial-sectors.js", "js/model3d/collab3d.js", "js/storage-manager.js",
    "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512-maskable.png", "icons/icon-512.png",
    "vendor/tailwind.min.css", "vendor/fonts/*")
shared = files("vendor/katex/katex.min.*", "vendor/katex/fonts/*.woff2", "vendor/marked/marked.min.js",
               "vendor/dompurify/purify.min.js", "vendor/mermaid/mermaid.min.js", "vendor/html2canvas/html2canvas.min.js",
               # O esboço 2D: da Modelagem 3D e do desenho técnico da Lousa
               "js/model3d-studio.js", *["js/model3d/%s.js" % n for n in "sketch-tools sketch dimensions sketch-text sketch-edit constraints spline marquee".split()],
               "vendor/planegcs/index.js", "vendor/planegcs/sketch/*.js", "vendor/planegcs/planegcs_dist/*.js", "vendor/planegcs/planegcs_dist/*.wasm")

PDB = "PaperDashDB"
extras = [
    {"id": "music", "label": "Player de música", "assets": files("js/music-player.js", "js/music-files.js"),
     "data": {"idb": [{"db": PDB, "stores": ["audio_tracks"]}], "localStorage": ["paperdash-music-*"]},
     "erases": "as músicas importadas e as preferências do player"},
    {"id": "library", "label": "Biblioteca e backup", "assets": files("js/library-explorer.js", "js/gdrive-sync.js", "js/folder-sync.js", "js/disk-folders.js"),
     "data": {"idb": [{"db": "PaperDashFolder", "stores": ["handles"]}], "localStorage": ["paperdash-library-folders", "paperdash-folder-makers", "paperdash-gdrive-client-id"]}},
]
core_data = {"idb": [{"db": PDB, "stores": ["papers", "user_states"]}], "localStorage": []}


def module(id, assets, data, erases, **more):
    return {"id": id, "kind": "downloadable", "assets": assets, "data": data, "erases": erases, **more}


downloadable = [
    # "boot": precisa estar carregado antes de o app abrir os dados (nesta ordem)
    module("board", first(["js/board-editor.js"], ["js/board-editor/*.js", "js/collab.js"]),
           {"idb": [{"db": PDB, "stores": ["boards", "board_assets"]}],
            "localStorage": ["paperdash-board-*", "paperdash_custom_shapes_v1", "paperdash_saved_subflows_v1", "paperdash-radial-menu-config", "paperdash-programming-os"]},
           "todos os quadros da Lousa e as imagens guardadas (inclusive as usadas na Modelagem 3D e nos estudos)",
           boot=["./js/model3d/spline.js", "./js/model3d/sketch-tools.js", "./js/board-editor.js"] + ["./js/board-editor/board-%s.js" % n for n in
                 "cpp-defs cpp-render cpp-eval cpp-runner cpp-menus cpp-vector cpp-loop-blocks cpp-math cpp-ternary cpp-map cpp-set cpp-adapter custom-shapes cad cad-sketch radial-menu radial-editor arrows rotate elements colors text-styles files frames anim-core anim-render anim-presets anim-ui anim-timeline anim-stage anim-export resize-guides pens chalk sounds clipboard model3d help".split()] + ["./js/collab.js"]),
    module("kanban", files("js/kanban-board.js"),
           {"idb": [{"db": PDB, "stores": ["kanbans"]}], "localStorage": ["paperdash-kanban-*"]},
           "todos os quadros e cartões", boot=["./js/kanban-board.js"], light=True),
    module("pdf", files("js/pdf-viewer.js", "vendor/pdfjs/*.js"),
           {"idb": [{"db": PDB, "stores": ["pdfs", "pdf_annotations"]}], "localStorage": ["paperdash-pdf-*", "paperdash-split-*"]},
           "o PDF aberto e todas as marcações"),
    module("cpp", files("js/cpp-studio.js"),
           {"idb": [], "localStorage": ["paperdash-cpp-*"]}, "o código guardado no editor", light=True),
    module("markdown", files("js/markdown-studio.js"),
           {"idb": [], "localStorage": ["paperdash_md_studio_v1"]}, "TODOS os documentos do Markdown", light=True),
    module("latex", files("js/latex-studio.js"),
           {"idb": [{"db": "PaperDashLatexDB", "stores": ["projects", "snapshots"]}], "localStorage": ["paperdash_latex_*"]},
           "todos os projetos LaTeX e seus instantâneos", light=True),
    module("spice", files("js/spice-studio.js", "js/spice/*.js", "js/spice/arduino/*.js", "vendor/avr8js/index.js", "vendor/avr8js/types.js", "vendor/avr8js/peripherals/*.js",
                          *["vendor/avr8js/cpu/%s.js" % n for n in "cpu instruction-table interrupt".split()]),
           {"idb": [{"db": PDB, "stores": ["circuits", "spice_models"]}], "localStorage": ["paperdash_spice_*", "paperdash-spice-*"]},
           "os circuitos e os modelos .model/.subckt",
           subitems=[{"id": "spice-wasm", "label": "Motor ngspice WASM", "cacheName": "paperdash-spice-wasm-v1",
                      "assets": files("vendor/ngspice-wasm/ngspice-engine.mjs", "vendor/ngspice-wasm/ngspice.wasm")}]),
    module("model3d", [f for f in files("js/model3d/*.js", "js/spice/3d-models/*.js") if not f.endswith("collab3d.js") and f not in shared],
           {"idb": [{"db": PDB, "stores": ["models3d"]}, {"db": "paperdash-m3d-cache", "stores": ["meshes"]}], "localStorage": ["paperdash-m3d-*"]},
           "todos os modelos 3D",
           # Bibliotecas grandes: cache próprio, que não muda de nome a cada versão
           libCache="paperdash-3d-v1",
           libAssets=files("vendor/three/*.js", "vendor/replicad/*.js", "vendor/replicad/*.wasm")),
    module("graficos", files("js/graficos-studio.js"),
           {"idb": [{"db": PDB, "stores": ["graphs", "graph_presets", "graph_style_snapshots"]}], "localStorage": ["paperdash-graficos-*"]},
           "todos os gráficos salvos, os presets e os estilos de exportação", light=True),
]

every = core + shared + [a for m in extras + downloadable for a in m["assets"] + m.get("libAssets", [])
                         + [s for i in m.get("subitems", []) for s in i["assets"]]]
assert len(every) == len(set(every)), "arquivo em dois módulos"
sizes = {a: (ROOT / (a[2:] or "index.html")).stat().st_size for a in every if a != "./js/module-manifest.js"}

manifest = {"version": VERSION, "core": {"assets": core, "data": core_data}, "shared": shared,
            "extras": extras, "modules": downloadable, "sizes": sizes}
(ROOT / "js/module-manifest.js").write_text(
    "// GERADO por tests/storage/build_manifest.py: não editar à mão.\n"
    "// Fonte única de quais arquivos e dados são de cada módulo (lida pela página e pelo sw.js).\n"
    "(function (root) {\n  root.PAPERDASH_MODULE_MANIFEST = "
    + json.dumps(manifest, ensure_ascii=False, indent=1) + ";\n})(typeof self !== \"undefined\" ? self : this);\n",
    encoding="utf-8", newline="\n")
print(len(sizes), "arquivos")
