"""A ponte do Arduino:  py tests/spice/test_arduino_bridge.py
Os testes de compilação usam o que já está instalado; os de instalação nunca acessam a internet."""
import base64, hashlib, io, json, os, pathlib, sys, tempfile, threading, time, unittest, zipfile
from unittest import mock

HERE = pathlib.Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[2] / "server"))
sys.dont_write_bytecode = True
import arduino_bridge as ab

ME = {"host": "127.0.0.1:8765", "origin": "http://localhost:8123"}
post = lambda path, req, headers=ME: ab.route("POST", "/arduino/" + path, headers, json.dumps(req).encode())
BLINK = (HERE.parent / "arduino/blink.ino").read_text(encoding="utf-8")


class Quem(unittest.TestCase):
    def test_origem(self):
        ok = lambda **h: ab.allowed({"host": "127.0.0.1:8765", **h})
        self.assertTrue(ok(origin="http://localhost:8123") and ok(origin="http://127.0.0.1:3000") and ok())
        for bad in ("https://exemplo.com", "null", "http://localhost.exemplo.com", "http://127.0.0.1.exemplo.com", "file://localhost", "http://[", ""):
            self.assertFalse(ok(origin=bad), bad)
        self.assertFalse(ab.allowed({"host": "exemplo.com", "origin": "http://localhost:8123"}), "DNS rebinding")
        self.assertFalse(ok(**{"sec-fetch-site": "cross-site"}))
        with mock.patch.dict(os.environ, {"PAPERDASH_ORIGINS": "https://meu.site, https://outro.site/"}):
            self.assertTrue(ok(origin="https://meu.site") and ok(origin="https://outro.site"))
            self.assertFalse(ok(origin="https://meu.site.exemplo.com"))

    def test_todas_as_rotas_barram(self):
        with mock.patch.object(ab, "_install_all") as run:
            for path in ("install", "uninstall", "compile", "cancel"):
                self.assertEqual(post(path, {"confirm": True}, {**ME, "origin": "https://exemplo.com"})[0], 403)
            self.assertEqual(ab.route("GET", "/arduino/status", {**ME, "origin": "https://exemplo.com"}, b"")[0], 403)
            run.assert_not_called()

    def test_pedido_errado(self):
        self.assertEqual(ab.route("GET", "/arduino/install", ME, b"")[0], 404)
        self.assertEqual(ab.route("POST", "/arduino/compile", ME, b"[1]")[0], 400)
        self.assertEqual(ab.route("POST", "/arduino/compile", ME, b"\xff{")[0], 400)


