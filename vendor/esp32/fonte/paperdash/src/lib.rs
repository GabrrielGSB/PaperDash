//! The ESP32 with its pins open: what `js/modulos/spice/esp32/esp32-core.js` calls. One chip per WebAssembly
//! instance, so the calls take no handle. The state lives in this module's memory: the host saves and restores it
//! by copying that memory. One build per chip: the classic ESP32, or the ESP32-S3 with the feature `s3`.
use esp_soc::{BoardModel, Machine, SocBus, Stop};
use std::ptr::addr_of_mut;

#[cfg(not(feature = "s3"))]
use esp32::{Esp32 as Chip, Machine as ChipMachine};
#[cfg(feature = "s3")]
use esp32s3::{Machine as ChipMachine, S3 as Chip};
#[cfg(not(feature = "s3"))]
fn machine(mac: [u8; 6], flash: usize) -> ChipMachine { esp32::machine(mac, flash) }
/// No PSRAM: the modules of the DevKitC-1 come with and without it, and a program that asks for it is told there is none.
#[cfg(feature = "s3")]
fn machine(mac: [u8; 6], flash: usize) -> ChipMachine { ChipMachine::new(mac, esp32s3::bus::SocBus::new(flash, 0, mac)) }

#[link(wasm_import_module = "env")]
extern "C" {
    fn host_log(ptr: *const u8, len: usize);
    /// what: 0 start a write, 1 start a read, 2 write `value`, 3 read, 4 stop. Returns the ACK (0/1) or the byte.
    fn host_i2c(bus: u32, what: u32, value: u32, cycle: f64) -> u32;
    /// A watched pad changed. The host leaves the inputs that answer it at `pd_inbox_ptr`, as (pin, level) byte pairs, and
    /// returns how many.
    fn host_pin(pin: u32, state: u32, cycle: f64) -> u32;
}
fn log(s: &str) { unsafe { host_log(s.as_ptr(), s.len()) } }

/// Every address of a bus: the host says who answers.
struct Bus(u8);
impl Bus { fn call(&self, what: u32, value: u32) -> u32 { unsafe { host_i2c(u32::from(self.0), what, value, esp_periph::pd_cycle() as f64) } } }
impl esp_periph::i2c::I2cDevice for Bus {
    fn start_address(&mut self, _configured: u8, address: u8, read: bool) -> bool { self.call(u32::from(read), u32::from(address)) != 0 }
    fn write(&mut self, b: u8) -> bool { self.call(2, u32::from(b)) != 0 }
    fn read(&mut self) -> u8 { self.call(3, 0) as u8 }
    fn stop(&mut self) { self.call(4, 0); }
}
struct Board;
static mut UART_RX: Vec<esp_soc::uart::UartInput> = Vec::new();
impl BoardModel for Board {
    fn name(&self) -> &'static str { "paperdash" }
    fn uses_uart_pins(&self) -> bool { true }
    fn i2c_devices(&mut self) -> Vec<(u8, u8, Box<dyn esp_periph::i2c::I2cDevice>)> { vec![(0, 0, Box::new(Bus(0))), (1, 0, Box::new(Bus(1)))] }
    fn uart_rx(&mut self, _cycle: u64) -> Vec<esp_soc::uart::UartInput> { unsafe { std::mem::take(&mut *addr_of_mut!(UART_RX)) } }
}

static mut INBOX: [(u8, u8); 64] = [(0, 0); 64];
fn pin_hook(pin: u8, state: u8, cycle: u64) -> &'static [(u8, u8)] {
    let n = unsafe { host_pin(u32::from(pin), u32::from(state), cycle as f64) } as usize;
    unsafe { &(&*addr_of_mut!(INBOX))[..n.min(64)] }
}
#[no_mangle] pub extern "C" fn pd_inbox_ptr() -> *const (u8, u8) { addr_of_mut!(INBOX) as *const _ }
#[no_mangle] pub extern "C" fn pd_watch(low: u32, high: u32) { m().bus.pd.watch = u64::from(low) | u64::from(high) << 32; }

static mut M: Option<Box<ChipMachine>> = None;
static mut OUT: Vec<u8> = Vec::new();
fn m() -> &'static mut Machine<Chip> { unsafe { (*addr_of_mut!(M)).as_deref_mut().expect("pd_new first") } }
fn stop_request(m: &Machine<Chip>) -> esp_soc::StopRequest { m.stop_request() }

