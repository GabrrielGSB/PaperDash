"""Aplica as mudanças do PaperDash no esp32sim. Uso: remendo.py PASTA_DO_FONTE"""
import sys
from pathlib import Path
root = Path(sys.argv[1])
def edit(path, *pairs):
    p = root / path; s = p.read_bytes().decode("utf-8")
    for old, new in pairs:
        assert s.count(old) == 1, (path, s.count(old), old[:70])
        s = s.replace(old, new)
    p.write_bytes(s.encode("utf-8"))

# 1. O diário do PaperDash: o que muda nos pinos, com o ciclo
(root / "esp32/src/pd.rs").write_bytes('''//! PaperDash: a log of what the outside world can see, with the bus cycle of each change.
//! Each event is four numbers: cycle, kind, a, b (kinds in `Kind`). Off unless `PdLog::on`.
use crate::bus::SocBus;

pub const PIN: f64 = 1.0;   // a = pin, b = 0 low, 1 high, 2 floating, 3 pull-up, 4 pull-down
pub const PWM: f64 = 2.0;   // a = pin, b = duty 0..=65535, then a second record (PWM_HZ) with the frequency
pub const PWM_HZ: f64 = 3.0;
pub const DAC: f64 = 4.0;   // a = pin, b = millivolts, or -1 when the pad is released
pub const UART: f64 = 5.0;  // a = port * 256 + byte, b = baud
pub const SPI: f64 = 6.0;   // a = host * 2^20 + length, b = offset in `bytes`

pub struct PdLog {
    pub on: bool,
    pub ev: Vec<[f64; 4]>,
    pub bytes: Vec<u8>,
    pins: [u8; 34],
    pwm: [Option<(u64, u32)>; 34],
    dac: [i32; 2],
    ledc_gen: u32,
    pub spi: [Option<SpiWait>; 2],
    /// Pads (bit n = GPIO n) whose changes go to `hook` at once; it returns the inputs that answer them.
    pub watch: u64,
    pub hook: Option<fn(pin: u8, state: u8, cycle: u64) -> &'static [(u8, u8)]>,
    /// What the MISO line said during the transfer under way, per host.
    pub spi_in: [Vec<u8>; 2],
    /// Pads wired to a circuit: a transfer whose MISO is one of them ends only when the host has sent every byte.
    pub wired: u64,
    /// Counts writes to the flash.
    pub flash_gen: u32,
    /// CPU cycles of the round under way that the running core had behind it when its block began.
    pub sub: u64,
}
pub struct SpiWait { pub due: u64, pub expect: usize, pub transfer: crate::spi::Transfer, pub dma_rx: bool, pub rx_len: usize, pub in_link: u32, pub out_eof: u32 }
impl Default for PdLog {
    fn default() -> Self { Self { on: false, ev: Vec::new(), bytes: Vec::new(), pins: [2; 34], pwm: [None; 34], dac: [-1; 2], ledc_gen: 0, spi: [None, None], watch: 0, hook: None, spi_in: [Vec::new(), Vec::new()], wired: 0, flash_gen: 0, sub: 0 } }
}

impl SocBus {
    /// After a register write in one of the pages that can move a pad.
    #[inline]
    pub(crate) fn pd_written(&mut self, a: u32) {
        if a >> 12 == 0x3ff48 && a & 0xfff >= 0x400 && a & 0xfff < 0x500 {
            let (mut up, mut down) = (0u64, 0u64);
            for pin in 0..34u8 {
                let Some((off, rue, rde)) = crate::adc::rtc_pull_bits(pin) else { continue };
                let v = self.periph.adc.rtc_io.read(off);
                if v & (1 << rue) != 0 { up |= 1 << pin; } else if v & (1 << rde) != 0 { down |= 1 << pin; }
            }
            let gpio = &mut self.periph.gpio;
            let changed = (gpio.rtc_up ^ up) | (gpio.rtc_down ^ down);
            gpio.rtc_up = up; gpio.rtc_down = down;
            for pin in 0..34usize { if changed & (1 << pin) != 0 { gpio.sync_pull(pin); } }
        }
        if !self.pd.on { return; }
        match a >> 12 {
            // GPIO_OUT and its set/clear registers only move pads that `flush_gpio` reports.
            0x3ff44 if a & 0xfff >= 0x20 => self.pd_scan(),
            0x3ff48 | 0x3ff49 | 0x3ff59 | 0x3ff5e | 0x3ff6c => self.pd_scan(),
            _ => {}
        }
    }
    pub(crate) fn pd_ticked(&mut self) {
        if self.pd.on && self.pd.ledc_gen != self.periph.ledc_gen { self.pd.ledc_gen = self.periph.ledc_gen; self.pd_scan(); }
    }
    pub(crate) fn pd_pin(&mut self, pin: usize) {
        if pin >= 34 { return; }
        let state = match self.periph.gpio.driven(pin) {
            Some(level) => level as u8,
            None => match self.periph.gpio.pull_level(pin) { None => 2, Some(true) => 3, Some(false) => 4 },
        };
        if self.pd.pins[pin] == state { return; }
        self.pd.pins[pin] = state;
        self.pd.ev.push([self.pd_time() as f64, PIN, pin as f64, state as f64]);
        if let (true, Some(hook)) = (self.pd.watch & (1 << pin) != 0, self.pd.hook) {
            let now = self.pd_time();
            for &(pin, level) in hook(pin as u8, state, now) {
                if level > 1 { esp_soc::SocBus::gpio_release_input(self, pin); } else { esp_soc::SocBus::gpio_set_input(self, pin, level == 1); }
            }
        }
    }
    pub fn pd_scan(&mut self) {
        let now = self.pd_time() as f64;
        for pin in 0..34usize {
            self.pd_pin(pin);
            let pwm = if self.periph.gpio.gpio.func_out_sel[pin] & 0x1ff == 256 { None } else { self.periph.pwm_output(pin as u32).map(|(hz, duty)| (hz.to_bits(), duty)) };
            if pwm != self.pd.pwm[pin] {
                self.pd.pwm[pin] = pwm;
                let (hz, duty) = pwm.map_or((0.0, 0), |(hz, duty)| (f64::from_bits(hz), duty));
                self.pd.ev.push([now, PWM, pin as f64, duty as f64]);
                self.pd.ev.push([now, PWM_HZ, pin as f64, hz]);
            }
        }
        let mut dac = [-1i32; 2];
        for (pin, mv) in self.periph.adc.dac_outputs() { dac[pin as usize - 25] = mv as i32; }
        for (i, mv) in dac.into_iter().enumerate() {
            if mv != self.pd.dac[i] { self.pd.dac[i] = mv; self.pd.ev.push([now, DAC, 25.0 + i as f64, mv as f64]); }
        }
    }
    /// The bus clock stands still during a round; this is where the core that is running is in it.
    pub(crate) fn pd_time(&self) -> u64 { self.cycles + self.pd.sub * self.periph.cpu_scale_half() / 2 }
    pub(crate) fn pd_spi_deadline(&self) -> Option<u64> {
        self.pd.spi.iter().flatten().map(|w| w.due.saturating_sub(self.cycles).max(1)).min()
    }
}
'''.encode("utf-8"))
edit("esp32/src/lib.rs", ("pub mod adc;" if "pub mod adc;" in (root/"esp32/src/lib.rs").read_text("utf-8") else "mod adc;", ("pub mod adc;" if "pub mod adc;" in (root/"esp32/src/lib.rs").read_text("utf-8") else "mod adc;") + "\npub mod pd;"))
edit("esp32/src/bus.rs",
  ("    pub(crate) fn flash_written(&mut self, off: usize, len: usize) {\n        if len == 0 { return; }\n", "    pub(crate) fn flash_written(&mut self, off: usize, len: usize) {\n        if len == 0 { return; }\n        self.pd.flash_gen = self.pd.flash_gen.wrapping_add(1);\n"),
  ("    fn is_periph(addr: u32)", "    pub(crate) fn is_periph(addr: u32)"),
  ("    fn periph_read(&mut self,", "    pub(crate) fn periph_read(&mut self,"),
  ("    pub(crate) pif_zero_reads: u64,\n}", "    pub(crate) pif_zero_reads: u64,\n    pub pd: crate::pd::PdLog,\n}"),
  ("            pif_zero_reads: 0,\n            deep_sleep", "            pif_zero_reads: 0,\n            pd: Default::default(),\n            deep_sleep"),
  ("        self.run_gp_spi();\n        self.flush_rmt();\n        self.flush_gpio();\n        // Clock", "        self.run_gp_spi();\n        self.flush_rmt();\n        self.flush_gpio();\n        self.pd_written(a);\n        // Clock"),
  ("        let changes = std::mem::take(&mut self.periph.gpio.gpio.changes);\n", "        let changes = std::mem::take(&mut self.periph.gpio.gpio.changes);\n        if self.pd.on { for &(pin, _) in &changes { self.pd_pin(pin as usize); } }\n"),
  ("        self.clock_half = half & 1;\n        let elapsed = half >> 1;\n", "        self.clock_half = half & 1;\n        self.pd.sub = 0;\n        let elapsed = half >> 1;\n"),
  ("        self.flush_rmt();\n        self.flush_gpio();\n\n        if self.periph.wifi", "        self.flush_rmt();\n        self.flush_gpio();\n        self.pd_ticked();\n        if self.pd.on { esp_periph::pd_now(self.cycles); if self.pd.spi.iter().any(|w| w.is_some()) { self.pd_spi_done(); } }\n\n        if self.periph.wifi"),
  ("                self.board.uart_tx(self.cycles, self.periph.uart_route(port), v as u8);\n", "                let route = self.periph.uart_route(port);\n                if self.pd.on { self.pd.ev.push([self.pd_time() as f64, crate::pd::UART, (port * 256 + (v as u8) as usize) as f64, route.baud.unwrap_or(0) as f64]); }\n                self.board.uart_tx(self.cycles, route, v as u8);\n"),
  ("            let mut in_eof = 0;\n            if dma_rx && rx_len != 0 {", '''            if self.pd.on {
                let (clocks, hz, mode) = self.periph.spi[index].pd_timing(&transfer);
                let at = self.pd.bytes.len();
                // sclk and mosi pin masks (34 bits each fit in five bytes), clock in Hz, mode bits, then the data
                for v in [pins.sclk, pins.mosi] { self.pd.bytes.extend_from_slice(&v.to_le_bytes()); }
                self.pd.bytes.extend_from_slice(&hz.to_le_bytes());
                self.pd.bytes.push(mode);
                self.pd.bytes.push(pins.miso.unwrap_or(255));
                self.pd.bytes.extend_from_slice(&(transfer.rx_len as u32).to_le_bytes());
                let expect = if pins.miso.is_some_and(|p| self.pd.wired & (1 << p) != 0) { transfer.rx_len } else { 0 };
                self.pd.spi_in[index].clear();
                if let Some(stop) = &self.periph.adc.stop { stop.request(); } // the host reads MISO as the bits go
                self.pd.bytes.extend_from_slice(&transfer.tx);
                self.pd.ev.push([self.pd_time() as f64, crate::pd::SPI, (host * (1 << 20) + self.pd.bytes.len() - at) as f64, at as f64]);
                self.periph.spi[index].pd_busy = true;
                let due = self.cycles + (clocks * crate::periph::CPU_HZ).div_ceil(u64::from(hz.max(1))).max(1);
                self.pd.spi[index] = Some(crate::pd::SpiWait { due, expect, transfer, dma_rx, rx_len, in_link, out_eof });
                let _ = rx;
                continue;
            }
            let mut in_eof = 0;
            if dma_rx && rx_len != 0 {'''),
  ("            let rx = if self.board.uses_spi_pins() {\n            let gpio = &self.periph.gpio;\n            let pins = ", "            let gpio = &self.periph.gpio;\n            let pins = "),
  ("            self.board.spi_transfer_pins(host as u8, pins, &transfer.tx, transfer.rx_len)\n            } else {", "            let rx = if self.board.uses_spi_pins() {\n            self.board.spi_transfer_pins(host as u8, pins, &transfer.tx, transfer.rx_len)\n            } else {"),
  ("    fn run_gp_spi(&mut self) {\n", '''    /// PaperDash: transactions take their time on the wire; this ends the ones that are due.
    fn pd_spi_done(&mut self) {
        for index in 0..2 {
            if !self.pd.spi[index].as_ref().is_some_and(|w| w.due <= self.cycles && self.pd.spi_in[index].len() >= w.expect) { continue; }
            let w = self.pd.spi[index].take().unwrap();
            let mut rx = std::mem::take(&mut self.pd.spi_in[index]);
            rx.resize(w.transfer.rx_len, 0xff);
            let mut in_eof = 0;
            if w.dma_rx && w.rx_len != 0 {
                match self.dma_write_chain(w.in_link, &rx[..rx.len().min(w.rx_len)]) { Some(last) => in_eof = last, None => self.periph.spi[index].dma_fault(false) }
            }
            let (cs, keep) = (w.transfer.cs, w.transfer.keep_cs);
            self.periph.spi[index].pd_busy = false;
            self.periph.spi[index].finish(w.transfer, &rx, w.out_eof, in_eof);
            if let (false, Some((cs, polarity))) = (keep, cs) { self.periph.gpio.set_output_signal(crate::spi::signals(index + 2).3[cs], !polarity, true); }
            self.flush_gpio();
            self.irq_dirty = true;
        }
    }
    fn run_gp_spi(&mut self) {
'''))
edit("esp32/src/spi.rs",
  ("pub(crate) struct Transfer {", "pub struct Transfer {"),
  ("    log: bool,\n}\n\nimpl Default", "    log: bool,\n    pub(crate) pd_busy: bool,\n}\n\nimpl Default"),
  ("            log: false,\n        }", "            log: false,\n            pd_busy: false,\n        }"),
  ("| if self.pending.is_some() { USR }", "| if self.pending.is_some() || self.pd_busy { USR }"),
  ("    pub(crate) fn dma_links(&self)", '''    /// PaperDash: (clock periods, SCLK in Hz, bit 0 CPHA, bit 1 CPOL, bit 2 LSB first, bit 3 full duplex). SPI_CLOCK_REG (0x18): bit 31
    /// passes APB through, else APB / (bits 30:18 + 1) / (bits 17:12 + 1); SPI_USER.CK_OUT_EDGE bit 7, DOUTDIN bit 0;
    /// SPI_PIN.CK_IDLE_EDGE bit 29; SPI_CTRL.WR_BIT_ORDER bit 26 (IDF v5.5.4 esp32/register/soc/spi_reg.h).
    pub(crate) fn pd_timing(&self, t: &Transfer) -> (u64, u32, u8) {
        let c = self.regs.read(0x18);
        let hz = if c & (1 << 31) != 0 { 80_000_000 } else { 80_000_000 / (((c >> 18) & 0x1fff) + 1) / (((c >> 12) & 63) + 1) };
        let user = self.regs.read(0x1c);
        let cpol = self.regs.read(0x34) >> 29 & 1;
        let cpha = (user >> 7 & 1) ^ cpol;
        let (tx, rx) = (t.tx.len() as u64, t.rx_len as u64);
        (8 * if user & 1 != 0 { tx.max(rx) } else { tx + rx }, hz, (cpha | cpol << 1 | (self.regs.read(0x08) >> 26 & 1) << 2 | (user & 1) << 3) as u8)
    }

    pub(crate) fn dma_links(&self)'''))
