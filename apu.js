class AudioRingBuffer {
    constructor(capacity = 8192) {
        this.capacity = capacity;
        this.buffer = new Float32Array(capacity);
        this.readIndex = 0;
        this.writeIndex = 0;
        this.count = 0;
    }

    push(sample) {
        this.buffer[this.writeIndex] = sample;
        this.writeIndex = (this.writeIndex + 1) % this.capacity;
        if (this.count === this.capacity) {
            // Buffer full: drop oldest sample
            this.readIndex = (this.readIndex + 1) % this.capacity;
        } else {
            this.count++;
        }
    }

    pushStereo(left, right) {
        this.buffer[this.writeIndex] = left;
        this.buffer[(this.writeIndex + 1) % this.capacity] = right;
        this.writeIndex = (this.writeIndex + 2) % this.capacity;
        if (this.count + 2 > this.capacity) {
            // Buffer full: drop oldest stereo pair to stay L/R aligned
            this.readIndex = (this.readIndex + 2) % this.capacity;
            this.count = this.capacity;
        }
        else {
            this.count += 2;
        }
    }

    pop() {
        if (this.count === 0) {
            return 0;
        }
        const sample = this.buffer[this.readIndex];
        this.readIndex = (this.readIndex + 1) % this.capacity;
        this.count--;
        return sample;
    }

    drainAll() {
        const result = new Float32Array(this.count);
        for (let i = 0; i < result.length; i++) {
            result[i] = this.pop();
        }
        return result;
    }

    clear() {
        this.readIndex = 0;
        this.writeIndex = 0;
        this.count = 0;
    }
}

const WATBOY_AUDIO_WORKLET_CODE = `
class WatboyAudioProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        // Interleaved stereo ring buffer (16384 stereo frames = 32768 floats)
        this.capacity = 32768;
        this.buffer = new Float32Array(this.capacity);
        this.readIndex = 0;
        this.writeIndex = 0;
        this.count = 0;

        this.port.onmessage = (event) => {
            const data = event.data;
            if (data && data.type === 'clear') {
                this.readIndex = 0;
                this.writeIndex = 0;
                this.count = 0;
                return;
            }
            if (data instanceof Float32Array) {
                const pairCount = data.length & ~1;
                for (let i = 0; i < pairCount; i += 2) {
                    this.buffer[this.writeIndex] = data[i];
                    this.buffer[(this.writeIndex + 1) % this.capacity] = data[i + 1];
                    this.writeIndex = (this.writeIndex + 2) % this.capacity;
                    if (this.count + 2 > this.capacity) {
                        this.readIndex = (this.readIndex + 2) % this.capacity;
                        this.count = this.capacity;
                    }
                    else {
                        this.count += 2;
                    }
                }
            }
        };
    }

    process(inputs, outputs) {
        const outLeft = outputs[0][0];
        const outRight = outputs[0][1];
        if (!outLeft)
            return true;

        for (let i = 0; i < outLeft.length; i++) {
            if (this.count >= 2) {
                outLeft[i] = this.buffer[this.readIndex];
                const r = this.buffer[(this.readIndex + 1) % this.capacity];
                if (outRight) outRight[i] = r;
                this.readIndex = (this.readIndex + 2) % this.capacity;
                this.count -= 2;
            }
            else {
                outLeft[i] = 0;
                if (outRight) outRight[i] = 0;
            }
        }
        return true;
    }
}
registerProcessor('watboy-audio-processor', WatboyAudioProcessor);
`;

class APU {
    constructor(cpu) {
        this.cpu = cpu;
        this.audioContext = null;
        this.workletNode = null;
        this.scriptNode = null; // Fallback only when AudioWorklet is unavailable
        this._usingWorklet = false;
        this._audioNodePromise = null;
        this.enabled = true; // Audio enabled by default

        this.frameSequencerClock = 0;
        this.frameSequencerStep = 0;

        // Master volume and panning
        this.leftVolume = 7;
        this.rightVolume = 7;
        this.vinLeft = false;
        this.vinRight = false;
        this.soundPanning = 0xFF;

        // Interleaved stereo ring buffer and batching for AudioWorklet transfer
        this.sampleBuffer = new AudioRingBuffer(16384); // 8192 stereo frames
        this.workletBatchSize = 1024; // 512 interleaved stereo frames (~10.6ms @ 48kHz)
        this.workletBatch = new Float32Array(this.workletBatchSize);
        this.workletBatchIndex = 0;
        this.sampleClock = 0;
        this.samplesPerCycle = 0; // Will be calculated based on sample rate
        this.lastLeftSample = 0;
        this.lastRightSample = 0;

        // Add a check to resume audio context on user interaction
        if (typeof document !== 'undefined') {
            document.addEventListener('click', () => {
                if (this.audioContext && this.audioContext.state === 'suspended' && this.enabled) {
                    this.audioContext.resume();
                }
            }, { once: true });
        }
    }

