# watboy.js
A work-in-progress Game Boy (DMG-01) emulator written in vanilla JavaScript.

Test it on https://maxi-jp.github.io/watboy.js/

## Features

*   **CPU:** Fairly accurate Sharp LR35902 (DMG-CPU) core.
    *   Passes many of Blargg's CPU instruction test ROMs.
    *   Handles Timer and V-Blank interrupts.
*   **PPU (GPU):** Emulates the Picture Processing Unit.
    *   Renders background, window, and sprites.
    *   Correctly follows PPU mode timings (H-Blank, V-Blank, OAM-Scan, Drawing).
    *   Switchable color palettes.
*   **Audio Processing Unit (APU) support:** experimental audio playback.
*   **Cartridge Support:**
    *   ROM-only cartridges.
    *   MBC1, MBC3 (with RTC), and MBC5 cartridges.
    *   Battery-backed SRAM persistence via `localStorage` (`ExportSRAM`/`ImportSRAM` helpers included).
*   **Input Handling:** Uses the input system from [spark.js](https://github.com/maxi-jp/HTML5_Engine) (`input.js`), supporting keyboard and gamepad mapping (Xbox, standard, and 8BitDo controllers).
*   **Debugging:**
    *   Live register and memory value display.
    *   Serial port output for test ROMs.

## How to Use

1.  Open `index.html` in a modern web browser.
2.  Use the "Choose File" button to select a Game Boy ROM file (`.gb`).
3.  The game should start automatically.

## Test Suite Results

Automated headless tests can be run with Node.js (ROMs expected under `helper_resources/test_roms/`):

```bash
node run_tests.js blargg   # Blargg test ROMs
node run_tests.js mbc      # Mooneye MBC1 / MBC2 / MBC5 tests
node run_tests.js mooneye  # Mooneye acceptance tests
node run_tests.js all      # All suites
```

### Blargg (`3 / 6` passing)

| ROM | Status | Notes |
| --- | --- | --- |
| `cpu_instrs.gb` | PASS | All 11 sub-tests pass |
| `instr_timing.gb` | PASS | Verified on screen (`Passed`) |
| `halt_bug.gb` | PASS | Fixed multi-byte HALT bug operand fetch & `IF` bits 5–7 read mask |
| `mem_timing.gb` | FAIL | `01:01 02:01 03:01` (`Failed 3 tests` — needs M-cycle accurate read/write/modify timing) |
| `oam_bug.gb` | TIMEOUT | Prints result to screen/VRAM; strict OAM quirks |
| `dmg_sound.gb` | TIMEOUT | Prints result to screen/VRAM |

### Mooneye MBC (`21 / 28` passing)

| Mapper | Result | Notes |
| --- | --- | --- |
| MBC5 | **8 / 8** PASS | All sizes (`512kb`–`64Mb`) |
| MBC1 | **12 / 13** PASS | Only `multicart_rom_8Mb.gb` (MBC1M) times out |
| MBC2 | **1 / 7** PASS | Only `bits_unused.gb` passes; MBC2 is not implemented yet |

### Mooneye Acceptance (`16 / 66` passing)

Passing DMG-ABC acceptance tests:
- `bits/mem_oam.gb`, `bits/reg_f.gb`
- `boot_regs-dmgABC.gb`
- `div_timing.gb`, `ei_timing.gb`, `rapid_di_ei.gb`, `reti_intr_timing.gb`
- `halt_ime0_ei.gb`, `halt_ime1_timing.gb`, `if_ie_registers.gb`
- `instr/daa.gb`
- `oam_dma/basic.gb`, `oam_dma/reg_read.gb`
- `timer/tim00_div_trigger.gb`, `timer/tim01.gb`, `timer/tim11_div_trigger.gb`

Most remaining acceptance tests (e.g. `*_timing.gb`, `ppu/*`, `timer/*`, `oam_dma_*`) time out because they require M-cycle accurate sub-instruction timing, DMA bus restrictions, or STAT IRQ blocking.

## TODO

-   [ ] Better audio support (AudioWorklet, ring buffer, bipolar balance, Ch3 pitch, NR51 panning, and Ch4 timing done; further accuracy/stereo output remaining).
-   [x] Gamepad input mapping (via [spark.js](https://github.com/maxi-jp/HTML5_Engine)'s input system).
-   [x] Support for more advanced Memory Bank Controllers (MBC3, MBC5).
-   [x] Save data (SRAM) persistence.
-   [x] Save states (snapshots) and rewind functionality.