class Instalar(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.root = pathlib.Path(self.dir.name) / "arduino"
        env = mock.patch.dict(os.environ, {"PAPERDASH_ARDUINO_DIR": str(self.root)})
        env.start(); self.addCleanup(env.stop)
        ab._install.update(state="idle", phase="", done=0, total=0, error="")

    def wait(self):
        for _ in range(200):
            if ab._install["state"] != "running": return dict(ab._install)
            time.sleep(0.02)
        self.fail("não terminou")

    def package(self, content=b"programa"):
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as z: z.writestr(ab.EXE, content); z.writestr("../fora.txt", "x")
        return data.getvalue()

    def served(self, data, digest=None):
        res = mock.MagicMock(); res.__enter__.return_value = res
        res.headers = {"Content-Length": str(len(data))}; res.read = io.BytesIO(data).read
        files = {ab._platform(): ("cli.zip", digest or hashlib.sha256(data).hexdigest())}
        return mock.patch.object(ab.urllib.request, "urlopen", return_value=res), mock.patch.object(ab, "CLI_FILES", files)

    def fake_step(self, args):
        if args[1] == "install":
            p = self.root / "data/packages/arduino/hardware/avr/1.8.8"; p.mkdir(parents=True); (p / "platform.txt").write_text("")

    def test_so_com_confirmacao(self):
        with mock.patch.object(ab, "_install_all") as run:
            for req in ({}, {"confirm": "true"}, {"confirm": 1}): self.assertFalse(post("install", req)[1]["ok"])
            run.assert_not_called()
        self.assertFalse(self.root.exists())

    def test_instala_e_remove_so_o_que_e_dele(self):
        a, b = self.served(self.package())
        with a, b, mock.patch.object(ab, "_run_step", self.fake_step):
            self.assertTrue(post("install", {"confirm": True})[1]["ok"])
            self.assertEqual(self.wait()["state"], "done")
        self.assertTrue(ab.status()["installed"])
        self.assertEqual(ab.cli_path().read_bytes(), b"programa")
        self.assertFalse((self.root / "download").exists() or (self.root.parent / "fora.txt").exists() or (self.root / "fora.txt").exists())
        (self.root / "meu.txt").write_text("fica")
        self.assertFalse(post("uninstall", {})[1]["ok"])
        self.assertTrue(post("uninstall", {"confirm": True})[1]["ok"])
        self.assertEqual([p.name for p in self.root.iterdir()], ["meu.txt"])

    def test_soma_errada(self):
        a, b = self.served(self.package(), "0" * 64)
        with a, b, mock.patch.object(ab, "_run_step") as step:
            post("install", {"confirm": True}); end = self.wait()
            step.assert_not_called()
        self.assertEqual(end["state"], "error"); self.assertIn("soma oficial", end["error"])
        self.assertFalse(ab.cli_path().exists())

    def test_sem_internet_e_depois_de_novo(self):
        with mock.patch.object(ab.urllib.request, "urlopen", side_effect=OSError("sem rede")):
            post("install", {"confirm": True}); self.assertEqual(self.wait()["state"], "error")
        a, b = self.served(self.package())
        with a, b, mock.patch.object(ab, "_run_step", self.fake_step):
            post("install", {"confirm": True}); self.assertEqual(self.wait()["state"], "done")

    def test_cancelar(self):
        gate = threading.Event()
        def step(args):
            gate.set(); self.assertTrue(ab._cancel.wait(3)); raise ab.Cancelled()
        a, b = self.served(self.package())
        with a, b, mock.patch.object(ab, "_run_step", step):
            post("install", {"confirm": True}); gate.wait(3); post("cancel", {})
            self.assertEqual(self.wait()["state"], "idle")
        self.assertFalse(ab.installed())

    def test_enderecos_oficiais(self):
        self.assertTrue(ab.CLI_URL.startswith("https://github.com/arduino/arduino-cli/releases/download/"))
        for name, digest in ab.CLI_FILES.values(): self.assertRegex(digest, r"^[0-9a-f]{64}$"); self.assertIn(ab.CLI_VERSION, name)


class Compilar(unittest.TestCase):
    def test_nomes_e_tamanhos(self):
        for name in ("../a.ino", "a/b.ino", "a\\b.ino", "C:a.ino", "a.ino\n", "-o.ino", ".ino", "con.ino", "sketch.yaml", "a.ino ", "á.ino", "platform.local.txt"):
            res = post("compile", {"files": {name: BLINK}})[1]
            self.assertFalse(res["ok"]); self.assertIn("Nome de arquivo inválido", res["error"], name)
        for files in (None, {}, [], {"a.h": ""}, {"a.ino": 5}, {"a.ino": "", "A.ino": ""}, {"a.ino": "x" * (1 << 20) + "x"}, {"a%d.ino" % i: "" for i in range(41)}):
            self.assertFalse(post("compile", {"files": files})[1]["ok"])

    def test_erros_do_gcc(self):
        text = "/w/p/p.ino: In function 'void setup()':\n/w/p/p.ino:2:3: error: expected ',' or ';' before 'x'\n  x\n  ^\n/w/p/b.h:9: fatal error: q.h: No such file\n/lib/z.cpp:1:1: warning: nada\n/tmp/x.o: In function `main':\nmain.cpp:(.text+0x1): undefined reference to `loop'\n"
        got = ab.parse_errors(text, "/w/p")
        self.assertEqual([(e["file"], e["line"], e["column"]) for e in got], [("p.ino", 2, 3), ("b.h", 9, 0), ("", 0, 0)])
        self.assertIn("loop", got[2]["message"])


class Bibliotecas(unittest.TestCase):
    RELEASE = lambda self, **k: {"version": "1.0.0", "architectures": ["*"], "types": ["Contributed"], **k}

    def setUp(self):
        self.calls = []
        for p in (mock.patch.object(ab, "installed", lambda: True), mock.patch.object(ab, "_cli_json", self.cli)): p.start(); self.addCleanup(p.stop)

    def cli(self, *args):
        self.calls.append(args)
        if args[1] == "list":
            return {"installed_libraries": [{"library": {"name": "EEPROM", "version": "2.0", "location": "platform"}}, {"library": {"name": "Servo", "version": "1.2.2", "location": "user"}}]}
        if args[1] == "search":
            R = self.RELEASE
            return {"libraries": [{"name": "SlowMotionServo", "latest": R(provides_includes=["Servo.h"])}, {"name": "Servo", "latest": R(version="1.3.0", types=["Arduino"])},
                                  {"name": "ESP32Servo", "latest": R(architectures=["esp32"])}, {"name": "--config-dir=x", "latest": R()}]}
        return {}

    def test_busca(self):
        r = post("lib_search", {"header": "Servo.h"})[1]
        self.assertEqual([(x["name"], x["installed"]) for x in r["libraries"]], [("Servo", "1.2.2"), ("SlowMotionServo", None)], "a do mesmo nome na frente; as de outra placa e nomes estranhos fora")
        self.calls.clear(); post("lib_search", {"query": '--config-dir=C:/x name:"a b"'})
        call = next(c for c in self.calls if c[1] == "search")
        self.assertEqual(call[2], "--"); self.assertFalse(any(ch in " ".join(call[3:]) for ch in '":=/'))
        for bad in ({}, {"query": "  "}, {"header": "../../x"}, {"header": "a.h b.h"}, {"header": "x.txt"}, {"query": "x" * 200}): self.assertFalse(post("lib_search", bad)[1]["ok"], bad)

    def test_instalar_e_remover_so_com_confirmacao_e_nome_certo(self):
        ok = {"name": "Servo", "version": "1.3.0", "confirm": True}
        for change in ({"confirm": None}, {"confirm": "true"}, {"name": "--git-url"}, {"name": "https://exemplo.com/x.git"}, {"name": "a/b"}, {"name": "x\n"}, {"name": "x@1"}, {"version": ""}, {"version": "1.0 --zip-path"}, {"version": None}):
            self.assertFalse(post("lib_install", {**ok, **change})[1]["ok"], change)
        self.assertFalse(any(c[1] == "install" for c in self.calls))
        self.assertTrue(post("lib_install", ok)[1]["ok"]); self.assertIn(("lib", "install", "--", "Servo@1.3.0"), self.calls)
        self.assertFalse(post("lib_remove", {"name": "EEPROM", "confirm": True})[1]["ok"], "a que vem com o Uno fica")
        self.assertFalse(post("lib_remove", {"name": "Servo"})[1]["ok"]); self.assertFalse(any(c[1] == "uninstall" for c in self.calls))
        self.assertTrue(post("lib_remove", {"name": "Servo", "confirm": True})[1]["ok"]); self.assertIn(("lib", "uninstall", "--", "Servo"), self.calls)

    def test_origem_e_falhas(self):
        for path in ("lib_search", "lib_install", "lib_remove"): self.assertEqual(post(path, {"name": "Servo"}, {**ME, "origin": "https://exemplo.com"})[0], 403)
        with mock.patch.object(ab, "_cli_json", side_effect=RuntimeError("sem internet")): self.assertEqual(post("lib_install", {"name": "A", "version": "1", "confirm": True})[1]["error"], "sem internet")
        with mock.patch.object(ab, "installed", lambda: False), mock.patch.object(ab, "esp_installed", lambda: False): self.assertTrue(post("lib_search", {"query": "x"})[1]["missing"])


@unittest.skipUnless(ab.installed(), "o compilador do Arduino não está instalado")
class CompilarDeVerdade(unittest.TestCase):
    def test_blink_igual_ao_dos_testes(self):
        res = post("compile", {"files": {"blink.ino": BLINK}})[1]
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["hex"].split(), (HERE.parent / "arduino/blink.hex").read_text().split())
        self.assertEqual(base64.b64decode(res["elf"])[:4], b"\x7fELF")
        self.assertEqual(res["usage"], {"flash": {"used": 924, "max": 32256}, "sram": {"used": 9, "max": 2048}})

    def test_nano(self):
        """O programa é o mesmo do Uno, byte por byte, inclusive com o A7: o que muda é o espaço, por causa do bootloader."""
        files = {"files": {"x.ino": "void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(analogRead(A7)); }\n"}}
        nano, uno = post("compile", {**files, "board": "nano"})[1], post("compile", files)[1]
        self.assertTrue(nano["ok"], nano); self.assertEqual((nano["board"], uno["board"]), ("nano", "uno"))
        self.assertEqual((nano["usage"]["flash"]["max"], uno["usage"]["flash"]["max"]), (30720, 32256))
        self.assertEqual(nano["hex"], uno["hex"])
        for board in ("due", "", None, ["nano"], "uno --x"):
            self.assertEqual(post("compile", {**files, "board": board})[1]["error"], "Placa desconhecida.")

    def test_mega(self):
        res = post("compile", {"files": {"x.ino": "void setup() { Serial3.begin(9600); pinMode(53, OUTPUT); }\nvoid loop() { analogRead(A15); }\n"}, "board": "mega"})[1]
        self.assertTrue(res["ok"], res); self.assertEqual((res["board"], res["usage"]["flash"]["max"], res["usage"]["sram"]["max"]), ("mega", 253952, 8192))
        self.assertFalse(post("compile", {"files": {"x.ino": "void setup() { Serial3.begin(9600); }\nvoid loop() {}\n"}})[1]["ok"])

    def test_erro_na_linha_certa_e_arquivo_antigo_nao_sobra(self):
        res = post("compile", {"files": {"x.ino": '#include "b.h"\nvoid setup() { valor(); }\nvoid loop() {}\n', "b.h": "inline int valor() { return 1; }\n"}})[1]
        self.assertTrue(res["ok"], res)
        res = post("compile", {"files": {"x.ino": '#include "b.h"\nvoid setup() {}\nvoid loop() {}\n'}})[1]
        self.assertFalse(res["ok"]); self.assertEqual((res["errors"][0]["file"], res["errors"][0]["line"]), ("x.ino", 1))
        res = post("compile", {"files": {"x.ino": "void setup() {\n  naoExiste();\n}\nvoid loop() {}\n"}})[1]
        e = res["errors"][0]
        self.assertEqual((res["ok"], e["file"], e["line"], e["severity"]), (False, "x.ino", 2, "error"))
        self.assertIn("naoExiste", e["message"]); self.assertNotIn(str(ab.root()), res["output"])
        res = post("compile", {"files": {"x.ino": "void setup() {}\n"}})[1]
        self.assertFalse(res["ok"]); self.assertIn("loop", res["error"])

    def test_tempo_limite(self):
        with mock.patch.object(ab, "COMPILE_TIMEOUT_S", 0.3):
            res = post("compile", {"files": {"t.ino": BLINK}})[1]
        self.assertFalse(res["ok"]); self.assertIn("interrompida", res["error"])