    Initialize() {
        if (this.audioContext || !this.enabled)
            return;

        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        this.sampleRate = this.audioContext.sampleRate;
        
        // Calculate how many samples we need per CPU cycle
        // Game Boy CPU runs at 4.194304 MHz
        this.samplesPerCycle = this.sampleRate / 4194304;

        // Channels 1 & 2: Square wave channels with volume envelope (and sweep on ch1)
        this.channel1 = new Channel1(this.audioContext, this.cpu);
        this.channel2 = new Channel2(this.audioContext, this.cpu);
        // Channel 3: 32-sample programmable wave RAM channel
        this.channel3 = new Channel3(this.audioContext, this.cpu);
        // Channel 4: LFSR noise channel
        this.channel4 = new Channel4(this.audioContext, this.cpu);

        this._initializeAudioOutput();
    }

    _initializeAudioOutput() {
        if (this._audioNodePromise || !this.audioContext) {
            return;
        }

        if (this.audioContext.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
            const blob = new Blob([WATBOY_AUDIO_WORKLET_CODE], { type: 'application/javascript' });
            const workletUrl = URL.createObjectURL(blob);

            this._audioNodePromise = this.audioContext.audioWorklet.addModule(workletUrl)
                .then(() => {
                    URL.revokeObjectURL(workletUrl);
                    this.workletNode = new AudioWorkletNode(this.audioContext, 'watboy-audio-processor', {
                        numberOfInputs: 0,
                        numberOfOutputs: 1,
                        outputChannelCount: [2]
                    });
                    this._usingWorklet = true;

                    // Forward any samples generated while the worklet was loading
                    if (this.sampleBuffer.count > 0) {
                        const pending = this.sampleBuffer.drainAll();
                        this.workletNode.port.postMessage(pending, [pending.buffer]);
                    }

                    if (this.enabled) {
                        this.workletNode.connect(this.audioContext.destination);
                    }
                })
                .catch((err) => {
                    URL.revokeObjectURL(workletUrl);
                    console.warn('AudioWorklet failed to initialize, falling back to ScriptProcessorNode:', err);
                    this._initializeScriptProcessorFallback();
                });
        } else {
            this._initializeScriptProcessorFallback();
        }
    }

    _initializeScriptProcessorFallback() {
        if (this.scriptNode || !this.audioContext) {
            return;
        }
        // Fallback stereo buffer size of 4096 backed by the O(1) AudioRingBuffer
        this.scriptNode = this.audioContext.createScriptProcessor(4096, 0, 2);
        this.scriptNode.onaudioprocess = this.ProcessAudio.bind(this);
        if (this.enabled) {
            this.scriptNode.connect(this.audioContext.destination);
        }
    }

    _flushWorkletBatch() {
        if (!this.workletNode || this.workletBatchIndex === 0) {
            return;
        }
        const chunk = this.workletBatchIndex === this.workletBatchSize
            ? this.workletBatch
            : this.workletBatch.slice(0, this.workletBatchIndex);
        this.workletNode.port.postMessage(chunk, [chunk.buffer]);
        this.workletBatch = new Float32Array(this.workletBatchSize);
        this.workletBatchIndex = 0;
    }

    ClearBuffer() {
        this.sampleBuffer.clear();
        this.workletBatchIndex = 0;
        if (this.workletNode) {
            this.workletNode.port.postMessage({ type: 'clear' });
        }
    }

    SetEnabled(enabled) {
        this.enabled = enabled;
        
        if (!enabled) {
            // Disable audio and clear queued buffers
            this.ClearBuffer();
            if (this.workletNode) {
                this.workletNode.disconnect();
            }
            if (this.scriptNode && this.audioContext) {
                this.scriptNode.disconnect();
            }
            if (this.audioContext) {
                this.audioContext.suspend();
            }
        }
        else {
            // Enable audio
            if (this.audioContext) {
                this.audioContext.resume();
                if (this.workletNode) {
                    this.workletNode.connect(this.audioContext.destination);
                } else if (this.scriptNode) {
                    this.scriptNode.connect(this.audioContext.destination);
                }
            }
            else {
                // Initialize audio if not already done
                this.Initialize();
            }
        }
    }

    ProcessAudio(audioProcessingEvent) {
        // Fallback ScriptProcessorNode stereo callback using O(1) ring buffer
        const outLeft = audioProcessingEvent.outputBuffer.getChannelData(0);
        const outRight = audioProcessingEvent.outputBuffer.numberOfChannels > 1
            ? audioProcessingEvent.outputBuffer.getChannelData(1)
            : null;

        for (let i = 0; i < outLeft.length; i++) {
            if (this.sampleBuffer.count >= 2) {
                outLeft[i] = this.sampleBuffer.pop();
                const r = this.sampleBuffer.pop();
                if (outRight)
                    outRight[i] = r;
            }
            else {
                outLeft[i] = 0;
                if (outRight)
                    outRight[i] = 0;
            }
        }
    }