#[no_mangle] pub extern "C" fn pd_alloc(len: usize) -> *mut u8 { let mut v = vec![0u8; len.max(1)].into_boxed_slice(); let p = v.as_mut_ptr(); std::mem::forget(v); p }
/// # Safety
/// `ptr` and `len` come from `pd_alloc`.
#[no_mangle] pub unsafe extern "C" fn pd_free(ptr: *mut u8, len: usize) { drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len.max(1))) }); }

/// A chip with `flash_mb` MiB of flash and rounds of `quantum` instructions.
#[no_mangle]
pub extern "C" fn pd_new(flash_mb: u32, quantum: u32) {
    std::panic::set_hook(Box::new(|info| log(&format!("panic: {info}"))));
    let bytes = (flash_mb.clamp(1, 16) as usize) << 20;
    let mut m = machine([0x24, 0x6f, 0x28, 0x50, 0x44, 0x01], bytes);
    m.bus.set_flash_size(bytes);
    m.bus.pd.on = true;
    m.bus.pd.hook = Some(pin_hook);
    m.bus.board = Box::new(Board);
    m.bus.attach_board_devices();
    m.rt.enabled = false; // std::time does not exist here
    m.console.mask = 0;
    m.quantum = u64::from(quantum.max(1));
    let stop = stop_request(&m);
    m.bus.pd_ready(stop);
    m.bus.pd_scan();
    unsafe { *addr_of_mut!(M) = Some(Box::new(m)); }
    esp_periph::pd_now(0);
}

/// kind 0: the mask ROM's ELF; 1: bytes for the flash at `at`; 2: bytes for the memory at address `at` (the ROM, already
/// taken from its ELF). Returns 0 when it worked.
/// # Safety
/// `ptr` is readable for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn pd_load(kind: u32, at: u32, ptr: *const u8, len: usize) -> u32 {
    let data = unsafe { std::slice::from_raw_parts(ptr, len) };
    let done = match kind { 0 => m().load_input(esp_soc::LoadKind::try_from(0).unwrap(), data), 1 => m().write_flash(at as usize, data), _ => m().bus.load_bytes(at, data) };
    match done { Ok(()) => 0, Err(e) => { log(&e); 1 } }
}
#[no_mangle] pub extern "C" fn pd_boot() { m().boot_rom(); }

/// Runs to the bus cycle `to` (240 MHz). 0: got there; 1: an ADC conversion waits for a voltage (`pd_asked`);
/// 2: the chip reset itself and starts again; 3: breakpoint; 4: an SPI transfer began; 9: it stopped on something unknown.
#[no_mangle]
pub extern "C" fn pd_run(to: f64) -> u32 {
    let m = m();
    m.max_cycles = to as u64;
    loop {
        if m.bus.pd_asked().is_some() { return 1; }
        match m.run(u64::MAX) {
            Stop::Halted | Stop::MaxInsns => return 0,
            Stop::Requested => { if m.bus.pd_asked().is_none() { return 4; } }
            Stop::SwReset => {
                m.reboot();
                let stop = stop_request(m);
                m.bus.pd_ready(stop);
                return 2;
            }
            Stop::Breakpoint(_) | Stop::Watch(..) => return 3,
            other => { log(&format!("stopped: {other:?}")); return 9; }
        }
    }
}
#[no_mangle] pub extern "C" fn pd_cycles() -> f64 { m().bus.cycles as f64 }
#[no_mangle] pub extern "C" fn pd_insns() -> f64 { m().insns() as f64 }
#[no_mangle] pub extern "C" fn pd_reset_cause() -> u32 { m().bus.reset_cause() }
#[no_mangle] pub extern "C" fn pd_sleeping() -> u32 { u32::from(m().bus.pd_deep_sleep()) }

/// The log: `pd_events` records of four f64 at `pd_events_ptr`, with the SPI bytes at `pd_bytes_ptr`.
#[no_mangle] pub extern "C" fn pd_events() -> usize { m().bus.pd.ev.len() }
#[no_mangle] pub extern "C" fn pd_events_ptr() -> *const [f64; 4] { m().bus.pd.ev.as_ptr() }
#[no_mangle] pub extern "C" fn pd_bytes_ptr() -> *const u8 { m().bus.pd.bytes.as_ptr() }
#[no_mangle] pub extern "C" fn pd_events_clear() { let pd = &mut m().bus.pd; pd.ev.clear(); pd.bytes.clear(); }