edit("esp32/src/periph.rs",
  ("    pub adc: ClassicAdc,\n", "    pub adc: ClassicAdc,\n    pub ledc_gen: u32,\n"),
  ("            adc: ClassicAdc::new(),\n", "            adc: ClassicAdc::new(),\n            ledc_gen: 0,\n"),
  ("        let mut dirty = self.ledc.take_signal_updates();\n", "        let mut dirty = self.ledc.take_signal_updates();\n        if dirty != 0 { self.ledc_gen = self.ledc_gen.wrapping_add(1); }\n"),
  ("    fn input_enabled(&self, pin: usize)", "    pub(crate) fn input_enabled(&self, pin: usize)"),
  ("    fn driven(&self, pin: usize)", "    pub(crate) fn driven(&self, pin: usize)"),
  ("    fn pull_level(&self, pin: usize) -> Option<bool> {\n        if pin >= 34 || self.rtc_pads & (1 << pin) != 0 { return None; }\n",
   "    pub(crate) fn pull_level(&self, pin: usize) -> Option<bool> {\n        if pin >= 34 { return None; }\n        // PaperDash: on the RTC-capable pads IDF sets the pulls in RTC_IO, whichever mux the pad is on (driver/gpio.c)\n        if self.rtc_up & (1 << pin) != 0 { return Some(true); }\n        if self.rtc_down & (1 << pin) != 0 { return Some(false); }\n        if self.rtc_pads & (1 << pin) != 0 || crate::adc::rtc_pull_bits(pin as u8).is_some() { return None; }\n"),
  ("    fn sync_pull(&mut self, pin: usize) {", "    pub(crate) fn sync_pull(&mut self, pin: usize) {"),
  ("    rtc_pads: u64,\n", "    rtc_pads: u64,\n    pub(crate) rtc_up: u64,\n    pub(crate) rtc_down: u64,\n"),
  ("            rtc_pads: 0,\n", "            rtc_pads: 0,\n            rtc_up: 0,\n            rtc_down: 0,\n"),
  ("        self.sync_ledc_outputs();\n        self.sync_rmt_outputs();\n        if !self", "        if self.i2c[0].is_active() || self.i2c[1].is_active() {\n            // PaperDash: a timed command list (`I2c::timed`)\n            for i2c in &mut self.i2c { if i2c.is_active() { let before = i2c.irq(); i2c.pd_advance(ticks); irq_changed |= before != i2c.irq(); } }\n        }\n        self.sync_ledc_outputs();\n        self.sync_rmt_outputs();\n        if !self"))