    // Generate a single stereo sample pair into lastLeftSample / lastRightSample
    GenerateStereoSample() {
        const pan = this.soundPanning;
        let left = 0;
        let right = 0;

        if (this.channel1.enabled && (pan & 0x11)) {
            const s = this.channel1.GetSample();
            if (pan & 0x10) left += s;
            if (pan & 0x01) right += s;
        }
        if (this.channel2.enabled && (pan & 0x22)) {
            const s = this.channel2.GetSample();
            if (pan & 0x20) left += s;
            if (pan & 0x02) right += s;
        }
        if (this.channel3.enabled && (pan & 0x44)) {
            const s = this.channel3.GetSample();
            if (pan & 0x40) left += s;
            if (pan & 0x04) right += s;
        }
        if (this.channel4.enabled && (pan & 0x88)) {
            const s = this.channel4.GetSample();
            if (pan & 0x80) left += s;
            if (pan & 0x08) right += s;
        }

        // Apply NR50 master volume (0..7 -> 1..8 / 8)
        const leftVol = (this.leftVolume + 1) * 0.03125;  // / 8 / 4
        const rightVol = (this.rightVolume + 1) * 0.03125;

        const l = left * leftVol;
        const r = right * rightVol;
        this.lastLeftSample = l > 1.0 ? 1.0 : (l < -1.0 ? -1.0 : l);
        this.lastRightSample = r > 1.0 ? 1.0 : (r < -1.0 ? -1.0 : r);
    }

    // Mono helper kept for backwards compatibility
    GenerateSample() {
        this.GenerateStereoSample();
        return (this.lastLeftSample + this.lastRightSample) * 0.5;
    }

    AdvanceChannelPhases() {
        // Channel 1 Phase - Fixed increment per sample
        if (this.channel1.enabled && this.channel1.frequency > 0 && this.channel1.frequency < 2048) {
            const gbFreq = 131072 / (2048 - this.channel1.frequency);
            const phaseIncrement = (gbFreq * 8) / this.sampleRate; // 8 duty cycle steps
            this.channel1.phase = (this.channel1.phase + phaseIncrement) % 8;
        }
        
        // Channel 2 Phase - Fixed increment per sample
        if (this.channel2.enabled && this.channel2.frequency > 0 && this.channel2.frequency < 2048) {
            const gbFreq = 131072 / (2048 - this.channel2.frequency);
            const phaseIncrement = (gbFreq * 8) / this.sampleRate; // 8 duty cycle steps
            this.channel2.phase = (this.channel2.phase + phaseIncrement) % 8;
        }

        // Channel 3 Phase - Fixed increment per sample
        if (this.channel3.enabled && this.channel3.frequency > 0 && this.channel3.frequency < 2048) {
            const gbFreq = 131072 / (2048 - this.channel3.frequency);
            const phaseIncrement = (gbFreq * 32) / this.sampleRate; // 32 wave samples
            this.channel3.phase = (this.channel3.phase + phaseIncrement) % 32;
        }

        // Channel 4 Phase (noise) - More controlled advancement
        if (this.channel4.enabled) {
            this.channel4.AdvanceNoise();
        }
    }

    Update(cycles) {
        // Skip all audio processing if audio is disabled or uninitialized
        if (!this.enabled || !this.channel1 || this.samplesPerCycle <= 0) {
            return;
        }

        // Update each enabled channel's internal timing first
        if (this.channel1.enabled) this.channel1.UpdateTiming(cycles);
        if (this.channel2.enabled) this.channel2.UpdateTiming(cycles);
        if (this.channel3.enabled) this.channel3.UpdateTiming(cycles);
        if (this.channel4.enabled) this.channel4.UpdateTiming(cycles);

        // Generate audio samples based on cycles
        this.sampleClock += cycles * this.samplesPerCycle;
        
        // Generate stereo samples for each whole sample period that has passed
        while (this.sampleClock >= 1.0) {
            this.sampleClock -= 1.0;

            this.GenerateStereoSample();
            if (this._usingWorklet && this.workletNode) {
                this.workletBatch[this.workletBatchIndex++] = this.lastLeftSample;
                this.workletBatch[this.workletBatchIndex++] = this.lastRightSample;
                if (this.workletBatchIndex >= this.workletBatchSize) {
                    this._flushWorkletBatch();
                }
            }
            else {
                this.sampleBuffer.pushStereo(this.lastLeftSample, this.lastRightSample);
            }
        }

        // The Frame Sequencer runs at 512 Hz.
        // The CPU clock is 4194304 Hz.
        // So, the sequencer ticks every 4194304 / 512 = 8192 cycles.
        this.frameSequencerClock += cycles;
        while (this.frameSequencerClock >= 8192) {
            this.frameSequencerClock -= 8192;

            // Step 0, 2, 4, 6: Length counters
            if (this.frameSequencerStep % 2 === 0) {
                this.channel1.UpdateLength();
                this.channel2.UpdateLength();
                this.channel3.UpdateLength();
                this.channel4.UpdateLength();
            }
            // Step 7: Volume envelopes
            if (this.frameSequencerStep === 7) {
                this.channel1.UpdateEnvelope();
                this.channel2.UpdateEnvelope();
                this.channel4.UpdateEnvelope();
            }
            // Step 2, 6: Sweep
            if (this.frameSequencerStep === 2 || this.frameSequencerStep === 6) {
                this.channel1.UpdateSweep();
            }

            this.frameSequencerStep = (this.frameSequencerStep + 1) % 8;
        }
    }

