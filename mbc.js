function getRamSizeBytes(ramSizeCode) {
    switch (ramSizeCode) {
        case 0x00: return 0;
        case 0x01: return 2 * 1024;
        case 0x02: return 8 * 1024;
        case 0x03: return 32 * 1024;
        case 0x04: return 128 * 1024;
        case 0x05: return 64 * 1024;
        default:   return 8 * 1024;
    }
}

function getCartridgeSaveKey(romData) {
    let title = '';
    for (let i = 0x0134; i <= 0x0143; i++) {
        const ch = romData[i];
        if (ch === 0) break;
        if (ch >= 0x20 && ch <= 0x7E) {
            title += String.fromCharCode(ch);
        }
    }
    title = title.trim().replace(/[^A-Za-z0-9_-]/g, '_') || 'ROM';
    const checksum = ((romData[0x014E] << 8) | romData[0x014F]).toString(16).padStart(4, '0');
    
    return `watboy_sav_${title}_${checksum}`;
}

function uint8ToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }

    return btoa(binary);
}

function base64ToUint8(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }

    return bytes;
}

class MBC {
    constructor(cpu, romData = null, options = {}) {
        this.cpu = cpu;
        this.rom = romData;
        this.ram = null;
        this.hasBattery = Boolean(options.hasBattery);
        this.saveKey = romData ? getCartridgeSaveKey(romData) : null;
        this._saveTimer = null;
        this._ramDirty = false;
    }

    HandleWrite(address, value) { }

    ReadRom(address) {
        if (!this.rom || address < 0 || address >= this.rom.length) {
            return 0xFF;
        }
        return this.rom[address];
    }

    ReadRam(address) {
        return 0xFF;
    }

    WriteRam(address, value) { }

    _scheduleSave() {
        if (!this.hasBattery || !this.saveKey || typeof localStorage === 'undefined') {
            return;
        }

        this._ramDirty = true;

        if (this._saveTimer !== null) {
            return;
        }

        this._saveTimer = setTimeout(() => {
            this._saveTimer = null;
            if (this._ramDirty) {
                this.SaveSRAM();
            }
        }, 500);
    }

    _getExtraSaveData() {
        return null;
    }

    _loadExtraSaveData(extra) { }

    SaveSRAM() {
        if (!this.hasBattery || !this.saveKey || typeof localStorage === 'undefined') {
            return false;
        }
        try {
            const payload = {
                ram: this.ram && this.ram.length > 0 ? uint8ToBase64(this.ram) : null,
                extra: this._getExtraSaveData()
            };
            localStorage.setItem(this.saveKey, JSON.stringify(payload));
            this._ramDirty = false;

            return true;
        } catch (err) {
            console.warn('Failed to save SRAM:', err);

            return false;
        }
    }

    LoadSRAM() {
        if (!this.hasBattery || !this.saveKey || typeof localStorage === 'undefined') {
            return false;
        }
        try {
            const raw = localStorage.getItem(this.saveKey);
            if (!raw)
                return false;

            const payload = JSON.parse(raw);

            if (payload && payload.ram && this.ram && this.ram.length > 0) {
                const decoded = base64ToUint8(payload.ram);
                this.ram.set(decoded.subarray(0, this.ram.length));
            }

            if (payload && payload.extra) {
                this._loadExtraSaveData(payload.extra);
            }

            return true;
        } catch (err) {
            console.warn('Failed to load SRAM:', err);
            return false;
        }
    }

    ExportSRAM() {
        return this.ram ? new Uint8Array(this.ram) : new Uint8Array(0);
    }

    _cancelPendingSave() {
        if (this._saveTimer !== null) {
            clearTimeout(this._saveTimer);
            this._saveTimer = null;
        }
        this._ramDirty = false;
    }

    FlushPendingSave() {
        if (this._ramDirty) {
            this._cancelPendingSave();
            this.SaveSRAM();
        }
    }

    ImportSRAM(data) {
        if (!this.ram || this.ram.length === 0 || !data) {
            return false;
        }

        this._cancelPendingSave();
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
        this.ram.fill(0);
        this.ram.set(bytes.subarray(0, this.ram.length));
        this.SaveSRAM();

        return true;
    }
}

function isMbc1Multicart(romData) {
    if (!romData || romData.length !== 0x100000) {
        return false;
    }
    const checkLogoAt = (bank) => {
        const base = bank * 0x4000;
        for (let i = 0x0104; i <= 0x0133; i++) {
            if (romData[base + i] !== romData[i]) {
                return false;
            }
        }
        return true;
    };
    return checkLogoAt(0x10) && checkLogoAt(0x20) && checkLogoAt(0x30);
}