edit("esp-soc/src/soc.rs", ("    fn take_host_event(&mut self) -> bool { false }\n", "    fn take_host_event(&mut self) -> bool { false }\n    /// PaperDash: CPU cycles of this round the core about to run has already used.\n    fn pd_progress(&mut self, _cycles: u64) {}\n"))
# O laço de espera da ROM (ets_delay_us) só olha o relógio: o núcleo o atravessa de uma vez, até o fim da rodada ou da espera
edit("esp-soc/src/machine.rs", ("        let (used, trap) = cpu.run(&mut self.bus, budget);\n        self.finish_step(core, pc, used, trap)", "        if pc == S::SPIN_PC { let n = S::spin(cpu, budget); if n > 0 { return self.finish_step(core, pc, n, None); } }\n        let (used, trap) = cpu.run(&mut self.bus, budget);\n        self.finish_step(core, pc, used, trap)"))
edit("esp-soc/src/machine.rs",
  ("        self.stub_bloom = self.stubs.keys().chain(S::function_hooks(&self.bus)).fold(0, |m, &pc| m | pc_bit(pc));", "        self.stub_bloom = self.stubs.keys().chain(S::function_hooks(&self.bus)).chain(&[S::SPIN_PC]).fold(0, |m, &pc| m | pc_bit(pc));"),
  ("        self.boundary_pcs.extend(self.stubs.keys().chain(S::function_hooks(&self.bus)).chain(self.fn_probes.keys()));", "        self.boundary_pcs.extend(self.stubs.keys().chain(S::function_hooks(&self.bus)).chain(self.fn_probes.keys()).chain(&[S::SPIN_PC]));"))
edit("esp-soc/src/soc.rs", ("    fn function_hook(_core: &mut Self::Core, _bus: &mut Self::Bus) -> bool { false }\n", "    fn function_hook(_core: &mut Self::Core, _bus: &mut Self::Bus) -> bool { false }\n    /// PaperDash: the head of the mask ROM's delay loop, and how many cycles of it a core may skip at once.\n    const SPIN_PC: u32 = 1;\n    fn spin(_core: &mut Self::Core, _budget: u32) -> u32 { 0 }\n"))
edit("esp-soc/src/machine.rs", ("                        let (used, stop) = self.step_blocks(i, left);\n", "                        self.bus.pd_progress(quantum - u64::from(left));\n                        let (used, stop) = self.step_blocks(i, left);\n"))
edit("esp32/src/soc.rs",
  ("    fn new_core(i: usize) -> Cpu {", """    // ets_delay_us in the ECO3 ROM: `do t = xthal_get_ccount() - a3; while (t < a2)`, the call at 0x40008544
    const SPIN_PC: u32 = 0x4000_8544;
    fn spin(core: &mut Cpu, budget: u32) -> u32 {
        let left = core.get_ar(2).saturating_sub(core.ccount.wrapping_sub(core.get_ar(3)));
        if left <= 32 || core.waiting || core.check_interrupts_pending() != 0 { return 0; }
        let n = budget.min(left - 32);
        xtensa_lx7::Core::idle_advance(core, n);
        n
    }
    fn new_core(i: usize) -> Cpu {"""),
  ("    fn board(&mut self) -> &mut dyn BoardModel {", "    fn pd_progress(&mut self, cycles: u64) { self.pd.sub = cycles; }\n    fn board(&mut self) -> &mut dyn BoardModel {"),
  ("        let timer = timer.into_iter().chain(uart).min();\n", "        let i2c = self.periph.i2c.iter().filter_map(|i| i.pd_remaining()).min().map(|n| self.cpu_cycles_for_bus(n * 3).max(1));\n        let spi = self.pd_spi_deadline().map(|n| self.cpu_cycles_for_bus(n).max(1));\n        let timer = timer.into_iter().chain(uart).chain(i2c).chain(spi).min();\n"),
  ("        self.attach_board_devices();\n        for area", "        self.pd.spi = [None, None];\n        for i2c in &mut self.periph.i2c { i2c.timed = self.pd.on; }\n        self.pd_scan();\n        self.attach_board_devices();\n        for area"))
edit("esp32/src/adc.rs",
  ("/// SENS registers, mounted", """/// PaperDash: (register, RUE bit, RDE bit) of a pad's pulls in RTC_IO (IDF v5.5.4 register/soc/rtc_io_reg.h: PDAC1/2,
/// X32N/X32P and TOUCH_PAD0..9).
pub fn rtc_pull_bits(pin: u8) -> Option<(u32, u32, u32)> {
    if pin == 32 { return Some((0x8c, 22, 23)); }
    PADS.iter().find(|p| p.0 == pin && p.1 >= 0x84).map(|p| (p.1, 27, 28))
}
/// SENS registers, mounted"""),
  ("    pub(crate) touch_timer: bool,\n}", "    pub(crate) touch_timer: bool,\n    /// PaperDash: pads whose conversion waits for the host's voltage (`answer`), and the one waiting.\n    pub gate: u64,\n    pub asked: Option<(u32, u8)>,\n    pub stop: Option<esp_soc::StopRequest>,\n}"),
  ("            touch_timer: false,\n        }\n    }\n\n    pub fn set_touch", "            touch_timer: false,\n            gate: 0,\n            asked: None,\n            stop: None,\n        }\n    }\n\n    /// PaperDash: ends the waiting conversion with this voltage on the pad. Returns the 12-bit-aligned register data.\n    pub fn answer(&mut self, volts: f32) -> u32 {\n        let Some((off, pin)) = self.asked.take() else { return 0 };\n        self.analog.set(pin, esp_periph::AnalogSource::Const(volts));\n        let gate = std::mem::take(&mut self.gate);\n        let value = self.sens.read(off);\n        let done = self.convert(usize::from(off == 0x94), value, value & 0xffff);\n        self.gate = gate;\n        self.sens.write(off, (value & !0x1_ffff) | done);\n        done & 0xffff\n    }\n\n    pub fn set_touch"),
  ("            let attenuation =\n", "            if self.gate & (1 << pins[channel]) != 0 {\n                self.asked = Some((if unit == 0 { 0x54 } else { 0x94 }, pins[channel]));\n                if let Some(stop) = &self.stop { stop.request(); }\n                return old_data;\n            }\n            let attenuation =\n"))
edit("esp-periph/src/i2c.rs",
  ("    pub log: bool,\n    pub transactions: u64,\n", "    pub log: bool,\n    /// PaperDash: the classic controller takes its real time instead of ending at once.\n    pub timed: bool,\n    pub transactions: u64,\n"),
  ("self.is_active().then_some(ClockDomain::Apb)", "(self.is_active() && $n == 8).then_some(ClockDomain::Apb)"),
  ("nack: false, log: false, transactions: 0,", "nack: false, log: false, timed: false, transactions: 0,"),
  ("        if $n == 16 { self.advance(u64::MAX); }", "        if $n == 16 && !self.timed { self.advance(u64::MAX); }"),
  ("    fn advance(&mut self, mut ticks: u64) {", "    pub fn pd_advance(&mut self, ticks: u64) { self.advance(ticks); }\n    pub fn pd_remaining(&self) -> Option<u64> { self.remaining }\n    fn advance(&mut self, mut ticks: u64) {"),
  ("        let mask = 0x1ff;\n", "        if $n == 16 {\n            // Classic periods count APB cycles, 14 bits each: SCL_LOW 0x00, SCL_HIGH 0x38 (IDF v5.5.4 esp32/register/soc/i2c_reg.h)\n            let bit = u64::from((self.regs.read(0) & 0x3fff) + (self.regs.read(0x38) & 0x3fff)).max(2);\n            let bits = match self.op() { 1 | 3 if self.program.cmd[usize::from(self.command_index)] & 255 != 0 => 9, 6 | 2 => 1, _ => 0 };\n            self.remaining = Some((bit * bits).max(1));\n            return;\n        }\n        let mask = 0x1ff;\n"))
