import { init } from '@jsquash/webp/encode'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

// Node cannot fetch file: URLs, so hand the encoder its compiled module (browsers load it themselves).
const root = dirname(createRequire(import.meta.url).resolve('@jsquash/webp/package.json'))
await init(await WebAssembly.compile(await readFile(join(root, 'codec/enc/webp_enc.wasm'))))
