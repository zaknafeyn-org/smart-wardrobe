import { existsSync, lstatSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { openState, status, submit } from './state.mjs'
import { github, repository } from './github.mjs'
import { poll } from './poll.mjs'
import { doctor } from './doctor.mjs'

const [command, ...args] = process.argv.slice(2)
const directory =
  process.env.FACTORY_STATE_DIR ||
  join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'smart-wardrobe-factory')
process.umask(0o077)

async function run() {
  const [kind, value] = args
  if (
    !(['tick', 'status', 'doctor'].includes(command) && !args.length) &&
    !(command === 'submit' && args.length === 2 && ['direct', 'openspec'].includes(kind) && value.trim())
  ) {
    throw new Error(
      'Usage: factory tick | factory status | factory doctor | factory submit direct <request> | factory submit openspec <change>',
    )
  }
  if (kind === 'openspec') {
    const root = fileURLToPath(new URL('../../openspec/changes/', import.meta.url))
    const change = join(root, value)
    if (
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ||
      value === 'archive' ||
      !existsSync(join(change, '.openspec.yaml')) ||
      !lstatSync(change).isDirectory()
    ) {
      throw new Error('OpenSpec change is not active in this repository.')
    }
  }
  let db
  try {
    db = openState(directory)
  } catch {
    throw new Error('Unable to open local factory state. Check its location, permissions, and schema.')
  }
  try {
    if (command === 'doctor') {
      const report = await doctor({
        env: process.env,
        probeGitHub: () => github(process.env.FACTORY_GITHUB_TOKEN).probe(),
      })
      if (!report.ready) process.exitCode = 1
      return report
    }
    if (command === 'tick') {
      let source
      return await poll(db, repository, {
        list: () =>
          (source = github(process.env.FACTORY_GITHUB_TOKEN, {
            maintainers: (process.env.FACTORY_MAINTAINERS || '')
              .split(',')
              .map((name) => name.trim())
              .filter(Boolean),
          })).list(),
        detail: (number) => source.detail(number),
        reconcile: (issue) => source.reconcile(issue),
      })
    }
    return command === 'status' ? status(db, repository) : submit(db, kind, value)
  } finally {
    db.close()
  }
}

try {
  console.log(JSON.stringify(await run(), null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
