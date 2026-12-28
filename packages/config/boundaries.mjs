// ADR 0002 / docs/ARCHITECTURE.md import boundaries, expressed as ESLint flat-config blocks.
const frameworkPatterns = [
  'react',
  'react-dom',
  'react/*',
  'react-konva',
  'konva',
  '@supabase/*',
  '@tanstack/*',
  'zustand',
]

const componentPattern = {
  group: [
    '@supabase/*',
    '@smart-wardrobe/database',
    '@smart-wardrobe/image-processing',
    '@smart-wardrobe/local-cutout',
    '**/shared/supabase',
  ],
  message: 'Components must call feature hooks, not Supabase (AGENTS.md).',
}
// The experimental on-device cutout (ONNX runtime and model) is reachable from one flagged hook only.
const experiment = {
  group: ['@smart-wardrobe/local-cutout'],
  message:
    'Only features/upload/use-smart-cutout.ts may load the experimental cutout (flag off must load nothing).',
}
const featureInternals = { group: ['**/features/*/*'], message: 'Import features through their index.ts.' }

export const boundaryRules = [
  {
    // Domain is pure: no framework, renderer or backend imports, and no other workspace package.
    files: ['packages/domain/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...frameworkPatterns, '@smart-wardrobe/*'],
              message: 'domain must stay pure (ADR 0002).',
            },
          ],
        },
      ],
    },
  },
  {
    // The pure editor core may use domain only.
    files: ['packages/outfit-editor/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@supabase/*', '@tanstack/*', '@smart-wardrobe/database', '@smart-wardrobe/web'],
              message: 'outfit-editor must not know about the backend.',
            },
          ],
        },
      ],
    },
  },
  {
    // Image processing is browser-pure: no framework, no backend, no other workspace package.
    files: ['packages/image-processing/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...frameworkPatterns, '@smart-wardrobe/*'],
              message: 'image-processing must stay free of frameworks and the backend (ADR 0002).',
            },
          ],
        },
      ],
    },
  },
  {
    // Import and export formats are browser-pure: no framework, no backend, no other workspace package.
    files: ['packages/transfer/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...frameworkPatterns, '@smart-wardrobe/*'],
              message: 'transfer must stay free of frameworks and the backend (ADR 0002).',
            },
          ],
        },
      ],
    },
  },
  {
    // React components never call Supabase or repositories directly; feature hooks (.ts) do.
    // Disjoint blocks: flat config lets a later matching block replace an earlier rule entirely.
    files: ['apps/web/src/features/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [componentPattern] }] },
  },
  {
    files: ['apps/web/src/**/*.tsx'],
    ignores: ['apps/web/src/features/**', '**/*.test.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [componentPattern, featureInternals] }] },
  },
  {
    // Features expose a public index.ts; other code may not reach into their internals.
    files: ['apps/web/src/**/*.ts'],
    ignores: ['apps/web/src/features/**', '**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [featureInternals, experiment] }] },
  },
  {
    files: ['apps/web/src/features/**/*.ts'],
    ignores: ['apps/web/src/features/upload/use-smart-cutout.ts', '**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: [experiment] }] },
  },
  {
    // The package itself stays free of frameworks, the backend and the other workspace packages.
    files: ['packages/local-cutout/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [...frameworkPatterns, '@smart-wardrobe/*'],
              message: 'local-cutout must stay isolated (ADR 0002).',
            },
          ],
        },
      ],
    },
  },
  {
    // Nothing in the browser app may reference privileged credentials.
    files: ['apps/web/src/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}'],
    // Local-stack integration tests act as the service role on purpose; they are never bundled.
    ignores: ['**/*.integration.test.ts', 'packages/database/src/upload/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/service_role|SECRET_KEY|SERVICE_ROLE/i]',
          message: 'No privileged keys in client code.',
        },
      ],
    },
  },
]