class Esp32(unittest.TestCase):
    def test_estado_e_pedidos(self):
        s = ab.route("GET", "/arduino/status", ME, b"")[1]["esp32"]
        self.assertEqual(sorted(s), ["disk_mb", "download_mb", "installed"])
        self.assertIn("confirma", post("install", {"pack": "esp32"})[1]["error"])
        self.assertEqual(post("install", {"pack": "outro", "confirm": True})[1]["error"], "Pacote desconhecido.")
        self.assertIn("confirma", post("uninstall", {"pack": "esp32"})[1]["error"])

    def test_estilos_e_arquivos(self):
        self.assertIn("Estilo", post("compile", {"files": {"x.ino": BLINK}, "style": "idf"})[1]["error"])
        self.assertIn(".c ou .cpp", post("compile", {"files": {"x.h": ""}, "board": "esp32", "style": "idf"})[1]["error"])
        self.assertIn(".ino", post("compile", {"files": {"main.c": ""}, "board": "esp32"})[1]["error"])
        with mock.patch.object(ab, "esp_installed", return_value=False):
            self.assertTrue(post("compile", {"files": {"x.ino": BLINK}, "board": "esp32"})[1]["missing"])

    def test_a_lista_so_leva_o_que_o_esp32_usa(self):
        tool = lambda name: {"name": name, "version": "1", "systems": []}
        need = lambda name: {"packager": "esp32", "name": name, "version": "1"}
        full = {"packages": [{"name": "esp32", "platforms": [{"version": v, "architecture": "esp32", "toolsDependencies": [need(n) for n in (*ab.ESP_TOOLS, "esp-rv32", "esp32c3-libs")]} for v in ("9.9.9", ab.ESP_VERSION)],
                              "tools": [tool(n) for n in (*ab.ESP_TOOLS, "esp-rv32", "esp32c3-libs")]}]}
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"PAPERDASH_ARDUINO_DIR": d}):
            ab._write_esp_index(full)
            pack = json.loads(ab._esp_index().read_text(encoding="utf-8"))["packages"][0]
            self.assertEqual([p["version"] for p in pack["platforms"]], [ab.ESP_VERSION])
            self.assertEqual(sorted(t["name"] for t in pack["tools"]), sorted(ab.ESP_TOOLS))
            self.assertIn("file:///", ab._config().read_text(encoding="utf-8"))
            full["packages"][0]["platforms"].pop()
            self.assertRaises(RuntimeError, ab._write_esp_index, full)

    def test_a_parte_do_s3(self):
        """Baixa só as bibliotecas do chip, confere a soma e a pasta, e um erro não toca no que já funciona."""
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as z:
            z.writestr("esp32-libs/flags/defines", "-DX"); z.writestr("esp32-libs/ld/a.ld", "b")
        data = data.getvalue()
        url = "https://github.com/espressif/arduino-esp32/releases/download/4.0.0/s3.zip"
        lista = lambda url, digest: {"packages": [{"name": "esp32", "platforms": [{"version": ab.ESP_VERSION, "architecture": "esp32", "toolsDependencies": [{"name": "esp32s3-libs", "version": "4.0.0"}]}],
                                                   "tools": [{"name": "esp32s3-libs", "version": "4.0.0", "systems": [{"url": url, "archiveFileName": "s3.zip", "checksum": "SHA-256:" + digest}]}]}]}
        good = hashlib.sha256(data).hexdigest()
        with tempfile.TemporaryDirectory() as d, mock.patch.dict(os.environ, {"PAPERDASH_ARDUINO_DIR": d}):
            (ab.root() / "download").mkdir(parents=True)
            place = ab.root() / "data/packages/esp32/tools/esp32s3-libs"
            for bad in (lista("https://exemplo.com/s3.zip", good), lista(url, "0" * 64)):
                res = mock.MagicMock(); res.__enter__.return_value = res; res.read = io.BytesIO(data).read; res.headers = {}
                with mock.patch.object(ab, "_esp_list", return_value=bad), mock.patch.object(ab.urllib.request, "urlopen", return_value=res):
                    self.assertRaises(RuntimeError, ab._install_extra, "esp32s3")
                self.assertIsNone(ab._esp_tool("esp32s3-libs"))
            res = mock.MagicMock(); res.__enter__.return_value = res; res.read = io.BytesIO(data).read; res.headers = {}
            ab._cancel.clear()
            with mock.patch.object(ab, "_esp_list", return_value=lista(url, good)), mock.patch.object(ab.urllib.request, "urlopen", return_value=res):
                ab._install_extra("esp32s3")
            self.assertEqual((place / "4.0.0/flags/defines").read_text(), "-DX")
            self.assertEqual([p.name for p in place.iterdir()], ["4.0.0"])

    def test_tamanhos_do_s3(self):
        with mock.patch.object(ab, "esp_installed", lambda board="esp32": board == "esp32"):
            s = ab.status()["esp32s3"]; self.assertEqual((s["installed"], s["download_mb"]), (False, 83))
        with mock.patch.object(ab, "esp_installed", lambda board="esp32": False):
            self.assertEqual(ab.status()["esp32s3"]["download_mb"], ab.ESP_DOWNLOAD_MB + 83)

    def test_enderecos_oficiais(self):
        self.assertTrue(ab.ESP_INDEX_URL.startswith("https://espressif.github.io/arduino-esp32/"))