/// level 0 or 1 drives the pad from outside; 2 leaves it to the chip's own pulls.
#[no_mangle]
pub extern "C" fn pd_input(pin: u32, level: u32) {
    let bus = &mut m().bus;
    if level > 1 { bus.gpio_release_input(pin as u8); } else { bus.gpio_set_input(pin as u8, level == 1); }
}
#[no_mangle] pub extern "C" fn pd_level(pin: u32) -> u32 { (m().bus.gpio_input() >> pin & 1) as u32 }
#[no_mangle] pub extern "C" fn pd_touch(pin: u32, on: u32) { m().bus.pd_touch(pin as u8, on != 0); }
/// Pads (bit n = GPIO n) whose conversions stop the run and wait for `pd_answer`.
#[no_mangle] pub extern "C" fn pd_adc_gate(low: u32, high: u32) { m().bus.pd_adc_gate(u64::from(low) | u64::from(high) << 32); }
#[no_mangle] pub extern "C" fn pd_asked() -> i32 { m().bus.pd_asked().map_or(-1, i32::from) }
#[no_mangle] pub extern "C" fn pd_answer(volts: f32) -> u32 { m().bus.pd_answer(volts) }
/// The voltage pads outside the gate read.
#[no_mangle] pub extern "C" fn pd_analog(pin: u32, volts: f32) { m().bus.analog_set(pin as u8, esp_periph::AnalogSource::Const(volts)); }

/// Bytes typed in the Serial Monitor, into UART0. Returns how many fit.
/// # Safety
/// `ptr` is readable for `len` bytes.
#[no_mangle]
pub unsafe extern "C" fn pd_type(ptr: *const u8, len: usize) -> usize {
    let n = len.min(m().bus.uart_input_room(0));
    m().bus.uart_input(0, unsafe { std::slice::from_raw_parts(ptr, n) });
    n
}
/// A byte that arrived at a pad, for whichever UART listens there.
#[no_mangle] pub extern "C" fn pd_uart_rx(pin: u32, baud: u32, byte: u32) { unsafe { (*addr_of_mut!(UART_RX)).push(esp_soc::uart::UartInput::new(pin as u8, baud, vec![byte as u8])); } }

#[no_mangle] pub extern "C" fn pd_set_jit(on: u32) { for core in &mut m().cores { xtensa_lx7::Core::set_jit(core, on != 0); } }

/// Memory as the CPU sees it, without side effects: RAM, ROM and mapped flash. Returns how many bytes were read into
/// the buffer at `pd_out_ptr`.
#[no_mangle]
pub extern "C" fn pd_peek(addr: u32, len: u32) -> usize {
    let out = unsafe { &mut *addr_of_mut!(OUT) };
    out.clear();
    for a in addr..addr.saturating_add(len) { match m().bus.pd_byte(a) { Some(b) => out.push(b), None => break } }
    out.len()
}
#[no_mangle] pub extern "C" fn pd_out_ptr() -> *const u8 { unsafe { (*addr_of_mut!(OUT)).as_ptr() } }
#[no_mangle] pub extern "C" fn pd_poke(addr: u32, value: u32) -> u32 { u32::from(m().bus.pd_put(addr, value as u8)) }
/// what 0..=15: a0..a15 of the core; 16 PC, 17 PS, 18 cycle counter, 19: 1 when it sleeps waiting for an interrupt.
#[no_mangle]
pub extern "C" fn pd_cpu(core: u32, what: u32) -> u32 {
    let c = &m().cores[core as usize & 1];
    match what { 0..=15 => c.get_ar(what as u8), 16 => c.pc, 17 => c.ps, 18 => c.ccount, _ => u32::from(c.waiting) }
}

