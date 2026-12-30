/**
 * Pictures of the result: the fixed screens before and after a change. The capture runs next to
 * agent-written code, so whatever it leaves behind is checked here before it is stored.
 */
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { install } from './checks.mjs'
import { checkout, git } from './git.mjs'
import { decodePng, difference } from './png.mjs'
import { runSandboxed } from './sandbox.mjs'
import { scenes } from './scenes.mjs'

const factory = dirname(fileURLToPath(import.meta.url))
const limits = { shown: 6, bytes: 4 * 1024 * 1024 }

export const browsers = () => process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), '.cache/ms-playwright')

/** Interface code, not its tests. */
export const affectsScreens = (paths) =>
  paths.some((path) => /^(apps\/web|packages\/[\w-]+)\/src\//.test(path) && !/\.test\.\w+$/.test(path))

/** Null unless the path is an ordinary, valid picture. Never follows a link or waits on a pipe. */
export function readPicture(path) {
  let fd
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.size > limits.bytes) return null
    return decodePng(readFileSync(fd))
  } catch {
    return null
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

async function render(repo, sha, directory, { prepare, exec }) {
  const { work } = checkout(repo, sha, directory)
  const out = join(directory, 'out')
  mkdirSync(out)
  prepare(work)
  const result = await exec(
    {
      readOnly: [
        [dirname(dirname(process.execPath)), '/opt/node'],
        [factory, '/opt/factory'],
        [browsers(), '/browsers'],
        ...(existsSync('/etc/fonts') ? [['/etc/fonts', '/etc/fonts']] : []),
      ],
      writable: [
        [work, '/work'],
        [out, '/out'],
      ],
      cwd: '/work/apps/web',
      env: { CI: '1', PLAYWRIGHT_BROWSERS_PATH: '/browsers' },
    },
    ['/opt/node/bin/node', '/opt/factory/capture.mjs'],
    { timeoutMs: 300_000 },
  )
  if (result.code !== 0 || result.stopped) return null
  return out
}

/** Stores the pictures as an orphan commit with the hosting rules, apart from the change itself. */
function store(repo, head, files, directory) {
  const index = { env: { GIT_INDEX_FILE: join(directory, 'index') } }
  const at = (...args) => git([`--git-dir=${repo}`, ...args], index).trim()
  const add = (path, blob) => at('update-index', '--add', '--cacheinfo', `100644,${blob},${path}`)
  add('vercel.json', at('rev-parse', '--verify', `${head}:vercel.json`))
  for (const [path, content] of files) {
    const file = join(directory, 'picture.png')
    writeFileSync(file, content)
    add(path, at('hash-object', '-w', '--no-filters', file))
  }
  const identity = ['-c', 'user.name=smart-wardrobe-factory', '-c', 'user.email=factory@invalid']
  return at(...identity, 'commit-tree', '-m', `Pictures for ${head}`, at('write-tree'))
}

/**
 * Compares every screen at the base and at the reviewed commit. Resolves to what the draft can say
 * about them; `unavailable` is a fixed phrase, never output of the capture.
 */
export async function takeScreens({ run, repo, directory }, deps = {}) {
  const { prepare = install, exec = runSandboxed } = deps
  const { head, baseSha } = run
  const unavailable = (reason) => ({ head, unavailable: reason })
  if (!deps.exec && !existsSync(browsers())) return unavailable('the factory host has no browser for it')
  rmSync(directory, { recursive: true, force: true })
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  try {
    const [before, after] = await Promise.all(
      Object.entries({ before: baseSha, after: head }).map(([name, sha]) =>
        render(repo, sha, join(directory, name), { prepare, exec }),
      ),
    )
    if (!before) return unavailable('the version before the change could not be rendered')
    if (!after) return unavailable('the changed version could not be rendered')
    const result = { head, compared: 0, shown: [], more: 0, lost: [] }
    const changed = []
    for (const { name } of scenes) {
      const [old, current] = [before, after].map((out) => readPicture(join(out, `${name}.png`)))
      if (old && !current) result.lost.push(name)
      if (!current) continue
      result.compared++
      const share = old ? difference(old, current) : 1
      if (share) changed.push({ name, share, before: old?.clean, after: current.clean })
    }
    if (!result.compared) return unavailable('no screen could be rendered')
    const chosen = [...changed].sort((a, b) => b.share - a.share).slice(0, limits.shown)
    result.more = changed.length - chosen.length
    result.shown = changed
      .filter((item) => chosen.includes(item))
      .map((item) => ({ name: item.name, before: Boolean(item.before) }))
    if (chosen.length) {
      const files = chosen.flatMap((item) => [
        ...(item.before ? [[`before/${item.name}.png`, item.before]] : []),
        [`after/${item.name}.png`, item.after],
      ])
      result.commit = store(repo, head, files, directory)
    }
    return result
  } catch {
    return unavailable('the pictures could not be made')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

const place = ({ title, device, viewport, path, click }) =>
  `**${title}** (${device}, ${viewport.width} px wide, \`${path}\`${click ? `, after pressing "${click}"` : ''})`

/** The part of the draft description about pictures; empty when the change has no interface code. */
export function describeScreens(run, repository, uploaded) {
  const { screens } = run
  if (!screens || screens.head !== run.head) return []
  if (screens.unavailable) return [`No pictures: ${screens.unavailable}. This is not a check result.`]
  const byName = new Map(scenes.map((scene) => [scene.name, scene]))
  const lost = screens.lost.length
    ? [
        `**Not rendered after the change:** ${screens.lost.map((name) => place(byName.get(name))).join('; ')}. Check these first.`,
      ]
    : []
  const compared = `${screens.compared} pictures of known screens compared`
  if (!screens.shown.length) {
    return [
      ...lost,
      `${compared}; none look different. A change that needs other steps or data would not show.`,
    ]
  }
  if (!uploaded) return [...lost, 'No pictures: they could not be uploaded. This is not a check result.']
  const image = (side, name) => {
    const url = `https://raw.githubusercontent.com/${repository}/${screens.commit}/${side}/${name}.png`
    return `[![${side}: ${name}](${url})](${url})`
  }
  const total = screens.shown.length + screens.more
  return [
    ...lost,
    [
      `<details>\n<summary>Screenshots: ${total} changed ${total === 1 ? 'picture' : 'pictures'}, before and after</summary>`,
      `Rendered from base \`${run.baseSha}\` and head \`${run.head}\` in Chromium with synthetic data; later commits are not shown. ${compared}${screens.more ? `; the ${screens.shown.length} with the largest changes are shown` : ''}. Name the screen when you give feedback.`,
      ...screens.shown.map(({ name, before }) =>
        [
          place(byName.get(name)),
          `| Before | After |\n| --- | --- |\n| ${before ? image('before', name) : 'Could not be rendered'} | ${image('after', name)} |`,
        ].join('\n\n'),
      ),
      '</details>',
    ].join('\n\n'),
  ]
}
