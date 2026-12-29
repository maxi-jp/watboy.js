// ============================================================
// Input System (ported from spark.js)
// Keyboard/mouse/gamepad constants, the abstract Input namespace
// (actions, axes, rumble), and virtual controls registration.
// Globals provided: KEY_*, gamepadMapping, Input
// ============================================================

// #region Keyboard key ids
const KEY_LEFT   = 37;
const KEY_UP     = 38;
const KEY_RIGHT  = 39;
const KEY_DOWN   = 40;
const KEY_ENTER  = 13;
const KEY_PAUSE  = 19;
const KEY_SPACE  = 32;
const KEY_ESCAPE = 27;
const KEY_LSHIFT = 16;
const KEY_LCTRL  = 17;
const KEY_TAB    = 9;

const KEY_Q = 81, KEY_W = 87, KEY_E = 69, KEY_R = 82, KEY_T = 84, KEY_Y = 89, KEY_U = 85, KEY_I = 73, KEY_O = 79, KEY_P = 80;
const KEY_A = 65, KEY_S = 83, KEY_D = 68, KEY_F = 70, KEY_G = 71, KEY_H = 72, KEY_J = 74, KEY_K = 75, KEY_L = 76, KEY_Ñ = 192;
const KEY_Z = 90, KEY_X = 88, KEY_C = 67, KEY_V = 86, KEY_B = 66, KEY_N = 78, KEY_M = 77;

const KEY_0 = 48;
const KEY_1 = 49;
const KEY_2 = 50;
const KEY_3 = 51;
const KEY_4 = 52;
const KEY_5 = 53;
const KEY_6 = 54;
const KEY_7 = 55;
const KEY_8 = 56;
const KEY_9 = 57;
// #endregion

// #region Gamepad button IDs
const directions = ["UP", "DOWN", "LEFT", "RIGHT"];

