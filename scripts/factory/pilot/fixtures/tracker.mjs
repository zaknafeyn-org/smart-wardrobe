/** In-memory issue labels and comments behind the status operations of the publisher API. */
export function tracker({ existing = null } = {}) {
  const issues = new Map()
  const writes = []
  const of = (number) => {
    if (!issues.has(number)) issues.set(number, { labels: new Set(), comments: [] })
    return issues.get(number)
  }
  let nextId = 1
  const node = ({ id, body, by = 'publisher', editor = null, editedAt = null, author_association }) => ({
    id: `C_${id}`,
    author: { login: by },
    authorAssociation: author_association,
    body,
    createdAt: '2026-01-01T00:00:00Z',
    lastEditedAt: editedAt,
    editor: editor && { login: editor },
  })
  return {
    of,
    writes,
    /** A comment by someone other than the factory. */
    reply(number, body, { by = 'maintainer', association = 'OWNER', ...rest } = {}) {
      const comment = { id: nextId++, body, by, author_association: association, ...rest }
      of(number).comments.push(comment)
      return comment
    },
    /** The same comments as the read-only GraphQL source returns them. */
    graph: (number) => ({ nodes: of(number).comments.map(node), pageInfo: { hasNextPage: false } }),
    handles: (path) => /^\/(issues|labels)\//.test(path),
    view: (number) => ({
      labels: [...of(number).labels],
      comments: of(number).comments.map((comment) => comment.body),
    }),
    async request(method, path, body) {
      if (method !== 'GET') writes.push(`${method} ${path}`)
      const name = decodeURIComponent(path.split('/').at(-1))
      if (path.startsWith('/labels/')) return !existing || existing.includes(name) ? { name } : null
      const comment = /^\/issues\/comments\/(\d+)$/.exec(path)
      if (comment) {
        const all = [...issues.values()].flatMap((issue) => issue.comments)
        return Object.assign(
          all.find((item) => item.id === Number(comment[1])),
          { body: body.body },
        )
      }
      const number = Number(path.split('/')[2])
      const issue = of(number)
      if (path.includes('/comments')) {
        if (method === 'GET') return issue.comments.map((item) => ({ ...item }))
        const created = { id: nextId++, body: body.body, author_association: 'OWNER' }
        issue.comments.push(created)
        return created
      }
      if (method === 'GET') return [...issue.labels].map((label) => ({ name: label }))
      if (method === 'POST') body.labels.forEach((label) => issue.labels.add(label))
      else if (!issue.labels.delete(name)) throw new Error('GitHub DELETE failed (HTTP 404).')
      return []
    },
  }
}
