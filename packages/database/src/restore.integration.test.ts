import { randomUUID } from 'node:crypto'
import { afterAll, describe, expect, it } from 'vitest'
import {
  DataError,
  findOpenRestore,
  getOutfitsLeft,
  restoreBegin,
  restoreDictionaries,
  restoreFinish,
  restoreGarment,
  restoreOutfit,
  restoreRollback,
  restoreSettings,
} from './index'
import { member, pool } from './upload/harness'

afterAll(() => pool.end())
const code = async (p: Promise<unknown>) =>
  (
    (await p.then(
      () => null,
      (e: unknown) => e,
    )) as DataError | null
  )?.code

describe('restore through the member client', () => {
  it('runs a job end to end, resumes it, isolates it between members and removes only what it created', async () => {
    const a = await member('restore-a')
    const b = await member('restore-b')
    const hash = 'b'.repeat(64)

    const first = await restoreBegin(a.client, hash)
    expect(first.map).toEqual([])
    expect((await restoreBegin(a.client, hash)).job).toBe(first.job) // the same backup resumes the same job
    expect(await findOpenRestore(a.client, hash)).toEqual({ job: first.job, recorded: 0 })
    expect(await findOpenRestore(b.client, hash)).toBeNull() // another member sees nothing

    await restoreDictionaries(a.client, first.job, {
      categories: [{ local: 'c1', label: 'Capes' }],
      tags: [{ local: 't1', label: 'party' }],
    })
    const resumed = await restoreBegin(a.client, hash)
    expect(resumed.map.map((m) => `${m.kind}:${m.local}:${m.created}`)).toEqual([
      'category:c1:true',
      'tag:t1:true',
    ])
    expect(await findOpenRestore(a.client, hash)).toEqual({ job: first.job, recorded: 2 })

    // the job id of another member is the same as a missing one
    expect(await code(restoreDictionaries(b.client, first.job, {}))).toBe('not_found')
    expect(await code(restoreFinish(b.client, first.job))).toBe('not_found')
    expect(await code(restoreOutfit(b.client, first.job, 'o1', {}))).toBe('not_found')
    expect(await code(restoreGarment(b.client, first.job, 'g1', randomUUID(), {}))).toBe('not_found')

    // an outfit needs a garment of this job
    expect(
      await code(
        restoreOutfit(a.client, first.job, 'o1', {
          draft: {
            meta: { tagIds: [] },
            composition: {
              aspectRatio: '4:5',
              items: [
                {
                  clothingId: 'gX',
                  centerX: 0.5,
                  centerY: 0.5,
                  width: 0.5,
                  height: 0.5,
                  rotation: 0,
                  zIndex: 0,
                },
              ],
            },
          },
        }),
      ),
    ).toBe('invalid_reference')
    expect(await code(restoreOutfit(a.client, first.job, 'o2', { draft: null, published: null }))).toBe(
      'invalid_composition',
    )

    expect(await getOutfitsLeft(a.client)).toBeGreaterThan(0)
    await restoreSettings(a.client, first.job, { theme: 'dark', batchSize: 50 })
    expect(
      (await pool.query('select theme, batch_size from public.user_settings where user_id = $1', [a.id]))
        .rows[0],
    ).toEqual({ theme: 'dark', batch_size: 50 })
    expect(await code(restoreSettings(a.client, first.job, { columnsPhone: 99 }))).toBe('invalid_selection')

    const removed = await restoreRollback(a.client, first.job)
    expect(removed).toMatchObject({ outfits: 0, garments: 0, dictionary: 2 })
    expect(
      (
        await pool.query(
          "select count(*)::int n from public.categories where owner = $1 and label = 'Capes'",
          [a.id],
        )
      ).rows[0].n,
    ).toBe(0)
    expect(await code(restoreFinish(a.client, first.job))).toBe('conflict') // a closed job accepts nothing
    expect(await findOpenRestore(a.client, hash)).toBeNull()
    // a new restore of the same backup starts a new job
    expect((await restoreBegin(a.client, hash)).job).not.toBe(first.job)
  })
})