    WriteRegister(address, value) {
        // Master volume and mixing control
        if (address === 0xFF24) { // NR50: Master Volume & VIN Panning
            this.leftVolume = (value >> 4) & 0x07;
            this.rightVolume = value & 0x07;
            this.vinLeft = (value & 0x80) !== 0;
            this.vinRight = (value & 0x40) !== 0;
            return;
        }

        if (address === 0xFF25) { // NR51: Sound Panning
            this.soundPanning = value;
            return;
        }

        // Master sound control
        if (address === 0xFF26) {
            if ((value & 0x80) === 0)
                this.StopAll();
            return;
        }

        if (!this.channel1) return;

        // Channel 1 registers
        if (address >= 0xFF10 && address <= 0xFF14) {
            this.channel1.WriteRegister(address, value);
        } else if (address >= 0xFF16 && address <= 0xFF19) {
            // Channel 2 registers
            this.channel2.WriteRegister(address, value);
        } else if ((address >= 0xFF1A && address <= 0xFF1E) || (address >= 0xFF30 && address <= 0xFF3F)) {
            // Channel 3 registers (including wave RAM)
            this.channel3.WriteRegister(address, value);
        } else if (address >= 0xFF20 && address <= 0xFF23) {
            // Channel 4 registers
            this.channel4.WriteRegister(address, value);
        }
    }

    StopAll() {
        if (!this.channel1) return;
        this.channel1.Stop();
        this.channel2.Stop();
        this.channel3.Stop();
        this.channel4.Stop();
    }

    GetState() {
        const snapshotChannel = (ch, fields) => {
            if (!ch) return null;
            const out = {};
            for (const f of fields) out[f] = ch[f];
            return out;
        };

        return {
            frameSequencerClock: this.frameSequencerClock,
            frameSequencerStep: this.frameSequencerStep,
            leftVolume: this.leftVolume,
            rightVolume: this.rightVolume,
            vinLeft: this.vinLeft,
            vinRight: this.vinRight,
            soundPanning: this.soundPanning,
            sampleClock: this.sampleClock,
            channel1: snapshotChannel(this.channel1, [
                'enabled', 'lengthCounter', 'lengthEnabled', 'initialVolume', 'currentVolume',
                'envelopeDirection', 'envelopePeriod', 'envelopeCounter', 'frequency', 'shadowFrequency',
                'sweepPeriod', 'sweepDirection', 'sweepShift', 'sweepCounter', 'sweepEnabled',
                'phase', 'dutyCycle', 'timingCounter'
            ]),
            channel2: snapshotChannel(this.channel2, [
                'enabled', 'lengthCounter', 'lengthEnabled', 'initialVolume', 'currentVolume',
                'envelopeDirection', 'envelopePeriod', 'envelopeCounter', 'frequency',
                'phase', 'dutyCycle', 'timingCounter'
            ]),
            channel3: snapshotChannel(this.channel3, [
                'enabled', 'lengthCounter', 'lengthEnabled', 'volumeLevel',
                'frequency', 'phase', 'gain', 'timingCounter'
            ]),
            channel4: snapshotChannel(this.channel4, [
                'enabled', 'lengthCounter', 'lengthEnabled', 'initialVolume', 'currentVolume',
                'envelopeDirection', 'envelopePeriod', 'envelopeCounter', 'lfsr',
                'clockShift', 'widthMode', 'divisorCode', 'sampleCounter', 'samplePeriod'
            ])
        };
    }

    LoadState(state) {
        if (!state) return;
        this.frameSequencerClock = state.frameSequencerClock ?? 0;
        this.frameSequencerStep = state.frameSequencerStep ?? 0;
        this.leftVolume = state.leftVolume ?? 7;
        this.rightVolume = state.rightVolume ?? 7;
        this.vinLeft = Boolean(state.vinLeft);
        this.vinRight = Boolean(state.vinRight);
        this.soundPanning = state.soundPanning ?? 0xFF;
        this.sampleClock = state.sampleClock ?? 0;

        // Clear queued audio to avoid stale glitches on state load
        this.sampleBuffer.clear();
        this.workletBatchIndex = 0;
        if (this.workletNode) {
            this.workletNode.port.postMessage({ type: 'clear' });
        }

        const restoreChannel = (ch, data) => {
            if (!ch || !data) return;
            Object.assign(ch, data);
        };
        restoreChannel(this.channel1, state.channel1);
        restoreChannel(this.channel2, state.channel2);
        restoreChannel(this.channel3, state.channel3);
        restoreChannel(this.channel4, state.channel4);
    }
}