const gamepadMapping = {
    xbox: {
        buttons: {
            FACE_DOWN: 0,  // BUTTON_A
            FACE_RIGHT: 1, // BUTTON_B
            FACE_LEFT: 2,  // BUTTON_X
            FACE_UP: 3,    // BUTTON_Y
            LB: 4, // BUTTON_LB
            RB: 5, // BUTTON_RB
            LT: 6, // BUTTON_LT
            RT: 7, // BUTTON_RT
            BACK: 8,  // BUTTON_BACK
            START: 9, // BUTTON_START
            LS: 10, // BUTTON_LS Left stick click
            RS: 11, // BUTTON_RS Right stick click
            DPAD_UP: 12,    // BUTTON_DPAD_UP
            DPAD_DOWN: 13,  // BUTTON_DPAD_DOWN
            DPAD_LEFT: 14,  // BUTTON_DPAD_LEFT
            DPAD_RIGHT: 15, // BUTTON_DPAD_RIGHT
            HOME: 16, // BUTTON_HOME

            LS_LEFT: "LS_LEFT",
            LS_RIGHT: "LS_RIGHT",
            LS_UP: "LS_UP",
            LS_DOWN: "LS_DOWN",
            RS_LEFT: "RS_LEFT",
            RS_RIGHT: "RS_RIGHT",
            RS_UP: "RS_UP",
            RS_DOWN: "RS_DOWN"
        },
        axes: {
            LS: 0,
            RS: 1,
        },
        triggers: {
            LT: 6,
            RT: 7
        }
    },
    standard: {
        buttons: {
            FACE_DOWN: 0,  // BUTTON_A
            FACE_RIGHT: 1, // BUTTON_B
            FACE_LEFT: 2,  // BUTTON_X
            FACE_UP: 3,    // BUTTON_Y
            LB: 4, // BUTTON_LB
            RB: 5, // BUTTON_RB
            LT: 6, // BUTTON_LT
            RT: 7, // BUTTON_RT
            BACK: 8,  // BUTTON_BACK
            START: 9, // BUTTON_START
            LS: 10, // BUTTON_LS Left stick click
            RS: 11, // BUTTON_RS Right stick click
            DPAD_UP: 12,    // BUTTON_DPAD_UP
            DPAD_DOWN: 13,  // BUTTON_DPAD_DOWN
            DPAD_LEFT: 14,  // BUTTON_DPAD_LEFT
            DPAD_RIGHT: 15, // BUTTON_DPAD_RIGHT
            HOME: 16, // BUTTON_HOME

            LS_LEFT: "LS_LEFT",
            LS_RIGHT: "LS_RIGHT",
            LS_UP: "LS_UP",
            LS_DOWN: "LS_DOWN",
            RS_LEFT: "RS_LEFT",
            RS_RIGHT: "RS_RIGHT",
            RS_UP: "RS_UP",
            RS_DOWN: "RS_DOWN"
        },
        axes: {
            LS: 0,
            RS: 1,
        },
        triggers: {
            LT: 6,
            RT: 7
        }
    },
    eightbitdo: {
        buttons: {
            FACE_DOWN: 1,  // BUTTON_A
            FACE_RIGHT: 0, // BUTTON_B
            FACE_LEFT: 4,  // BUTTON_X
            FACE_UP: 3,    // BUTTON_Y
            LB: 6, // BUTTON_LB
            RB: 7, // BUTTON_RB
            LT: 6, // BUTTON_LT
            RT: 7, // BUTTON_RT
            BACK: 10,  // BUTTON_BACK
            START: 11, // BUTTON_START
            LS: 10, // BUTTON_LS Left stick click
            RS: 11, // BUTTON_RS Right stick click
            DPAD_UP: 12,    // BUTTON_DPAD_UP
            DPAD_DOWN: 13,  // BUTTON_DPAD_DOWN
            DPAD_LEFT: 14,  // BUTTON_DPAD_LEFT
            DPAD_RIGHT: 15, // BUTTON_DPAD_RIGHT
            HOME: 16, // BUTTON_HOME

            LS_LEFT: "LS_LEFT",
            LS_RIGHT: "LS_RIGHT",
            LS_UP: "LS_UP",
            LS_DOWN: "LS_DOWN",
            RS_LEFT: "RS_LEFT",
            RS_RIGHT: "RS_RIGHT",
            RS_UP: "RS_UP",
            RS_DOWN: "RS_DOWN"
        },
        axes: {
            LS: 0,
            RS: 1,
        },
        triggers: {
            LT: 6,
            RT: 7
        },
    }
}
// #endregion

const stickDeadzone = 0.1;

/**
 * Global input manager. Access keyboard, mouse, and gamepad state each frame.
 */
