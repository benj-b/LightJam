/** Plays parts of an audio file, to choose what is kept of it (apart from the song's own playback). */
export interface Preview {
  /** From `startSec` to `endSec` of the file, in place of what was playing. `onEnd`: at the end only. */
  play(startSec: number, endSec: number, onEnd: () => void): Promise<void>
  stop(): void
  /** Stops, and gives the sound device back. */
  close(): void
}

export function createPreview(
  bytes: Uint8Array,
  makeContext: () => AudioContext = () => new AudioContext()
): Preview {
  let ctx: AudioContext | null = null
  let decoding: Promise<AudioBuffer> | null = null
  let source: AudioBufferSourceNode | null = null
  /** Changes with every order: one given while the file is decoded replaces the one before. */
  let order = 0

  const stop = (): void => {
    order++
    if (!source) return
    source.onended = null
    source.stop()
    source.disconnect()
    source = null
  }

  return {
    async play(startSec, endSec, onEnd) {
      stop()
      const mine = order
      ctx ??= makeContext()
      const context = ctx
      // decodeAudioData detaches the buffer it is given.
      decoding ??= context.decodeAudioData(bytes.slice().buffer)
      const buffer = await decoding
      if (mine !== order) return
      if (context.state === 'suspended') void context.resume()
      const node = context.createBufferSource()
      node.buffer = buffer
      node.connect(context.destination)
      node.onended = () => {
        source = null
        onEnd()
      }
      node.start(0, startSec, Math.max(0, endSec - startSec))
      source = node
    },
    stop,
    close() {
      stop()
      void ctx?.close()
      ctx = null
      decoding = null
    }
  }
}
