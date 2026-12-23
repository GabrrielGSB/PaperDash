#!/usr/bin/env python3
"""Baixa (do jsDelivr/npm) as bibliotecas da prova de conceito para ./vendor.

Uso: py prototipos/modelagem3d/baixar_bibliotecas.py
"""
import os
import urllib.request

BASE = "https://cdn.jsdelivr.net/npm/"
HERE = os.path.dirname(os.path.abspath(__file__))

FILES = {
    "three@0.188.0/build/three.module.js": "three/three.module.js",
    "three@0.188.0/build/three.core.js": "three/three.core.js",
    "three@0.188.0/examples/jsm/controls/OrbitControls.js": "three/OrbitControls.js",
    "manifold-3d@4.0.0/manifold.js": "manifold/manifold.js",
    "manifold-3d@4.0.0/manifold.wasm": "manifold/manifold.wasm",
    "replicad@1.2.2/dist/replicad.js": "replicad/replicad.js",
    "replicad@1.2.2/dist/casting-vXEZqO1R.js": "replicad/casting-vXEZqO1R.js",
    "replicad-opencascadejs@1.2.1/dist/replicad_single.js": "replicad/replicad_single.js",
    "replicad-opencascadejs@1.2.1/dist/replicad_single.wasm": "replicad/replicad_single.wasm",
    "flatbush@4.10.0/index.js": "flatbush/index.js",
    "flatqueue@3.1.0/index.js": "flatqueue/index.js",
    "opentype.js@2.0.0/dist/opentype.mjs": "opentype/opentype.mjs",
}


def main():
    total = 0
    for remote, local in FILES.items():
        dest = os.path.join(HERE, "vendor", *local.split("/"))
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with urllib.request.urlopen(BASE + remote, timeout=120) as resp:
            data = resp.read()
        with open(dest, "wb") as fh:
            fh.write(data)
        total += len(data)
        print(f"{len(data) / 1024:9.0f} KB  {local}")
    print(f"Total: {total / 1024 / 1024:.1f} MB")


if __name__ == "__main__":
    main()