class Channel1 {
    constructor(audioContext, cpu) {
        this.audioContext = audioContext;
        this.cpu = cpu;
        this.enabled = false;

        // Channel properties
        this.lengthCounter = 0;
        this.lengthEnabled = false;

        this.initialVolume = 0;
        this.currentVolume = 0;
        this.envelopeDirection = -1;
        this.envelopePeriod = 0;
        this.envelopeCounter = 0;

        this.frequency = 0;
        this.shadowFrequency = 0;

        // Sweep properties
        this.sweepPeriod = 0;
        this.sweepDirection = 1; // 1 for addition, -1 for subtraction
        this.sweepShift = 0;
        this.sweepCounter = 0;
        this.sweepEnabled = false;

        this.phase = 0;
        this.dutyCycle = 0;

        // Internal timing
        this.timingCounter = 0;

        // Duty cycle patterns for the square wave
        this.dutyPatterns = [
            [0, 1, 1, 1, 1, 1, 1, 1], // 12.5%
            [0, 0, 1, 1, 1, 1, 1, 1], // 25%
            [0, 0, 0, 0, 1, 1, 1, 1], // 50%
            [0, 0, 0, 0, 0, 0, 1, 1]  // 75%
        ];
    }

    Trigger() {
        this.enabled = true;
        if (this.lengthCounter === 0) {
            this.lengthCounter = 64;
        }

        this.currentVolume = this.initialVolume;
        this.envelopeCounter = this.envelopePeriod;
        this.phase = 0;

        // Sweep initialization
        this.shadowFrequency = this.frequency;
        this.sweepCounter = this.sweepPeriod;
        this.sweepEnabled = this.sweepPeriod > 0 || this.sweepShift > 0;

        // Initial sweep calculation and overflow check
        if (this.sweepShift > 0) {
            this.CalculateSweep(true); // Check for overflow without updating frequency
        }

        // Set channel ON flag in NR52
        this.cpu.memory[0xFF26] |= 0x01;
    }

    GetSample() {
        if (!this.enabled) {
            return 0;
        }

        const pattern = this.dutyPatterns[this.dutyCycle];
        const phaseIndex = Math.floor(this.phase) % 8;
        const waveOutput = pattern[phaseIndex] ? 1 : -1;

        const volume = this.currentVolume / 15.0;
        return waveOutput * volume;
    }

    UpdateTiming(cycles) {
        if (!this.enabled || this.frequency >= 2048) return;

        // Pulse timer period: 4 * (2048 - frequency) T-cycles per duty step
        const cyclesPerStep = 4 * (2048 - this.frequency);

        this.timingCounter += cycles;
        while (this.timingCounter >= cyclesPerStep) {
            this.timingCounter -= cyclesPerStep;
            this.phase = (this.phase + 1) % 8;
        }
    }

    Stop() {
        this.enabled = false;
        // Clear channel ON flag in NR52
        this.cpu.memory[0xFF26] &= ~0x01;
    }

    UpdateLength() {
        if (this.lengthEnabled && this.lengthCounter > 0) {
            this.lengthCounter--;
            if (this.lengthCounter === 0) {
                this.Stop();
            }
        }
    }

    UpdateEnvelope() {
        if (this.envelopePeriod === 0)
            return;

        this.envelopeCounter--;
        
        if (this.envelopeCounter <= 0) {
            this.envelopeCounter = this.envelopePeriod;
            const newVolume = this.currentVolume + this.envelopeDirection;
            if (newVolume >= 0 && newVolume <= 15) {
                this.currentVolume = newVolume;
            }
        }
    }

    UpdateSweep() {
        if (!this.sweepEnabled)
            return;

        this.sweepCounter--;
        if (this.sweepCounter <= 0) {
            this.sweepCounter = this.sweepPeriod === 0 ? 8 : this.sweepPeriod;

            if (this.sweepPeriod > 0) {
                const newFreq = this.CalculateSweep(false);
                if (newFreq <= 2047 && this.sweepShift > 0) {
                    this.frequency = newFreq;
                    this.shadowFrequency = newFreq;
                    this.cpu.memory[0xFF13] = newFreq & 0xFF;
                    this.cpu.memory[0xFF14] = (this.cpu.memory[0xFF14] & 0xF8) | (newFreq >> 8);
                    this.CalculateSweep(true); // Final overflow check
                }
            }
        }
    }

