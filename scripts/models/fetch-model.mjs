// Downloads the experimental cutout model into apps/web/public/models (git-ignored) and verifies its pinned digest.
// The app never fetches the model from a third party: it serves this file from its own origin.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'

const SOURCE = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx'
const OUT = 'apps/web/public/models/u2netp.onnx'
const pinned = /sha256: '([0-9a-f]{64})'/.exec(
  readFileSync('packages/local-cutout/src/model.ts', 'utf8'),
)?.[1]
if (!pinned) throw new Error('could not read the pinned digest from packages/local-cutout/src/model.ts')
const digest = (b) => createHash('sha256').update(b).digest('hex')

if (existsSync(OUT) && digest(readFileSync(OUT)) === pinned) {
  console.log('Model already present and verified.')
} else {
  const res = await fetch(SOURCE)
  if (!res.ok) throw new Error(`download failed: ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  if (digest(bytes) !== pinned) throw new Error(`digest mismatch: got ${digest(bytes)}, pinned ${pinned}`)
  mkdirSync('apps/web/public/models', { recursive: true })
  writeFileSync(OUT, bytes)
  console.log(`Model written (${bytes.length} bytes, digest verified).`)
}