var Input = {
    mouse: {
        x: 0,
        y: 0,
        moved: false,
        wheel: 0,
        left:   { down: false, up: false, pressed: false },
        middle: { down: false, up: false, pressed: false },
        right:  { down: false, up: false, pressed: false },
        get down()     { return this.left.down; },
        set down(v)    { this.left.down = v; },
        get up()       { return this.left.up; },
        set up(v)      { this.left.up = v; },
        get pressed()  { return this.left.pressed; },
        set pressed(v) { this.left.pressed = v; },
    },

    touch: {
        any: false,
        count: 0,
        down: false,
        up: false,
        touches: new Map()
    },

    keyboard: {
        keyup: {},
        keypressed: {},
        keydown: {},
        anyKeyPressed: false
    },

    gamepads: [],
    actionMaps: {},
    axisMaps: {},
    rumbleMaps: {},

    _virtualControls: {
        joysticks: new Map(),
        buttons:   new Map()
    },
    _claimedTouches: new Set(),

    _canvas: null,
    _canvasTransform: {
        offsetX: 0,
        offsetY: 0,
        scaleX: 1,
        scaleY: 1,
        canvasWidth: 640,
        canvasHeight: 480
    },

// #region Setup Functions

    SetCanvas: function(canvas, canvasWidth, canvasHeight) {
        this._canvas = canvas;
        this._canvasTransform.canvasWidth = canvasWidth || canvas.width;
        this._canvasTransform.canvasHeight = canvasHeight || canvas.height;
    },

    UpdateCanvasTransform: function() {
        if (!this._canvas)
            return;

        const rect = this._canvas.getBoundingClientRect();
        this._canvasTransform.offsetX = rect.left;
        this._canvasTransform.offsetY = rect.top;
        this._canvasTransform.scaleX = this._canvasTransform.canvasWidth / rect.width;
        this._canvasTransform.scaleY = this._canvasTransform.canvasHeight / rect.height;
    },

    SetCanvasResolution: function(width, height) {
        this._canvasTransform.canvasWidth = width;
        this._canvasTransform.canvasHeight = height;
        this.UpdateCanvasTransform();
    },

    SetupKeyboardEvents: function() {
        AddEvent(document, "keydown", function(e) {
            if (!e.repeat) {
                Input.keyboard.keydown[e.keyCode] = true;
                Input.keyboard.keypressed[e.keyCode] = true;
                Input.keyboard.anyKeyPressed = true;
            }
        });

        AddEvent(document, "keyup", function(e) {
            Input.keyboard.keyup[e.keyCode] = true;
            Input.keyboard.keypressed[e.keyCode] = false;
        });

        function AddEvent(element, eventName, func) {
            if (element.addEventListener)
                element.addEventListener(eventName, func, false);
            else if (element.attachEvent)
                element.attachEvent(eventName, func);
        }
    },

    SetupMouseEvents: function(canvas) {
        this.SetCanvas(canvas);

        const onMouseDown = (e) => {
            const btn = e.button === 0 ? Input.mouse.left
                      : e.button === 1 ? Input.mouse.middle
                      : e.button === 2 ? Input.mouse.right
                      : null;
            if (btn) {
                btn.down = true;
                btn.pressed = true;
            }
        };

        const onMouseUp = (e) => {
            const btn = e.button === 0 ? Input.mouse.left
                      : e.button === 1 ? Input.mouse.middle
                      : e.button === 2 ? Input.mouse.right
                      : null;
            if (btn) {
                btn.up = true;
                btn.pressed = false;
            }
        };

        const onMouseMove = (e) => {
            if (!Input._canvas)
                return;

            const rect = Input._canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;

            const normalizedX = x / rect.width;
            const normalizedY = y / rect.height;

            Input.mouse.x = normalizedX * Input._canvasTransform.canvasWidth;
            Input.mouse.y = normalizedY * Input._canvasTransform.canvasHeight;
            Input.mouse.moved = true;
        };

        const onMouseWheel = (e) => {
            Input.mouse.wheel += e.deltaY;
        };

        canvas.addEventListener("mousedown", onMouseDown, false);
        canvas.addEventListener("mousemove", onMouseMove, false);
        canvas.addEventListener("mouseup", onMouseUp, false);
        canvas.addEventListener("wheel", onMouseWheel, { passive: true });
        canvas.addEventListener("contextmenu", (e) => {
            e.preventDefault();
        }, false);
    },

    SetupTouchEvents: function(canvas) {
        canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            for (const t of e.changedTouches) {
                const pos = Input._touchToCanvas(t);
                Input.touch.touches.set(t.identifier, { id: t.identifier, x: pos.x, y: pos.y });
            }
            Input.touch.count = Input.touch.touches.size;
            Input.touch.any = true;

            if (e.touches.length === 1) {
                const primary = Input.touch.touches.get(e.touches[0].identifier);
                Input.mouse.x = primary.x;
                Input.mouse.y = primary.y;
                Input.mouse.down = true;
                Input.mouse.pressed = true;
                Input.touch.down = true;
            }
        }, { passive: false });

        canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();
            for (const t of e.changedTouches) {
                const pos = Input._touchToCanvas(t);
                const entry = Input.touch.touches.get(t.identifier);
                if (entry) {
                    entry.x = pos.x;
                    entry.y = pos.y;
                }
            }
            const primary = Input.touch.touches.get(e.touches[0]?.identifier);
            if (primary) {
                Input.mouse.x = primary.x;
                Input.mouse.y = primary.y;
                Input.mouse.moved = true;
            }
        }, { passive: false });

        const onTouchEnd = (e) => {
            e.preventDefault();
            for (const t of e.changedTouches) {
                Input.touch.touches.delete(t.identifier);
            }
            Input.touch.count = Input.touch.touches.size;
            Input.touch.any = Input.touch.count > 0;

            if (Input.touch.count === 0) {
                Input.mouse.up = true;
                Input.mouse.pressed = false;
                Input.touch.up = true;
            }
        };
        canvas.addEventListener('touchend',    onTouchEnd, { passive: false });
        canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
    },

    _touchToCanvas: function(touch) {
        const rect = this._canvas.getBoundingClientRect();
        const normalizedX = (touch.clientX - rect.left) / rect.width;
        const normalizedY = (touch.clientY - rect.top)  / rect.height;
        return {
            x: normalizedX * this._canvasTransform.canvasWidth,
            y: normalizedY * this._canvasTransform.canvasHeight
        };
    },

    _resolveGamepadMapping: function(gamepad) {
        const id = (gamepad.id || "").toLowerCase();
        if (id.includes("xbox")) {
            return gamepadMapping.xbox;
        }
        if (id.includes("8bitdo") || id.includes("vendor: 2dc8")) {
            return gamepadMapping.eightbitdo;
        }
        if (id.includes("standard gamepad") || gamepad.mapping === "standard") {
            return gamepadMapping.standard;
        }
        console.warn("Unknown gamepad type, falling back to standard mapping:", gamepad.id);
        return gamepadMapping.standard;
    },

    SetupGamepadEvents: function() {
        window.addEventListener("gamepadconnected", (event) => {
            const gamepad = event.gamepad;
            const mapping = this._resolveGamepadMapping(gamepad);

            this.gamepads[gamepad.index] = {
                gamepad: gamepad,
                down: [],
                up: [],
                pressed: [],
                mapping: mapping
            };

            console.log("Gamepad connected at index %d: %s. %d buttons, %d axes.",
                gamepad.index, gamepad.id,
                gamepad.buttons.length, gamepad.axes.length);
        });

        window.addEventListener("gamepaddisconnected", (event) => {
            delete this.gamepads[event.gamepad.index];

            console.log("Gamepad disconnected from index %d: %s",
                event.gamepad.index, event.gamepad.id);
        });

        this.UpdateGamepads();
    },
