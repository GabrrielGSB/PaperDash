"""Gera vendor/avr8js/cpu/instruction-table.js: as mesmas instruções de instruction.js, escolhidas por tabela.
O original compara o código com quase cem padrões, um a um. Rodar se o avr8js for atualizado:  py tests/spice/build_avr_instructions.py
tests/spice/arduino-core.test.mjs compara os dois nos 65536 códigos.

Além da tabela, o código gerado troca o caminho quente por equivalentes mais baratos, sem mudar a semântica:
DataView de 16 bits vira leitura direta (cpu.data16 nos endereços pares X/Y/Z e registradores, bytes no SP,
que é ímpar), getInt8 vira extensão de sinal por deslocamento, e o pc só paga o módulo quando estoura a
flash. cpu.data16 é a mesma memória de cpu.data vista em 16 bits, na ordem de bytes da
máquina: nas plataformas do app (little-endian) é a ordem que o DataView com `true` lia."""
import pathlib, re

DIR = pathlib.Path(__file__).resolve().parents[2] / "vendor/avr8js/cpu"
source = (DIR / "instruction.js").read_text(encoding="utf-8")
head, body = source.split("export function avrInstruction(cpu) {\n    const opcode = cpu.progMem[cpu.pc];\n")
parts = re.findall(r"^    (?:else )?if \((.*?)\) \{\n(.*?)^    \}\n", body, re.S | re.M)
tail = body[body.rindex("\n    }\n") + 7:]
assert len(parts) == body.count("\n    else if (") + 1 and tail.strip().startswith("cpu.pc = (cpu.pc + 1)"), "instruction.js mudou de formato"
tests = ",\n".join(f"    (opcode) => {test}" for test, _ in parts)
cases = "".join(f"        case {i}: {{\n{re.sub('^', '    ', code, flags=re.M).rstrip(' ')}            break;\n        }}\n" for i, (_, code) in enumerate(parts))

def troca(texto, padrao, repl, minimo=1):
    texto, n = re.subn(padrao, repl, texto)
    assert n >= minimo, f"padrão sumiu do instruction.js: {padrao}"
    return texto

# Leituras de 16 bits: X/Y/Z e pares de registradores pelo data16, SP pelos bytes
cases = troca(cases, r"cpu\.dataView\.getUint16\((26|28|30), true\)", lambda m: f"cpu.data16[{int(m.group(1)) // 2}]")
cases = troca(cases, r"cpu\.dataView\.getUint16\((addr|i), true\)", r"cpu.data16[\1 >> 1]")
cases = troca(cases, r"cpu\.dataView\.getUint16\(93, true\)", "(cpu.data[93] | (cpu.data[94] << 8))")
cases = troca(cases, r"cpu\.dataView\.getInt8\((.+? \+ 16)\)", r"((cpu.data[\1] << 24) >> 24)")
# Escritas de 16 bits, na mesma ideia; a do SP precisa dos dois bytes, com o valor calculado uma vez só
cases = troca(cases, r"cpu\.dataView\.setUint16\((26|28|30), (.+), true\);", lambda m: f"cpu.data16[{int(m.group(1)) // 2}] = {m.group(2)};")
cases = troca(cases, r"cpu\.dataView\.set(?:Uint16|Int16)\(0, R, true\);", "cpu.data16[0] = R;")
cases = troca(cases, r"cpu\.dataView\.setUint16\((addr|i), R, true\);", r"cpu.data16[\1 >> 1] = R;")
cases = troca(cases, r"cpu\.dataView\.setUint16\(93, (.+), true\);", r"{ const spNovo = \1; cpu.data[93] = spNovo; cpu.data[94] = spNovo >> 8; }")
assert "dataView" not in cases, "sobrou DataView no código gerado"
# Incremento com correção só no estouro: o módulo a cada instrução é divisão, e a máscara mudaria o pc
# negativo de um salto para trás do começo da flash (o original o mantém negativo)
tail = troca(tail, r"cpu\.pc = \(cpu\.pc \+ 1\) % cpu\.progMem\.length;",
             "cpu.pc++;\n    if (cpu.pc >= cpu.progMem.length) cpu.pc %= cpu.progMem.length;")

(DIR / "instruction-table.js").write_text(f"""// GERADO por tests/spice/build_avr_instructions.py a partir de instruction.js: não editar à mão.
{head}const TESTS = [
{tests}
];
const TABLE = new Uint8Array(0x10000);
for (let opcode = 0; opcode < 0x10000; opcode++) {{
    const i = TESTS.findIndex((test) => test(opcode));
    TABLE[opcode] = i < 0 ? 255 : i;
}}
export function avrInstruction(cpu) {{
    const opcode = cpu.progMem[cpu.pc];
    switch (TABLE[opcode]) {{
{cases}    }}
{tail}""", encoding="utf-8", newline="\n")
print(len(parts), "instruções")
