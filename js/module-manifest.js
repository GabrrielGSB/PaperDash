// GERADO por tests/storage/build_manifest.py: não editar à mão.
// Fonte única de quais arquivos e dados são de cada módulo (lida pela página e pelo sw.js).
(function (root) {
  root.PAPERDASH_MODULE_MANIFEST = {
 "version": "1.14.0",
 "core": {
  "assets": [
   "./",
   "./index.html",
   "./boas-vindas.html",
   "./styles.css",
   "./manifest.webmanifest",
   "./js/module-manifest.js",
   "./js/tutorial-data.js",
   "./js/header-help.js",
   "./js/perf-monitor.js",
   "./js/tour-copy.js",
   "./js/tutorial-engine.js",
   "./js/tutorial-timeline.js",
   "./js/tutorial-colors.js",
   "./js/tutorial-library.js",
   "./js/app.js",
   "./js/study-modules.js",
   "./js/typing-rise.js",
   "./js/radial-sectors.js",
   "./js/model3d/collab3d.js",
   "./js/storage-manager.js",
   "./icons/icon-180.png",
   "./icons/icon-192.png",
   "./icons/icon-512-maskable.png",
   "./icons/icon-512.png",
   "./vendor/tailwind.min.css",
   "./vendor/fonts/font-1.woff2",
   "./vendor/fonts/font-10.woff2",
   "./vendor/fonts/font-11.woff2",
   "./vendor/fonts/font-12.woff2",
   "./vendor/fonts/font-13.woff2",
   "./vendor/fonts/font-2.woff2",
   "./vendor/fonts/font-3.woff2",
   "./vendor/fonts/font-4.woff2",
   "./vendor/fonts/font-5.woff2",
   "./vendor/fonts/font-6.woff2",
   "./vendor/fonts/font-7.woff2",
   "./vendor/fonts/font-8.woff2",
   "./vendor/fonts/font-9.woff2",
   "./vendor/fonts/fonts.css"
  ],
  "data": {
   "idb": [
    {
     "db": "PaperDashDB",
     "stores": [
      "papers",
      "user_states"
     ]
    }
   ],
   "localStorage": []
  }
 },
 "shared": [
  "./vendor/katex/katex.min.css",
  "./vendor/katex/katex.min.js",
  "./vendor/katex/fonts/KaTeX_AMS-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_Main-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2",
  "./vendor/katex/fonts/KaTeX_Math-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2",
  "./vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Script-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size1-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size2-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size3-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Size4-Regular.woff2",
  "./vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2",
  "./vendor/marked/marked.min.js",
  "./vendor/dompurify/purify.min.js",
  "./vendor/mermaid/mermaid.min.js",
  "./vendor/html2canvas/html2canvas.min.js",
  "./js/model3d-studio.js",
  "./js/model3d/sketch-tools.js",
  "./js/model3d/sketch.js",
  "./js/model3d/dimensions.js",
  "./js/model3d/sketch-text.js",
  "./js/model3d/sketch-edit.js",
  "./js/model3d/constraints.js",
  "./js/model3d/spline.js",
  "./js/model3d/marquee.js",
  "./vendor/planegcs/index.js",
  "./vendor/planegcs/sketch/emsc_vectors.js",
  "./vendor/planegcs/sketch/gcs_wrapper.js",
  "./vendor/planegcs/sketch/geom_params.js",
  "./vendor/planegcs/sketch/sketch_index.js",
  "./vendor/planegcs/sketch/sketch_primitive.js",
  "./vendor/planegcs/planegcs_dist/constraint_param_index.js",
  "./vendor/planegcs/planegcs_dist/constraints.js",
  "./vendor/planegcs/planegcs_dist/enums.js",
  "./vendor/planegcs/planegcs_dist/gcs_system.js",
  "./vendor/planegcs/planegcs_dist/id.js",
  "./vendor/planegcs/planegcs_dist/planegcs.js",
  "./vendor/planegcs/planegcs_dist/planegcs.wasm"
 ],
 "extras": [
  {
   "id": "music",
   "label": "Player de música",
   "assets": [
    "./js/music-player.js",
    "./js/music-files.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "audio_tracks"
      ]
     }
    ],
    "localStorage": [
     "paperdash-music-*"
    ]
   },
   "erases": "as músicas importadas e as preferências do player"
  },
  {
   "id": "library",
   "label": "Biblioteca e backup",
   "assets": [
    "./js/library-explorer.js",
    "./js/gdrive-sync.js",
    "./js/folder-sync.js",
    "./js/disk-folders.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashFolder",
      "stores": [
       "handles"
      ]
     }
    ],
    "localStorage": [
     "paperdash-library-folders",
     "paperdash-folder-makers",
     "paperdash-gdrive-client-id"
    ]
   }
  }
 ],
 "modules": [
  {
   "id": "board",
   "kind": "downloadable",
   "assets": [
    "./js/board-editor.js",
    "./js/board-editor/board-arrows.js",
    "./js/board-editor/board-cad-sketch.js",
    "./js/board-editor/board-cad.js",
    "./js/board-editor/board-chalk.js",
    "./js/board-editor/board-clipboard.js",
    "./js/board-editor/board-colors.js",
    "./js/board-editor/board-cpp-adapter.js",
    "./js/board-editor/board-cpp-defs.js",
    "./js/board-editor/board-cpp-eval.js",
    "./js/board-editor/board-cpp-loop-blocks.js",
    "./js/board-editor/board-cpp-map.js",
    "./js/board-editor/board-cpp-math.js",
    "./js/board-editor/board-cpp-menus.js",
    "./js/board-editor/board-cpp-render.js",
    "./js/board-editor/board-cpp-runner.js",
    "./js/board-editor/board-cpp-set.js",
    "./js/board-editor/board-cpp-ternary.js",
    "./js/board-editor/board-cpp-vector.js",
    "./js/board-editor/board-custom-shapes.js",
    "./js/board-editor/board-elements.js",
    "./js/board-editor/board-files.js",
    "./js/board-editor/board-frames.js",
    "./js/board-editor/board-help.js",
    "./js/board-editor/board-model3d.js",
    "./js/board-editor/board-pens.js",
    "./js/board-editor/board-radial-editor.js",
    "./js/board-editor/board-radial-menu.js",
    "./js/board-editor/board-resize-guides.js",
    "./js/board-editor/board-rotate.js",
    "./js/board-editor/board-sounds.js",
    "./js/board-editor/board-text-styles.js",
    "./js/collab.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "boards",
       "board_assets"
      ]
     }
    ],
    "localStorage": [
     "paperdash-board-*",
     "paperdash_custom_shapes_v1",
     "paperdash_saved_subflows_v1",
     "paperdash-radial-menu-config",
     "paperdash-programming-os"
    ]
   },
   "erases": "todos os quadros da Lousa e as imagens guardadas (inclusive as usadas na Modelagem 3D e nos estudos)",
   "boot": [
    "./js/model3d/spline.js",
    "./js/model3d/sketch-tools.js",
    "./js/board-editor.js",
    "./js/board-editor/board-cpp-defs.js",
    "./js/board-editor/board-cpp-render.js",
    "./js/board-editor/board-cpp-eval.js",
    "./js/board-editor/board-cpp-runner.js",
    "./js/board-editor/board-cpp-menus.js",
    "./js/board-editor/board-cpp-vector.js",
    "./js/board-editor/board-cpp-loop-blocks.js",
    "./js/board-editor/board-cpp-math.js",
    "./js/board-editor/board-cpp-ternary.js",
    "./js/board-editor/board-cpp-map.js",
    "./js/board-editor/board-cpp-set.js",
    "./js/board-editor/board-cpp-adapter.js",
    "./js/board-editor/board-custom-shapes.js",
    "./js/board-editor/board-cad.js",
    "./js/board-editor/board-cad-sketch.js",
    "./js/board-editor/board-radial-menu.js",
    "./js/board-editor/board-radial-editor.js",
    "./js/board-editor/board-arrows.js",
    "./js/board-editor/board-rotate.js",
    "./js/board-editor/board-elements.js",
    "./js/board-editor/board-colors.js",
    "./js/board-editor/board-text-styles.js",
    "./js/board-editor/board-files.js",
    "./js/board-editor/board-frames.js",
    "./js/board-editor/board-resize-guides.js",
    "./js/board-editor/board-pens.js",
    "./js/board-editor/board-chalk.js",
    "./js/board-editor/board-sounds.js",
    "./js/board-editor/board-clipboard.js",
    "./js/board-editor/board-model3d.js",
    "./js/board-editor/board-help.js",
    "./js/collab.js"
   ]
  },
  {
   "id": "kanban",
   "kind": "downloadable",
   "assets": [
    "./js/kanban-board.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "kanbans"
      ]
     }
    ],
    "localStorage": [
     "paperdash-kanban-*"
    ]
   },
   "erases": "todos os quadros e cartões",
   "boot": [
    "./js/kanban-board.js"
   ],
   "light": true
  },
  {
   "id": "pdf",
   "kind": "downloadable",
   "assets": [
    "./js/pdf-viewer.js",
    "./vendor/pdfjs/pdf.min.js",
    "./vendor/pdfjs/pdf.worker.min.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "pdfs",
       "pdf_annotations"
      ]
     }
    ],
    "localStorage": [
     "paperdash-pdf-*",
     "paperdash-split-*"
    ]
   },
   "erases": "o PDF aberto e todas as marcações"
  },
  {
   "id": "cpp",
   "kind": "downloadable",
   "assets": [
    "./js/cpp-studio.js"
   ],
   "data": {
    "idb": [],
    "localStorage": [
     "paperdash-cpp-*"
    ]
   },
   "erases": "o código guardado no editor",
   "light": true
  },
  {
   "id": "markdown",
   "kind": "downloadable",
   "assets": [
    "./js/markdown-studio.js"
   ],
   "data": {
    "idb": [],
    "localStorage": [
     "paperdash_md_studio_v1"
    ]
   },
   "erases": "TODOS os documentos do Markdown",
   "light": true
  },
  {
   "id": "latex",
   "kind": "downloadable",
   "assets": [
    "./js/latex-studio.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashLatexDB",
      "stores": [
       "projects",
       "snapshots"
      ]
     }
    ],
    "localStorage": [
     "paperdash_latex_*"
    ]
   },
   "erases": "todos os projetos LaTeX e seus instantâneos",
   "light": true
  },
  {
   "id": "spice",
   "kind": "downloadable",
   "assets": [
    "./js/spice-studio.js",
    "./js/spice/spice-design-editor.js",
    "./js/spice/spice-engine-adapter.js",
    "./js/spice/spice-engine-bridge.js",
    "./js/spice/spice-engine-ideal.js",
    "./js/spice/spice-engine-wasm.js",
    "./js/spice/spice-examples-explorer.js",
    "./js/spice/spice-json-io.js",
    "./js/spice/spice-model-code-editor.js",
    "./js/spice/spice-models-explorer.js",
    "./js/spice/spice-models.js",
    "./js/spice/spice-netlist-editor.js",
    "./js/spice/spice-netlist-gen.js",
    "./js/spice/spice-raw-parser.js",
    "./js/spice/spice-report.js",
    "./js/spice/spice-schematic.js",
    "./js/spice/spice-symbols.js",
    "./js/spice/spice-templates.js",
    "./js/spice/spice-utils.js",
    "./js/spice/spice-waveforms.js",
    "./js/spice/spice-worker.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "circuits",
       "spice_models"
      ]
     }
    ],
    "localStorage": [
     "paperdash_spice_*",
     "paperdash-spice-*"
    ]
   },
   "erases": "os circuitos e os modelos .model/.subckt",
   "subitems": [
    {
     "id": "spice-wasm",
     "label": "Motor ngspice WASM",
     "cacheName": "paperdash-spice-wasm-v1",
     "assets": [
      "./vendor/ngspice-wasm/ngspice-engine.mjs",
      "./vendor/ngspice-wasm/ngspice.wasm"
     ]
    }
   ]
  },
  {
   "id": "model3d",
   "kind": "downloadable",
   "assets": [
    "./js/model3d/analysis-worker.js",
    "./js/model3d/appearance.js",
    "./js/model3d/arrow.js",
    "./js/model3d/assembly.js",
    "./js/model3d/boxselect.js",
    "./js/model3d/clipboard.js",
    "./js/model3d/configs.js",
    "./js/model3d/construct.js",
    "./js/model3d/contact.js",
    "./js/model3d/drawing-sheet.js",
    "./js/model3d/drawing.js",
    "./js/model3d/dynamics.js",
    "./js/model3d/exporters.js",
    "./js/model3d/extrude.js",
    "./js/model3d/fem-mesh.js",
    "./js/model3d/fem-shape.js",
    "./js/model3d/fem.js",
    "./js/model3d/files-window.js",
    "./js/model3d/formcage.js",
    "./js/model3d/forms.js",
    "./js/model3d/history.js",
    "./js/model3d/hover.js",
    "./js/model3d/images.js",
    "./js/model3d/inertia.js",
    "./js/model3d/inspect.js",
    "./js/model3d/joints-solve.js",
    "./js/model3d/joints.js",
    "./js/model3d/kernel-form.js",
    "./js/model3d/kernel-inspect.js",
    "./js/model3d/kernel-mesh.js",
    "./js/model3d/kernel-modify.js",
    "./js/model3d/kernel-scale.js",
    "./js/model3d/kernel-standard.js",
    "./js/model3d/kernel-surface.js",
    "./js/model3d/kernel-worker.js",
    "./js/model3d/looks.js",
    "./js/model3d/materials.js",
    "./js/model3d/measures.js",
    "./js/model3d/mesh-analysis.js",
    "./js/model3d/mesh-core.js",
    "./js/model3d/mesh-edit.js",
    "./js/model3d/mesh-ops.js",
    "./js/model3d/mesh-recognize.js",
    "./js/model3d/meshcache.js",
    "./js/model3d/modify.js",
    "./js/model3d/motion.js",
    "./js/model3d/parametric.js",
    "./js/model3d/parts.js",
    "./js/model3d/radial-config.js",
    "./js/model3d/record.js",
    "./js/model3d/references.js",
    "./js/model3d/refimages.js",
    "./js/model3d/refine.js",
    "./js/model3d/render.js",
    "./js/model3d/revolve.js",
    "./js/model3d/ruler.js",
    "./js/model3d/sim-worker.js",
    "./js/model3d/simulate.js",
    "./js/model3d/sketch-import.js",
    "./js/model3d/solids.js",
    "./js/model3d/standard-data.js",
    "./js/model3d/steppreview.js",
    "./js/model3d/subd.js",
    "./js/model3d/surface.js",
    "./js/model3d/tablebuttons.js",
    "./js/model3d/textures.js",
    "./js/model3d/tools.js",
    "./js/model3d/viewcube.js",
    "./js/model3d/viewport.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "models3d"
      ]
     },
     {
      "db": "paperdash-m3d-cache",
      "stores": [
       "meshes"
      ]
     }
    ],
    "localStorage": [
     "paperdash-m3d-*"
    ]
   },
   "erases": "todos os modelos 3D",
   "libCache": "paperdash-3d-v1",
   "libAssets": [
    "./vendor/three/OrbitControls.js",
    "./vendor/three/TransformControls.js",
    "./vendor/three/three.core.js",
    "./vendor/three/three.module.js",
    "./vendor/replicad/casting-vXEZqO1R.js",
    "./vendor/replicad/replicad.js",
    "./vendor/replicad/replicad_single.js",
    "./vendor/replicad/replicad_single.wasm"
   ]
  },
  {
   "id": "graficos",
   "kind": "downloadable",
   "assets": [
    "./js/graficos-studio.js"
   ],
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "graphs",
       "graph_presets",
       "graph_style_snapshots"
      ]
     }
    ],
    "localStorage": [
     "paperdash-graficos-*"
    ]
   },
   "erases": "todos os gráficos salvos, os presets e os estilos de exportação",
   "light": true
  }
 ],
 "sizes": {
  "./": 124374,
  "./index.html": 124374,
  "./boas-vindas.html": 58194,
  "./styles.css": 447386,
  "./manifest.webmanifest": 848,
  "./js/tutorial-data.js": 53069,
  "./js/header-help.js": 5393,
  "./js/perf-monitor.js": 46411,
  "./js/tour-copy.js": 3665,
  "./js/tutorial-engine.js": 63681,
  "./js/tutorial-timeline.js": 91474,
  "./js/tutorial-colors.js": 12605,
  "./js/tutorial-library.js": 11980,
  "./js/app.js": 229356,
  "./js/study-modules.js": 239182,
  "./js/typing-rise.js": 40053,
  "./js/radial-sectors.js": 26939,
  "./js/model3d/collab3d.js": 17250,
  "./js/storage-manager.js": 46869,
  "./icons/icon-180.png": 3902,
  "./icons/icon-192.png": 4944,
  "./icons/icon-512-maskable.png": 13088,
  "./icons/icon-512.png": 14434,
  "./vendor/tailwind.min.css": 46654,
  "./vendor/fonts/font-1.woff2": 18748,
  "./vendor/fonts/font-10.woff2": 31432,
  "./vendor/fonts/font-11.woff2": 6836,
  "./vendor/fonts/font-12.woff2": 8872,
  "./vendor/fonts/font-13.woff2": 5888,
  "./vendor/fonts/font-2.woff2": 48256,
  "./vendor/fonts/font-3.woff2": 18996,
  "./vendor/fonts/font-4.woff2": 85068,
  "./vendor/fonts/font-5.woff2": 25960,
  "./vendor/fonts/font-6.woff2": 11232,
  "./vendor/fonts/font-7.woff2": 10252,
  "./vendor/fonts/font-8.woff2": 1640,
  "./vendor/fonts/font-9.woff2": 11624,
  "./vendor/fonts/fonts.css": 11676,
  "./vendor/katex/katex.min.css": 23335,
  "./vendor/katex/katex.min.js": 275414,
  "./vendor/katex/fonts/KaTeX_AMS-Regular.woff2": 28076,
  "./vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2": 6912,
  "./vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2": 6908,
  "./vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2": 11348,
  "./vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2": 11316,
  "./vendor/katex/fonts/KaTeX_Main-Bold.woff2": 25324,
  "./vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2": 16780,
  "./vendor/katex/fonts/KaTeX_Main-Italic.woff2": 16988,
  "./vendor/katex/fonts/KaTeX_Main-Regular.woff2": 26272,
  "./vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2": 16400,
  "./vendor/katex/fonts/KaTeX_Math-Italic.woff2": 16440,
  "./vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2": 12216,
  "./vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2": 12028,
  "./vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2": 10344,
  "./vendor/katex/fonts/KaTeX_Script-Regular.woff2": 9644,
  "./vendor/katex/fonts/KaTeX_Size1-Regular.woff2": 5468,
  "./vendor/katex/fonts/KaTeX_Size2-Regular.woff2": 5208,
  "./vendor/katex/fonts/KaTeX_Size3-Regular.woff2": 3624,
  "./vendor/katex/fonts/KaTeX_Size4-Regular.woff2": 4928,
  "./vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2": 13568,
  "./vendor/marked/marked.min.js": 35479,
  "./vendor/dompurify/purify.min.js": 21531,
  "./vendor/mermaid/mermaid.min.js": 3335717,
  "./vendor/html2canvas/html2canvas.min.js": 198689,
  "./js/model3d-studio.js": 89594,
  "./js/model3d/sketch-tools.js": 6366,
  "./js/model3d/sketch.js": 192748,
  "./js/model3d/dimensions.js": 75078,
  "./js/model3d/sketch-text.js": 8690,
  "./js/model3d/sketch-edit.js": 14790,
  "./js/model3d/constraints.js": 22623,
  "./js/model3d/spline.js": 4856,
  "./js/model3d/marquee.js": 2901,
  "./vendor/planegcs/index.js": 1575,
  "./vendor/planegcs/sketch/emsc_vectors.js": 577,
  "./vendor/planegcs/sketch/gcs_wrapper.js": 29586,
  "./vendor/planegcs/sketch/geom_params.js": 1291,
  "./vendor/planegcs/sketch/sketch_index.js": 2443,
  "./vendor/planegcs/sketch/sketch_primitive.js": 2082,
  "./vendor/planegcs/planegcs_dist/constraint_param_index.js": 16216,
  "./vendor/planegcs/planegcs_dist/constraints.js": 305,
  "./vendor/planegcs/planegcs_dist/enums.js": 1005,
  "./vendor/planegcs/planegcs_dist/gcs_system.js": 304,
  "./vendor/planegcs/planegcs_dist/id.js": 41,
  "./vendor/planegcs/planegcs_dist/planegcs.js": 26129,
  "./vendor/planegcs/planegcs_dist/planegcs.wasm": 484003,
  "./js/music-player.js": 64944,
  "./js/music-files.js": 27250,
  "./js/library-explorer.js": 23362,
  "./js/gdrive-sync.js": 41929,
  "./js/folder-sync.js": 20446,
  "./js/disk-folders.js": 32961,
  "./js/board-editor.js": 252277,
  "./js/board-editor/board-arrows.js": 58771,
  "./js/board-editor/board-cad-sketch.js": 39652,
  "./js/board-editor/board-cad.js": 34340,
  "./js/board-editor/board-chalk.js": 17872,
  "./js/board-editor/board-clipboard.js": 19142,
  "./js/board-editor/board-colors.js": 21117,
  "./js/board-editor/board-cpp-adapter.js": 32450,
  "./js/board-editor/board-cpp-defs.js": 45849,
  "./js/board-editor/board-cpp-eval.js": 103885,
  "./js/board-editor/board-cpp-loop-blocks.js": 31143,
  "./js/board-editor/board-cpp-map.js": 33759,
  "./js/board-editor/board-cpp-math.js": 16067,
  "./js/board-editor/board-cpp-menus.js": 130096,
  "./js/board-editor/board-cpp-render.js": 187988,
  "./js/board-editor/board-cpp-runner.js": 41365,
  "./js/board-editor/board-cpp-set.js": 26057,
  "./js/board-editor/board-cpp-ternary.js": 13377,
  "./js/board-editor/board-cpp-vector.js": 43444,
  "./js/board-editor/board-custom-shapes.js": 82748,
  "./js/board-editor/board-elements.js": 6677,
  "./js/board-editor/board-files.js": 25207,
  "./js/board-editor/board-frames.js": 13776,
  "./js/board-editor/board-help.js": 19649,
  "./js/board-editor/board-model3d.js": 10177,
  "./js/board-editor/board-pens.js": 8855,
  "./js/board-editor/board-radial-editor.js": 70022,
  "./js/board-editor/board-radial-menu.js": 77236,
  "./js/board-editor/board-resize-guides.js": 8488,
  "./js/board-editor/board-rotate.js": 15495,
  "./js/board-editor/board-sounds.js": 5384,
  "./js/board-editor/board-text-styles.js": 16009,
  "./js/collab.js": 16385,
  "./js/kanban-board.js": 129663,
  "./js/pdf-viewer.js": 165670,
  "./vendor/pdfjs/pdf.min.js": 320004,
  "./vendor/pdfjs/pdf.worker.min.js": 1087212,
  "./js/cpp-studio.js": 65590,
  "./js/markdown-studio.js": 107240,
  "./js/latex-studio.js": 169813,
  "./js/spice-studio.js": 61708,
  "./js/spice/spice-design-editor.js": 47446,
  "./js/spice/spice-engine-adapter.js": 13977,
  "./js/spice/spice-engine-bridge.js": 9961,
  "./js/spice/spice-engine-ideal.js": 13541,
  "./js/spice/spice-engine-wasm.js": 7939,
  "./js/spice/spice-examples-explorer.js": 24359,
  "./js/spice/spice-json-io.js": 8162,
  "./js/spice/spice-model-code-editor.js": 13235,
  "./js/spice/spice-models-explorer.js": 63800,
  "./js/spice/spice-models.js": 7458,
  "./js/spice/spice-netlist-editor.js": 11968,
  "./js/spice/spice-netlist-gen.js": 17240,
  "./js/spice/spice-raw-parser.js": 10890,
  "./js/spice/spice-report.js": 4401,
  "./js/spice/spice-schematic.js": 97862,
  "./js/spice/spice-symbols.js": 19906,
  "./js/spice/spice-templates.js": 13493,
  "./js/spice/spice-utils.js": 21676,
  "./js/spice/spice-waveforms.js": 35655,
  "./js/spice/spice-worker.js": 6306,
  "./vendor/ngspice-wasm/ngspice-engine.mjs": 3995345,
  "./vendor/ngspice-wasm/ngspice.wasm": 6131813,
  "./js/model3d/analysis-worker.js": 879,
  "./js/model3d/appearance.js": 28436,
  "./js/model3d/arrow.js": 4413,
  "./js/model3d/assembly.js": 41713,
  "./js/model3d/boxselect.js": 2102,
  "./js/model3d/clipboard.js": 3404,
  "./js/model3d/configs.js": 9267,
  "./js/model3d/construct.js": 14754,
  "./js/model3d/contact.js": 6546,
  "./js/model3d/drawing-sheet.js": 43185,
  "./js/model3d/drawing.js": 42093,
  "./js/model3d/dynamics.js": 9568,
  "./js/model3d/exporters.js": 4330,
  "./js/model3d/extrude.js": 12463,
  "./js/model3d/fem-mesh.js": 18289,
  "./js/model3d/fem-shape.js": 14275,
  "./js/model3d/fem.js": 43074,
  "./js/model3d/files-window.js": 20278,
  "./js/model3d/formcage.js": 10405,
  "./js/model3d/forms.js": 17092,
  "./js/model3d/history.js": 38464,
  "./js/model3d/hover.js": 20787,
  "./js/model3d/images.js": 11165,
  "./js/model3d/inertia.js": 3320,
  "./js/model3d/inspect.js": 25446,
  "./js/model3d/joints-solve.js": 18997,
  "./js/model3d/joints.js": 23588,
  "./js/model3d/kernel-form.js": 3283,
  "./js/model3d/kernel-inspect.js": 2708,
  "./js/model3d/kernel-mesh.js": 28233,
  "./js/model3d/kernel-modify.js": 18602,
  "./js/model3d/kernel-scale.js": 7532,
  "./js/model3d/kernel-standard.js": 6046,
  "./js/model3d/kernel-surface.js": 15577,
  "./js/model3d/kernel-worker.js": 77368,
  "./js/model3d/looks.js": 28068,
  "./js/model3d/materials.js": 11032,
  "./js/model3d/measures.js": 2443,
  "./js/model3d/mesh-analysis.js": 11645,
  "./js/model3d/mesh-core.js": 41325,
  "./js/model3d/mesh-edit.js": 28964,
  "./js/model3d/mesh-ops.js": 12257,
  "./js/model3d/mesh-recognize.js": 27316,
  "./js/model3d/meshcache.js": 2886,
  "./js/model3d/modify.js": 20813,
  "./js/model3d/motion.js": 21223,
  "./js/model3d/parametric.js": 16336,
  "./js/model3d/parts.js": 29080,
  "./js/model3d/radial-config.js": 18752,
  "./js/model3d/record.js": 6825,
  "./js/model3d/references.js": 11226,
  "./js/model3d/refimages.js": 11153,
  "./js/model3d/refine.js": 52662,
  "./js/model3d/render.js": 10778,
  "./js/model3d/revolve.js": 17823,
  "./js/model3d/ruler.js": 9943,
  "./js/model3d/sim-worker.js": 7280,
  "./js/model3d/simulate.js": 47315,
  "./js/model3d/sketch-import.js": 23067,
  "./js/model3d/solids.js": 24074,
  "./js/model3d/standard-data.js": 5111,
  "./js/model3d/steppreview.js": 17693,
  "./js/model3d/subd.js": 24750,
  "./js/model3d/surface.js": 17466,
  "./js/model3d/tablebuttons.js": 10624,
  "./js/model3d/textures.js": 15855,
  "./js/model3d/tools.js": 34884,
  "./js/model3d/viewcube.js": 5049,
  "./js/model3d/viewport.js": 66708,
  "./vendor/three/OrbitControls.js": 41020,
  "./vendor/three/TransformControls.js": 51890,
  "./vendor/three/three.core.js": 1500994,
  "./vendor/three/three.module.js": 675006,
  "./vendor/replicad/casting-vXEZqO1R.js": 41715,
  "./vendor/replicad/replicad.js": 709542,
  "./vendor/replicad/replicad_single.js": 60483,
  "./vendor/replicad/replicad_single.wasm": 22942327,
  "./js/graficos-studio.js": 191469
 }
};
})(typeof self !== "undefined" ? self : this);
