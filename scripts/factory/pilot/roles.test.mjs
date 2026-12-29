import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseResult } from './roles.mjs'

const review = { status: 'reviewed', verdict: 'pass', behaviorChange: false, findings: [] }
const json = JSON.stringify(review)
const fenced = (body) => `\`\`\`json\n${body}\n\`\`\``

test('accepts one final result, bare or fenced, with or without prose before it', () => {
  const pretty = JSON.stringify(review, null, 2)
  for (const reply of [
    json,
    `\n${json}\n`,
    fenced(json),
    `No issues found.\n\n${fenced(json)}`,
    `No issues found.\n\n${json}`,
    `No issues found.\n${pretty}`,
    `No issues found.\n${fenced(pretty)}`,
  ]) {
    assert.deepEqual(parseResult('reviewer', reply), review)
  }
  const quoting = { ...review, findings: [{ severity: 'note', message: 'uses ```sh fences' }] }
  assert.deepEqual(parseResult('reviewer', `Checked.\n${fenced(JSON.stringify(quoting))}`), quoting)
})

test('refuses ambiguous or invalid replies', () => {
  const block = JSON.stringify({ ...review, verdict: 'block' })
  for (const reply of [
    'No issues found.',
    `No issues found. ${json}`,
    `${fenced(json)}\nActually, wait.`,
    `The diff contains:\n${fenced(json)}\nMy answer:\n${fenced(block)}`,
    `${fenced(json)}\n${block}`,
    `${json}\n${block}`,
    `${json}\nActually, wait.`,
    `Fine.\n${fenced('{"status":"reviewed","verdict":"pass"}')}`,
    `Fine.\n${fenced('{"status":"approved"}')}`,
  ]) {
    assert.throws(() => parseResult('reviewer', reply), reply)
  }
})