edit("esp-soc/src/machine.rs",
  ("    pub quantum: u64,\n    pub bus: S::Bus,", "    pub quantum: u64,\n    /// PaperDash: stop before the instruction at one of these addresses, or after a round in which one of these values\n    /// (address, size, how, wanted, last seen, was true) meets its condition. `skip`: the address the run starts from.\n    pub pd_breaks: Vec<u32>,\n    pub pd_values: Vec<PdValue>,\n    pub pd_skip: u32,\n    pub pd_hit: Option<(usize, u32, u32)>,\n    pub bus: S::Bus,"),
  ("        Machine {\n            web_restart: false,", "        Machine {\n            pd_breaks: Vec::new(), pd_values: Vec::new(), pd_skip: 1, pd_hit: None,\n            web_restart: false,"),
  (".chain(&[S::SPIN_PC]).fold(0,", ".chain(&[S::SPIN_PC]).chain(&self.pd_breaks).fold(0,"),
  (".chain(self.fn_probes.keys()).chain(&[S::SPIN_PC]));", ".chain(self.fn_probes.keys()).chain(&[S::SPIN_PC]).chain(&self.pd_breaks));"),
  ("        let pc = cpu.pc();\n        // stubs and probes", "        let pc = cpu.pc();\n        if !self.pd_breaks.is_empty() && !cpu.waiting() {\n            if pc == self.pd_skip { self.pd_skip = 1; }\n            else if self.stub_bloom & pc_bit(pc) != 0 && self.pd_breaks.contains(&pc) { self.pd_skip = pc; self.pd_hit = Some((core, pc, u32::MAX)); return (0, Some(Stop::Breakpoint(pc))); }\n        }\n        // stubs and probes"),
  ("            if n >= max_insns { self.drain_console(); return Stop::MaxInsns; }\n            self.apply_script_events();\n            self.refresh_irq();", "            if n >= max_insns { self.drain_console(); return Stop::MaxInsns; }\n            if !self.pd_values.is_empty() { if let Some(stop) = self.pd_check() { return stop; } }\n            self.apply_script_events();\n            self.refresh_irq();"),
  ("    /// Gather the pcs the machine intercepts", """    fn pd_check(&mut self) -> Option<Stop> {
        let mut hit = None;
        for (i, w) in self.pd_values.iter_mut().enumerate() {
            let mut raw = [0u8; 4];
            for (k, b) in raw.iter_mut().enumerate().take(w.size as usize) { *b = self.bus.pd_read(w.addr + k as u32); }
            let bits = u32::from_le_bytes(raw);
            if bits == w.seen { continue; }
            let now = w.holds(bits);
            if now && (w.how == 0 || !w.was) && hit.is_none() { hit = Some((i, w.seen)); }
            w.seen = bits; w.was = now;
        }
        let (i, old) = hit?;
        let pc = self.cores[0].pc();
        self.pd_hit = Some((i, pc, old));
        self.drain_console();
        Some(Stop::Watch(0, 0, 0))
    }

    /// Gather the pcs the machine intercepts"""))
m = root / "esp-soc/src/machine.rs"
m.write_bytes(m.read_bytes() + b'''
/// PaperDash: a value being watched. how: 0 any change, 1 ==, 2 !=, 3 >, 4 <. kind: 0 unsigned, 1 signed, 2 float.
#[derive(Clone, Debug)]
pub struct PdValue { pub addr: u32, pub size: u32, pub how: u32, pub kind: u32, pub want: f64, pub seen: u32, pub was: bool }
impl PdValue {
    pub fn number(&self, bits: u32) -> f64 {
        match (self.kind, self.size) { (2, _) => f64::from(f32::from_bits(bits)), (1, 1) => f64::from(bits as u8 as i8), (1, 2) => f64::from(bits as u16 as i16), (1, _) => f64::from(bits as i32), _ => f64::from(bits) }
    }
    pub fn holds(&self, bits: u32) -> bool {
        let v = self.number(bits);
        match self.how { 0 => true, 1 => v == self.want, 2 => v != self.want, 3 => v > self.want, _ => v < self.want }
    }
}
''')
edit("esp-soc/src/soc.rs", ("    fn pd_progress(&mut self, _cycles: u64) {}\n", "    fn pd_progress(&mut self, _cycles: u64) {}\n    /// PaperDash: a byte of memory, without side effects; 0 outside it.\n    fn pd_read(&mut self, _addr: u32) -> u8 { 0 }\n"))
edit("esp-soc/src/lib.rs", ("pub use soc::{CoreState,", "pub use machine::PdValue;\npub use soc::{CoreState,"))
edit("esp32/src/soc.rs", ("    fn pd_progress(&mut self, cycles: u64) { self.pd.sub = cycles; }\n", "    fn pd_progress(&mut self, cycles: u64) { self.pd.sub = cycles; }\n    fn pd_read(&mut self, addr: u32) -> u8 { self.pd_byte(addr).unwrap_or(0) }\n"))
lib = root / "esp-periph/src/lib.rs"
lib.write_bytes(lib.read_bytes() + '''
static PD_NOW: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
/// PaperDash: the bus cycle device callbacks run at.
pub fn pd_now(cycle: u64) { PD_NOW.store(cycle, std::sync::atomic::Ordering::Relaxed); }
pub fn pd_cycle() -> u64 { PD_NOW.load(std::sync::atomic::Ordering::Relaxed) }
'''.encode())
# O acesso direto à memória, que o autor só liga fora do WebAssembly: sem ele, o tradutor deixa de fora quase todo bloco
for name in ("bus", "lib", "soc"):
    q = root / ("esp32/src/%s.rs" % name); t = q.read_text(encoding="utf-8")
    lines = [l for l in t.split("\n") if l.strip() != '#[cfg(not(target_arch = "wasm32"))]']
    q.write_bytes("\n".join(lines).encode("utf-8"))
# Traduzir um bloco custa perto de meio milissegundo: só vale para os que se repetem muito
edit("xtensa-lx7/src/jit/wasm.rs", ("const HOT: u32 = 32;", "const HOT: u32 = 1000;"))
edit("Cargo.toml", ('"esp32s31"]', '"esp32s31", "paperdash"]'))
p = root / "esp32/src/pd.rs"
p.write_bytes(p.read_bytes() + '''
impl SocBus {
    /// Whether the program can notice this pad change: its input buffer is on.
    pub fn pd_listens(&self, pin: usize) -> bool { pin < 40 && self.periph.gpio.input_enabled(pin) }
    /// (TX pads, RX pad or 255, baud)
    pub fn pd_uart(&self, port: usize) -> (u64, u8, u32) { let r = self.periph.uart_route(port); (r.tx_pins, r.rx_pin.unwrap_or(255), r.baud.unwrap_or(0)) }
    /// SDA pad | SCL pad << 8, 255 where there is none (gpio_sig_map.h: I2CEXT0 SCL 29 SDA 30, I2CEXT1 SCL 95 SDA 96)
    pub fn pd_i2c(&self, bus: usize) -> u32 { let (scl, sda) = [(29, 30), (95, 96)][bus]; let at = |s| self.periph.gpio.input_pin(s).unwrap_or(255) as u32; at(sda) | at(scl) << 8 }
    pub fn pd_idle(&self) -> u32 { u32::from(self.periph.untimed_activity()) | u32::from(self.periph.rtc.0.ram.read(0x8c) >> 31) << 1 | u32::from(self.periph.wifi.clock_enabled) << 2 | self.periph.cycles_until_timer().min(0xff_ffff) << 8 }
    /// A register as a read would give it, for registers whose read changes nothing. The host keeps the list.
    pub fn pd_reg(&mut self, a: u32) -> u32 {
        let (events, dirty) = (self.periph.misc.log_all, self.irq_dirty);
        self.periph.misc.log_all = false;
        let v = self.periph_read(a, 4);
        self.periph.misc.log_all = events; self.irq_dirty = dirty;
        v
    }
    pub fn pd_deep_sleep(&self) -> bool { self.deep_sleep }
    /// Memory only: a register read could change the device.
    pub fn pd_byte(&mut self, a: u32) -> Option<u8> { if Self::is_periph(a) { return None; } self.memory(a).and_then(|(b, o, _)| b.get(o).copied()) }
    /// Internal RAM only.
    pub fn pd_put(&mut self, a: u32, value: u8) -> bool {
        if Self::is_periph(a) || !(0x3ffa_e000..0x400c_2000).contains(&a) { return false; }
        xtensa_lx7::Bus::write8(self, a, value).is_ok()
    }
}
'''.encode())