class MBC1 extends MBC {
    constructor(cpu, romData, options = {}) {
        super(cpu, romData, { hasBattery: options.hasBattery ?? (romData[0x0147] === 0x03) });

        const headerRamSize = getRamSizeBytes(romData[0x0149]);
        this.ram = new Uint8Array(headerRamSize);
        this.isMulticart = isMbc1Multicart(romData);
        this.romBankLow = 1;  // 5-bit register (0x2000-0x3FFF)
        this.secondaryBank = 0; // 2-bit register (0x4000-0x5FFF)
        this.ramEnabled = false;
        this.mode = 0; // 0 = simple ROM banking, 1 = advanced ROM/RAM banking
        this._totalBanks = Math.max(1, Math.floor(this.rom.length / 0x4000));
        this._shift = this.isMulticart ? 4 : 5;
        this._lowMask = this.isMulticart ? 0x0F : 0x1F;
        this._romBank0Offset = 0;
        this._romBank1Offset = 0;
        this._ramBankOffset = 0;
        this._updateOffsets();

        this.LoadSRAM();
    }

    _updateOffsets() {
        const bank0 = this.mode === 1 ? ((this.secondaryBank << this._shift) % this._totalBanks) : 0;
        const bank1 = ((this.secondaryBank << this._shift) | (this.romBankLow & this._lowMask)) % this._totalBanks;
        this._romBank0Offset = bank0 * 0x4000;
        this._romBank1Offset = bank1 * 0x4000;
        this._ramBankOffset = this.ram.length > 0
            ? (((this.mode === 1 ? this.secondaryBank : 0) * 0x2000) % this.ram.length)
            : 0;
    }

    // Backwards-compatible getters for debugging
    get romBank() {
        if (this.isMulticart) {
            return ((this.secondaryBank << 4) | (this.romBankLow & 0x0F)) & 0x3F;
        }
        return ((this.secondaryBank << 5) | this.romBankLow) & 0x7F;
    }

    get ramBank() {
        return this.mode === 1 ? this.secondaryBank : 0;
    }

    HandleWrite(address, value) {
        if (address < 0x2000) { // RAM Enable
            this.ramEnabled = (value & 0x0F) === 0x0A;
        }
        else if (address < 0x4000) { // ROM Bank Number (lower 5 bits)
            const bank = value & 0x1F;
            this.romBankLow = bank === 0 ? 1 : bank;
            this._updateOffsets();
        }
        else if (address < 0x6000) { // RAM Bank or ROM Bank upper 2 bits
            this.secondaryBank = value & 0x03;
            this._updateOffsets();
        }
        else if (address < 0x8000) { // Banking Mode Select
            this.mode = value & 1;
            this._updateOffsets();
        }
    }

    ReadRom(address) {
        return address < 0x4000
            ? this.rom[this._romBank0Offset + address]
            : this.rom[this._romBank1Offset + (address - 0x4000)];
    }

    ReadRam(address) {
        if (!this.ramEnabled || this.ram.length === 0) {
            return 0xFF;
        }
        return this.ram[this._ramBankOffset + (address - 0xA000)];
    }

    WriteRam(address, value) {
        if (!this.ramEnabled || this.ram.length === 0) {
            return;
        }
        this.ram[this._ramBankOffset + (address - 0xA000)] = value;
        this._scheduleSave();
    }

    GetState() {
        return {
            type: 'MBC1',
            ram: this.ram ? new Uint8Array(this.ram) : null,
            romBankLow: this.romBankLow,
            secondaryBank: this.secondaryBank,
            ramEnabled: this.ramEnabled,
            mode: this.mode
        };
    }

    LoadState(state) {
        if (!state)
            return;

        this._cancelPendingSave();

        if (state.ram && this.ram) {
            this.ram.set(state.ram.subarray(0, this.ram.length));
        }

        this.romBankLow = state.romBankLow ?? 1;
        this.secondaryBank = state.secondaryBank ?? 0;
        this.ramEnabled = Boolean(state.ramEnabled);
        this.mode = state.mode ?? 0;
        this._updateOffsets();
    }
}

