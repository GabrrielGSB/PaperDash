"""Tutoriais do PaperDash guardados em disco, na pasta tutoriais/ do projeto.

Só mexe dentro dessa pasta: caminhos com "..", nomes ocultos ou arquivos que não sejam .json são
recusados. Depois de cada mudança, tutoriais/index.json é refeito, para o app conseguir listar os
tutoriais mesmo publicado como site estático (sem este servidor).
"""
import json
import os
import shutil

ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tutoriais")
INDEX = "index.json"
FORBIDDEN = set('\\:*?"<>|')


def resolve(path, file=False):
    parts = [p for p in str(path).split("/") if p]
    if not parts or any(p.startswith(".") or FORBIDDEN & set(p) for p in parts):
        raise ValueError("caminho inválido")
    if file and (not parts[-1].lower().endswith(".json") or "/".join(parts).lower() == INDEX):
        raise ValueError("só arquivos .json de tutorial")
    full = os.path.realpath(os.path.join(ROOT, *parts))
    if not full.startswith(os.path.realpath(ROOT) + os.sep):
        raise ValueError("fora da pasta de tutoriais")
    return full


def tree():
    folders, files = [], []
    for base, dirs, names in os.walk(ROOT):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        rel = os.path.relpath(base, ROOT).replace(os.sep, "/")
        prefix = "" if rel == "." else rel + "/"
        folders += [prefix + d for d in dirs]
        files += [prefix + n for n in names if n.lower().endswith(".json") and not n.startswith(".") and prefix + n != INDEX]
    return {"folders": sorted(folders), "files": sorted(files)}


def reindex():
    with open(os.path.join(ROOT, INDEX), "w", encoding="utf-8", newline="\n") as out:
        json.dump(tree(), out, ensure_ascii=False, indent=1)


def read(path):
    with open(resolve(path, file=True), encoding="utf-8") as src:
        return json.load(src)


def save(body):
    full = resolve(body["path"], file=True)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    partial = full + ".tmp"
    with open(partial, "w", encoding="utf-8", newline="\n") as out:
        json.dump(body["data"], out, ensure_ascii=False, indent=1)
    os.replace(partial, full)  # nunca deixa um tutorial pela metade


def folder(body):
    os.makedirs(resolve(body["path"]), exist_ok=True)


def move(body):
    source = resolve(body["from"])
    target = resolve(body["to"], file=os.path.isfile(source))
    if os.path.exists(target):
        raise ValueError("já existe um item com esse nome no destino")
    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.move(source, target)


def delete(body):
    full = resolve(body["path"])
    if os.path.isfile(full):
        os.remove(resolve(body["path"], file=True))
        return
    # Excluir uma pasta nunca apaga tutoriais: o conteúdo sobe para a pasta de cima
    parent = os.path.dirname(full)
    for name in os.listdir(full):
        target = os.path.join(parent, name)
        if os.path.exists(target):
            raise ValueError(f'"{name}" já existe na pasta de cima; mova antes de excluir')
    for name in os.listdir(full):
        shutil.move(os.path.join(full, name), os.path.join(parent, name))
    os.rmdir(full)


ACTIONS = {"save": save, "folder": folder, "move": move, "delete": delete}
