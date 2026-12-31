# Emulador do ESP32

Usado por `js/modulos/spice/esp32/esp32-core.js`. Cada chip tem o seu, e só é carregado quando há a placa dele no circuito.

| Arquivo | O que é | Origem | Licença |
|---|---|---|---|
| `esp32.wasm`, `esp32s3.wasm` | o emulador do ESP32 e o do ESP32-S3 | [mikroverk/esp32sim](https://github.com/mikroverk/esp32sim), commit `b198e6ee32924bc052026513141861bb2e470c58` (0.5.0), com as mudanças de `fonte/` | MIT (`LICENSE`). Os dados do ADC são da Espressif: Apache-2.0 |
| `esp32-rom.bin` | a ROM do chip, revisão 3: blocos de endereço, tamanho e bytes | [espressif/esp-rom-elfs](https://github.com/espressif/esp-rom-elfs), versão 20260528, `esp32_rev300_rom.elf` | Apache-2.0 (`LICENSE-APACHE-2.0`) |
| `esp32s3-rom.bin` | a ROM do S3, no mesmo formato | o mesmo pacote, `esp32s3_rev0_rom.elf` | Apache-2.0 |
| `bootloader.bin`, `bootloader-s3.bin`, `partitions.bin` | o começo da Flash: o carregador do ESP-IDF 6.1.1 (DIO; 40 MHz no ESP32 e 80 no S3) e a tabela de partições padrão, a mesma nos dois | pacote `esp32:esp32` 4.0.0 da Espressif | Apache-2.0 |
| `exemplos/*.bin` | os programas dos exemplos, comprimidos (deflate). O código está em `tests/spice/esp32/exemplos` | compilados aqui por `tests/spice/build_esp32.mjs` | o código é do PaperDash; levam dentro o ESP-IDF (Apache-2.0) e, nos .ino, o Arduino-ESP32 (LGPL-2.1) e as bibliotecas da Adafruit (BSD e MIT) |

## O que mudou no emulador

`fonte/remendo.py` aplica as mudanças sobre o código original, e `fonte/paperdash/` é a camada que o JavaScript chama, a mesma para os dois chips:

- um diário do que muda nos pinos, no PWM, no DAC, na UART e no SPI, com o ciclo de cada mudança;
- a leitura do ADC para o programa até o circuito dizer a tensão;
- o I2C e o SPI levam o tempo real deles, em vez de acabar na hora;
- os pull-ups dos pinos de RTC, que o ESP-IDF liga em outro registrador;
- o acesso direto à memória e o laço de espera da ROM, para andar mais rápido;
- no S3, o sensor de toque com as interrupções dele, que o original não tem, e a cor do LED RGB;
- paradas por endereço e por valor, e leitura de memória e registradores sem mudar nada;
- um mapa de páginas sujas de 4 KB (`pd_dirty_ptr`/`pd_dirty_len`/`pd_dirty_clear`, na camada): um byte por
  página, 1 MB cobrindo os 4 GB. Quem marca é o JavaScript, reescrevendo o `.wasm` na carga
  (`js/modulos/spice/esp32/esp32-dirty.js`), para a cópia do estado ser só das páginas que mudaram. Sem esses
  exports, o app usa a cópia completa de sempre; sem `pd_dirty_len` (binário anterior), ele supõe o bitmap de
  8192 bytes de antes — não junte esse JavaScript antigo com um binário novo.

## Refazer

Precisa do Rust com o alvo `wasm32-unknown-unknown`, só nesta hora. Conferido em 30/12/2026 com
rustc/cargo 1.101.0: os dois chips compilam e passam nos testes do ESP com o mesmo comportamento dos
binários atuais (mesmos pontos, bordas e recomeços nos cenários de benchmark). Os refeitos saem menores
(1,17 MB e 1,24 MB contra 1,44 MB e 1,53 MB) porque o `strip` tira a seção de nomes que os atuais ainda
carregam; as demais seções têm os mesmos tamanhos.

Em um comando, sem tocar nos binários do app:

```sh
python vendor/esp32/fonte/refazer.py PASTA_DE_TRABALHO
```

Ele baixa o código do commit acima para a pasta (fora do projeto), aplica o remendo, copia
`fonte/paperdash`, compila os dois chips e deixa `esp32.wasm` e `esp32s3.wasm` em
`PASTA_DE_TRABALHO/refeitos`, com tamanho e sha256 de cada um. Com `--so-compilar`, só recompila o que já
está na pasta, para iterar no remendo ou na camada editados lá dentro.

O passo a passo que o script faz:

1. Baixe o código do commit acima em uma pasta, fora do projeto.
2. `python vendor/esp32/fonte/remendo.py PASTA`
3. Copie `fonte/paperdash` para `PASTA/paperdash`.
4. Na pasta: `cargo build --release --target wasm32-unknown-unknown -p paperdash-esp32`, com `RUSTFLAGS="-Clink-arg=--export-table -Clink-arg=--growable-table"`, `CARGO_PROFILE_RELEASE_LTO=off`, `CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16` e `CARGO_PROFILE_RELEASE_STRIP=symbols`. Para o S3, com `--no-default-features --features s3`. Os dois saem com o mesmo nome: copie um antes de fazer o outro.
5. Confira os refeitos numa cópia do projeto, trocando os `.wasm` dela, e rode `node ferramentas/testar.mjs esp32` nela.
6. Só então, para valer: `node vendor/esp32/fonte/montar.mjs CHIP ARQUIVO.wasm ROM.elf`, com `esp32` ou `esp32s3` no lugar de CHIP, copia o emulador e refaz a ROM.
