"""Gera vendor/avr8js/cpu/instruction-table.js: as mesmas instruções de instruction.js, escolhidas por tabela.
O original compara o código com quase cem padrões, um a um. Rodar se o avr8js for atualizado:  py tests/spice/build_avr_instructions.py
tests/spice/arduino-core.test.mjs compara os dois."""
import pathlib, re

DIR = pathlib.Path(__file__).resolve().parents[2] / "vendor/avr8js/cpu"
source = (DIR / "instruction.js").read_text(encoding="utf-8")
head, body = source.split("export function avrInstruction(cpu) {\n    const opcode = cpu.progMem[cpu.pc];\n")
parts = re.findall(r"^    (?:else )?if \((.*?)\) \{\n(.*?)^    \}\n", body, re.S | re.M)
tail = body[body.rindex("\n    }\n") + 7:]
assert len(parts) == body.count("\n    else if (") + 1 and tail.strip().startswith("cpu.pc = (cpu.pc + 1)"), "instruction.js mudou de formato"
tests = ",\n".join(f"    (opcode) => {test}" for test, _ in parts)
cases = "".join(f"        case {i}: {{\n{re.sub('^', '    ', code, flags=re.M).rstrip(' ')}            break;\n        }}\n" for i, (_, code) in enumerate(parts))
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
