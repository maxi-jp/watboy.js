#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');

const TEST_ROOT = path.join(__dirname, 'helper_resources', 'test_roms');
const MOONEYE_ROOT = path.join(TEST_ROOT, 'mooneye_test_suite');
const CORE_FILES = [
    'input.js',
    'mbc.js',
    'timer.js',
    'gpu.js',
    'joypad.js',
    'apu.js',
    'cpu.js',
    'gameboy.js'
];

function createEmulatorContext() {
    const mockCtx = {
        createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
        putImageData: () => {},
        fillRect: () => {},
        clearRect: () => {},
        imageSmoothingEnabled: false
    };
    const mockCanvas = { width: 160, height: 144, getContext: () => mockCtx };

    const ctx = {
        console: { log: () => {}, warn: () => {}, error: () => {} },
        Math, Uint8Array, Uint8ClampedArray, Float32Array, Map, Set, Array, Date, JSON,
        String, Number, Boolean, performance,
        setTimeout, clearTimeout,
        btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
        atob: (s) => Buffer.from(s, 'base64').toString('binary'),
        document: { addEventListener: () => {} },
        window: { addEventListener: () => {} },
        navigator: { getGamepads: () => [] },
        Blob: class {},
        URL: { createObjectURL: () => '', revokeObjectURL: () => {} }
    };
    vm.createContext(ctx);
    for (const file of CORE_FILES) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), ctx, { filename: file });
    }
    const gb = vm.runInContext('new GameBoy()', ctx);
    gb.Initialize(mockCanvas, mockCtx);
    gb.SetAudioEnabled(false);
    return gb;
}

function collectGbFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    const results = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...collectGbFiles(full));
        } else if (entry.name.endsWith('.gb')) {
            results.push(full);
        }
    }
    return results.sort();
}

function isDmgCompatibleMooneye(relPath) {
    const base = path.basename(relPath);
    if (relPath.startsWith('manual-only') || relPath.startsWith('utils') || relPath.startsWith('madness') || relPath.startsWith('misc')) {
        return false;
    }
    if (/-(dmg0|S|sgb|sgb2|mgb|C|cgb|cgb0|cgbABCDE|A)\.gb$/i.test(base)) {
        return false;
    }
    if (base === 'boot_div2-S.gb') {
        return false;
    }
    return true;
}

function readTilemapText(mem) {
    const lines = [];
    for (let row = 0; row < 18; row++) {
        let s = '';
        for (let col = 0; col < 20; col++) {
            const b = mem[0x9800 + row * 32 + col];
            s += (b >= 0x20 && b <= 0x7E) ? String.fromCharCode(b) : ' ';
        }
        if (s.trim()) lines.push(s.trimEnd());
    }
    return lines.join(' ');
}

function runBlarggRom(romPath, maxFrames = 3600) {
    const start = performance.now();
    const gb = createEmulatorContext();
    const rom = new Uint8Array(fs.readFileSync(romPath));
    gb.LoadRom(rom);

    let lastLen = 0;
    let idleFrames = 0;

    for (let f = 0; f < maxFrames; f++) {
        gb.RunFrame();
        const serial = gb.cpu.serialBuffer || '';
        const screen = (f % 30 === 0 || f === maxFrames - 1) ? readTilemapText(gb.cpu.memory) : '';
        if (serial.length > lastLen) {
            lastLen = serial.length;
            idleFrames = 0;
        } else {
            idleFrames++;
        }

        if (/\bPassed\b/i.test(serial)) {
            return { status: 'PASS', ms: performance.now() - start, detail: serial.trim().replace(/\s+/g, ' ') };
        }
        if (/\bPassed\b/i.test(screen)) {
            return { status: 'PASS', ms: performance.now() - start, detail: screen };
        }
        if (/\bFailed\b/i.test(serial) && idleFrames > 20) {
            return { status: 'FAIL', ms: performance.now() - start, detail: serial.trim().replace(/\s+/g, ' ') };
        }
        if (/\bFailed\b/i.test(screen) && idleFrames > 20) {
            return { status: 'FAIL', ms: performance.now() - start, detail: screen };
        }
    }

    const serial = (gb.cpu.serialBuffer || '').trim().replace(/\s+/g, ' ');
    const screen = readTilemapText(gb.cpu.memory);
    return { status: 'TIMEOUT', ms: performance.now() - start, detail: serial || screen || `PC=0x${gb.cpu.registers.PC.toString(16)}` };
}