// #endregion

// #region Input Mapping API

    ClearMappings: function() {
        this.actionMaps = {};
        this.axisMaps = {};
        this.rumbleMaps = {};
    },

    RegisterAction: function(name, bindings) {
        this.actionMaps[name] = bindings;
    },

    UnregisterAction: function(name) {
        delete this.actionMaps[name];
    },

    RegisterAxis: function(name, bindings) {
        this.axisMaps[name] = bindings;
    },

    UnregisterAxis: function(name) {
        delete this.axisMaps[name];
    },

    GetActionDown: function(name) {
        const bindings = this.actionMaps[name];
        if (!bindings)
            return false;

        for (const binding of bindings) {
            switch (binding.type) {
                case 'key':
                    if (this.IsKeyDown(binding.code))
                        return true;
                    break;
                case 'mouse':
                    if (this.IsMouseDown())
                        return true;
                    break;
                case 'gamepad':
                    for (let i = 0; i < this.gamepads.length; i++) {
                        if (this.gamepads[i] && this.IsGamepadButtonDown(i, binding.code))
                            return true;
                    }
                    break;
                case 'touch':
                    if (this.touch.down)
                        return true;
                    break;
                case 'virtualbutton':
                    if (this._virtualControls) {
                        const btn = this._virtualControls.buttons.get(binding.id);
                        if (btn && btn.down)
                            return true;
                    }
                    break;
            }
        }
        return false;
    },

    GetAction: function(name) {
        const bindings = this.actionMaps[name];
        if (!bindings)
            return false;

        for (const binding of bindings) {
            switch (binding.type) {
                case 'key':
                    if (this.IsKeyPressed(binding.code))
                        return true;
                    break;
                case 'mouse':
                    if (this.IsMousePressed())
                        return true;
                    break;
                case 'gamepad':
                    for (let i = 0; i < this.gamepads.length; i++) {
                        if (this.gamepads[i] && this.IsGamepadButtonPressed(i, binding.code))
                            return true;
                    }
                    break;
                case 'touch':
                    if (this.touch.any)
                        return true;
                    break;
                case 'virtualbutton':
                    if (this._virtualControls) {
                        const btn = this._virtualControls.buttons.get(binding.id);
                        if (btn && btn.pressed)
                            return true;
                    }
                    break;
            }
        }
        return false;
    },

    GetActionUp: function(name) {
        const bindings = this.actionMaps[name];
        if (!bindings)
            return false;

        for (const binding of bindings) {
            switch (binding.type) {
                case 'key':
                    if (this.IsKeyUp(binding.code))
                        return true;
                    break;
                case 'mouse':
                    if (this.mouse.up)
                        return true;
                    break;
                case 'gamepad':
                    for (let i = 0; i < this.gamepads.length; i++) {
                        if (this.gamepads[i] && this.IsGamepadButtonUp(i, binding.code))
                            return true;
                    }
                    break;
                case 'touch':
                    if (this.touch.up)
                        return true;
                    break;
                case 'virtualbutton':
                    if (this._virtualControls) {
                        const btn = this._virtualControls.buttons.get(binding.id);
                        if (btn && btn.up)
                            return true;
                    }
                    break;
            }
        }
        return false;
    },

    GetAxis: function(name) {
        const bindings = this.axisMaps[name];
        if (!bindings)
            return 0;

        let finalAxisValue = 0.0;

        for (const binding of bindings) {
            let currentValue = 0.0;
            switch (binding.type) {
                case 'key':
                    currentValue = 0.0;
                    if (this.IsKeyPressed(binding.positive))
                        currentValue += 1.0;
                    if (this.IsKeyPressed(binding.negative))
                        currentValue -= 1.0;
                    break;
                case 'gamepadaxis':
                    for (let i = 0; i < this.gamepads.length; i++) {
                        if (!this.gamepads[i])
                            continue;

                        const stick = this.GetGamepadStickValue(i, binding.stick);
                        const axisVal = binding.axis === 0 ? stick.x : stick.y;
                        if (Math.abs(axisVal) > Math.abs(currentValue)) {
                            currentValue = axisVal;
                        }
                    }
                    break;
                case 'gamepadtrigger':
                    for (let i = 0; i < this.gamepads.length; i++) {
                        if (!this.gamepads[i])
                            continue;

                        const triggerValue = this.GetGamepadTriggerValue(i, binding.trigger);
                        if (Math.abs(triggerValue) > Math.abs(currentValue)) {
                            currentValue = triggerValue;
                        }
                    }
                    break;
                case 'gamepadbutton':
                    for (let i = 0; i < this.gamepads.length; i++) {
                        if (!this.gamepads[i])
                            continue;

                        currentValue = 0.0;
                        if (this.IsGamepadButtonPressed(i, binding.positive)) {
                            currentValue += 1.0;
                            break;
                        }
                        if (this.IsGamepadButtonPressed(i, binding.negative)) {
                            currentValue -= 1.0;
                            break;
                        }
                    }
                    break;
                case 'virtualjoystick':
                    if (this._virtualControls) {
                        const joystick = this._virtualControls.joysticks.get(binding.id);
                        if (joystick) {
                            currentValue = binding.axis === 0 ? joystick.axisX : joystick.axisY;
                        }
                    }
                    break;
            }
            if (Math.abs(currentValue) > Math.abs(finalAxisValue)) {
                finalAxisValue = currentValue;
            }
        }

        if (Math.abs(finalAxisValue) < stickDeadzone)
            return 0;

        return Math.max(-1.0, Math.min(1.0, finalAxisValue));
    },

    RegisterRumble: function(id, strong = 1, weak = 1, duration = 200, delay = 0) {
        this.rumbleMaps[id] = {
            strong: strong,
            weak: weak,
            duration: duration,
            delay: delay
        };
    },

    UnregisterRumble: function(id) {
        delete this.rumbleMaps[id];
    },

    ExecuteRumble: function(id, gamepadIndex = 0) {
        const preset = this.rumbleMaps[id];
        if (!preset) {
            console.warn(`Input.ExecuteRumble: unknown rumble id "${id}"`);
            return;
        }
        this.RumbleGamepad(gamepadIndex, preset.strong, preset.weak, preset.duration, preset.delay);
    },