@unittest.skipUnless(ab.esp_installed(), "o pacote do ESP32 não está instalado")
class Esp32DeVerdade(unittest.TestCase):
    def test_idf(self):
        code = (HERE.parent / "esp32/blink.c").read_text(encoding="utf-8")
        res = post("compile", {"files": {"main.c": code}, "board": "esp32", "style": "idf"})[1]
        self.assertTrue(res["ok"], res.get("output"))
        data = base64.b64decode(res["bin"])
        self.assertEqual((data[0], data[12], res["style"]), (0xE9, 0, "idf"))
        self.assertGreater(res["usage"]["flash"]["used"], 100000)
        res = post("compile", {"files": {"main.c": "void app_main(void) {\n  int x = ;\n}\n"}, "board": "esp32", "style": "idf"})[1]
        self.assertFalse(res["ok"]); self.assertEqual((res["errors"][0]["file"], res["errors"][0]["line"]), ("main.c", 2))
        res = post("compile", {"files": {"main.c": "void outra(void) {}\n"}, "board": "esp32", "style": "idf"})[1]
        self.assertIn("app_main", res["error"])

    @unittest.skipUnless(ab.esp_installed("esp32s3"), "a parte do ESP32-S3 não está instalada")
    def test_idf_no_s3(self):
        code = (HERE.parent / "esp32/s3_blink.c").read_text(encoding="utf-8")
        res = post("compile", {"files": {"main.c": code}, "board": "esp32s3", "style": "idf"})[1]
        self.assertTrue(res["ok"], res.get("output"))
        data = base64.b64decode(res["bin"])
        self.assertEqual((data[0], data[12], res["board"]), (0xE9, 9, "esp32s3"))


if __name__ == "__main__":
    unittest.main()
