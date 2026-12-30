class GameBoy {
    constructor() {
        this.screenWidth = 160;
        this.screenHeight = 144;
        this.cpu = null;
        this.gpu = null;
        this.timer = null;
        this.joypad = null;
        this.apu = null;
        this.romLoaded = null;
        this.cycleDebt = 0;

        // Rewind ring buffer (captures 1 snapshot every 3 frames, ~9s at 60 FPS)
        this.rewindEnabled = true;
        this.rewindInterval = 3;
        this.rewindMaxSnapshots = 180;
        this.rewindBuffer = new Array(this.rewindMaxSnapshots);
        this.rewindHead = 0;
        this.rewindCount = 0;
        this.rewindFrameCounter = 0;
    }

    Initialize(canvas, ctx) {
        this.timer = new GameBoyTimer();
        this.cpu = new GameBoyCPU(this.timer);
        this.gpu = new GameBoyGPU(canvas, ctx, this.screenWidth, this.screenHeight, this.cpu);
        this.joypad = new Joypad(this.cpu);
        this.apu = new APU(this.cpu);

        this.timer.SetCPU(this.cpu, this.cpu.memory);
        this.cpu.SetGPU(this.gpu);
        this.cpu.SetAPU(this.apu);
    }
    
    LoadRom(romData) {
        this.romLoaded = romData;
        this.apu.Initialize(); // Initialize audio context on ROM load
        this.cpu.LoadROM(romData);
        this.cpu.Start(); // Start the emulation
        this.cycleDebt = 0;
        this.ClearRewindBuffer();

        // this.cpu.PrintRegisters();
    }

    RunFrame() {
        if (this.rewindEnabled) {
            this.rewindFrameCounter++;
            if (this.rewindFrameCounter >= this.rewindInterval) {
                this.rewindFrameCounter = 0;
                this.PushRewindSnapshot();
            }
        }

        const cyclesPerFrame = 70224; // Number of CPU cycles per frame
        let totalCycles = this.cycleDebt;

        // Poll host keyboard/gamepad state once per frame instead of per instruction
        this.joypad.PollInput();

        while (totalCycles < cyclesPerFrame) {
            let cycles = 0;

            // Execute normal CPU instruction or handle halt
            if (!this.cpu.haltEnabled) {
                cycles = this.cpu.RunStep();
                this.cpu.steps++;
            }
            else {
                cycles = 4; // If halted, just burn 4 cycles
            }

            // Update hardware components (they may set interrupt flags)
            this.cpu.UpdateDMA(cycles);
            this.timer.Update(cycles);
            this.gpu.Update(cycles);
            this.apu.Update(cycles);
            this.joypad.Update();

            // Check for interrupts AFTER hardware updates (matches reference implementations)
            const interruptCycles = this.cpu.HandleInterrupts();
            if (interruptCycles > 0) {
                this.cpu.UpdateDMA(interruptCycles);
                this.timer.Update(interruptCycles);
                this.gpu.Update(interruptCycles);
                this.apu.Update(interruptCycles);
                this.joypad.Update();
                totalCycles += interruptCycles;
            }

            totalCycles += cycles;
        }

        // Carry overshoot into the next frame to keep frame pacing locked
        this.cycleDebt = totalCycles - cyclesPerFrame;
    }

    RunCPUStep() {
        this.cpu.RunStep();
    }

    GPURender() {
        this.gpu.DrawFrame();
    }

    SetColorPallete(id) {
        this.gpu.SetColorPallete(id);
    }

    SetAudioEnabled(enabled) {
        if (this.apu) {
            this.apu.SetEnabled(enabled);
        }
    }

    ExportSave() {
        const mbc = this.cpu && this.cpu.MBC;
        if (!mbc || !mbc.hasBattery || !mbc.ram || mbc.ram.length === 0) {
            return null;
        }
        return {
            filename: `${mbc.saveKey.replace(/^watboy_sav_/, '')}.sav`,
            data: mbc.ExportSRAM()
        };
    }

    ImportSave(data) {
        const mbc = this.cpu && this.cpu.MBC;
        if (!mbc || !mbc.hasBattery || !mbc.ram || mbc.ram.length === 0) {
            return false;
        }
        return mbc.ImportSRAM(data);
    }

    GetRomId() {
        if (!this.romLoaded || !this.cpu || !this.cpu.MBC) {
            return null;
        }
        const rom = this.romLoaded;
        let title = '';
        for (let i = 0x0134; i <= 0x0143; i++) {
            const ch = rom[i];
            if (ch === 0) break;
            if (ch >= 0x20 && ch <= 0x7E) title += String.fromCharCode(ch);
        }
        const checksum = ((rom[0x014E] << 8) | rom[0x014F]) & 0xFFFF;
        return {
            saveKey: this.cpu.MBC.saveKey,
            title: title.trim() || 'ROM',
            checksum,
            length: rom.length,
            mbcType: rom[0x0147]
        };
    }

    GetSaveStateKey() {
        const romId = this.GetRomId();
        if (!romId || !romId.saveKey) return null;
        return `watboy_state_${romId.saveKey.replace(/^watboy_sav_/, '')}`;
    }

    // Fast raw in-memory snapshot (reusable for Rewind ring buffer)
    CaptureSnapshot() {
        if (!this.romLoaded || !this.cpu || !this.cpu.MBC) {
            return null;
        }
        return {
            cpu: this.cpu.GetState(),
            mbc: this.cpu.MBC.GetState(),
            timer: this.timer.GetState(),
            gpu: this.gpu.GetState(),
            apu: this.apu.GetState(),
            joypad: this.joypad.GetState()
        };
    }

    RestoreSnapshot(snapshot) {
        if (!snapshot || !this.cpu || !this.cpu.MBC) {
            return false;
        }
        this.cpu.LoadState(snapshot.cpu);
        this.cpu.MBC.LoadState(snapshot.mbc);
        this.timer.LoadState(snapshot.timer);
        this.gpu.LoadState(snapshot.gpu);
        this.apu.LoadState(snapshot.apu);
        this.joypad.LoadState(snapshot.joypad);
        this.gpu.DrawFrame();
        return true;
    }

    SerializeSaveState(snapshot = null) {
        const romId = this.GetRomId();
        const snap = snapshot || this.CaptureSnapshot();
        if (!romId || !snap) {
            return null;
        }
        return JSON.stringify({
            format: 'watboy-savestate',
            version: 1,
            timestamp: Date.now(),
            romId,
            state: {
                cpu: { ...snap.cpu, memory: uint8ToBase64(snap.cpu.memory) },
                mbc: { ...snap.mbc, ram: snap.mbc.ram ? uint8ToBase64(snap.mbc.ram) : null },
                timer: snap.timer,
                gpu: {
                    ...snap.gpu,
                    frameBuffer: uint8ToBase64(snap.gpu.frameBuffer),
                    displayBuffer: snap.gpu.displayBuffer ? uint8ToBase64(snap.gpu.displayBuffer) : null,
                    bgPriorityBuffer: uint8ToBase64(snap.gpu.bgPriorityBuffer)
                },
                apu: snap.apu,
                joypad: snap.joypad
            }
        });
    }

    DeserializeSaveState(rawJson) {
        const currentRom = this.GetRomId();
        if (!currentRom) {
            return { ok: false, error: 'No ROM is currently loaded.' };
        }
        let payload;
        try {
            payload = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
        } catch (err) {
            return { ok: false, error: 'Invalid save state file (bad JSON).' };
        }
        if (!payload || payload.format !== 'watboy-savestate' || payload.version !== 1 || !payload.romId || !payload.state) {
            return { ok: false, error: 'Unrecognized or unsupported save state format.' };
        }
        const id = payload.romId;
        if (
            id.saveKey !== currentRom.saveKey ||
            id.checksum !== currentRom.checksum ||
            id.length !== currentRom.length ||
            id.mbcType !== currentRom.mbcType
        ) {
            return {
                ok: false,
                error: `Save state is for "${id.title}", not "${currentRom.title}".`
            };
        }

        const st = payload.state;
        const snapshot = {
            cpu: { ...st.cpu, memory: base64ToUint8(st.cpu.memory) },
            mbc: { ...st.mbc, ram: st.mbc.ram ? base64ToUint8(st.mbc.ram) : null },
            timer: st.timer,
            gpu: {
                ...st.gpu,
                frameBuffer: base64ToUint8(st.gpu.frameBuffer),
                displayBuffer: st.gpu.displayBuffer ? base64ToUint8(st.gpu.displayBuffer) : null,
                bgPriorityBuffer: base64ToUint8(st.gpu.bgPriorityBuffer)
            },
            apu: st.apu,
            joypad: st.joypad
        };
        return { ok: true, timestamp: payload.timestamp || null, snapshot };
    }

    SaveStateToStorage() {
        const key = this.GetSaveStateKey();
        const serialized = this.SerializeSaveState();
        if (!key || !serialized || typeof localStorage === 'undefined') {
            return { ok: false, error: 'Unable to save state.' };
        }
        try {
            localStorage.setItem(key, serialized);
            return { ok: true, key, timestamp: Date.now() };
        } catch (err) {
            return { ok: false, error: 'Failed to store save state in localStorage.' };
        }
    }

    ClearRewindBuffer() {
        this.rewindBuffer.fill(null);
        this.rewindHead = 0;
        this.rewindCount = 0;
        this.rewindFrameCounter = 0;
    }

    PushRewindSnapshot() {
        const snap = this.CaptureSnapshot();
        if (!snap)
            return;

        this.rewindBuffer[this.rewindHead] = snap;
        this.rewindHead = (this.rewindHead + 1) % this.rewindMaxSnapshots;
        if (this.rewindCount < this.rewindMaxSnapshots) {
            this.rewindCount++;
        }
    }

    RewindStep() {
        if (this.rewindCount === 0) {
            return false;
        }

        this.rewindHead = (this.rewindHead - 1 + this.rewindMaxSnapshots) % this.rewindMaxSnapshots;
        const snap = this.rewindBuffer[this.rewindHead];
        this.rewindBuffer[this.rewindHead] = null;
        this.rewindCount--;
        this.rewindFrameCounter = 0;

        return this.RestoreSnapshot(snap);
    }

    LoadStateFromStorage() {
        const key = this.GetSaveStateKey();
        if (!key || typeof localStorage === 'undefined') {
            return { ok: false, error: 'No ROM loaded.' };
        }

        const raw = localStorage.getItem(key);
        if (!raw) {
            return { ok: false, error: 'No save state found in localStorage.' };
        }

        const parsed = this.DeserializeSaveState(raw);
        if (!parsed.ok)
            return parsed;

        if (this.rewindEnabled) {
            this.PushRewindSnapshot(); // Allow rewinding out of an accidental quick-load
        }
        this.RestoreSnapshot(parsed.snapshot);
        
        return { ok: true, timestamp: parsed.timestamp };
    }

    GetSaveStateInfo() {
        const key = this.GetSaveStateKey();
        if (!key || typeof localStorage === 'undefined') {
            return null;
        }
        const raw = localStorage.getItem(key);
        if (!raw) return { exists: false, key, timestamp: null };
        try {
            const parsed = JSON.parse(raw);
            return { exists: true, key, timestamp: parsed.timestamp || null };
        } catch {
            return { exists: true, key, timestamp: null };
        }
    }

    ExportSaveStateFile() {
        const romId = this.GetRomId();
        const serialized = this.SerializeSaveState();
        if (!romId || !serialized) return null;
        return {
            filename: `${romId.saveKey.replace(/^watboy_sav_/, '')}.state`,
            data: serialized
        };
    }

    ImportSaveStateFile(rawJson) {
        const parsed = this.DeserializeSaveState(rawJson);
        if (!parsed.ok) return parsed;
        this.RestoreSnapshot(parsed.snapshot);
        return { ok: true, timestamp: parsed.timestamp };
    }
}