import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkout, git } from './git.mjs'
import { decodePng, difference, encodePng } from './png.mjs'
import { answer, scenes } from './scenes.mjs'
import { affectsScreens, describeScreens, readPicture, takeScreens } from './screens.mjs'

/** A plain picture, optionally with one pixel changed by `delta`. */
function picture(value, { delta = 0, width = 4, height = 3 } = {}) {
  const rows = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) rows.fill(value, y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1))
  rows[1] += delta
  return encodePng(width, height, rows)
}

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'factory-screens-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function world(t, draw) {
  const dir = folder(t)
  const source = join(dir, 'source')
  git(['init', '--quiet', source])
  const save = (name) => {
    writeFileSync(join(source, 'version'), name)
    writeFileSync(join(source, 'vercel.json'), '{"git":{"deploymentEnabled":{"factory/**":false}}}')
    git(['-C', source, 'add', '.'])
    git(['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', name])
    return git(['-C', source, 'rev-parse', 'HEAD']).trim()
  }
  const run = { baseSha: save('before'), head: save('after') }
  const { repo } = checkout(source, run.head, join(dir, 'implement'))
  const specs = []
  const take = () =>
    takeScreens(
      { run, repo, directory: join(dir, 'screens') },
      {
        prepare: () => {},
        exec: async (spec) => {
          specs.push(spec)
          const mount = (name) => spec.writable.find(([, to]) => to === name)[0]
          const side = execFileSync('cat', [join(mount('/work'), 'version')], { encoding: 'utf8' })
          return { code: draw(side, mount('/out')) ?? 0, stopped: null }
        },
      },
    )
  return { run, repo, take, specs, dir }
}
const [first, second, third] = scenes.map(({ name }) => name)
const put = (out, name, data) => writeFileSync(join(out, `${name}.png`), data)

test('stores only screens that look different, apart from the change and with host builds off', async (t) => {
  const w = world(t, (side, out) => {
    put(out, first, picture(100, { delta: side === 'after' ? 2 : 0 })) // a rounding step
    put(out, second, picture(side === 'after' ? 200 : 100))
    if (side === 'before') put(out, third, picture(1))
    put(out, 'not-a-screen', picture(1))
  })
  const screens = await w.take()
  assert.deepEqual([screens.compared, screens.lost, screens.more], [2, [third], 0])
  assert.deepEqual(screens.shown, [{ name: second, before: true }])
  const at = (...args) => git([`--git-dir=${w.repo}`, ...args])
  assert.deepEqual(at('ls-tree', '-r', '--name-only', screens.commit).trim().split('\n'), [
    `after/${second}.png`,
    `before/${second}.png`,
    'vercel.json',
  ])
  assert.equal(at('rev-list', '--count', screens.commit).trim(), '1')
  assert.match(at('show', `${screens.commit}:vercel.json`), /factory/)
  for (const spec of w.specs) {
    assert.deepEqual(Object.keys(spec.env), ['CI', 'PLAYWRIGHT_BROWSERS_PATH'])
    assert.equal(spec.writable.length, 2)
  }

  const text = describeScreens({ ...w.run, screens }, 'o/r', true).join('\n\n')
  assert.match(text, /^\*\*Not rendered after the change:\*\*/)
  assert.match(text, /<details>\n<summary>Screenshots: 1 changed picture, before and after<\/summary>\n\n/)
  assert.ok(text.includes(`https://raw.githubusercontent.com/o/r/${screens.commit}/before/${second}.png`))
  assert.match(describeScreens({ ...w.run, screens }, 'o/r', false).join(), /could not be uploaded/)
  assert.deepEqual(describeScreens({ ...w.run, head: 'other', screens }, 'o/r', true), [])
})

test('shows at most six pictures, the largest changes first, and counts the rest', async (t) => {
  const names = scenes.slice(0, 8).map(({ name }) => name)
  const w = world(t, (side, out) =>
    names.forEach((name, i) =>
      put(out, name, side === 'before' ? picture(9) : i < 2 ? picture(9, { delta: 99 }) : picture(200)),
    ),
  )
  const screens = await w.take()
  assert.deepEqual(
    screens.shown.map(({ name }) => name),
    names.slice(2),
  )
  assert.equal(screens.more, 2)
  assert.match(describeScreens({ ...w.run, screens }, 'o/r', true).join(), /8 changed pictures.*the 6 with/s)
})