# ---------------------------------------------------------------- ESP32-S3
(root / "esp32s3/src/pd.rs").write_bytes('''//! PaperDash, ESP32-S3: a log of what the outside world can see, with the bus cycle of each change. The same events as the classic
//! chip's log (esp32/src/pd.rs), plus RGB: the S3 boards carry a WS2812.
use crate::bus::SocBus;
use esp_soc::pins::ChipPins;

pub const PIN: f64 = 1.0;   // a = pin, b = 0 low, 1 high, 2 floating, 3 pull-up, 4 pull-down
pub const PWM: f64 = 2.0;   // a = pin, b = duty 0..=65535, then a second record (PWM_HZ) with the frequency
pub const PWM_HZ: f64 = 3.0;
pub const UART: f64 = 5.0;  // a = port * 256 + byte, b = baud
pub const SPI: f64 = 6.0;   // a = host * 2^20 + length, b = offset in `bytes`
pub const RGB: f64 = 7.0;   // a = pin, b = 0xRRGGBB of the first LED of the strip
const PINS: usize = 49;
/// SPI2 and SPI3 outputs, soc/gpio_sig_map.h: FSPICS0..5 110..115, SPI3_CS0, CS1, CS2 71, 72, 127.
const CS: [u32; 9] = [110, 111, 112, 113, 114, 115, 71, 72, 127];
const TX: [u32; 3] = [12, 15, 18];
/// I2C is open drain: the host draws its lines. I2CEXT0 SCL 89 SDA 90, I2CEXT1 SCL 91 SDA 92.
const I2C: std::ops::RangeInclusive<u32> = 89..=92;

pub struct PdLog {
    pub on: bool,
    pub ev: Vec<[f64; 4]>,
    pub bytes: Vec<u8>,
    pins: [u8; PINS],
    pwm: [Option<(u64, u32)>; PINS],
    pub spi: [Option<SpiWait>; 2],
    /// Chip selects the SPI controllers hold low now.
    cs: u64,
    /// Pads (bit n = GPIO n) whose changes go to `hook` at once; it returns the inputs that answer them.
    pub watch: u64,
    pub hook: Option<fn(pin: u8, state: u8, cycle: u64) -> &'static [(u8, u8)]>,
    pub spi_in: [Vec<u8>; 2],
    pub wired: u64,
    pub flash_gen: u32,
    pub sub: u64,
    pub stop: Option<esp_soc::StopRequest>,
}
pub struct SpiWait { pub due: u64, pub expect: usize, pub transfer: esp_periph::gpspi::GpSpiTransfer, pub cs: u64 }
impl Default for PdLog {
    fn default() -> Self { Self { on: false, ev: Vec::new(), bytes: Vec::new(), pins: [2; PINS], pwm: [None; PINS], spi: [None, None], cs: 0, watch: 0, hook: None, spi_in: [Vec::new(), Vec::new()], wired: 0, flash_gen: 0, sub: 0, stop: None } }
}

impl SocBus {
    pub(crate) fn pd_time(&self) -> u64 { self.cycles + self.pd.sub }
    /// After a register write in one of the pages that can move a pad.
    #[inline]
    pub(crate) fn pd_written(&mut self, a: u32, moved: u64) {
        if !self.pd.on { return; }
        let off = a & 0xfff;
        match a >> 12 {
            0x60004 => {
                let mut left = moved;
                while left != 0 { self.pd_pin(left.trailing_zeros() as usize); left &= left - 1; }
                if (0x554..=0x614).contains(&off) { let pin = (off as usize - 0x554) / 4; self.pd_pin(pin); self.pd_pwm(pin); }
                else if (0x74..=0x134).contains(&off) { self.pd_pin((off as usize - 0x74) / 4); }
                if (0x20..=0x34).contains(&off) { self.pd_pwms(); }
            }
            0x60009 if (4..4 + 4 * PINS as u32).contains(&off) => { let pin = (off as usize - 4) / 4; self.pd_pin(pin); self.pd_pwm(pin); }
            0x60019 | 0x6001e | 0x6002c => self.pd_pwms(),
            0x600c0 => self.pd_scan(),
            0x60008 => if self.periph.rtc.pd_asked.is_some() { if let Some(stop) = &self.pd.stop { stop.request(); } },
            _ => {}
        }
    }
    /// What the chip does to a pad: Some(level) when it drives it.
    fn pd_driven(&self, pin: usize) -> Option<bool> {
        let gpio = &self.periph.gpio;
        let bit = 1u64 << pin;
        let selected = self.pd.cs & bit != 0;
        let function = self.periph.io_mux.read(4 + 4 * pin as u32) >> 12 & 7;
        if function != 1 {
            // IO MUX outputs that rest at a level (soc/esp32s3 io_mux_reg.h): U0TXD on 43, U1TXD on 17 (function 2), FSPI on
            // 10 CS0, 11 D, 12 CLK (function 4) and 34 CS0, 35 D, 36 CLK (function 2)
            return match (function, pin) { (0, 43) | (2, 17) => Some(true), (4, 10) | (2, 34) => Some(!selected), (4, 11 | 12) | (2, 35 | 36) => Some(false), _ => None };
        }
        let cfg = gpio.func_out_sel[pin];
        let signal = cfg & 0x1ff;
        let enabled = gpio.enable & bit != 0;
        let (mut level, mut oe) = match signal {
            256 => (gpio.out & bit != 0, enabled),
            s if I2C.contains(&s) => return None,
            s => (TX.contains(&s) || CS.contains(&s) && !selected, cfg & (1 << 10) == 0 || enabled),
        };
        level ^= cfg & (1 << 9) != 0;
        oe ^= cfg & (1 << 11) != 0;
        // PAD_DRIVER: an open-drain pad lets go instead of driving high
        (oe && !(level && gpio.pin[pin] & (1 << 2) != 0)).then_some(level)
    }
    fn pd_pin(&mut self, pin: usize) {
        if pin >= PINS || !ChipPins::S3.routes(&self.periph.gpio, &self.periph.io_mux).valid_pin(pin) { return; }
        let pad = self.periph.io_mux.read(4 + 4 * pin as u32);
        let state = match self.pd_driven(pin) { Some(level) => level as u8, None if pad & (1 << 8) != 0 => 3, None if pad & (1 << 7) != 0 => 4, None => 2 };
        if self.pd.pins[pin] == state { return; }
        self.pd.pins[pin] = state;
        let now = self.pd_time();
        self.pd.ev.push([now as f64, PIN, pin as f64, state as f64]);
        if let (true, Some(hook)) = (self.pd.watch & (1 << pin) != 0, self.pd.hook) {
            for &(pin, level) in hook(pin as u8, state, now) {
                if level > 1 { esp_soc::SocBus::gpio_release_input(self, pin); } else { esp_soc::SocBus::gpio_set_input(self, pin, level == 1); }
            }
        }
    }
    fn pd_pwm(&mut self, pin: usize) {
        if pin >= PINS { return; }
        let pwm = if self.periph.gpio.func_out_sel[pin] & 0x1ff == 256 { None } else { esp_soc::SocBus::pwm_output(self, pin as u8).map(|(hz, duty)| (hz.to_bits(), duty)) };
        if pwm == self.pd.pwm[pin] { return; }
        self.pd.pwm[pin] = pwm;
        let now = self.pd_time() as f64;
        let (hz, duty) = pwm.map_or((0.0, 0), |(hz, duty)| (f64::from_bits(hz), duty));
        self.pd.ev.push([now, PWM, pin as f64, duty as f64]);
        self.pd.ev.push([now, PWM_HZ, pin as f64, hz]);
    }
    fn pd_pwms(&mut self) { for pin in 0..PINS { self.pd_pwm(pin); } }
    pub fn pd_scan(&mut self) { for pin in 0..PINS { self.pd_pin(pin); self.pd_pwm(pin); } }

    /// Device time moved.
    pub(crate) fn pd_ticked(&mut self) {
        if !self.pd.on { return; }
        if self.periph.ledc.pd_take_changed() { self.pd_pwms(); }
        if self.pd.spi.iter().any(|w| w.is_some()) { self.pd_spi_done(); }
    }
    /// Cycles until something here is due: the end of an SPI transfer, or a PWM width that waits for the next period.
    pub(crate) fn pd_deadline(&self) -> Option<u64> {
        if !self.pd.on { return None; }
        let spi = self.pd.spi.iter().flatten().map(|w| w.due.saturating_sub(self.cycles).max(1)).min();
        let pwm = self.periph.ledc.pd_until_change().map(|apb| (apb * 3).saturating_sub(u64::from(self.pd_pending())).max(1));
        spi.into_iter().chain(pwm).min()
    }
    pub(crate) fn pd_uart_tx(&mut self, port: usize, byte: u8) {
        if !self.pd.on { return; }
        let baud = self.periph.uart_route(port).baud.unwrap_or(0);
        self.pd.ev.push([self.pd_time() as f64, UART, (port * 256 + byte as usize) as f64, baud as f64]);
    }
    /// WS2812 bits come green, red, blue, high bit first.
    pub(crate) fn pd_rmt(&mut self, pin: u8, bits: &[bool]) {
        if !self.pd.on || bits.len() < 24 { return; }
        let v = bits[..24].iter().fold(0u32, |v, &b| v << 1 | u32::from(b));
        let rgb = (v >> 8 & 0xff) << 16 | (v >> 16) << 8 | v & 0xff;
        self.pd.ev.push([self.pd_time() as f64, RGB, pin as f64, rgb as f64]);
    }

    /// A transaction starts: it takes its time on the wire. True when it was taken.
    pub(crate) fn pd_spi_start(&mut self, host: u8, transfer: esp_periph::gpspi::GpSpiTransfer) -> Option<esp_periph::gpspi::GpSpiTransfer> {
        if !self.pd.on { return Some(transfer); }
        let index = host as usize - 2;
        let pins = if host == 2 { self.periph.spi2_pins() } else { self.periph.spi3_pins() };
        let (clocks, hz, mode) = self.periph.gpspi(host).pd_timing(&transfer);
        // Pads the controller itself selects: a GPIO the program lowered is already in the log
        let gpio = &self.periph.gpio;
        let cs = (0..PINS).filter(|&p| pins.cs & (1 << p) != 0 && !(self.periph.io_mux.read(4 + 4 * p as u32) >> 12 & 7 == 1 && gpio.func_out_sel[p] & 0x1ff == 256)).fold(0u64, |m, p| m | 1 << p);
        self.pd_select(cs, true);
        let at = self.pd.bytes.len();
        // sclk and mosi pin masks, clock in Hz, mode bits, the MISO pad, how much it reads, then the data
        for v in [pins.sclk, pins.mosi] { self.pd.bytes.extend_from_slice(&v.to_le_bytes()); }
        self.pd.bytes.extend_from_slice(&hz.to_le_bytes());
        self.pd.bytes.push(mode);
        self.pd.bytes.push(pins.miso.unwrap_or(255));
        self.pd.bytes.extend_from_slice(&(transfer.rx_len as u32).to_le_bytes());
        self.pd.bytes.extend_from_slice(&transfer.tx);
        let expect = if pins.miso.is_some_and(|p| self.pd.wired & (1 << p) != 0) { transfer.rx_len } else { 0 };
        self.pd.spi_in[index].clear();
        if let Some(stop) = &self.pd.stop { stop.request(); } // the host reads MISO as the bits go
        self.pd.ev.push([self.pd_time() as f64, SPI, (host as usize * (1 << 20) + self.pd.bytes.len() - at) as f64, at as f64]);
        self.periph.gpspi_mut(host).pd_busy = true;
        let due = self.pd_time() + (clocks * crate::periph::CPU_HZ).div_ceil(u64::from(hz.max(1))).max(1);
        self.pd.spi[index] = Some(SpiWait { due, expect, transfer, cs });
        None
    }
    fn pd_select(&mut self, pads: u64, on: bool) {
        if on { self.pd.cs |= pads; } else { self.pd.cs &= !pads; }
        let mut left = pads;
        while left != 0 { self.pd_pin(left.trailing_zeros() as usize); left &= left - 1; }
    }
    fn pd_spi_done(&mut self) {
        for index in 0..2 {
            if !self.pd.spi[index].as_ref().is_some_and(|w| w.due <= self.cycles && self.pd.spi_in[index].len() >= w.expect) { continue; }
            let w = self.pd.spi[index].take().unwrap();
            let host = index as u8 + 2;
            let mut rx = std::mem::take(&mut self.pd.spi_in[index]);
            rx.resize(w.transfer.rx_len, 0xff);
            let keep = self.periph.gpspi(host).regs.read(0x20) & (1 << 30) != 0; // SPI_MISC.CS_KEEP_ACTIVE
            self.periph.gpspi_mut(host).pd_busy = false;
            self.gpspi_finish(host, w.transfer, &rx);
            if !keep { self.pd_select(w.cs, false); }
            self.irq_dirty = true;
        }
    }

    /* what the host asks */
    pub fn pd_ready(&mut self, stop: esp_soc::StopRequest) { self.pd.stop = Some(stop); }
    pub fn pd_adc_gate(&mut self, pads: u64) { self.periph.rtc.pd_gate = pads; }
    pub fn pd_asked(&self) -> Option<u8> { self.periph.rtc.pd_asked.map(|(_, pin)| pin) }
    pub fn pd_answer(&mut self, volts: f32) -> u32 { self.periph.rtc.pd_answer(volts) }
    /// Whether the program can notice this pad change: its input buffer is on.
    pub fn pd_listens(&self, pin: usize) -> bool { pin < PINS && self.periph.io_mux.read(4 + 4 * pin as u32) & (1 << 9) != 0 }
    /// (TX pads, RX pad or 255, baud)
    pub fn pd_uart(&self, port: usize) -> (u64, u8, u32) { let r = self.periph.uart_route(port); (r.tx_pins, r.rx_pin.unwrap_or(255), r.baud.unwrap_or(0)) }
    /// SDA pad | SCL pad << 8, 255 where there is none
    pub fn pd_i2c(&self, bus: usize) -> u32 { let routes = ChipPins::S3.routes(&self.periph.gpio, &self.periph.io_mux); let at = |s| routes.input_pin(s).unwrap_or(255) as u32; at(90 + 2 * bus) | at(89 + 2 * bus) << 8 }
    pub fn pd_idle(&self) -> u32 { 0 }
    /// A register as a read would give it, for registers whose read changes nothing. The host keeps the list.
    pub fn pd_reg(&mut self, a: u32) -> u32 {
        if !Self::is_periph(a) { return 0; }
        let events = std::mem::replace(&mut self.periph.misc.log_all, false);
        let v = self.periph.read32(a);
        self.periph.misc.log_all = events;
        v
    }
    pub fn pd_deep_sleep(&self) -> bool { self.periph.rtc.deep_sleep }
    /// Memory only: a register read could change the device.
    pub fn pd_byte(&mut self, a: u32) -> Option<u8> { if Self::is_periph(a) { return None; } let fault = self.last_fault; let v = xtensa_lx7::Bus::read8_unpriced(self, a).ok(); self.last_fault = fault; v }
    /// Internal RAM only.
    pub fn pd_put(&mut self, a: u32, value: u8) -> bool { (crate::bus::DRAM_LOW..crate::bus::DRAM_HIGH).contains(&a) && xtensa_lx7::Bus::write8(self, a, value).is_ok() }
    pub fn pd_touch(&mut self, pin: u8, on: bool) { self.periph.rtc.pd_touch(pin, on); }
}
'''.encode("utf-8"))
edit("esp32s3/src/lib.rs", ("pub mod bus;\n", "pub mod bus;\npub mod pd;\n"))
edit("esp32s3/src/bus.rs",
  ("    pub(crate) usb_host: bool,\n}", "    pub(crate) usb_host: bool,\n    pub pd: crate::pd::PdLog,\n}"),
  ("approximate_cache_yield_miss: false, usb_host: false,", "approximate_cache_yield_miss: false, usb_host: false, pd: Default::default(),"),
  ("    fn is_periph(addr: u32) -> bool {", "    pub(crate) fn is_periph(addr: u32) -> bool {"),
  ("        if len == 0 { return; }\n        let vbase = self.ver_base[src as usize];", "        if len == 0 { return; }\n        if src == SRC_FLASH { self.pd.flash_gen = self.pd.flash_gen.wrapping_add(1); }\n        let vbase = self.ver_base[src as usize];"),
  ("            if self.uart_pins { self.board.uart_tx(self.cycles, self.periph.uart_route(port), v as u8); }\n        }\n", "            if self.uart_pins { self.board.uart_tx(self.cycles, self.periph.uart_route(port), v as u8); }\n            self.pd_uart_tx(port, v as u8);\n        }\n        self.pd_written(a, (old_gpio_out ^ self.periph.gpio.out) | (old_gpio_enable ^ self.periph.gpio.enable));\n"),
  ("    fn tick_impl(&mut self, cycles: u32) -> u32 {\n", "    pub(crate) fn pd_pending(&self) -> u32 { self.tick_pending }\n    fn tick_impl(&mut self, cycles: u32) -> u32 {\n        if self.pd.on { esp_periph::pd_now(self.cycles); }\n"),
  ("        self.irq_dirty |= self.periph.tick(cycles as u64);\n", "        self.irq_dirty |= self.periph.tick(cycles as u64);\n        self.pd_ticked();\n"),
  ("        if let Some(deadline) = self.board.next_deadline() {\n", "        if let Some(due) = self.pd_deadline() { budget = budget.min((u64::from(self.tick_pending) + due).clamp(1, u64::from(cap)) as u32); }\n        if let Some(deadline) = self.board.next_deadline() {\n"),
  ("{ self.board.rmt_frame(pin, &bits); }", "{ self.board.rmt_frame(pin, &bits); pads.push(pin); }\n            for pin in pads { self.pd_rmt(pin, &bits); }"),
  ("        for (ch, bits) in std::mem::take(&mut self.periph.rmt.done) {\n", "        for (ch, bits) in std::mem::take(&mut self.periph.rmt.done) {\n            let mut pads = Vec::new();\n"))