class MBC2 extends MBC {
    constructor(cpu, romData, options = {}) {
        const type = romData[0x0147];
        super(cpu, romData, { hasBattery: options.hasBattery ?? (type === 0x06) });

        // Built-in 512 x 4-bit RAM (stored in lower nibble of each byte)
        this.ram = new Uint8Array(512);
        this.romBank = 1;
        this.ramEnabled = false;
        this._totalBanks = Math.max(1, Math.floor(this.rom.length / 0x4000));
        this._romBank1Offset = (1 % this._totalBanks) * 0x4000;

        this.LoadSRAM();
    }

    HandleWrite(address, value) {
        if (address < 0x4000) {
            // Bit 8 selects between RAM enable (0) and ROM bank select (1)
            if ((address & 0x0100) === 0) {
                this.ramEnabled = (value & 0x0F) === 0x0A;
            }
            else {
                const bank = value & 0x0F;
                this.romBank = bank === 0 ? 1 : bank;
                this._romBank1Offset = (this.romBank % this._totalBanks) * 0x4000;
            }
        }
    }

    ReadRom(address) {
        return address < 0x4000
            ? this.rom[address]
            : this.rom[this._romBank1Offset + (address - 0x4000)];
    }

    ReadRam(address) {
        if (!this.ramEnabled) {
            return 0xFF;
        }

        const idx = (address - 0xA000) & 0x01FF;

        return 0xF0 | (this.ram[idx] & 0x0F);
    }

    WriteRam(address, value) {
        if (!this.ramEnabled) {
            return;
        }

        const idx = (address - 0xA000) & 0x01FF;
        this.ram[idx] = value & 0x0F;
        this._scheduleSave();
    }

    GetState() {
        return {
            type: 'MBC2',
            ram: new Uint8Array(this.ram),
            romBank: this.romBank,
            ramEnabled: this.ramEnabled
        };
    }

    LoadState(state) {
        if (!state) return;
        this._cancelPendingSave();
        if (state.ram && this.ram) {
            this.ram.set(state.ram.subarray(0, this.ram.length));
        }
        this.romBank = state.romBank ?? 1;
        this.ramEnabled = Boolean(state.ramEnabled);
        this._romBank1Offset = (this.romBank % this._totalBanks) * 0x4000;
    }
}

class MBC3 extends MBC {
    constructor(cpu, romData, options = {}) {
        const type = romData[0x0147];
        const hasBattery = options.hasBattery ?? (type === 0x0F || type === 0x10 || type === 0x13);
        super(cpu, romData, { hasBattery });

        const headerRamSize = getRamSizeBytes(romData[0x0149]);
        this.ram = new Uint8Array(Math.max(headerRamSize, 0));
        this.romBank = 1;
        this.ramOrRtcSelect = 0; // 0x00-0x03 = RAM bank, 0x08-0x0C = RTC register
        this.ramRtcEnabled = false;
        this._totalBanks = Math.max(1, Math.floor(this.rom.length / 0x4000));
        this._romBank1Offset = (1 % this._totalBanks) * 0x4000;
        this._ramBankOffset = 0;

        // Real-Time Clock (RTC) state
        this.rtc = {
            seconds: 0,
            minutes: 0,
            hours: 0,
            dayLow: 0,
            dayHigh: 0 // bit 0 = day bit 8, bit 6 = halt, bit 7 = day carry
        };
        this.latchedRtc = { ...this.rtc };
        this.latchState = 0xFF;
        this.lastRtcTimestamp = Date.now();

        this.LoadSRAM();
    }

    get ramBank() {
        return this.ramOrRtcSelect & 0x03;
    }

    _updateRtc() {
        const now = Date.now();
        // If halted (bit 6 set), just move baseline forward
        if (this.rtc.dayHigh & 0x40) {
            this.lastRtcTimestamp = now;
            return;
        }

        const elapsedSeconds = Math.floor((now - this.lastRtcTimestamp) / 1000);
        if (elapsedSeconds <= 0) {
            return;
        }
        this.lastRtcTimestamp += elapsedSeconds * 1000;

        let totalSeconds = this.rtc.seconds + elapsedSeconds;
        this.rtc.seconds = totalSeconds % 60;
        let carry = Math.floor(totalSeconds / 60);

        if (carry > 0) {
            let totalMinutes = this.rtc.minutes + carry;
            this.rtc.minutes = totalMinutes % 60;
            carry = Math.floor(totalMinutes / 60);
        }

        if (carry > 0) {
            let totalHours = this.rtc.hours + carry;
            this.rtc.hours = totalHours % 24;
            carry = Math.floor(totalHours / 24);
        }

        if (carry > 0) {
            let days = this.rtc.dayLow | ((this.rtc.dayHigh & 0x01) << 8);
            days += carry;
            if (days > 511) {
                days %= 512;
                this.rtc.dayHigh |= 0x80; // Set day counter carry flag
            }
            this.rtc.dayLow = days & 0xFF;
            this.rtc.dayHigh = (this.rtc.dayHigh & 0xFE) | ((days >> 8) & 0x01);
        }
    }

