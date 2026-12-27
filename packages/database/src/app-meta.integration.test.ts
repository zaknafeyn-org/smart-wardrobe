import { describe, expect, it } from 'vitest'
import { createAppClient, getAppMeta } from './index'

// Runs against the LOCAL stack via scripts/local-env.mjs.
const client = createAppClient(process.env.VITE_SUPABASE_URL!, process.env.VITE_SUPABASE_PUBLISHABLE_KEY!)

describe('app_meta over real REST under RLS', () => {
  it('anon reads the seeded row', async () => {
    expect(await getAppMeta(client, 'schema_version')).toEqual({
      key: 'schema_version',
      value: 'phase-1-baseline',
    })
  })
  it('anon cannot write', async () => {
    const { error } = await client.from('app_meta').insert({ key: 'evil', value: 'x' })
    expect(error?.code).toBe('42501')
  })
  it('anon cannot update', async () => {
    const { data } = await client.from('app_meta').update({ value: 'x' }).eq('key', 'schema_version').select()
    expect(data ?? []).toHaveLength(0)
    expect((await getAppMeta(client, 'schema_version'))?.value).toBe('phase-1-baseline')
  })
})
