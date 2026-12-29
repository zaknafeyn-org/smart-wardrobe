import assert from 'node:assert/strict'

/** A fake GitHub read API for one issue, approved by `maintainer`. */
export function issueSource(issue) {
  return async (url, options) => {
    assert.equal(url, 'https://api.github.com/graphql')
    const { query } = JSON.parse(options.body)
    assert.match(query, /^query\(/)
    const data = {
      number: 1,
      state: issue.state ?? 'OPEN',
      title: issue.title ?? 'Fix a typo in the grid caption',
      body: issue.body ?? 'The caption says Wardobe.',
      createdAt: '2025-01-01T00:00:00Z',
      lastEditedAt: issue.editedAt ?? null,
      labels: {
        nodes: (issue.labels ?? ['factory:ready']).map((name) => ({ name })),
        pageInfo: { hasNextPage: false },
      },
      timelineItems: {
        nodes: [
          {
            __typename: 'LabeledEvent',
            actor: { login: 'maintainer' },
            label: { name: 'factory:ready' },
            createdAt: '2025-01-02T00:00:00Z',
          },
        ],
        pageInfo: { hasPreviousPage: false },
      },
    }
    return Response.json({ data: { repository: { issue: data } } })
  }
}