    CalculateSweep(checkOnly) {
        let newFreq = this.shadowFrequency >> this.sweepShift;
        if (this.sweepDirection === -1) {
            newFreq = this.shadowFrequency - newFreq;
        }
        else {
            newFreq = this.shadowFrequency + newFreq;
        }

        if (newFreq > 2047 && !checkOnly) {
            this.Stop();
        }

        return newFreq;
    }

    WriteRegister(address, value) {
        switch (address) {
            case 0xFF10: // NR10: Sweep
                this.sweepPeriod = (value >> 4) & 0x07;
                this.sweepDirection = (value & 0x08) ? -1 : 1;
                this.sweepShift = value & 0x07;
                break;
            case 0xFF11: // NR11: Length and Duty
                this.lengthCounter = 64 - (value & 0x3F);
                this.dutyCycle = (value >> 6) & 0x03;
                break;
            case 0xFF12: // NR12: Volume Envelope
                this.initialVolume = value >> 4;
                this.envelopeDirection = (value & 0x08) ? 1 : -1;
                this.envelopePeriod = value & 0x07;
                if ((value >> 3) === 0)
                    this.Stop();
                break;
            case 0xFF13: // NR13: Frequency LSB
                this.frequency = (this.frequency & 0xFF00) | value;
                break;
            case 0xFF14: // NR14: Frequency MSB and Control
                this.frequency = (this.frequency & 0x00FF) | ((value & 0x07) << 8);
                this.lengthEnabled = (value & 0x40) !== 0;
                if ((value & 0x80) !== 0)
                    this.Trigger();
                break;
        }
    }
}

class Channel2 {
    constructor(audioContext, cpu) {
        this.audioContext = audioContext;
        this.cpu = cpu;
        this.enabled = false;

        // Channel properties
        this.lengthCounter = 0;
        this.lengthEnabled = false;

        this.initialVolume = 0;
        this.currentVolume = 0;
        this.envelopeDirection = -1;
        this.envelopePeriod = 0;
        this.envelopeCounter = 0;

        this.frequency = 0;
        this.phase = 0;
        this.dutyCycle = 0;

        // Internal timing
        this.timingCounter = 0;

        // Duty cycle patterns for the square wave
        this.dutyPatterns = [
            [0, 1, 1, 1, 1, 1, 1, 1], // 12.5%
            [0, 0, 1, 1, 1, 1, 1, 1], // 25%
            [0, 0, 0, 0, 1, 1, 1, 1], // 50%
            [0, 0, 0, 0, 0, 0, 1, 1]  // 75%
        ];
    }

    Trigger() {
        this.enabled = true;
        if (this.lengthCounter === 0) {
            this.lengthCounter = 64;
        }

        this.currentVolume = this.initialVolume;
        this.envelopeCounter = this.envelopePeriod;
        this.phase = 0;

        // Set channel ON flag in NR52
        this.cpu.memory[0xFF26] |= 0x02;
    }

    GetSample() {
        if (!this.enabled) {
            return 0;
        }

        const pattern = this.dutyPatterns[this.dutyCycle];
        const phaseIndex = Math.floor(this.phase) % 8;
        const waveOutput = pattern[phaseIndex] ? 1 : -1;

        const volume = this.currentVolume / 15.0;
        return waveOutput * volume;
    }

    UpdateTiming(cycles) {
        if (!this.enabled || this.frequency >= 2048) return;

        // Pulse timer period: 4 * (2048 - frequency) T-cycles per duty step
        const cyclesPerStep = 4 * (2048 - this.frequency);

        this.timingCounter += cycles;
        while (this.timingCounter >= cyclesPerStep) {
            this.timingCounter -= cyclesPerStep;
            this.phase = (this.phase + 1) % 8;
        }
    }

    Stop() {
        this.enabled = false;
        // Clear channel ON flag in NR52
        this.cpu.memory[0xFF26] &= ~0x02;
    }

    UpdateLength() {
        if (this.lengthEnabled && this.lengthCounter > 0) {
            this.lengthCounter--;
            if (this.lengthCounter === 0) {
                this.Stop();
            }
        }
    }

    UpdateEnvelope() {
        if (this.envelopePeriod === 0) {
            return;
        }

        this.envelopeCounter--;
        if (this.envelopeCounter <= 0) {
            this.envelopeCounter = this.envelopePeriod;

            const newVolume = this.currentVolume + this.envelopeDirection;
            if (newVolume >= 0 && newVolume <= 15) {
                this.currentVolume = newVolume;
            }
            // Note: Don't disable envelope updates when hitting bounds
            // Game Boy continues to run envelope even at min/max volume
        }
    }

