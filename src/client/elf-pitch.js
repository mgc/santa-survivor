// Shift the pitch up five semitones without speeding up speech. Read the
// microphone history a little faster than it arrives. Before catching up,
// crossfade to an earlier part of the same vowel with a matching waveform.
class ElfPitch extends AudioWorkletProcessor {
  constructor() {
    super()
    this.ratio = 2 ** (5 / 12)
    const ms = sampleRate / 1000
    this.history = new Float32Array(2 ** Math.ceil(Math.log2(48 * ms)))
    this.mask = this.history.length - 1
    this.margin = Math.round(8 * ms)
    this.minimum = Math.round(8 * ms)
    this.maximum = Math.round(23 * ms)
    this.stride = Math.max(1, Math.round(sampleRate / 12000))
    this.fade = new Float32Array(Math.round(5 * ms))
    for (let i = 0; i < this.fade.length; i++)
      this.fade[i] = 0.5 - 0.5 * Math.cos((Math.PI * i) / (this.fade.length - 1))
    this.reset()
    this.port.onmessage = ({ data }) => {
      if (data === 'stop') this.closed = true
      this.reset()
    }
  }

  reset() {
    this.history.fill(0)
    this.write = 0
    this.read = -this.maximum
    this.blend = this.fade.length
    this.jump = 0
  }

  // Compare a short window at the start of the fade. A normalized match
  // avoids favouring silence or the loudest peak of a consonant.
  match() {
    const { history, mask, stride } = this
    const from = Math.floor(this.read)
    const end = from + this.fade.length
    let best = -Infinity
    let jump = this.minimum
    for (let lag = this.minimum; lag <= this.maximum; lag += stride) {
      let dot = 0,
        energy = 1e-8
      for (let i = from; i < end; i += stride) {
        const a = history[i & mask],
          b = history[(i - lag) & mask]
        dot += a * b
        energy += a * a + b * b
      }
      const score = dot / energy
      if (score > best) {
        best = score
        jump = lag
      }
    }
    return jump
  }

  sample(at) {
    const i = Math.floor(at)
    const a = this.history[i & this.mask]
    return a + (at - i) * (this.history[(i + 1) & this.mask] - a)
  }

  process(inputs, outputs) {
    const input = inputs[0][0]
    const output = outputs[0][0]
    if (this.closed) return false
    if (!input) return true
    for (let i = 0; i < output.length; i++) {
      this.history[this.write++ & this.mask] = input[i]
      if (this.write - this.read <= this.margin) {
        this.jump = this.match()
        this.read -= this.jump
        this.blend = 0
      }
      let value = this.sample(this.read)
      if (this.blend < this.fade.length) {
        const previous = this.sample(this.read + this.jump)
        value = previous + this.fade[this.blend++] * (value - previous)
      }
      output[i] = value
      this.read += this.ratio
    }
    return true
  }
}
registerProcessor('elf-pitch', ElfPitch)