edit("esp32s3/src/bus/dma.rs",
  ("        let pins = if host == 2 { self.spi2_pins.take() } else { self.spi3_pins.take() };\n", "        let Some(transfer) = self.pd_spi_start(host, transfer) else { return };\n        let pins = if host == 2 { self.spi2_pins.take() } else { self.spi3_pins.take() };\n"),
  ("        self.periph.gpspi_mut(host).finish_transfer(transfer, &rx);\n", "        self.gpspi_finish(host, transfer, &rx);\n    }\n    pub(crate) fn gpspi_finish(&mut self, host: u8, transfer: esp_periph::gpspi::GpSpiTransfer, rx: &[u8]) {\n        self.periph.gpspi_mut(host).finish_transfer(transfer, rx);\n"))
edit("esp-periph/src/gpspi.rs",
  ("                   pub int_raw_writable: bool }", "                   pub int_raw_writable: bool,\n                   /// PaperDash: the transfer is on the wire.\n                   pub pd_busy: bool }"),
  ("dma_rx_divert: false, int_raw_writable: false", "dma_rx_divert: false, pd_busy: false, int_raw_writable: false"),
  ("                | if self.pending.is_some() { 1 << 24 }", "                | if self.pending.is_some() || self.pd_busy { 1 << 24 }"),
  ("    pub fn has_pending_transfer(&self)", '''    /// PaperDash: (clock periods, SCLK in Hz, bit 0 CPHA, bit 1 CPOL, bit 2 LSB first, bit 3 full duplex). SPI_CLOCK 0x0c; SPI_USER 0x10:
    /// DOUTDIN bit 0, CK_OUT_EDGE bit 9; SPI_MISC 0x20: CK_IDLE_EDGE bit 29; SPI_CTRL 0x08: WR_BIT_ORDER bits 26:25
    /// (IDF esp32s3/register/soc/spi_reg.h). The source is the 80 MHz one, as in `wire_source_cycles`.
    pub fn pd_timing(&self, t: &GpSpiTransfer) -> (u64, u32, u8) {
        let c = self.regs.read(0x0c);
        let hz = if c & (1 << 31) != 0 { 80_000_000 } else { 80_000_000 / (((c >> 18) & 15) + 1) / (((c >> 12) & 63) + 1) };
        let user = self.regs.read(0x10);
        let cpol = self.regs.read(0x20) >> 29 & 1;
        let cpha = (user >> 9 & 1) ^ cpol;
        let (tx, rx) = (t.tx.len() as u64, t.rx_len as u64);
        let lsb = u32::from(self.regs.read(0x08) >> 25 & 3 != 0);
        (8 * if user & 1 != 0 { tx.max(rx) } else { tx + rx }, hz, (cpha | cpol << 1 | lsb << 2 | (user & 1) << 3) as u8)
    }

    pub fn has_pending_transfer(&self)'''))