    _getExtraSaveData() {
        this._updateRtc();
        return {
            rtc: { ...this.rtc },
            lastRtcTimestamp: this.lastRtcTimestamp
        };
    }

    _loadExtraSaveData(extra) {
        if (extra.rtc) {
            this.rtc = { ...this.rtc, ...extra.rtc };
            this.latchedRtc = { ...this.rtc };
        }
        if (typeof extra.lastRtcTimestamp === 'number') {
            this.lastRtcTimestamp = extra.lastRtcTimestamp;
        }
    }

    HandleWrite(address, value) {
        if (address < 0x2000) { // RAM and Timer Enable
            this.ramRtcEnabled = (value & 0x0F) === 0x0A;
        } else if (address < 0x4000) { // ROM Bank Number (7 bits, 0 maps to 1)
            const bank = value & 0x7F;
            this.romBank = bank === 0 ? 1 : bank;
            this._romBank1Offset = (this.romBank % this._totalBanks) * 0x4000;
        } else if (address < 0x6000) { // RAM Bank (0x00-0x03) or RTC Register Select (0x08-0x0C)
            this.ramOrRtcSelect = value;
            if (value <= 0x03 && this.ram.length > 0) {
                this._ramBankOffset = (value * 0x2000) % this.ram.length;
            }
        } else if (address < 0x8000) { // Latch Clock Data (0x00 then 0x01)
            if (this.latchState === 0x00 && value === 0x01) {
                this._updateRtc();
                this.latchedRtc = { ...this.rtc };
            }
            this.latchState = value;
        }
    }

    ReadRom(address) {
        return address < 0x4000
            ? this.rom[address]
            : this.rom[this._romBank1Offset + (address - 0x4000)];
    }

    ReadRam(address) {
        if (!this.ramRtcEnabled) {
            return 0xFF;
        }
        if (this.ramOrRtcSelect <= 0x03) {
            if (this.ram.length === 0) return 0xFF;
            return this.ram[this._ramBankOffset + (address - 0xA000)];
        }
        switch (this.ramOrRtcSelect) {
            case 0x08: return this.latchedRtc.seconds;
            case 0x09: return this.latchedRtc.minutes;
            case 0x0A: return this.latchedRtc.hours;
            case 0x0B: return this.latchedRtc.dayLow;
            case 0x0C: return this.latchedRtc.dayHigh;
            default:   return 0xFF;
        }
    }

    WriteRam(address, value) {
        if (!this.ramRtcEnabled) {
            return;
        }
        if (this.ramOrRtcSelect <= 0x03) {
            if (this.ram.length === 0) return;
            const ramAddress = ((this.ramOrRtcSelect * 0x2000) + (address - 0xA000)) % this.ram.length;
            this.ram[ramAddress] = value;
            this._scheduleSave();
            return;
        }
        this._updateRtc();
        switch (this.ramOrRtcSelect) {
            case 0x08: this.rtc.seconds = value & 0x3F; break;
            case 0x09: this.rtc.minutes = value & 0x3F; break;
            case 0x0A: this.rtc.hours   = value & 0x1F; break;
            case 0x0B: this.rtc.dayLow  = value & 0xFF; break;
            case 0x0C:
                this.rtc.dayHigh = value & 0xC1;
                this.lastRtcTimestamp = Date.now();
                break;
            default:
                return;
        }
        this._scheduleSave();
    }

    GetState() {
        this._updateRtc();
        return {
            type: 'MBC3',
            ram: this.ram ? new Uint8Array(this.ram) : null,
            romBank: this.romBank,
            ramOrRtcSelect: this.ramOrRtcSelect,
            ramRtcEnabled: this.ramRtcEnabled,
            rtc: { ...this.rtc },
            latchedRtc: { ...this.latchedRtc },
            latchState: this.latchState,
            lastRtcTimestamp: this.lastRtcTimestamp
        };
    }

