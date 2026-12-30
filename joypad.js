class Joypad {
    constructor(cpu) {
        this.cpu = cpu;
        this.previousState = 0xFF; // All buttons up
        this.actionBits = 0x0F;    // Cached active-low action button state
        this.directionBits = 0x0F; // Cached active-low direction button state

        this.RegisterBindings();
    }

    RegisterBindings() {
        // Action buttons (Game Boy physical layout: A on right, B on bottom)
        Input.RegisterAction("GB_A", [
            { type: "key", code: KEY_A },
            { type: "gamepad", code: "FACE_RIGHT" }
        ]);
        Input.RegisterAction("GB_B", [
            { type: "key", code: KEY_Z },
            { type: "gamepad", code: "FACE_DOWN" }
        ]);
        Input.RegisterAction("GB_SELECT", [
            { type: "key", code: KEY_SPACE },
            { type: "gamepad", code: "BACK" }
        ]);
        Input.RegisterAction("GB_START", [
            { type: "key", code: KEY_ENTER },
            { type: "gamepad", code: "START" }
        ]);

        // Direction buttons (D-pad and left analog stick)
        Input.RegisterAction("GB_RIGHT", [
            { type: "key", code: KEY_RIGHT },
            { type: "gamepad", code: "DPAD_RIGHT" },
            { type: "gamepad", code: "LS_RIGHT" }
        ]);
        Input.RegisterAction("GB_LEFT", [
            { type: "key", code: KEY_LEFT },
            { type: "gamepad", code: "DPAD_LEFT" },
            { type: "gamepad", code: "LS_LEFT" }
        ]);
        Input.RegisterAction("GB_UP", [
            { type: "key", code: KEY_UP },
            { type: "gamepad", code: "DPAD_UP" },
            { type: "gamepad", code: "LS_UP" }
        ]);
        Input.RegisterAction("GB_DOWN", [
            { type: "key", code: KEY_DOWN },
            { type: "gamepad", code: "DPAD_DOWN" },
            { type: "gamepad", code: "LS_DOWN" }
        ]);
    }

    PollInput() {
        let action = 0x0F;
        if (Input.GetAction("GB_A"))      action &= ~0x01;
        if (Input.GetAction("GB_B"))      action &= ~0x02;
        if (Input.GetAction("GB_SELECT")) action &= ~0x04;
        if (Input.GetAction("GB_START"))  action &= ~0x08;
        this.actionBits = action;

        let dir = 0x0F;
        if (Input.GetAction("GB_RIGHT")) dir &= ~0x01;
        if (Input.GetAction("GB_LEFT"))  dir &= ~0x02;
        if (Input.GetAction("GB_UP"))    dir &= ~0x04;
        if (Input.GetAction("GB_DOWN"))  dir &= ~0x08;
        this.directionBits = dir;
    }

    Update() {
        // P1 register is at 0xFF00
        let p1 = this.cpu.memory[0xFF00];
        
        // Start with the current selection bits (4 and 5) and set input bits to high (unpressed)
        let p1Input = 0x0F;

        // Bit 5: Action buttons (0=selected)
        if ((p1 & 0x20) === 0) {
            p1Input &= this.actionBits;
        }

        // Bit 4: Direction buttons (0=selected)
        if ((p1 & 0x10) === 0) {
            p1Input &= this.directionBits;
        }

        // If any button bit changed from 1 (unpressed) to 0 (pressed), request an interrupt
        const newlyPressed = this.previousState & (~p1Input);
        if (newlyPressed !== 0) {
            this.cpu.RequestInterrupt(this.cpu.INT.JOYPAD);
        }
        this.previousState = p1Input;

        // Combine selection bits with input bits and write back to memory
        // Unused bits 7 and 6 are kept high.
        this.cpu.memory[0xFF00] = (p1 & 0x30) | p1Input | 0xC0;
    }

    GetState() {
        return {
            previousState: this.previousState,
            actionBits: this.actionBits,
            directionBits: this.directionBits
        };
    }

    LoadState(state) {
        if (!state) return;
        this.previousState = state.previousState ?? 0xFF;
        this.actionBits = state.actionBits ?? 0x0F;
        this.directionBits = state.directionBits ?? 0x0F;
    }
}
