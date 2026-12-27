import { useSchemaVersion } from './use-schema-version'

export function HealthBadge() {
  const q = useSchemaVersion()
  if (q.isPending) return <p>Checking backend…</p>
  if (q.isError) return <p role="alert">Backend unavailable</p>
  return <p data-testid="schema-version">Backend schema: {q.data ?? 'unknown'}</p>
}
