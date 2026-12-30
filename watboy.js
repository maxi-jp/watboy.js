// GameBoy CPU Manual https://news.ycombinator.com/item?id=19663009
// test rooms https://github.com/retrio/gb-test-roms
// instruction set https://www.pastraiser.com/cpu/gameboy/gameboy_opcodes.html


var canvas = /** @type {HTMLCanvasElement} */(null);
var ctx = /** @type {CanvasRenderingContext2D} */(null);

var continousRun = true;
var showFPS = true;
var audioEnabled = true;
var canvasScale = 1;
var isRewinding = false;
var isFastForwarding = false;
const FAST_FORWARD_MULTIPLIER = 3;

var romInput = null;

const gameboy = new GameBoy();

// updateDebugData stub function (only if debugData.js was not loaded)
if (typeof updateDebugData !== 'function') {
    globalThis.updateDebugData = function () { };
}

var requestAnimationFrameID = -1;

const GB_FRAME_TIME = 1 / 59.7275; // ~0.01674 ms per frame
var globalDT;
var time = 0,
    fps = 0,
    framesAcum = 0,
    acumDelta = 0;
    acumAux = 0;

function Init() {
    canvas = document.getElementById("myCanvas");
    ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;

    // options
    document.getElementById("showFPS")?.addEventListener("change", (evt) => {
        showFPS = evt.target.checked;
    });

    document.getElementById("enableAudio")?.addEventListener("change", (evt) => {
        audioEnabled = evt.target.checked;
        gameboy.SetAudioEnabled(audioEnabled);
    });

    // canvas scale inputs
    const scaleRadios = document.getElementsByName("scale");
    scaleRadios.forEach((element) => {
        element.addEventListener('change', (ev) => {
            canvasScale = parseInt(ev.target.value);
            updateCanvasScale();
        });
    });

    // color palettes inputs
    const rad = document.getElementsByName("pallete");
    rad.forEach((element) => {
        element.addEventListener('change', (ev) => {
            const paletteId = parseInt(ev.target.id.split("palette")[1]);
            gameboy.SetColorPallete(paletteId - 1);
        });
    });

    // input setup
    Input.SetupKeyboardEvents();
    Input.SetupMouseEvents(canvas);
    Input.SetupGamepadEvents();

    // Quick save / quick load shortcuts
    Input.RegisterAction('QUICK_SAVE', [
        { type: 'key', code: KEY_E },
        { type: 'gamepad', code: 'RB' }
    ]);
    Input.RegisterAction('QUICK_LOAD', [
        { type: 'key', code: KEY_Q },
        { type: 'gamepad', code: 'LB' }
    ]);
    Input.RegisterAction('REWIND', [
        { type: 'key', code: KEY_R },
        { type: 'gamepad', code: 'LT' }
    ]);
    Input.RegisterAction('FAST_FORWARD', [
        { type: 'key', code: KEY_F },
        { type: 'gamepad', code: 'RT' }
    ]);

    gameboy.Initialize(canvas, ctx);

    updateDebugData();

    // load BIOS file
    /*loadBIOS('./bios.gb', () => {
        Start();
        Loop();
    });*/
    // room input field
    romInput = document.getElementById('fileInput');
    romInput.addEventListener('change', (event) => loadROM(event.target.files[0], () => {
        if (requestAnimationFrameID !== -1)
            cancelAnimationFrame(requestAnimationFrameID);

        Start();
        // setInterval(Loop, 1);
        requestAnimationFrameID = requestAnimationFrame(Loop);
    }));

    document.getElementById('exportSaveBtn')?.addEventListener('click', () => {
        const exported = gameboy.ExportSave();
        if (!exported) {
            return;
        }
        const blob = new Blob([exported.data], { type: 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = exported.filename;
        a.click();
        URL.revokeObjectURL(url);
    });

    document.getElementById('importSaveInput')?.addEventListener('change', (event) => {
        const file = event.target.files[0];
        if (!file) {
            return;
        }
        const reader = new FileReader();
        reader.onload = (e) => {
            const data = new Uint8Array(e.target.result);
            if (gameboy.romLoaded) {
                gameboy.cpu.MBC?._cancelPendingSave?.();
                gameboy.LoadRom(gameboy.romLoaded);
                gameboy.ImportSave(data);
                Start();
                updateDebugData();
            }
            else if (gameboy.ImportSave(data)) {
                updateDebugData();
            }
            event.target.value = '';
        };
        reader.readAsArrayBuffer(file);
    });

    function showStateFeedback(msg) {
        if (typeof debugData !== 'undefined') {
            debugData.stateMessage = msg;
            setTimeout(() => {
                if (debugData.stateMessage === msg) {
                    debugData.stateMessage = null;
                    updateDebugData();
                }
            }, 3000);
        }
        updateDebugData();
    }

    function quickSaveState() {
        if (!gameboy.romLoaded) return;
        const res = gameboy.SaveStateToStorage();
        showStateFeedback(res.ok ? 'state saved!' : res.error);
    }

    function quickLoadState() {
        if (!gameboy.romLoaded) return;
        const res = gameboy.LoadStateFromStorage();
        showStateFeedback(res.ok ? 'state loaded!' : res.error);
    }

    window.quickSaveState = quickSaveState;
    window.quickLoadState = quickLoadState;

    document.getElementById('saveStateBtn')?.addEventListener('click', quickSaveState);
    document.getElementById('loadStateBtn')?.addEventListener('click', quickLoadState);

    document.getElementById('exportStateBtn')?.addEventListener('click', () => {
        const exported = gameboy.ExportSaveStateFile();
        if (!exported) return;
        const blob = new Blob([exported.data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = exported.filename;
        a.click();
        URL.revokeObjectURL(url);
        showStateFeedback('state downloaded!');
    });

    document.getElementById('importStateInput')?.addEventListener('change', (event) => {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            const res = gameboy.ImportSaveStateFile(e.target.result);
            if (!res.ok) {
                alert(res.error);
                showStateFeedback(res.error);
            } else {
                showStateFeedback('state loaded from file!');
            }
            event.target.value = '';
        };
        reader.readAsText(file);
    });
}

function Start() {
    // start the timer
    time = performance.now();
    framesAcum = 0;
}

function Loop(currentTime) {
    requestAnimationFrameID = requestAnimationFrame(Loop);

    // compute FPS
    let deltaTime = (currentTime - time) / 1000;
    globalDT = deltaTime;
    time = currentTime;

    framesAcum++;
    acumDelta += deltaTime;
    acumAux += deltaTime;

    if (acumAux >= 1) {
        fps = framesAcum;
        framesAcum = 0;
        acumAux -= 1;
    }

    if (deltaTime > 1)
        return;

    // Prevent spiral-of-death catch-up loops if a frame runs slow
    if (acumDelta > GB_FRAME_TIME * 3)
        acumDelta = GB_FRAME_TIME * 3;

    if (Input.IsKeyDown(KEY_S))
        continousRun = !continousRun;

    if (Input.GetActionDown('QUICK_SAVE') && window.quickSaveState)
        window.quickSaveState();

    if (Input.GetActionDown('QUICK_LOAD') && window.quickLoadState)
        window.quickLoadState();

    const wasFastForwarding = isFastForwarding;
    isRewinding = Input.GetAction('REWIND');
    isFastForwarding = !isRewinding && Input.GetAction('FAST_FORWARD');

    // Prevent the ~340ms worklet ring buffer backlog from lingering after fast-forward
    if (wasFastForwarding && !isFastForwarding && gameboy.apu) {
        gameboy.apu.ClearBuffer();
    }

    while (acumDelta >= GB_FRAME_TIME) {
        if (isRewinding) {
            if (gameboy.RewindStep()) {
                updateDebugData();
            }
        }
        else if (isFastForwarding && continousRun) {
            for (let i = 0; i < FAST_FORWARD_MULTIPLIER; i++) {
                gameboy.RunFrame();
            }
            if (gameboy.apu) {
                gameboy.apu.ClearBuffer();
            }
            updateDebugData();
        }
        else if (continousRun || Input.IsKeyDown(KEY_D)) {
            // Update the emulators state
            Update();
        }
        acumDelta -= GB_FRAME_TIME;
    }

    // Draw logic
    Draw(ctx);

    // reset input data ---
    Input.PostUpdate();
}

function Update() {
    gameboy.RunFrame();

    updateDebugData();
}

function Draw(/** @type {CanvasRenderingContext2D} */ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    gameboy.GPURender();

    if (showFPS)
        DrawStats(ctx);

    if (isRewinding) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
        ctx.fillRect(canvas.width - 66, 2, 64, 18);
        ctx.fillStyle = "#5b8cff";
        ctx.textAlign = "right";
        ctx.font = "bold 11px monospace";
        ctx.fillText("<< REWIND", canvas.width - 6, 15);
    }
    else if (isFastForwarding) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
        ctx.fillRect(canvas.width - 62, 2, 60, 18);
        ctx.fillStyle = "#3ddc84";
        ctx.textAlign = "right";
        ctx.font = "bold 11px monospace";
        ctx.fillText(`FF >> ${FAST_FORWARD_MULTIPLIER}x`, canvas.width - 6, 15);
    }
}

function DrawStats(ctx) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
    ctx.fillRect(0, 0, 128, 32);

    ctx.fillStyle = "white";
    ctx.textAlign = "start";
    ctx.font = "bold 10px monospace";

    ctx.fillText(`FPS: ${fps}`, 2, 8);
    ctx.fillText(`FPS (dt): ${(1 / globalDT).toFixed(2)}`, 2, 18);
    ctx.fillText(`deltaTime (ms): ${(globalDT * 1000).toFixed(2)}`, 2, 28);
}

