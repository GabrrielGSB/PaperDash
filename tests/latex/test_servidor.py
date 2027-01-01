"""O servidor que gera o PDF do LaTeX:  py tests/latex/test_servidor.py
O compilador é de mentira, para ser rápido; só o último grupo usa o pdflatex, se estiver instalado."""
import base64, contextlib, http.client, json, os, pathlib, shutil, subprocess, sys, tempfile, threading, unittest
from unittest import mock

HERE = pathlib.Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[2] / "server"))
sys.dont_write_bytecode = True
import latex_bridge as lb

DOC = "\\documentclass{article}\\begin{document}%s\\end{document}"
tex = lambda path, content="x": {"path": path, "content": content, "kind": "tex"}
mensagens = lambda out: " ".join(d["message"] for d in out["diagnostics"])


@contextlib.contextmanager
def compilador(fls="", cria=(), falha_em=0):
    """Troca os programas por um de mentira, que grava o que o de verdade gravaria. Devolve as chamadas."""
    chamadas, pastas = [], []

    def passo(cmd, cwd, timeout, env=None):
        chamadas.append(cmd)
        pastas.append(cwd)
        if cmd[0] not in ("bibtex", "biber"):
            nome = pathlib.PurePosixPath(cmd[-1]).stem
            pathlib.Path(cwd, nome + ".fls").write_text("PWD x\nINPUT main.tex\n" + fls, encoding="utf-8")
            pathlib.Path(cwd, nome + ".pdf").write_bytes(b"PDF")
            for arquivo, texto in cria:
                pathlib.Path(cwd, arquivo).write_text(texto, encoding="utf-8")
        return subprocess.CompletedProcess(cmd, 1 if len(chamadas) == falha_em else 0, "", "")

    with mock.patch.object(lb, "run_step", passo), mock.patch.object(lb, "tex_roots", lambda: []), mock.patch.object(lb.shutil, "which", lambda name: name):
        yield chamadas, pastas
    for job in lb._JOBS.values():
        shutil.rmtree(job["workdir"], ignore_errors=True)
    lb._JOBS.clear()


def compila(files, entry="main.tex", **extra):
    return lb.handle_compile({"files": files, "entrypoint": entry, **extra})


class Compilar(unittest.TestCase):
    def test_tres_passagens_e_o_pdf(self):
        with compilador() as (chamadas, _):
            out = compila([tex("main.tex")])
        self.assertTrue(out["ok"] and out["jobId"])
        self.assertEqual(base64.b64decode(out["pdfBase64"]), b"PDF")
        self.assertEqual([c[0] for c in chamadas], ["pdflatex"] * 3)
        self.assertTrue(all("-no-shell-escape" in c and "-recorder" in c for c in chamadas))

    def test_principal_em_subpasta(self):
        with compilador() as (chamadas, _):
            out = compila([tex("tese/main.tex"), tex("r.bib")], "tese/main.tex")
        self.assertTrue(out["ok"], mensagens(out))
        self.assertEqual(chamadas[1], ["bibtex", "main"])

    def test_biblatex_usa_o_biber(self):
        with compilador(cria=[("main.bcf", "<bcf:datasource type='file'>r.bib</bcf:datasource>")]) as (chamadas, _):
            self.assertTrue(compila([tex("main.tex"), tex("r.bib")])["ok"])
        self.assertEqual([c[0] for c in chamadas], ["pdflatex", "biber", "pdflatex", "pdflatex"])

    def test_erro_para_na_hora_e_principal_ausente_avisa(self):
        with compilador(falha_em=1) as (chamadas, _):
            self.assertFalse(compila([tex("main.tex")])["ok"])
            self.assertEqual(len(chamadas), 1)
            self.assertIn("nao encontrado", mensagens(compila([tex("outro.tex")])))

    def test_imagem_e_texto_chegam_inteiros(self):
        with tempfile.TemporaryDirectory() as pasta:
            self.assertIsNone(lb.write_project_files(pasta, [tex("cap/a.tex", "ação"), {"path": "f.png", "kind": "image", "content": "data:image/png;base64,AQID"}]))
            self.assertEqual(pathlib.Path(pasta, "cap/a.tex").read_text(encoding="utf-8"), "ação")
            self.assertEqual(pathlib.Path(pasta, "f.png").read_bytes(), b"\x01\x02\x03")