    LoadState(state) {
        if (!state) return;
        this._cancelPendingSave();
        if (state.ram && this.ram) {
            this.ram.set(state.ram.subarray(0, this.ram.length));
        }
        this.romBank = state.romBank ?? 1;
        this.ramOrRtcSelect = state.ramOrRtcSelect ?? 0;
        this.ramRtcEnabled = Boolean(state.ramRtcEnabled);
        this._romBank1Offset = (this.romBank % this._totalBanks) * 0x4000;
        this._ramBankOffset = (this.ramOrRtcSelect <= 0x03 && this.ram.length > 0)
            ? ((this.ramOrRtcSelect * 0x2000) % this.ram.length)
            : 0;
        if (state.rtc) this.rtc = { ...this.rtc, ...state.rtc };
        if (state.latchedRtc) this.latchedRtc = { ...this.latchedRtc, ...state.latchedRtc };
        this.latchState = state.latchState ?? 0xFF;
        this.lastRtcTimestamp = state.lastRtcTimestamp ?? Date.now();
    }
}

class MBC5 extends MBC {
    constructor(cpu, romData, options = {}) {
        const type = romData[0x0147];
        const hasBattery = options.hasBattery ?? (type === 0x1B || type === 0x1E);
        super(cpu, romData, { hasBattery });

        const headerRamSize = getRamSizeBytes(romData[0x0149]);
        this.ram = new Uint8Array(Math.max(headerRamSize, 0));
        this.romBank = 1; // 9-bit ROM bank (0..511); bank 0 IS allowed on MBC5
        this.ramBank = 0; // 4-bit RAM bank (0..15)
        this.ramEnabled = false;
        this._totalBanks = Math.max(1, Math.floor(this.rom.length / 0x4000));
        this._romBank1Offset = (1 % this._totalBanks) * 0x4000;
        this._ramBankOffset = 0;

        this.LoadSRAM();
    }

    HandleWrite(address, value) {
        if (address < 0x2000) { // RAM Enable
            this.ramEnabled = (value & 0x0F) === 0x0A;
        } else if (address < 0x3000) { // Lower 8 bits of ROM bank number
            this.romBank = (this.romBank & 0x100) | value;
            this._romBank1Offset = (this.romBank % this._totalBanks) * 0x4000;
        } else if (address < 0x4000) { // 9th bit (MSB) of ROM bank number
            this.romBank = (this.romBank & 0x0FF) | ((value & 0x01) << 8);
            this._romBank1Offset = (this.romBank % this._totalBanks) * 0x4000;
        } else if (address < 0x6000) { // RAM Bank Number (4 bits)
            this.ramBank = value & 0x0F;
            if (this.ram.length > 0) {
                this._ramBankOffset = (this.ramBank * 0x2000) % this.ram.length;
            }
        }
    }

    ReadRom(address) {
        return address < 0x4000
            ? this.rom[address]
            : this.rom[this._romBank1Offset + (address - 0x4000)];
    }

    ReadRam(address) {
        if (!this.ramEnabled || this.ram.length === 0) {
            return 0xFF;
        }
        return this.ram[this._ramBankOffset + (address - 0xA000)];
    }

    WriteRam(address, value) {
        if (!this.ramEnabled || this.ram.length === 0) {
            return;
        }
        this.ram[this._ramBankOffset + (address - 0xA000)] = value;
        this._scheduleSave();
    }

    GetState() {
        return {
            type: 'MBC5',
            ram: this.ram ? new Uint8Array(this.ram) : null,
            romBank: this.romBank,
            ramBank: this.ramBank,
            ramEnabled: this.ramEnabled
        };
    }

    LoadState(state) {
        if (!state) return;
        this._cancelPendingSave();
        if (state.ram && this.ram) {
            this.ram.set(state.ram.subarray(0, this.ram.length));
        }
        this.romBank = state.romBank ?? 1;
        this.ramBank = state.ramBank ?? 0;
        this.ramEnabled = Boolean(state.ramEnabled);
        this._romBank1Offset = (this.romBank % this._totalBanks) * 0x4000;
        this._ramBankOffset = this.ram.length > 0 ? ((this.ramBank * 0x2000) % this.ram.length) : 0;
    }
}

class ROM_ONLY extends MBC {
    constructor(cpu, romData) {
        super(cpu, romData);
    }

    HandleWrite(address, value) {
        // ROM is not writable, so this does nothing.
    }

    ReadRom(address) {
        if (!this.rom || address < 0 || address >= this.rom.length) {
            return 0xFF;
        }
        return this.rom[address];
    }

    ReadRam(address) {
        // This cartridge type has no external RAM.
        return 0xFF;
    }

    WriteRam(address, value) {
        // No RAM to write to.
    }

    GetState() {
        return { type: 'ROM_ONLY', ram: null };
    }

    LoadState() { }
}