// #endregion

// #region Keyboard and Mouse Events
    IsKeyPressed: function(keycode) {
        return this.keyboard.keypressed[keycode];
    },

    IsKeyDown: function(keycode) {
        return this.keyboard.keydown[keycode];
    },

    IsKeyUp: function(keycode) {
        return this.keyboard.keyup[keycode];
    },

    _mouseButton: function(button) {
        if (button === 1)
            return this.mouse.right;

        if (button === 2)
            return this.mouse.middle;

        return this.mouse.left;
    },

    IsMousePressed: function(button = 0) {
        return this._mouseButton(button).pressed;
    },

    IsMouseDown: function(button = 0) {
        return this._mouseButton(button).down;
    },

    IsMouseUp: function(button = 0) {
        return this._mouseButton(button).up;
    },

    Anything: function() {
        if (this.keyboard.anyKeyPressed)
            return true;

        if (this.touch.any)
            return true;

        if (this.mouse.left.down || this.mouse.middle.down || this.mouse.right.down)
            return true;

        if (this.mouse.wheel !== 0)
            return true;

        if (this.IsAnyGamepadButtonDown())
            return true;

        return false;
    },
// #endregion

// #region Gamepad Events
    IsGamepadButtonDown: function(gamepadIndex, buttonId) {
        const gamepad = this.gamepads[gamepadIndex];
        if (gamepad && gamepad.mapping)
            return gamepad.down[gamepad.mapping.buttons[buttonId]];
        return false;
    },

    IsGamepadButtonUp: function(gamepadIndex, buttonId) {
        const gamepad = this.gamepads[gamepadIndex];
        if (gamepad && gamepad.mapping)
            return gamepad.up[gamepad.mapping.buttons[buttonId]];
        return false;
    },

    IsGamepadButtonPressed: function(gamepadIndex, buttonId) {
        const gamepad = this.gamepads[gamepadIndex];
        if (gamepad && gamepad.mapping)
            return gamepad.pressed[gamepad.mapping.buttons[buttonId]];
        return false;
    },

    IsAnyGamepadButtonDown: function() {
        for (let i = 0; i < this.gamepads.length; i++) {
            const gamepad = this.gamepads[i];
            if (!gamepad || !gamepad.gamepad)
                continue;

            for (let b = 0; b < gamepad.gamepad.buttons.length; b++) {
                if (gamepad.down[b])
                    return true;
            }
        }

        return false;
    },

    IsAnyGamepadFaceButtonDown: function() {
        const faceButtons = ["FACE_DOWN", "FACE_RIGHT", "FACE_LEFT", "FACE_UP"];

        for (let i = 0; i < this.gamepads.length; i++) {
            const gamepad = this.gamepads[i];
            if (!gamepad || !gamepad.mapping)
                continue;

            for (const buttonId of faceButtons) {
                if (this.IsGamepadButtonDown(i, buttonId))
                    return true;
            }
        }

        return false;
    },

    GetGamepad: function(gamepadIndex) {
        return this.gamepads[gamepadIndex]?.gamepad || null;
    },

    GetGamepadAxisValue: function(gamepadIndex, axisIndex) {
        const gamepad = this.gamepads[gamepadIndex]?.gamepad;
        if (gamepad && gamepad.axes[axisIndex] !== undefined) {
            return gamepad.axes[axisIndex];
        }
        return 0;
    },

    GetGamepadStickAxisValue: function(gamepadIndex, stickId, axis) {
        const gamepad = this.gamepads[gamepadIndex];
        if (gamepad && gamepad.mapping) {
            const axisId = gamepad.mapping.axes[stickId] * 2 + axis;
            if (gamepad.gamepad.axes[axisId] !== undefined) {
                return gamepad.gamepad.axes[axisId];
            }
        }
        return 0;
    },

    GetGamepadLeftStickValue: function(gamepadIndex, axis) {
        return this.GetGamepadStickAxisValue(gamepadIndex, "LS", axis);
    },

    GetGamepadRightStickValue: function(gamepadIndex, axis) {
        return this.GetGamepadStickAxisValue(gamepadIndex, "RS", axis);
    },

    GetGamepadStickValue: function(gamepadIndex, stick) {
        const gamepad = this.gamepads[gamepadIndex];
        if (gamepad && gamepad.mapping) {
            const x = gamepad.gamepad.axes[gamepad.mapping.axes[stick] * 2] || 0;
            const y = gamepad.gamepad.axes[gamepad.mapping.axes[stick] * 2 + 1] || 0;
            return { x, y };
        }
        return { x: 0, y: 0 };
    },

    GetGamepadStickDirection: function(gamepadIndex, stickId, dir) {
        const gamepad = this.gamepads[gamepadIndex];
        if (gamepad && gamepad.mapping) {
            const stick = gamepad.mapping.axes[stickId];
            const x = gamepad.gamepad.axes[stick * 2] || 0;
            const y = gamepad.gamepad.axes[stick * 2 + 1] || 0;

            return x < -0.5 && dir === "LEFT"  ||
                   x >  0.5 && dir === "RIGHT" ||
                   y < -0.5 && dir === "UP"    ||
                   y >  0.5 && dir === "DOWN";
        }
        return false;
    },

    GetGamepadTriggerValue: function(gamepadIndex, trigger) {
        const gamepad = this.gamepads[gamepadIndex];
        if (gamepad && gamepad.mapping) {
            return gamepad.gamepad.buttons[gamepad.mapping.triggers[trigger]].value || 0;
        }
        return 0;
    },

    RumbleGamepad: function(gamepadIndex, strongMagnitude = 1, weakMagnitude = 1, duration = 200, startDelay = 0) {
        const gamepad = this.gamepads[gamepadIndex];
        if (!gamepad)
            return;

        const actuator = gamepad.gamepad.vibrationActuator;
        if (!actuator)
            return;

        actuator.playEffect(actuator.type || "dual-rumble", {
            duration,
            startDelay,
            strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
            weakMagnitude:   Math.max(0, Math.min(1, weakMagnitude)),
        });
    },
