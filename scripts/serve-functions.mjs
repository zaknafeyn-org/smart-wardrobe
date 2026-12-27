// Starts `supabase functions serve` for local tests unless it already answers. Stops only what it started.
import { spawn } from 'node:child_process'

export const FN_URL = `${process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321'}/functions/v1`
const up = () =>
  fetch(`${FN_URL}/upload-image`, { method: 'OPTIONS', signal: AbortSignal.timeout(2000) }).then(
    (r) => r.status === 204,
    () => false,
  )

export async function ensureFunctions() {
  if (await up()) return () => {}
  const child = spawn('pnpm', ['exec', 'supabase', 'functions', 'serve'], {
    stdio: 'ignore',
    detached: false,
  })
  for (let i = 0; i < 60; i++) {
    if (await up()) return () => child.kill('SIGTERM')
    await new Promise((r) => setTimeout(r, 1000))
  }
  child.kill('SIGTERM')
  throw new Error('edge functions did not start')
}