edit("esp-periph/src/ledc.rs",
  ("    layout: LedcLayout,\n    regs: RegRam,\n    duty: [u32; 8],\n", "    layout: LedcLayout,\n    regs: RegRam,\n    pd_changed: bool,\n    duty: [u32; 8],\n"),
  ("impl Ledc {\n    pub fn new(layout", '''impl Ledc {
    /// PaperDash: whether a channel took a new width since the last call.
    pub fn pd_take_changed(&mut self) -> bool { std::mem::take(&mut self.pd_changed) }
    /// PaperDash: APB ticks until a width that waits for the end of the period, or a fade, moves.
    pub fn pd_until_change(&self) -> Option<u64> {
        if self.fading == 0 && !self.pending.contains(&true) { return None; }
        let hz = self.source_hz();
        if hz == 0 { return None; }
        (0..4).filter(|&n| (0..self.channels()).any(|ch| (self.pending[ch] || self.fading & (1 << ch) != 0) && self.regs.read(ch as u32 * 0x14) & 3 == n as u32))
            .filter_map(|n| { let (period, div) = self.timer(n)?; Some((self.tick_unit * div * period).saturating_sub(self.phase[n]).max(1).div_ceil(hz)) }).min()
    }
    pub fn new(layout'''),
  ("        self.raw |= 1 << n;\n        for ch in 0..self.channels() {\n", "        self.raw |= 1 << n;\n        self.pd_changed |= self.fading != 0 || self.pending.contains(&true);\n        for ch in 0..self.channels() {\n"),
  ("            fade: [Fade::default(); 8], fading: 0,", "            pd_changed: false, fade: [Fade::default(); 8], fading: 0,"))