// #endregion

// #region Update functions

    PostUpdate: function() {
        for (var property in this.keyboard.keydown) {
            if (this.keyboard.keydown.hasOwnProperty(property)) {
                this.keyboard.keydown[property] = false;
            }
        }

        for (var property in this.keyboard.keyup) {
            if (this.keyboard.keyup.hasOwnProperty(property)) {
                this.keyboard.keyup[property] = false;
            }
        }

        this.mouse.left.down   = false;
        this.mouse.left.up     = false;
        this.mouse.middle.down = false;
        this.mouse.middle.up   = false;
        this.mouse.right.down  = false;
        this.mouse.right.up    = false;
        this.mouse.wheel       = 0;

        this.touch.down = false;
        this.touch.up = false;

        for (const b of this._virtualControls.buttons.values()) {
            b.down = false;
            b.up   = false;
        }

        this.mouse.moved = false;
        this.keyboard.anyKeyPressed = false;

        this.UpdateGamepads();
    },

    UpdateGamepads: function() {
        const gamepads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (let i = 0; i < gamepads.length; i++) {
            const gp = gamepads[i];
            if (!gp)
                continue;
            if (!this.gamepads[gp.index]) {
                this.gamepads[gp.index] = {
                    gamepad: gp,
                    down: [],
                    up: [],
                    pressed: [],
                    mapping: this._resolveGamepadMapping(gp)
                };
            } else {
                this.gamepads[gp.index].gamepad = gp;
            }
        }

        for (let gamepadIndex in this.gamepads) {
            const gamepad = this.gamepads[gamepadIndex];
            if (!gamepad || !gamepad.gamepad || !gamepad.mapping)
                continue;

            for (let buttonIndex in gamepad.gamepad.buttons) {
                const button = gamepad.gamepad.buttons[buttonIndex];

                gamepad.down[buttonIndex] = gamepad.up[buttonIndex] = false;

                if (button.pressed && !gamepad.pressed[buttonIndex]) {
                    gamepad.down[buttonIndex] = true;
                }
                if (!button.pressed && gamepad.pressed[buttonIndex]) {
                    gamepad.up[buttonIndex] = true;
                }

                gamepad.pressed[buttonIndex] = button.pressed;
            }

            for (let i = 0; i < 2; i++) {
                const stick = i == 0 ? "LS" : "RS";
                directions.forEach(dir => {
                    const buttonId = `${stick}_${dir}`;
                    gamepad.down[buttonId] = gamepad.up[buttonId] = false;

                    const stickId = gamepad.mapping.axes[stick];
                    const x = gamepad.gamepad.axes[stickId * 2] || 0;
                    const y = gamepad.gamepad.axes[stickId * 2 + 1] || 0;

                    const pressed = x < -0.5 && dir === "LEFT"  ||
                                    x >  0.5 && dir === "RIGHT" ||
                                    y < -0.5 && dir === "UP"    ||
                                    y >  0.5 && dir === "DOWN";
                    if (pressed && !gamepad.pressed[buttonId]) {
                        gamepad.down[buttonId] = true;
                    }
                    if (!pressed && gamepad.pressed[buttonId]) {
                        gamepad.up[buttonId] = true;
                    }

                    gamepad.pressed[buttonId] = pressed;
                });
            }
        }
    },

