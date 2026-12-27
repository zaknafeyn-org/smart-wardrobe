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
})
