// GERADO por tests/storage/build_manifest.py: não editar à mão.
// Fonte única de quais arquivos e dados são de cada módulo (lida pela página e pelo sw.js).
(function (root) {
  root.PAPERDASH_MODULE_MANIFEST = {
 "version": "1.12.0",
 "core": {
  "assets": [
   "./",
   "./index.html",
   "./boas-vindas.html",
   "./styles.css",
   "./manifest.webmanifest",
   "./js/module-manifest.js",
   "./js/tutorial-data.js",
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
  "./vendor/html2canvas/html2canvas.min.js"
 ],
 "extras": [
  {
   "id": "music",
   "label": "Player de música",
   "assets": [
    "./js/music-player.js"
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
    "./js/folder-sync.js"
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
    "./js/board-editor/board-cad.js",
    "./js/board-editor/board-clipboard.js",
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
    "./js/board-editor/board-model3d.js",
    "./js/board-editor/board-radial-editor.js",
    "./js/board-editor/board-radial-menu.js",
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
    "./js/board-editor/board-radial-menu.js",
    "./js/board-editor/board-radial-editor.js",
    "./js/board-editor/board-arrows.js",
    "./js/board-editor/board-clipboard.js",
    "./js/board-editor/board-model3d.js",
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
    "./js/model3d-studio.js",
    "./js/model3d/arrow.js",
    "./js/model3d/boxselect.js",
    "./js/model3d/clipboard.js",
    "./js/model3d/constraints.js",
    "./js/model3d/dimensions.js",
    "./js/model3d/drawing.js",
    "./js/model3d/exporters.js",
    "./js/model3d/extrude.js",
    "./js/model3d/files-window.js",
    "./js/model3d/history.js",
    "./js/model3d/hover.js",
    "./js/model3d/images.js",
    "./js/model3d/joints.js",
    "./js/model3d/kernel-worker.js",
    "./js/model3d/marquee.js",
    "./js/model3d/materials.js",
    "./js/model3d/measures.js",
    "./js/model3d/parts.js",
    "./js/model3d/radial-config.js",
    "./js/model3d/refimages.js",
    "./js/model3d/refine.js",
    "./js/model3d/revolve.js",
    "./js/model3d/ruler.js",
    "./js/model3d/sketch-text.js",
    "./js/model3d/sketch.js",
    "./js/model3d/spline.js",
    "./js/model3d/steppreview.js",
    "./js/model3d/tools.js",
    "./js/model3d/viewcube.js",
    "./js/model3d/viewport.js",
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
   "data": {
    "idb": [
     {
      "db": "PaperDashDB",
      "stores": [
       "models3d"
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
  "./": 123254,
  "./index.html": 123254,
  "./boas-vindas.html": 59278,
  "./styles.css": 329423,
  "./manifest.webmanifest": 880,
  "./js/tutorial-data.js": 53487,
  "./js/app.js": 222811,
  "./js/study-modules.js": 206263,
  "./js/typing-rise.js": 41142,
  "./js/radial-sectors.js": 19265,
  "./js/model3d/collab3d.js": 17191,
  "./js/storage-manager.js": 46903,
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
  "./vendor/fonts/fonts.css": 12036,
  "./vendor/katex/katex.min.css": 23336,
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
  "./vendor/marked/marked.min.js": 35485,
  "./vendor/dompurify/purify.min.js": 21534,
  "./vendor/mermaid/mermaid.min.js": 3337746,
  "./vendor/html2canvas/html2canvas.min.js": 198708,
  "./js/music-player.js": 63829,
  "./js/library-explorer.js": 23307,
  "./js/gdrive-sync.js": 42870,
  "./js/folder-sync.js": 19106,
  "./js/board-editor.js": 253538,
  "./js/board-editor/board-arrows.js": 56608,
  "./js/board-editor/board-cad.js": 50900,
  "./js/board-editor/board-clipboard.js": 19315,
  "./js/board-editor/board-cpp-adapter.js": 33100,
  "./js/board-editor/board-cpp-defs.js": 47066,
  "./js/board-editor/board-cpp-eval.js": 106016,
  "./js/board-editor/board-cpp-loop-blocks.js": 31816,
  "./js/board-editor/board-cpp-map.js": 34454,
  "./js/board-editor/board-cpp-math.js": 16479,
  "./js/board-editor/board-cpp-menus.js": 132490,
  "./js/board-editor/board-cpp-render.js": 191132,
  "./js/board-editor/board-cpp-runner.js": 42350,
  "./js/board-editor/board-cpp-set.js": 26576,
  "./js/board-editor/board-cpp-ternary.js": 13697,
  "./js/board-editor/board-cpp-vector.js": 44318,
  "./js/board-editor/board-custom-shapes.js": 83726,
  "./js/board-editor/board-model3d.js": 10138,
  "./js/board-editor/board-radial-editor.js": 58805,
  "./js/board-editor/board-radial-menu.js": 63154,
  "./js/collab.js": 16385,
  "./js/kanban-board.js": 132824,
  "./js/pdf-viewer.js": 169265,
  "./vendor/pdfjs/pdf.min.js": 320025,
  "./vendor/pdfjs/pdf.worker.min.js": 1087233,
  "./js/cpp-studio.js": 66918,
  "./js/markdown-studio.js": 109471,
  "./js/latex-studio.js": 169609,
  "./js/spice-studio.js": 61447,
  "./js/spice/spice-design-editor.js": 48599,
  "./js/spice/spice-engine-adapter.js": 14291,
  "./js/spice/spice-engine-bridge.js": 10189,
  "./js/spice/spice-engine-ideal.js": 13891,
  "./js/spice/spice-engine-wasm.js": 8144,
  "./js/spice/spice-examples-explorer.js": 25050,
  "./js/spice/spice-json-io.js": 8352,
  "./js/spice/spice-model-code-editor.js": 13555,
  "./js/spice/spice-models-explorer.js": 65514,
  "./js/spice/spice-models.js": 7628,
  "./js/spice/spice-netlist-editor.js": 12279,
  "./js/spice/spice-netlist-gen.js": 17662,
  "./js/spice/spice-raw-parser.js": 11169,
  "./js/spice/spice-report.js": 4509,
  "./js/spice/spice-schematic.js": 100145,
  "./js/spice/spice-symbols.js": 20322,
  "./js/spice/spice-templates.js": 13804,
  "./js/spice/spice-utils.js": 22214,
  "./js/spice/spice-waveforms.js": 36564,
  "./js/spice/spice-worker.js": 6456,
  "./vendor/ngspice-wasm/ngspice-engine.mjs": 3997793,
  "./vendor/ngspice-wasm/ngspice.wasm": 6131813,
  "./js/model3d-studio.js": 65390,
  "./js/model3d/arrow.js": 4413,
  "./js/model3d/boxselect.js": 2102,
  "./js/model3d/clipboard.js": 2764,
  "./js/model3d/constraints.js": 8477,
  "./js/model3d/dimensions.js": 37562,
  "./js/model3d/drawing.js": 18815,
  "./js/model3d/exporters.js": 4330,
  "./js/model3d/extrude.js": 5697,
  "./js/model3d/files-window.js": 20068,
  "./js/model3d/history.js": 33779,
  "./js/model3d/hover.js": 17182,
  "./js/model3d/images.js": 11165,
  "./js/model3d/joints.js": 23079,
  "./js/model3d/kernel-worker.js": 25046,
  "./js/model3d/marquee.js": 2815,
  "./js/model3d/materials.js": 6093,
  "./js/model3d/measures.js": 2443,
  "./js/model3d/parts.js": 23095,
  "./js/model3d/radial-config.js": 14952,
  "./js/model3d/refimages.js": 11153,
  "./js/model3d/refine.js": 23239,
  "./js/model3d/revolve.js": 10849,
  "./js/model3d/ruler.js": 9943,
  "./js/model3d/sketch-text.js": 8690,
  "./js/model3d/sketch.js": 114988,
  "./js/model3d/spline.js": 2796,
  "./js/model3d/steppreview.js": 16970,
  "./js/model3d/tools.js": 26396,
  "./js/model3d/viewcube.js": 5049,
  "./js/model3d/viewport.js": 37469,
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
  "./vendor/three/OrbitControls.js": 41020,
  "./vendor/three/TransformControls.js": 51890,
  "./vendor/three/three.core.js": 1500994,
  "./vendor/three/three.module.js": 675006,
  "./vendor/replicad/casting-vXEZqO1R.js": 41715,
  "./vendor/replicad/replicad.js": 709542,
  "./vendor/replicad/replicad_single.js": 60483,
  "./vendor/replicad/replicad_single.wasm": 22942327,
  "./js/graficos-studio.js": 189916
 }
};
})(typeof self !== "undefined" ? self : this);