function runMooneyeRom(romPath, maxFrames = 600) {
    const start = performance.now();
    const gb = createEmulatorContext();
    const rom = new Uint8Array(fs.readFileSync(romPath));
    gb.LoadRom(rom);

    const cyclesPerFrame = 70224;
    for (let f = 0; f < maxFrames; f++) {
        let totalCycles = 0;
        while (totalCycles < cyclesPerFrame) {
            const pc = gb.cpu.registers.PC;
            const opcode = gb.cpu.ReadMemory(pc);
            // Mooneye signals completion with LD B, B (0x40)
            if (opcode === 0x40) {
                const r = gb.cpu.registers;
                const passed = r.B === 3 && r.C === 5 && r.D === 8 && r.E === 13 && r.H === 21 && r.L === 34;
                const failed = r.B === 0x42 && r.C === 0x42 && r.D === 0x42 && r.E === 0x42 && r.H === 0x42 && r.L === 0x42;
                const regs = `B=${r.B} C=${r.C} D=${r.D} E=${r.E} H=${r.H} L=${r.L}`;
                if (passed) return { status: 'PASS', ms: performance.now() - start, detail: regs };
                if (failed) return { status: 'FAIL', ms: performance.now() - start, detail: regs };
            }

            let cycles = 4;
            if (!gb.cpu.haltEnabled) {
                cycles = gb.cpu.RunStep();
                gb.cpu.steps++;
            }
            gb.cpu.UpdateDMA(cycles);
            gb.timer.Update(cycles);
            gb.gpu.Update(cycles);
            gb.joypad.Update();
            const ic = gb.cpu.HandleInterrupts();
            if (ic > 0) {
                gb.cpu.UpdateDMA(ic);
                gb.timer.Update(ic);
                gb.gpu.Update(ic);
                gb.joypad.Update();
            }
            totalCycles += cycles + ic;
        }

        // Mooneye ROMs print "Test failed" / "Passed" to VRAM when done
        if (f % 15 === 0) {
            const screen = readTilemapText(gb.cpu.memory);
            if (/Test failed/i.test(screen)) {
                return { status: 'FAIL', ms: performance.now() - start, detail: screen };
            }
            if (/Test passed/i.test(screen)) {
                return { status: 'PASS', ms: performance.now() - start, detail: screen };
            }
        }
    }

    const r = gb.cpu.registers;
    return { status: 'TIMEOUT', ms: performance.now() - start, detail: `PC=0x${r.PC.toString(16)} B=${r.B} C=${r.C}` };
}

function buildSuite(filter) {
    const blarggNames = ['cpu_instrs.gb', 'instr_timing.gb', 'mem_timing.gb', 'halt_bug.gb', 'oam_bug.gb', 'dmg_sound.gb'];
    const tests = [];

    for (const name of blarggNames) {
        const full = path.join(TEST_ROOT, name);
        if (fs.existsSync(full)) {
            tests.push({ group: 'blargg', name, path: full, runner: runBlarggRom });
        }
    }

    for (const full of collectGbFiles(MOONEYE_ROOT)) {
        const rel = path.relative(MOONEYE_ROOT, full).replace(/\\/g, '/');
        if (!isDmgCompatibleMooneye(rel) && (!filter || !rel.toLowerCase().includes(filter))) {
            continue;
        }
        const group = rel.startsWith('emulator-only/') ? 'mbc' : 'mooneye';
        tests.push({ group, name: rel, path: full, runner: runMooneyeRom });
    }

    if (!filter || filter === 'all') return tests;
    if (filter === 'blargg' || filter === 'mooneye' || filter === 'mbc') {
        return tests.filter(t => t.group === filter);
    }
    return tests.filter(t => t.name.toLowerCase().includes(filter));
}

function main() {
    const filter = (process.argv[2] || 'all').toLowerCase();
    const tests = buildSuite(filter);
    if (tests.length === 0) {
        console.error(`No tests matched filter: "${filter}"`);
        process.exit(1);
    }

    let pass = 0;
    let fail = 0;
    let timeout = 0;

    console.log(`Running ${tests.length} test ROM(s) [filter: ${filter}]...\n`);
    for (const t of tests) {
        const res = t.runner(t.path);
        if (res.status === 'PASS') pass++;
        else if (res.status === 'FAIL') fail++;
        else timeout++;

        const tag = res.status.padEnd(7);
        const ms = `${res.ms.toFixed(0)}ms`.padStart(6);
        const extra = res.status === 'PASS' ? '' : `  (${res.detail})`;
        console.log(`[${tag}] ${ms}  ${t.name}${extra}`);
    }

    console.log(`\nSummary: ${pass} passed, ${fail} failed, ${timeout} timed out (${tests.length} total)`);
}

main();