    WriteRegister(address, value) {
        switch (address) {
            case 0xFF16: // NR21: Length and Duty
                this.lengthCounter = 64 - (value & 0x3F);
                this.dutyCycle = (value >> 6) & 0x03;
                break;
            case 0xFF17: // NR22: Volume Envelope
                this.initialVolume = value >> 4;
                this.envelopeDirection = (value & 0x08) ? 1 : -1;
                this.envelopePeriod = value & 0x07;
                // If DAC is off, channel is disabled
                if ((value >> 3) === 0)
                    this.Stop();
                break;
            case 0xFF18: // NR23: Frequency LSB
                this.frequency = (this.frequency & 0xFF00) | value;
                break;
            case 0xFF19: // NR24: Frequency MSB and Control
                this.frequency = (this.frequency & 0x00FF) | ((value & 0x07) << 8);
                this.lengthEnabled = (value & 0x40) !== 0;
                if ((value & 0x80) !== 0) {
                    this.Trigger();
                }
                break;
        }
    }
}

class Channel3 {
    constructor(audioContext, cpu) {
        this.audioContext = audioContext;
        this.cpu = cpu;
        this.enabled = false;

        // Channel properties
        this.lengthCounter = 0;
        this.lengthEnabled = false;

        this.volumeLevel = 0; // 0-3
        this.frequency = 0;
        this.phase = 0;
        this.gain = 0;

        // Internal timing
        this.timingCounter = 0;
    }

    Trigger() {
        if ((this.cpu.memory[0xFF1A] & 0x80) === 0) { // DAC check
            this.Stop();
            return;
        }
        this.enabled = true;
        if (this.lengthCounter === 0) {
            this.lengthCounter = 256;
        }

        this.phase = 0;
        this.SetVolume(this.volumeLevel);

        // Set channel ON flag in NR52
        this.cpu.memory[0xFF26] |= 0x04;
    }

    GetSample() {
        if (!this.enabled) {
            return 0;
        }

        // Read from wave RAM
        const waveIndex = Math.floor(this.phase / 2); // Each byte contains 2 samples
        const waveByte = this.cpu.memory[0xFF30 + waveIndex];
        
        // Get the correct nibble (high nibble first, then low nibble)
        const nibbleIndex = Math.floor(this.phase) % 2;
        const sample4bit = nibbleIndex === 0 ? (waveByte >> 4) & 0x0F : waveByte & 0x0F;
        
        // Convert 4-bit sample (0-15) to float (-1.0 to 1.0) and apply volume
        const normalizedSample = (sample4bit / 7.5) - 1.0;
        return normalizedSample * this.gain;
    }

    Stop() {
        this.enabled = false;
        // Clear channel ON flag in NR52
        this.cpu.memory[0xFF26] &= ~0x04;
    }

    UpdateTiming(cycles) {
        if (!this.enabled || this.frequency >= 2048) return;

        // Wave timer period: 2 * (2048 - frequency) T-cycles per sample (65536 / (2048 - freq) Hz)
        const cyclesPerStep = 2 * (2048 - this.frequency);

        this.timingCounter += cycles;
        while (this.timingCounter >= cyclesPerStep) {
            this.timingCounter -= cyclesPerStep;
            this.phase = (this.phase + 1) % 32;
        }
    }

    UpdateLength() {
        if (this.lengthEnabled && this.lengthCounter > 0) {
            this.lengthCounter--;
            if (this.lengthCounter === 0) {
                this.Stop();
            }
        }
    }

    SetVolume(level) {
        this.volumeLevel = level;
        switch (level) {
            case 0: this.gain = 0.0;  break; // Mute
            case 1: this.gain = 1.0;  break; // 100%
            case 2: this.gain = 0.5;  break; // 50%
            case 3: this.gain = 0.25; break; // 25%
        }
    }

    UpdateWaveform() {
        // We'll read from memory directly during sample generation
        // This method is now just a placeholder or can be removed.
        for (let i = 0; i < 16; i++) {
            const byte = this.cpu.memory[0xFF30 + i];
            // High nibble first, then low nibble
            const sample1 = (byte >> 4) & 0x0F;
            const sample2 = byte & 0x0F;

            // Convert 4-bit sample (0-15) to float (-1.0 to 1.0)
        }
    }

    WriteRegister(address, value) {
        switch (address) {
            case 0xFF1A: // NR30: DAC Power
                if ((value & 0x80) === 0) this.Stop();
                break;
            case 0xFF1B: // NR31: Length
                this.lengthCounter = 256 - value;
                break;
            case 0xFF1C: // NR32: Volume
                this.SetVolume((value >> 5) & 0x03);
                break;
            case 0xFF1D: // NR33: Frequency LSB
                this.frequency = (this.frequency & 0xFF00) | value;
                break;
            case 0xFF1E: // NR34: Frequency MSB and Control
                this.frequency = (this.frequency & 0x00FF) | ((value & 0x07) << 8);
                this.lengthEnabled = (value & 0x40) !== 0;
                if ((value & 0x80) !== 0)
                    this.Trigger();
                break;
        }

        // Handle writes to Wave Pattern RAM
        if (address >= 0xFF30 && address <= 0xFF3F) {
            // Writing to wave RAM while channel is active can cause corruption
            // For now, we'll allow the write - the GetSample method reads directly from memory
            // A more accurate implementation might need to handle this differently
        }
    }
}