edit("esp-periph/src/rtc_cntl.rs",
  ("                     pub deep_sleep: bool }", "                     pub deep_sleep: bool,\n                     /// PaperDash: pads whose conversion waits for the host's voltage (`pd_answer`), and the one waiting.\n                     pub pd_gate: u64, pub pd_asked: Option<(u32, u8)> }"),
  ("deep_sleep_regs: None, deep_sleep: false };", "deep_sleep_regs: None, deep_sleep: false, pd_gate: 0, pd_asked: None };"),
  ("    fn sens_meas(&mut self, off: u32, v: u32) {\n        let prev = self.ram.read(off);\n", '''    fn sens_meas(&mut self, off: u32, v: u32) {
        let prev = self.ram.read(off);
        if self.pd_gate != 0 && v & !prev & (1 << 17) != 0 && (v >> 19) & 0xfff != 0 {
            let pin = ((v >> 19) & 0xfff).trailing_zeros() + if off == 0x830 { 11 } else { 1 };
            if self.pd_gate & (1 << pin) != 0 { self.pd_asked = Some((off, pin as u8)); self.ram.write(off, v & !0x1_ffff); return; } // DONE stays low
        }
'''),
  ("impl Default for RtcCntl {", '''impl RtcCntl {
    /// PaperDash: ends the waiting conversion with this voltage on the pad.
    pub fn pd_answer(&mut self, volts: f32) -> u32 {
        let Some((off, pin)) = self.pd_asked.take() else { return 0 };
        self.analog.set(pin, crate::AnalogSource::Const(volts));
        let gate = std::mem::take(&mut self.pd_gate);
        let v = self.ram.read(off);
        self.ram.write(off, v & !(1 << 17));
        self.sens_meas(off, v | 1 << 17);
        self.pd_gate = gate;
        self.ram.read(off) & 0xffff
    }
}

/// PaperDash: the S3's touch sensor (version 2). Registers in rtc_cntl_reg.h: INT_ENA 0x40, RAW 0x44, ST 0x48, CLR 0x4c, ENA_W1TS 0x138,
/// ENA_W1TC 0x13c with TOUCH_SCAN_DONE bit 4, DONE 6, ACTIVE 7, INACTIVE 8; TOUCH_CTRL1 0x108 SLEEP_CYCLES 15:0; TOUCH_CTRL2 0x10c
/// START_FORCE 16, START_EN 15, SLP_TIMER_EN 13; TOUCH_SCAN_CTRL 0x110 SCAN_PAD_MAP 24:10. In sens_reg.h (+0x800): TOUCH_CONF 0x5c
/// DATA_SEL 17:16 (2: benchmark), OUTEN 14:0; TOUCH_THRESn 0x60 + 4n; TOUCH_CHN_ST 0x9c MEAS_DONE 31, PAD_ACTIVE 14:0; STATUS0 0xa0
/// SCAN_CURR 25:22; STATUSn 0xa0 + 4n. Channel n is GPIO n. The counts are typical ones: a finger raises them, the opposite of the ESP32.
const TOUCH_FREE: u32 = 30_000;
const TOUCH_FINGER: u32 = 90_000;
const TOUCH_TICKS: u64 = 12; // RTC slow ticks (about 80 us) of one channel
#[derive(Default)]
pub struct PdTouch { finger: u16, data: [u32; 15], active: u16, current: u32, left: Option<u64>, done: bool }
impl RtcCntl {
    pub fn pd_touch(&mut self, pin: u8, on: bool) { if (1..15).contains(&pin) { if on { self.touch.finger |= 1 << pin; } else { self.touch.finger &= !(1 << pin); } } }
    fn touch_map(&self) -> u32 { (self.ram.read(0x110) >> 10) & self.ram.read(0x85c) & 0x7ffe }
    fn touch_raise(&mut self, bits: u32) { self.ram.write(0x44, self.ram.read(0x44) | bits); }
    fn touch_measure(&mut self, channel: u32) {
        let finger = self.touch.finger & (1 << channel) != 0;
        self.touch.data[channel as usize] = if finger { TOUCH_FINGER } else { TOUCH_FREE };
        self.touch.current = channel;
        let pressed = self.touch.data[channel as usize] - TOUCH_FREE > self.ram.read(0x860 + 4 * channel) & 0x3f_ffff;
        if pressed != (self.touch.active & (1 << channel) != 0) {
            self.touch.active ^= 1 << channel;
            self.touch_raise(if pressed { 1 << 7 } else { 1 << 8 });
        }
    }
    fn touch_read(&self, off: u32) -> u32 {
        match off {
            0x48 => self.ram.read(0x44) & self.ram.read(0x40),
            0x89c => u32::from(self.touch.done) << 31 | u32::from(self.touch.active),
            0x8a0 => self.touch.current << 22,
            _ => { let v = self.touch.data[((off - 0x8a0) / 4) as usize]; if (self.ram.read(0x85c) >> 16) & 3 == 2 && v != 0 { TOUCH_FREE } else { v } }
        }
    }
    fn touch_write(&mut self, off: u32, v: u32) {
        let old = self.ram.read(off);
        match off {
            0x4c => self.ram.write(0x44, self.ram.read(0x44) & !v),
            0x138 => self.ram.write(0x40, self.ram.read(0x40) | v),
            0x13c => self.ram.write(0x40, self.ram.read(0x40) & !v),
            _ => { // TOUCH_CTRL2
                self.ram.write(off, v);
                if v & (1 << 29) != 0 { self.touch = PdTouch { finger: self.touch.finger, ..Default::default() }; }
                let (timer, start) = (v & (1 << 13) != 0 && v & (1 << 16) == 0, v & !old & (1 << 15) != 0 && v & (1 << 16) != 0);
                if start || timer && self.touch.left.is_none() { self.touch.left = Some(TOUCH_TICKS); self.touch.done = false; }
                else if !timer && old & (1 << 13) != 0 { self.touch.left = None; }
            }
        }
    }
    fn touch_tick(&mut self, ticks: u64) {
        let Some(left) = self.touch.left else { return };
        if left > ticks { self.touch.left = Some(left - ticks); return; }
        let map = self.touch_map();
        let timer = self.ram.read(0x10c) & (1 << 13) != 0 && self.ram.read(0x10c) & (1 << 16) == 0;
        self.touch.left = None;
        if map != 0 {
            let above = map & !((2 << self.touch.current) - 1);
            let mut next = if above != 0 { above } else { map };
            loop { // the timer measures them all, one start measures the next one
                let channel = next.trailing_zeros();
                next &= next - 1;
                self.touch_measure(channel);
                self.touch_raise(1 << 6);
                if map >> channel == 1 { self.touch_raise(1 << 4); }
                if !timer || next == 0 { break; }
            }
        }
        self.touch.done = true;
        if timer { self.touch.left = Some(u64::from(self.ram.read(0x108) & 0xffff).max(TOUCH_TICKS) + TOUCH_TICKS * u64::from(map.count_ones())); }
    }
}

impl Default for RtcCntl {'''),
  ("                     pub pd_gate: u64,", "                     pub touch: PdTouch, pub pd_gate: u64,"),
  ("deep_sleep: false, pd_gate: 0,", "deep_sleep: false, touch: PdTouch::default(), pd_gate: 0,"),
  ("            0x1fc => 0x2007270,\n", "            0x48 | 0x89c | 0x8a0..=0x8d8 if self.sens_adc => self.touch_read(off),\n            0x1fc => 0x2007270,\n"),
  ("            0x80c | 0x830 if self.sens_adc => self.sens_meas(off, v),\n", "            0x80c | 0x830 if self.sens_adc => self.sens_meas(off, v),\n            0x4c | 0x138 | 0x13c | 0x10c if self.sens_adc => self.touch_write(off, v),\n"),
  ("    fn clock(&self) -> Option<ClockDomain> { Some(ClockDomain::RtcSlow) }\n    fn tick(&mut self, ticks: u64) { self.slow_ticks += ticks;", "    fn clock(&self) -> Option<ClockDomain> { Some(ClockDomain::RtcSlow) }\n    fn irq_sources(&self) -> u64 { u64::from(self.sens_adc && self.ram.read(0x44) & self.ram.read(0x40) & 0x1d0 != 0) }\n    fn tick(&mut self, ticks: u64) { self.touch_tick(ticks); self.slow_ticks += ticks;"))
edit("esp32s3/src/periph.rs",
  ("    0x08 \"RTC\" (rtc) => [];\n    0x07", "    0x08 \"RTC\" (rtc) => [SRC_RTC_CORE];\n    0x07"),
  ("pub const SRC_LEDC: usize = 35;\n", "pub const SRC_LEDC: usize = 35;\n/// PaperDash: ETS_RTC_CORE_INTR_SOURCE, here only for the touch sensor\npub const SRC_RTC_CORE: usize = 39;\n"))
edit("esp32s3/src/soc.rs",
  ("    fn new_core(i: usize) -> Cpu {", '''    // ets_delay_us in the mask ROM: `do t = ccount - a9; while (t < a2)`, the loop at 0x40041a76
    const SPIN_PC: u32 = 0x4004_1a76;
    fn spin(core: &mut Cpu, budget: u32) -> u32 {
        let left = core.get_ar(2).saturating_sub(core.ccount.wrapping_sub(core.get_ar(9)));
        if left <= 32 || core.waiting || core.check_interrupts_pending() != 0 { return 0; }
        let n = budget.min(left - 32);
        xtensa_lx7::Core::idle_advance(core, n);
        n
    }
    fn new_core(i: usize) -> Cpu {'''),
  ("    fn board(&mut self) -> &mut dyn BoardModel {", "    fn pd_progress(&mut self, cycles: u64) { self.pd.sub = cycles; }\n    fn pd_read(&mut self, addr: u32) -> u8 { self.pd_byte(addr).unwrap_or(0) }\n    fn board(&mut self) -> &mut dyn BoardModel {"),
  ("        p.rtc.analog = old.rtc.analog;\n", "        p.rtc.analog = old.rtc.analog;\n        p.rtc.pd_gate = old.rtc.pd_gate;\n        self.pd.spi = [None, None];\n"),
  ("        self.attach_board_devices();\n        self.refresh_tick_budget();\n        self.irq_dirty = true;\n        for area", "        self.attach_board_devices();\n        self.pd_scan();\n        self.refresh_tick_budget();\n        self.irq_dirty = true;\n        for area"))
# O clássico responde às mesmas perguntas
p = root / "esp32/src/pd.rs"
p.write_bytes(p.read_bytes() + '''
impl SocBus {
    pub fn pd_ready(&mut self, stop: esp_soc::StopRequest) { self.periph.adc.stop = Some(stop); for i2c in &mut self.periph.i2c { i2c.timed = true; } }
    pub fn pd_adc_gate(&mut self, pads: u64) { self.periph.adc.gate = pads; }
    pub fn pd_asked(&self) -> Option<u8> { self.periph.adc.asked.map(|(_, pin)| pin) }
    pub fn pd_answer(&mut self, volts: f32) -> u32 { self.periph.adc.answer(volts) }
    pub fn pd_touch(&mut self, pin: u8, on: bool) { esp_soc::SocBus::set_touch_input(self, pin, on); }
}
'''.encode())
print("remendo aplicado")
