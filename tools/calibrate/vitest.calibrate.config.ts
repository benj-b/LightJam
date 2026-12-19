import { resolve } from 'path'
import { fileURLToPath } from 'url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('../..', import.meta.url))

/** Local calibration of the structure detection (`npm run calibrate`); not part of `npm test`. */
export default defineConfig({
  root,
  resolve: {
    alias: {
      '@core': resolve(root, 'src/renderer/src/core')
    }
  },
  test: {
    environment: 'node',
    include: ['tools/calibrate/*.demo.ts'],
    testTimeout: 600_000,
    // The per-song scores are printed with console.log, which the default reporter hides.
    reporters: ['verbose']
  }
})
