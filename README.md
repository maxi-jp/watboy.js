# watboy.js
A work-in-progress Game Boy (DMG-01) emulator written in vanilla JavaScript.

Test it on https://maxi-jp.github.io/watboy.js/

## Features

*   **CPU:** Sharp LR35902 (DMG-CPU) core.
    *   Passes Blargg's `cpu_instrs.gb` (all 11 sub-tests), `instr_timing.gb`, and `halt_bug.gb`.
    *   Handles V-Blank, LCD STAT, Timer, and Joypad interrupts (including 20-cycle interrupt dispatch timing, frame cycle carry-over, and accurate `HALT`/`IE` wakeup).
    *   Accurate `EI`/`RETI` delays, multi-byte `HALT` bug behavior, and OAM DMA countdown/bus blocking.
*   **PPU (GPU):** Emulates the Picture Processing Unit.
    *   Renders background, window (hidden when `LCDC.0 = 0`), and sprites with proper LCD-off halt/reset behavior.
    *   Double-buffered `displayBuffer` presented at V-Blank for tear-free rendering, with cached 8-pixel tile fetches.
    *   Switchable color palettes (Pocket, DMG-01, Hollow, Muddysand, WhishGB) and 1x–4x pixelated scaling.
*   **APU (Audio):**
    *   All 4 DMG channels (2 square, programmable wave, LFSR noise).
    *   True stereo output via `AudioWorkletNode` backed by an interleaved $O(1)$ `Float32Array` ring buffer (with `ScriptProcessorNode` fallback).
    *   Bipolar channel balancing, `NR50`/`NR51` left/right volume & panning, accurate Ch3 wave pitch, and T-cycle Ch4 noise timing.
*   **Cartridge Support:**
    *   ROM-only cartridges.
    *   MBC1 (including MBC1M multicarts), MBC2 (512×4-bit RAM), MBC3 (with RTC latching & persistence), and MBC5 cartridges.
    *   Battery-backed SRAM persistence via `localStorage` plus `.sav` download/upload in the UI.
*   **Save States, Rewind & Fast Forward:**
    *   Full console snapshots (CPU, MBC/RTC, Timer, PPU, APU, Joypad) saved to `localStorage` or downloaded/uploaded as `.state` files with ROM identity verification.
    *   In-memory rewind ring buffer (~9 seconds at 3x speed) and hold-to-fast-forward (3x).
*   **Input Handling:** Uses the input system from [spark.js](https://github.com/maxi-jp/HTML5_Engine) (`input.js`), supporting keyboard, mouse/touch, and gamepad mapping (Xbox, standard, and 8BitDo controllers).
*   **UI & Demo Pages:**
    *   `index.html`: Dark 2-column test bench with live register, flag, last-instruction, serial output, and save status display.
    *   `demo.html`: Interactive CSS **DMG-01** & **Game Boy Pocket (MGB-001)** skins built at exact 1:1 (`160 × 144`) canvas proportions, with 11 shell editions (including Clear & Atomic Purple with inline SVG PCB internals), 3D rocking D-pad, clickable/touchable controls, and unified scaling (`1x` / `1.5x` / `2x`).

## How to Use

1.  Open `demo.html` (console skins) or `index.html` (debug test bench) in a modern web browser.
2.  Click **Load ROM** and select a Game Boy ROM file (`.gb`).
3.  Play with keyboard, gamepad, or the on-screen console buttons in `demo.html`.

### Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| D-Pad | Arrow Keys | D-Pad / Left Stick |
| A / B | `A` / `Z` | Right / Bottom face button |
| Start / Select | `Enter` / `Space` | `Start` / `Back` |
| Quick Save / Quick Load | `E` / `Q` | `RB` / `LB` |
| Rewind (hold) | `R` | `LT` |
| Fast Forward (3x, hold) | `F` | `RT` |
| Run / Pause (`index.html`) | `S` | — |
| Step Frame (`index.html`) | `D` | — |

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

### Mooneye MBC (`28 / 28` passing)

| Mapper | Result | Notes |
| --- | --- | --- |
| MBC5 | **8 / 8** PASS | All sizes (`512kb`–`64Mb`) |
| MBC1 | **13 / 13** PASS | All sizes, RAM wrapping, and MBC1M multicart |
| MBC2 | **7 / 7** PASS | Built-in 512×4-bit RAM, bit-8 register select, all sizes |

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

-   [x] True stereo audio output (`AudioWorklet`, interleaved ring buffer, bipolar balance, Ch3 pitch, `NR50`/`NR51` panning, and Ch4 timing).
-   [ ] M-cycle accurate memory/timer/PPU timing (for Blargg `mem_timing.gb` and more Mooneye acceptance tests).
-   [ ] OAM DMA stall/bus restrictions.
-   [x] `MBC2` and `MBC1M` multicart support.
-   [x] Gamepad input mapping (via [spark.js](https://github.com/maxi-jp/HTML5_Engine)'s input system).
-   [x] Support for more advanced Memory Bank Controllers (MBC3, MBC5).
-   [x] Save data (SRAM) persistence (`.sav` download/upload + `localStorage`).
-   [x] Save states (snapshots), quick save/load, rewind, and fast forward.