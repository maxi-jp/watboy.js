
const debugData = {
    serial: null,
    registers: {
        a: null,
        b: null,
        c: null,
        d: null,
        e: null,
        f: null,
        h: null,
        l: null,
        sp: null,
        pc: null,
    },
    flags: {
        ie: null
    },
    lastInstruction: null,
    saveStatus: null,
    stateStatus: null,
    stateMessage: null
}

function InitDebugData() {
    // get html debug element references
    debugData.serial = document.querySelector('#serial > span');
    debugData.saveStatus = document.getElementById('save_status');
    debugData.stateStatus = document.getElementById('state_status');
    for (const prop in debugData.registers) {
        debugData.registers[prop] = document.getElementById(`reg_${prop}`);
    }
    for (const prop in debugData.flags) {
        debugData.flags[prop] = document.getElementById(`flags_${prop}`);
    }
    debugData.lastInstruction = document.getElementById('last_inst');
}

function updateDebugData() {
    if (gameboy.cpu.serialBuffer !== '') {
        if (debugData.serial.innerText !== gameboy.cpu.serialBuffer)
            debugData.serial.classList.add('red');
        else
            debugData.serial.classList.remove('red');
        debugData.serial.innerText = gameboy.cpu.serialBuffer;
    }
    else if (debugData.serial.classList.contains('red'))
        debugData.serial.classList.remove('red');

    for (const prop in debugData.registers) {
        const val = gameboy.cpu.registers[prop.toUpperCase()];
        const newStr = `0x${val.toString(16)} (${val})`;

        if (debugData.registers[prop].innerText !== newStr)
            debugData.registers[prop].classList.add('red');
        else
            debugData.registers[prop].classList.remove('red');
        
        debugData.registers[prop].innerText = newStr;
    }
    
    debugData.flags.ie.innerText = gameboy.cpu.interruptsEnabled;
    
    const newOpcode = `${gameboy.cpu.lastOpcodeHandlerName} (0x${gameboy.cpu.memory[gameboy.cpu.registers.lastPC].toString(16)})`;
    if (debugData.lastInstruction.innerText !== newOpcode)
        debugData.lastInstruction.classList.add('red');
    else
        debugData.lastInstruction.classList.remove('red');
    debugData.lastInstruction.innerText = newOpcode;

    if (debugData.saveStatus) {
        const mbc = gameboy.cpu.MBC;
        const canSave = Boolean(mbc && mbc.hasBattery && mbc.ram && mbc.ram.length > 0);
        let saveText = 'no ROM loaded';
        if (mbc) {
            if (!mbc.hasBattery) {
                saveText = 'none (no battery)';
            } else if (typeof localStorage !== 'undefined' && mbc.saveKey && localStorage.getItem(mbc.saveKey) !== null) {
                saveText = `found (${mbc.saveKey})`;
            } else {
                saveText = `not saved yet (${mbc.saveKey})`;
            }
        }
        debugData.saveStatus.innerText = saveText;

        const exportBtn = document.getElementById('exportSaveBtn');
        const importInput = document.getElementById('importSaveInput');
        const importLabel = document.getElementById('importSaveLabel');
        if (exportBtn) exportBtn.disabled = !canSave;
        if (importInput) importInput.disabled = !canSave;
        if (importLabel) importLabel.classList.toggle('disabled', !canSave);
    }

    if (debugData.stateStatus) {
        const hasRom = Boolean(gameboy.romLoaded && gameboy.cpu.MBC);
        const stateInfo = hasRom ? gameboy.GetSaveStateInfo() : null;
        let stateText = 'no ROM loaded';
        if (hasRom) {
            if (debugData.stateMessage) {
                stateText = debugData.stateMessage;
            } else if (stateInfo && stateInfo.exists) {
                const when = stateInfo.timestamp ? new Date(stateInfo.timestamp).toLocaleTimeString() : 'saved';
                stateText = `saved (${when})`;
            } else {
                stateText = 'none';
            }
        }
        debugData.stateStatus.innerText = stateText;

        const saveStateBtn = document.getElementById('saveStateBtn');
        const loadStateBtn = document.getElementById('loadStateBtn');
        const exportStateBtn = document.getElementById('exportStateBtn');
        const importStateInput = document.getElementById('importStateInput');
        const importStateLabel = document.getElementById('importStateLabel');
        const hasSavedState = Boolean(stateInfo && stateInfo.exists);

        if (saveStateBtn) saveStateBtn.disabled = !hasRom;
        if (loadStateBtn) loadStateBtn.disabled = !hasRom || !hasSavedState;
        if (exportStateBtn) exportStateBtn.disabled = !hasRom;
        if (importStateInput) importStateInput.disabled = !hasRom;
        if (importStateLabel) importStateLabel.classList.toggle('disabled', !hasRom);
    }
}

window.addEventListener('load', InitDebugData);