test('no difference and a failed capture are said plainly and store nothing', async (t) => {
  const same = world(t, (_, out) => put(out, first, picture(1)))
  const screens = await same.take()
  assert.equal(screens.commit, undefined)
  assert.match(
    describeScreens({ ...same.run, screens }, 'o/r', false).join(),
    /1 pictures.*none look different/,
  )
  const failed = world(t, (side) => (side === 'after' ? 2 : 0))
  const result = await failed.take()
  assert.match(result.unavailable, /changed version could not/)
  assert.match(describeScreens({ ...failed.run, screens: result }, 'o/r', true).join(), /^No pictures/)
  assert.match((await world(t, () => 0).take()).unavailable, /no screen/)
})

test('reads only ordinary, valid pictures of a sane size, and keeps nothing but pixels', (t) => {
  const dir = folder(t)
  const at = (name, data) => {
    writeFileSync(join(dir, name), data)
    return join(dir, name)
  }
  const good = picture(7)
  const original = at('good.png', Buffer.concat([good, Buffer.from('HIDDEN')]))
  assert.ok(readPicture(original).clean.equals(good))
  symlinkSync(original, join(dir, 'link.png'))
  execFileSync('mkfifo', [join(dir, 'pipe.png')])
  mkdirSync(join(dir, 'folder.png'))
  for (const name of ['link.png', 'pipe.png', 'folder.png', 'missing.png']) {
    assert.equal(readPicture(join(dir, name)), null, name)
  }
  const bomb = encodePng(4, 3, Buffer.alloc(1_000_000))
  for (const [name, data] of [
    ['text', Buffer.from('secret')],
    ['cut', good.subarray(0, 50)],
    ['bomb', bomb],
    ['wide', picture(1, { width: 1281 })],
    ['large', Buffer.alloc(5 * 1024 * 1024)],
  ]) {
    assert.equal(readPicture(at(`${name}.png`, data)), null, name)
  }
})

test('decodes every row filter and ignores differences no one can see', () => {
  // Two rows of two RGB pixels; the second row uses the filter under test to reproduce the first.
  const row = [10, 20, 30, 40, 50, 60]
  const second = {
    0: row,
    1: [10, 20, 30, 30, 30, 30],
    2: [0, 0, 0, 0, 0, 0],
    3: [5, 10, 15, 15, 15, 15],
    4: [0, 0, 0, 0, 0, 0],
  }
  for (const [filter, bytes] of Object.entries(second)) {
    const { pixels } = decodePng(encodePng(2, 2, Buffer.from([0, ...row, Number(filter), ...bytes]), 3))
    assert.deepEqual([...pixels], [...row, ...row], `filter ${filter}`)
  }
  const share = (delta) => difference(decodePng(picture(50)), decodePng(picture(50, { delta })))
  assert.equal(share(8), 0)
  assert.equal(share(9), 1 / 12)
  assert.equal(difference(decodePng(picture(1)), decodePng(picture(1, { height: 4 }))), 1)
})

test('only interface code asks for pictures, and the synthetic account is self-contained', () => {
  assert.ok(affectsScreens(['docs/A.md', 'packages/ui/src/Button.tsx']))
  assert.ok(affectsScreens(['apps/web/src/locales/en.json']))
  assert.ok(!affectsScreens(['docs/A.md', 'apps/web/src/app/App.test.tsx', 'apps/web/e2e/a.spec.ts']))
  assert.equal(new Set(scenes.map(({ name }) => name)).size, scenes.length)
  assert.ok(scenes.every(({ name }) => /^[a-z-]+$/.test(name)))
  const items = answer('/stub/rest/v1/rpc/list_items', {}).json
  assert.ok(items.length)
  assert.deepEqual(answer('/stub/rest/v1/rpc/list_items', {}, 'empty').json, [])
  assert.deepEqual(answer('/stub/rest/v1/unknown').json, [])
  assert.ok(answer(`/stub/storage/v1/object/wardrobe/${items[0].thumb_key}`).image.length)
})
