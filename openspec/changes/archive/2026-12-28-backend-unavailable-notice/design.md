## Context

The browser client wraps `fetch` to disable caching. Every backend call (data, auth, storage, functions) passes through it, so reachability can be observed there without touching feature code. Components may not import the database package, so the signal goes through a shared store.

## Decisions

1. `createAppClient` takes an optional `onReach(ok)` callback invoked per response or failure. Failure means a network error while `navigator.onLine` is true, or a status of 500 or above. Anything else, including 4xx, counts as reachable. Aborted requests are ignored.
2. A small store in `apps/web/src/shared` holds the flag and exposes a hook; the notice is rendered by `ConnectionNotices` beside the existing ones.
3. Retry refetches active queries; the flag clears only on a real success, not on the click.
4. The notice does not appear while offline.

## Risks

A single failing function that returns 500 for its own reasons shows the notice until the next success; accepted, since it still means something on the service side is failing.