class Channel4 {
    constructor(audioContext, cpu) {
        this.audioContext = audioContext;
        this.cpu = cpu;
        this.enabled = false;

        // Channel properties
        this.lengthCounter = 0;
        this.lengthEnabled = false;

        this.initialVolume = 0;
        this.currentVolume = 0;
        this.envelopeDirection = -1;
        this.envelopePeriod = 0;
        this.envelopeCounter = 0;

        // Noise generation
        this.lfsr = 0x7FFF; // 15-bit Linear Feedback Shift Register
        this.clockShift = 0;
        this.widthMode = 0; // 0 = 15-bit, 1 = 7-bit
        this.divisorCode = 0;
        this.sampleCounter = 0;
        this.samplePeriod = 8; // Default T-cycle period (divisor 8 << shift 0)
    }

    Trigger() {
        if ((this.cpu.memory[0xFF21] >> 3) === 0) { // DAC check
            this.Stop();
            return;
        }
        this.enabled = true;
        if (this.lengthCounter === 0) {
            this.lengthCounter = 64;
        }

        this.currentVolume = this.initialVolume;
        this.envelopeCounter = this.envelopePeriod;
        this.lfsr = 0x7FFF; // Reset LFSR
        this.sampleCounter = 0;

        // Set channel ON flag in NR52
        this.cpu.memory[0xFF26] |= 0x08;
    }

    GetSample() {
        if (!this.enabled) {
            return 0;
        }

        // Get current noise bit (bit 0 of LFSR determines output)
        const output = (this.lfsr & 1) ? 1 : -1;
        return output * (this.currentVolume / 15.0);
    }

    _stepLFSR() {
        const bit0 = this.lfsr & 1;
        const bit1 = (this.lfsr >> 1) & 1;
        const result = bit0 ^ bit1;

        this.lfsr = (this.lfsr >> 1) | (result << 14);
        if (this.widthMode === 1) {
            // 7-bit mode mirrors feedback into bit 6
            this.lfsr = (this.lfsr & ~(1 << 6)) | (result << 6);
        }
    }

    AdvanceNoise() {
        this._stepLFSR();
    }

    Stop() {
        this.enabled = false;
        // Clear channel ON flag in NR52
        this.cpu.memory[0xFF26] &= ~0x08;
    }

    UpdateTiming(cycles) {
        if (!this.enabled || this.samplePeriod <= 0) return;

        this.sampleCounter += cycles;
        while (this.sampleCounter >= this.samplePeriod) {
            this.sampleCounter -= this.samplePeriod;
            this._stepLFSR();
        }
    }

    UpdateLength() {
        if (this.lengthEnabled && this.lengthCounter > 0) {
            this.lengthCounter--;
            if (this.lengthCounter === 0) {
                this.Stop();
            }
        }
    }

    UpdateEnvelope() {
        if (this.envelopePeriod === 0)
            return;

        this.envelopeCounter--;
        if (this.envelopeCounter <= 0) {
            this.envelopeCounter = this.envelopePeriod;
            const newVolume = this.currentVolume + this.envelopeDirection;
            if (newVolume >= 0 && newVolume <= 15) {
                this.currentVolume = newVolume;
            }
            // Note: Don't disable envelope updates when hitting bounds
            // Game Boy continues to run envelope even at min/max volume
        }
    }

    WriteRegister(address, value) {
        switch (address) {
            case 0xFF20: // NR41: Length
                this.lengthCounter = 64 - (value & 0x3F);
                break;
            case 0xFF21: // NR42: Volume Envelope
                this.initialVolume = value >> 4;
                this.envelopeDirection = (value & 0x08) ? 1 : -1;
                this.envelopePeriod = value & 0x07;
                if ((value >> 3) === 0)
                    this.Stop();
                break;
            case 0xFF22: // NR43: Polynomial Counter (Frequency)
                this.clockShift = value >> 4;
                this.widthMode = (value >> 3) & 1;
                this.divisorCode = value & 0x07;

                // Noise timer period in CPU T-cycles: divisor << clockShift
                const divisors = [8, 16, 32, 48, 64, 80, 96, 112];
                const divisor = divisors[this.divisorCode];
                this.samplePeriod = divisor << this.clockShift;
                break;
            case 0xFF23: // NR44: Counter/consecutive; initial
                this.lengthEnabled = (value & 0x40) !== 0;
                if ((value & 0x80) !== 0)
                    this.Trigger();
                break;
        }
    }
}