#[no_mangle] pub extern "C" fn pd_listens(pin: u32) -> u32 { u32::from(m().bus.pd_listens(pin as usize)) }
/// what 0: TX pads 0..31, 1: TX pads 32 up, 2: RX pad, 3: baud
#[no_mangle] pub extern "C" fn pd_uart(port: u32, what: u32) -> u32 { let (tx, rx, baud) = m().bus.pd_uart(port as usize % 3); match what { 0 => tx as u32, 1 => (tx >> 32) as u32, 2 => u32::from(rx), _ => baud } }
#[no_mangle] pub extern "C" fn pd_i2c(bus: u32) -> u32 { m().bus.pd_i2c(bus as usize & 1) }
#[no_mangle] pub extern "C" fn pd_wired(low: u32, high: u32) { m().bus.pd.wired = u64::from(low) | u64::from(high) << 32; }
#[no_mangle] pub extern "C" fn pd_spi_in(index: u32, byte: u32) { m().bus.pd.spi_in[index as usize & 1].push(byte as u8); }
#[no_mangle] pub extern "C" fn pd_idle() -> u32 { m().bus.pd_idle() }
/// The big blocks a snapshot can leave out while nobody writes them: 0 flash, 1 IROM, 2 DROM.
#[no_mangle] pub extern "C" fn pd_region_ptr(i: u32) -> *const u8 { let b = &m().bus; match i { 0 => b.flash.as_ptr(), 1 => b.irom.as_ptr(), _ => b.drom.as_ptr() } }
#[no_mangle] pub extern "C" fn pd_region_len(i: u32) -> usize { let b = &m().bus; match i { 0 => b.flash.len(), 1 => b.irom.len(), _ => b.drom.len() } }
#[no_mangle] pub extern "C" fn pd_flash_gen() -> u32 { m().bus.pd.flash_gen }

/// Dirty-page map for incremental snapshots: one byte per 4 KiB page of linear memory, 1 MiB covering the
/// whole 4 GiB address space, so the page index needs no mask. Nothing here marks it: the host rewrites this
/// module before compiling it (esp32-dirty.js inserts a mark before every store, pointing at the address
/// `pd_dirty_ptr` reports), then copies only the marked pages on save and clears the map. The host reads the
/// size from `pd_dirty_len` and leaves these bytes out of the snapshot. (An older host that does not know
/// `pd_dirty_len` assumes the previous 8192-byte bitmap; do not pair it with this build.)
static mut PD_DIRTY: [u64; 131072] = [0; 131072];
#[no_mangle] pub extern "C" fn pd_dirty_ptr() -> *mut u8 { addr_of_mut!(PD_DIRTY) as *mut u8 }
#[no_mangle] pub extern "C" fn pd_dirty_len() -> usize { 1048576 }
#[no_mangle] pub extern "C" fn pd_dirty_clear() { unsafe { *addr_of_mut!(PD_DIRTY) = [0; 131072]; } }

/// CPU cycles each instruction costs: the real chip waits for its flash cache and its loads. Before the first run only.
#[no_mangle] pub extern "C" fn pd_cpi(cpi: u32, quantum: u32) -> u32 { match m().set_approximate_jit_timing(cpi, quantum) { Ok(()) => 0, Err(e) => { log(&e.to_string()); 1 } } }

/// Stops: addresses first (`pd_break_at`), then values. `pd_breaks_clear` forgets them all.
#[no_mangle] pub extern "C" fn pd_breaks_clear() { let m = m(); m.pd_breaks.clear(); m.pd_values.clear(); m.pd_hit = None; }
#[no_mangle] pub extern "C" fn pd_break_at(pc: u32) { m().pd_breaks.push(pc); }
#[no_mangle]
pub extern "C" fn pd_break_value(addr: u32, size: u32, how: u32, kind: u32, want: f64) {
    let mut raw = [0u8; 4];
    for (k, b) in raw.iter_mut().enumerate().take(size.min(4) as usize) { *b = m().bus.pd_byte(addr + k as u32).unwrap_or(0); }
    let mut w = esp_soc::PdValue { addr, size: size.min(4), how, kind, want, seen: u32::from_le_bytes(raw), was: false };
    w.was = w.holds(w.seen);
    m().pd_values.push(w);
}
/// The stop that ended the run. what 0: the core, for an address, or the index of the value; 1: PC; 2: the value before,
/// or 0xffffffff for an address.
#[no_mangle] pub extern "C" fn pd_hit(what: u32) -> u32 { m().pd_hit.map_or(u32::MAX, |(i, pc, old)| match what { 0 => i as u32, 1 => pc, _ => old }) }
/// Leaves the address it stands on without stopping there again.
#[no_mangle] pub extern "C" fn pd_skip_here(core: u32) { let m = m(); m.pd_skip = m.cores[core as usize & 1].pc; }
#[no_mangle] pub extern "C" fn pd_reg(addr: u32) -> u32 { m().bus.pd_reg(addr) }
#[no_mangle] pub extern "C" fn pd_reg_set(addr: u32, value: u32) -> u32 { u32::from(xtensa_lx7::Bus::write32(&mut m().bus, addr, value).is_ok()) }
