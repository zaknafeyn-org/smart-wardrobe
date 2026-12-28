import { ESLint } from 'eslint'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../..')
const eslint = new ESLint({ cwd: root, overrideConfigFile: resolve(root, 'eslint.config.mjs') })
const lint = async (filePath, code) =>
  (await eslint.lintText(code, { filePath: resolve(root, filePath) }))[0].messages.filter(
    (m) => m.severity === 2,
  )

describe('import boundaries reject forbidden code', () => {
  it('domain cannot import react, supabase or workspace packages', async () => {
    expect(await lint('packages/domain/src/x.ts', "import { useState } from 'react'\n")).not.toHaveLength(0)
    expect(
      await lint('packages/domain/src/x.ts', "import { createClient } from '@supabase/supabase-js'\n"),
    ).not.toHaveLength(0)
    expect(
      await lint('packages/domain/src/x.ts', "import { History } from '@smart-wardrobe/outfit-editor'\n"),
    ).not.toHaveLength(0)
  })
  it('component cannot import the Supabase client or database package', async () => {
    expect(
      await lint(
        'apps/web/src/app/Bad.tsx',
        "import { createClient } from '@supabase/supabase-js'\nexport const a = createClient\n",
      ),
    ).not.toHaveLength(0)
    expect(
      await lint(
        'apps/web/src/app/Bad.tsx',
        "import { getAppMeta } from '@smart-wardrobe/database'\nexport const a = getAppMeta\n",
      ),
    ).not.toHaveLength(0)
    expect(
      await lint(
        'apps/web/src/features/health/Bad.tsx',
        "import { getClient } from '../../shared/supabase'\nexport const a = getClient\n",
      ),
    ).not.toHaveLength(0)
  })
  it('app code cannot reach into feature internals', async () => {
    expect(
      await lint(
        'apps/web/src/app/Bad.ts',
        "import { x } from '../features/health/use-schema-version'\nexport const a = x\n",
      ),
    ).not.toHaveLength(0)
  })
  it('outfit-editor cannot import the backend', async () => {
    expect(
      await lint(
        'packages/outfit-editor/src/x.ts',
        "import { getAppMeta } from '@smart-wardrobe/database'\nexport const a = getAppMeta\n",
      ),
    ).not.toHaveLength(0)
  })
  it('client code cannot embed privileged key names', async () => {
    expect(await lint('apps/web/src/shared/x.ts', "export const k = 'SERVICE_ROLE_KEY'\n")).not.toHaveLength(
      0,
    )
  })
})
describe('transfer boundaries', () => {
  it('transfer cannot import react, supabase or other workspace packages, but may use its parsers', async () => {
    for (const bad of [
      "import { useState } from 'react'\n",
      "import { createClient } from '@supabase/supabase-js'\n",
      "import { x } from '@smart-wardrobe/database'\nexport const a = x\n",
    ])
      expect(await lint('packages/transfer/src/x.ts', bad)).not.toHaveLength(0)
    expect(
      await lint(
        'packages/transfer/src/ok.ts',
        "import { unzipSync } from 'fflate'\nexport const a = unzipSync\n",
      ),
    ).toHaveLength(0)
  })
})
describe('image processing boundaries', () => {
  it('image-processing cannot import react, supabase or other workspace packages', async () => {
    expect(
      await lint('packages/image-processing/src/x.ts', "import { useState } from 'react'\n"),
    ).not.toHaveLength(0)
    expect(
      await lint(
        'packages/image-processing/src/x.ts',
        "import { createClient } from '@supabase/supabase-js'\n",
      ),
    ).not.toHaveLength(0)
    expect(
      await lint(
        'packages/image-processing/src/x.ts',
        "import { x } from '@smart-wardrobe/database'\nexport const a = x\n",
      ),
    ).not.toHaveLength(0)
    expect(
      await lint(
        'packages/image-processing/src/ok.ts',
        "import encode from '@jsquash/webp/encode'\nexport const a = encode\n",
      ),
    ).toHaveLength(0)
  })
  it('components cannot import it; hooks can', async () => {
    expect(
      await lint(
        'apps/web/src/features/upload/Bad.tsx',
        "import { processInWorker } from '@smart-wardrobe/image-processing'\nexport const a = processInWorker\n",
      ),
    ).not.toHaveLength(0)
    expect(
      await lint(
        'apps/web/src/features/upload/use-ok.ts',
        "import { processInWorker } from '@smart-wardrobe/image-processing'\nexport const a = processInWorker\n",
      ),
    ).toHaveLength(0)
  })
  it('privileged key names stay banned in app code but allowed in local integration tests', async () => {
    expect(await lint('packages/database/src/x.ts', "export const k = 'service_role'\n")).not.toHaveLength(0)
    expect(
      await lint('packages/database/src/x.integration.test.ts', "export const k = 'service_role'\n"),
    ).toHaveLength(0)
  })
})
describe('allowed code passes', () => {
  it('feature hooks may use the database package; features index may be imported', async () => {
    expect(
      await lint(
        'apps/web/src/features/health/ok.ts',
        "import { getAppMeta } from '@smart-wardrobe/database'\nexport const a = getAppMeta\n",
      ),
    ).toHaveLength(0)
    expect(
      await lint(
        'apps/web/src/app/ok.ts',
        "import { HealthBadge } from '../features/health'\nexport const a = HealthBadge\n",
      ),
    ).toHaveLength(0)
    expect(await lint('packages/domain/src/ok.ts', 'export const a = 1\n')).toHaveLength(0)
  })

  it('the experimental cutout is reachable from its one hook only', async () => {
    const imp = "import '@smart-wardrobe/local-cutout'\n"
    expect((await lint('apps/web/src/features/upload/UploadScreen.tsx', imp)).length).toBeGreaterThan(0)
    expect((await lint('apps/web/src/features/wardrobe/use-items.ts', imp)).length).toBeGreaterThan(0)
    expect((await lint('apps/web/src/shared/anything.ts', imp)).length).toBeGreaterThan(0)
    expect(await lint('apps/web/src/features/upload/use-smart-cutout.ts', imp)).toEqual([])
    expect((await lint('packages/image-processing/src/x.ts', imp)).length).toBeGreaterThan(0)
    expect(
      (await lint('packages/local-cutout/src/x.ts', "import '@smart-wardrobe/database'\n")).length,
    ).toBeGreaterThan(0)
  })
})