async function loadBIOS(BIOSPath, onload) {
    try {
        const response = await fetch(BIOSPath);

        if (!response.ok) {
            throw new Error(`Failed to fetch BIOS file: ${response.statusText}`);
        }

        // Read the binary data
        const biosArrayBuffer = await response.arrayBuffer();
        const biosData = new Uint8Array(biosArrayBuffer);

        if (biosData.length < 0x00FF) {
            console.error("BIOS file is too small");
            return;
        }

        gameboy.cpu.loadBIOS(biosData);

        onload();
    }
    catch (error) {
        console.error(`Failed to load BIOS: ${error.message}`);
    }
}

function loadROM(file, onload) {
    const reader = new FileReader();
    reader.onload = function(e) {
        const romData = new Uint8Array(e.target.result);
        if (romData.length < 0x0100) {
            console.error("ROM is too small");
            return;
        }
        gameboy.LoadRom(romData);
        onload();
    };
    reader.readAsArrayBuffer(file);
}

function updateCanvasScale() {
    canvas.classList.remove('scale-1x', 'scale-2x', 'scale-3x', 'scale-4x');
    
    canvas.classList.add(`scale-${canvasScale}x`);
}

const cartridgeHeaderAdress = [0x100, 0x14F];
const cartridgeNLogoAdress = [0x104, 0x133];
const cartridgeNameAdress = [0x134 , 0x143];
const cartridgeRegionAdress = 0x14a;
const cartridgeGBorSGBAdress = 0x146; // 0x80 = GB, 0x03 = SGB
const cartridgeTypeAddress = 0x147;
const romSizeTypeAdress = 0x148;
const ramSizeTypeAdress = 0x149;
const destinationCodeAdress = 0x14A; // 0x00 = Japanese, 0x01 = Non-Japanese
const oldLicenseeCodeAdress = 0x14B;
const maskROMVersionNumberAdress = 0x14C;
const headerChecksumAdress = 0x14D;
const globalChecksumAdress = [0x14E, 0x14F];

window.addEventListener('load', Init);

// Flush any debounced battery SRAM save before the tab closes or hides
const flushPendingBatterySave = () => {
    if (gameboy && gameboy.cpu && gameboy.cpu.MBC && gameboy.cpu.MBC.FlushPendingSave) {
        gameboy.cpu.MBC.FlushPendingSave();
    }
};
window.addEventListener('pagehide', flushPendingBatterySave);
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
        flushPendingBatterySave();
    }
});