// #endregion

// #region Virtual Controls

    RegisterVirtualJoystick: function(id, virtualJoystick) {
        this._virtualControls.joysticks.set(id, virtualJoystick);
        return virtualJoystick;
    },

    RemoveVirtualJoystick: function(id) {
        this._virtualControls.joysticks.delete(id);
    },

    RegisterVirtualButton: function(id, virtualButton) {
        this._virtualControls.buttons.set(id, virtualButton);
        return virtualButton;
    },

    GetVirtualJoystick: function(id) {
        return this._virtualControls.joysticks.get(id);
    },

    GetVirtualButton: function(id) {
        return this._virtualControls.buttons.get(id);
    },

    UpdateVirtualControls: function() {
        const { joysticks, buttons } = this._virtualControls;
        if (joysticks.size === 0 && buttons.size === 0)
            return;

        const touches = this.touch.touches;
        const claimed = this._claimedTouches;

        claimed.clear();
        for (const ctrl of [...joysticks.values(), ...buttons.values()]) {
            if (ctrl._touchId !== null) {
                if (touches.has(ctrl._touchId)) {
                    claimed.add(ctrl._touchId);
                    ctrl._updateActive(touches.get(ctrl._touchId));
                }
                else {
                    ctrl._release();
                }
            }
        }

        for (const ctrl of [...joysticks.values(), ...buttons.values()]) {
            if (ctrl._touchId !== null)
                continue;

            for (const [id, t] of touches) {
                if (claimed.has(id))
                    continue;

                if (ctrl._tryClaimTouch(id, t)) {
                    claimed.add(id);
                    break;
                }
            }
        }
    },

// #endregion
};