class Seguranca(unittest.TestCase):
    def test_caminhos_de_fora_sao_recusados(self):
        for ruim in ("../x.tex", "/etc/x", "C:/x.tex", "a/../../x", "..\\x.tex", "", "."):
            self.assertIsNone(lb.safe_rel_path(ruim), ruim)
        self.assertEqual(lb.safe_rel_path("./a//b.tex"), "a/b.tex")
        with compilador() as (chamadas, _):
            self.assertFalse(compila([tex("main.tex"), tex("../fora.tex")])["ok"])
            self.assertFalse(compila([tex("main.tex")], "../main.tex")["ok"])
        self.assertEqual(chamadas, [])

    def test_leitura_de_fora_descarta_tudo(self):
        fora = str(HERE)
        for fls in (f"INPUT {fora}\n", "INPUT ../segredo.txt\n"):
            with compilador(fls=fls) as (chamadas, pastas):
                out = compila([tex("main.tex")])
            self.assertFalse(out["ok"] or out["pdfBase64"] or out.get("jobId"), fls)
            self.assertIn("fora do projeto", mensagens(out))
            self.assertEqual(len(chamadas), 1, "para antes de outra passagem")
            self.assertFalse(os.path.exists(pastas[0]), "e apaga a pasta")

    def test_bibliografia_de_fora(self):
        for nome, texto in (("main.aux", "\\bibdata{r,../../segredo}"), ("main.aux", "\\bibstyle{/tmp/x}"), ("main.bcf", "<bcf:datasource type='file'>C:/x.bib</bcf:datasource>")):
            with compilador(cria=[(nome, texto)]) as (chamadas, _):
                out = compila([tex("main.tex"), tex("r.bib")])
            self.assertFalse(out["ok"], texto)
            self.assertEqual(len(chamadas), 1, "o bibtex e o biber nem rodam")

    def test_origem(self):
        ok = lambda **h: lb.allowed({"host": "127.0.0.1:8766", **h})
        self.assertTrue(ok(origin="http://localhost:8123") and ok(origin="http://127.0.0.1:3000") and ok())
        for ruim in ("https://exemplo.com", "null", "http://localhost.exemplo.com", "file://localhost", "http://[", ""):
            self.assertFalse(ok(origin=ruim), ruim)
        self.assertFalse(lb.allowed({"host": "exemplo.com", "origin": "http://localhost:8123"}), "DNS rebinding")
        self.assertFalse(ok(**{"sec-fetch-site": "cross-site"}))
        with mock.patch.dict(os.environ, {"PAPERDASH_ORIGINS": "https://meu.site/"}):
            self.assertTrue(ok(origin="https://meu.site"))

    def test_site_de_fora_nao_compila(self):
        servidor = lb.ThreadingHTTPServer(("127.0.0.1", 0), lb._StdlibHandler)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        self.addCleanup(servidor.server_close)
        self.addCleanup(servidor.shutdown)

        def pede(metodo, rota, origem):
            con = http.client.HTTPConnection("127.0.0.1", servidor.server_port, timeout=10)
            con.request(metodo, rota, body=json.dumps({"files": []}) if metodo == "POST" else None, headers={"Origin": origem})
            res = con.getresponse()
            res.read()
            con.close()
            return res.status, res.getheader("Access-Control-Allow-Origin")

        with mock.patch.object(lb, "handle_compile", return_value={"ok": True}) as compilar, mock.patch.object(lb, "handle_synctex", return_value={"ok": True}) as achar:
            for metodo, rota in (("POST", "/compile"), ("POST", "/synctex"), ("GET", "/health"), ("OPTIONS", "/compile")):
                self.assertEqual(pede(metodo, rota, "https://exemplo.com"), (403, None), rota)
            compilar.assert_not_called()
            achar.assert_not_called()
            self.assertEqual(pede("POST", "/compile", "http://localhost:8123"), (200, "http://localhost:8123"))
            compilar.assert_called_once()


class Log(unittest.TestCase):
    def test_erros_e_avisos_com_arquivo_e_linha(self):
        log = "(./main.tex\n(./cap/a.tex\n./cap/a.tex:7: Undefined control sequence.\nl.7 \\erro\n! Missing $ inserted.\nl.9 x_1\nLaTeX Warning: Reference `a' undefined on input line 12.\n"
        got = [(d["severity"], d["file"], d["line"]) for d in lb.parse_tex_log(log)]
        self.assertEqual(got, [("erro", "cap/a.tex", 7), ("erro", "cap/a.tex", 9), ("aviso", "cap/a.tex", 12)])


@unittest.skipUnless(shutil.which("pdflatex"), "pdflatex não instalado")
class DeVerdade(unittest.TestCase):
    def tearDown(self):
        for job in lb._JOBS.values():
            shutil.rmtree(job["workdir"], ignore_errors=True)
        lb._JOBS.clear()

    def test_gera_o_pdf(self):
        out = compila([tex("tese/main.tex", DOC % "\\input{cap}"), tex("cap.tex", "oi")], "tese/main.tex")
        self.assertTrue(out["ok"], out["rawLog"][-1500:])
        self.assertTrue(base64.b64decode(out["pdfBase64"]).startswith(b"%PDF"))

    def test_documento_nao_le_arquivo_de_fora(self):
        with tempfile.TemporaryDirectory() as pasta:
            alvo = pathlib.Path(pasta, "segredo.txt")
            alvo.write_text("SEGREDO", encoding="utf-8")
            out = compila([tex("main.tex", DOC % f"\\newread\\r\\openin\\r={alvo.as_posix()} \\read\\r to\\z \\typeout{{LI:\\z}}x")])
        self.assertFalse(out["ok"] or out["pdfBase64"])
        self.assertNotIn("SEGREDO", json.dumps(out))


if __name__ == "__main__":
    unittest.main()
