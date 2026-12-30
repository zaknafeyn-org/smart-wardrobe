export const repository = 'zaknafeyn-org/smart-wardrobe'
const endpoint = 'https://api.github.com/graphql'
const [owner, name] = repository.split('/')
const issueFields =
  'number state createdAt lastEditedAt labels(first:100) { nodes { name } pageInfo { hasNextPage } }'
const ready = 'factory:ready'
const queries = {
  probe: `query($owner:String!, $name:String!) {
    repository(owner:$owner, name:$name) { issues(first:1) { totalCount } }
  }`,
  scope: `query($owner:String!, $name:String!, $number:Int!) {
    repository(owner:$owner, name:$name) { issue(number:$number) { number title body createdAt lastEditedAt } }
  }`,
  comments: `query($owner:String!, $name:String!, $number:Int!, $cursor:String) {
    repository(owner:$owner, name:$name) { issue(number:$number) {
      number
      comments(first:100, after:$cursor) {
        nodes { id author { login } authorAssociation body createdAt lastEditedAt editor { login } }
        pageInfo { hasNextPage endCursor }
      }
    } }
  }`,
  list: `query($owner:String!, $name:String!, $cursor:String) {
    repository(owner:$owner, name:$name) {
      issues(states:OPEN, first:100, after:$cursor, orderBy:{field:CREATED_AT,direction:ASC}) {
        nodes { ${issueFields} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }`,
  detail: `query($owner:String!, $name:String!, $number:Int!, $cursor:String) {
    repository(owner:$owner, name:$name) { issue(number:$number) {
      ${issueFields}
      timelineItems(last:100, before:$cursor, itemTypes:[LABELED_EVENT, UNLABELED_EVENT, RENAMED_TITLE_EVENT]) {
        nodes {
          __typename
          ... on LabeledEvent { createdAt actor { login } label { name } }
          ... on UnlabeledEvent { createdAt label { name } }
          ... on RenamedTitleEvent { createdAt }
        }
        pageInfo { hasPreviousPage startCursor }
      }
    } }
  }`,
}

export class SourceError extends Error {}

function disposition(issue) {
  if (issue.state === 'CLOSED') return 'closed'
  if (!Array.isArray(issue.labels?.nodes) || issue.labels.pageInfo?.hasNextPage !== false) {
    throw new SourceError('Incomplete issue labels; cannot establish readiness.')
  }
  return issue.labels.nodes.some((label) => label?.name === ready) ? null : 'discovered'
}

export function github(
  token,
  { fetcher = fetch, signal = AbortSignal.timeout(45_000), maintainers = [] } = {},
) {
  const trusted = new Set(maintainers.map((login) => login.toLowerCase()))
  if (!token?.trim()) throw new SourceError('Set a repository-scoped read-only FACTORY_GITHUB_TOKEN.')
  async function read(operation, variables) {
    let response
    try {
      response = await fetcher(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ query: queries[operation], variables: { owner, name, ...variables } }),
      })
    } catch {
      throw new SourceError('GitHub connection failed or timed out.')
    }
    if (!response.ok) throw new SourceError(`GitHub read failed (HTTP ${response.status}).`)
    let payload
    try {
      payload = await response.json()
    } catch {
      throw new SourceError('Invalid GitHub response.')
    }
    if (payload?.errors?.length || !payload?.data?.repository) {
      throw new SourceError('GitHub repository data unavailable. Check read permission and rate limits.')
    }
    return payload.data.repository
  }
  return {
    async probe() {
      const result = await read('probe', {})
      if (!Number.isSafeInteger(result.issues?.totalCount))
        throw new SourceError('GitHub issues are not readable.')
    },
    async list() {
      const issues = new Map()
      let cursor = null
      for (let page = 0; page < 100; page++) {
        const { issues: result } = await read('list', { cursor })
        if (!Array.isArray(result?.nodes) || typeof result.pageInfo?.hasNextPage !== 'boolean') break
        for (const issue of result.nodes) {
          if (!Number.isSafeInteger(issue?.number) || issue.state !== 'OPEN')
            throw new SourceError('Invalid open issue.')
          issues.set(issue.number, issue)
        }
        if (!result.pageInfo.hasNextPage) return issues
        const next = result.pageInfo.endCursor
        if (typeof next !== 'string' || next === cursor) break
        cursor = next
      }
      throw new SourceError('Incomplete GitHub issue snapshot.')
    },
    async detail(number) {
      let cursor = null
      for (let page = 0; page < 100; page++) {
        const { issue } = await read('detail', { number, cursor })
        if (issue?.number !== number || !['OPEN', 'CLOSED'].includes(issue.state)) {
          throw new SourceError('Unable to confirm a previously observed issue.')
        }
        const basic = disposition(issue)
        if (basic) return { ...issue, disposition: basic }
        const timeline = issue.timelineItems
        if (!Array.isArray(timeline?.nodes) || typeof timeline.pageInfo?.hasPreviousPage !== 'boolean') break
        for (const event of [...timeline.nodes].reverse()) {
          if (event?.__typename === 'RenamedTitleEvent') return { ...issue, disposition: 'approval-required' }
          if (event?.label?.name !== ready) continue
          const approved = Date.parse(event.createdAt)
          const revision = Date.parse(issue.lastEditedAt ?? issue.createdAt)
          const authorized =
            event.__typename === 'LabeledEvent' &&
            trusted.has(event.actor?.login?.toLowerCase()) &&
            approved > revision
          return { ...issue, disposition: authorized ? 'ready' : 'approval-required' }
        }
        if (!timeline.pageInfo.hasPreviousPage) return { ...issue, disposition: 'approval-required' }
        const next = timeline.pageInfo.startCursor
        if (typeof next !== 'string' || next === cursor) break
        cursor = next
      }
      throw new SourceError('Incomplete readiness event history.')
    },
    /** Title and body of one issue, read only when an operator selects it for the pilot. */
    async content(number) {
      const { issue } = await read('scope', { number })
      if (issue?.number !== number || typeof issue.title !== 'string' || typeof issue.body !== 'string') {
        throw new SourceError('Unable to read the selected issue.')
      }
      return issue
    },
    /** All comments, oldest first. `trusted` means a maintainer wrote it and nobody else edited it. */
    async comments(number) {
      const all = []
      let cursor = null
      for (let page = 0; page < 20; page++) {
        const { issue } = await read('comments', { number, cursor })
        const { nodes, pageInfo } = issue?.comments ?? {}
        if (issue?.number !== number || !Array.isArray(nodes) || typeof pageInfo?.hasNextPage !== 'boolean') {
          break
        }
        for (const { id, author, authorAssociation, body, lastEditedAt, editor } of nodes) {
          if (typeof id !== 'string' || typeof body !== 'string') throw new SourceError('Invalid comment.')
          const known = (actor) => trusted.has(actor?.login?.toLowerCase())
          all.push({
            id,
            body,
            editedAt: lastEditedAt ?? null,
            association: authorAssociation,
            trusted: known(author) && (!lastEditedAt || known(editor)),
          })
        }
        if (!pageInfo.hasNextPage) return all
        if (typeof pageInfo.endCursor !== 'string' || pageInfo.endCursor === cursor) break
        cursor = pageInfo.endCursor
      }
      throw new SourceError('Incomplete issue comments.')
    },
    async reconcile(issue) {
      const basic = disposition(issue)
      return basic ? { ...issue, disposition: basic } : this.detail(issue.number)
    },
  }
}
