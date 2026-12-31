# Refaz os dois emuladores do ESP32 a partir do código original, em um comando. Ver ../LEIA-ME.md
#   python vendor/esp32/fonte/refazer.py PASTA_DE_TRABALHO [--destino PASTA] [--so-compilar]
# A pasta de trabalho fica fora do projeto: recebe o esp32sim no commit fixado, o remendo e a camada
# paperdash. Os .wasm refeitos vão para o destino (o padrão é PASTA_DE_TRABALHO/refeitos), nunca direto
# para vendor/esp32: trocar o binário do app é decisão de quem mantém, depois de conferir os testes.
# Com --so-compilar, pula baixar/remendar/copiar e só recompila o que já está na pasta (para iterar no
# remendo ou na camada paperdash editados lá dentro).
import hashlib
import os
import shutil
import subprocess
import sys
from pathlib import Path

COMMIT = "b198e6ee32924bc052026513141861bb2e470c58"
ORIGEM = "https://github.com/mikroverk/esp32sim.git"
FONTE = Path(__file__).resolve().parent


def rodar(comando, **kw):
    print("+", " ".join(str(c) for c in comando), flush=True)
    subprocess.run(comando, check=True, **kw)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        raise SystemExit(__doc__)
    trabalho = Path(args[0]).resolve()
    destino = trabalho / "refeitos"
    if "--destino" in sys.argv:
        destino = Path(sys.argv[sys.argv.index("--destino") + 1]).resolve()
    so_compilar = "--so-compilar" in sys.argv

    if not so_compilar:
        if (trabalho / ".git").exists():
            raise SystemExit(f"{trabalho} já tem um checkout; apague a pasta ou use --so-compilar.")
        if trabalho.exists() and any(trabalho.iterdir()):
            raise SystemExit(f"{trabalho} não está vazia; escolha outra pasta de trabalho.")
        rodar(["git", "clone", "--quiet", ORIGEM, str(trabalho)])
        rodar(["git", "-C", str(trabalho), "checkout", "--quiet", COMMIT])
        rodar([sys.executable, str(FONTE / "remendo.py"), str(trabalho)])
        shutil.copytree(FONTE / "paperdash", trabalho / "paperdash")
    elif not (trabalho / "paperdash").exists():
        raise SystemExit(f"{trabalho} não parece a pasta de trabalho: falta paperdash/ dentro dela.")

    ambiente = dict(os.environ,
                    RUSTFLAGS="-Clink-arg=--export-table -Clink-arg=--growable-table",
                    CARGO_PROFILE_RELEASE_LTO="off",
                    CARGO_PROFILE_RELEASE_CODEGEN_UNITS="16",
                    CARGO_PROFILE_RELEASE_STRIP="symbols")
    destino.mkdir(parents=True, exist_ok=True)
    for chip, extras in [("esp32", []), ("esp32s3", ["--no-default-features", "--features", "s3"])]:
        rodar(["cargo", "build", "--release", "--target", "wasm32-unknown-unknown",
               "-p", "paperdash-esp32", *extras], cwd=trabalho, env=ambiente)
        feito = trabalho / "target/wasm32-unknown-unknown/release/paperdash_esp32.wasm"
        copia = destino / f"{chip}.wasm"
        shutil.copyfile(feito, copia)
        resumo = hashlib.sha256(copia.read_bytes()).hexdigest()
        print(f"{copia}: {copia.stat().st_size} bytes, sha256 {resumo}")


if __name__ == "__main__":
    main()
