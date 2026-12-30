/**
 * Asking a maintainer for a missing detail, and continuing with the answer. A run asks only before
 * any code exists, rests without the worker slot, and treats accepted answers as approved scope.
 */
import { checkpoint, claimWaiting, finish, getRun, update } from './runs.mjs'
import { assertCurrent, bindSnapshot, readComments, ScopeError } from './scope.mjs'
import { factoryComment, issueNumber, maxRounds, questionMarker, trusted } from './status.mjs'

/** Thrown by a step that cannot continue without the maintainer. */
export class Question extends Error {
  constructor(questions) {
    super('A maintainer must answer a question.')
    this.questions = questions
  }
}

const mayAsk = (run) => (run.answers?.length ?? 0) < maxRounds
export const askingNote = (run) =>
  mayAsk(run) ? '' : '\nNo more questions can be asked. Continue with what is known or escalate.'

/** The approved text plus the answers given to earlier questions. */
export function taskText(run) {
  const rounds = (run.answers ?? []).map(
    ({ questions, comments }) =>
      `Asked:\n${questions.map((q) => `- ${q}`).join('\n')}\nAnswered:\n${comments.map((c) => c.body).join('\n\n')}`,
  )
  return [run.text, ...(rounds.length ? ['### Clarifications from the maintainer', ...rounds] : [])].join(
    '\n\n',
  )
}

/** Rests the active run until its question is answered. */
export function ask(db, id, questions) {
  const run = getRun(db, id)
  if (!mayAsk(run)) return finish(db, id, 'needs-maintainer', 'Still unclear after the allowed questions.')
  checkpoint(db, id, run.stage, { question: { round: (run.answers?.length ?? 0) + 1, questions } })
  finish(db, id, 'waiting-answer', 'Waiting for a maintainer to answer on the issue.')
}

/**
 * Looks for an answer to a waiting run. Returns `bound` when it can continue, `stopped` with the
 * reason when it no longer can, or neither while there is no answer.
 */
export async function answerFor(context, run) {
  const { db, baseSha } = context
  const stop = (status, stopped) => {
    if (getRun(db, run.id).status !== 'waiting-answer') return {}
    finish(db, run.id, status, stopped)
    return { stopped }
  }
  try {
    await assertCurrent(run, context)
  } catch (error) {
    if (!(error instanceof ScopeError)) throw error
    return stop('cancelled', error.message)
  }
  const comments = await readComments(issueNumber(run.selection), context)
  const asked = comments.findIndex(
    ({ body, association }) => body.startsWith(questionMarker(run)) && trusted.includes(association),
  )
  if (asked < 0) return {}
  const replies = comments
    .slice(asked + 1)
    .filter((comment) => comment.trusted && comment.body.trim() && !factoryComment.test(comment.body))
    .map(({ id, body, editedAt }) => ({ id, body, editedAt }))
  if (!replies.length) return {}
  const answers = [...(run.answers ?? []), { questions: run.question.questions, comments: replies }]
  try {
    // An answer can change which files are needed, so an inferred list is found again.
    return {
      bound: bindSnapshot(run.selection, run.inferred ? null : run.paths, { ...run, answers }, baseSha),
    }
  } catch (error) {
    if (!(error instanceof ScopeError)) throw error
    return stop('needs-maintainer', error.message)
  }
}

/** Claims an answered run and binds the answer before anything else can happen to it. */
export function resumeAnswered(db, id, bound) {
  if (!claimWaiting(db, id, 'waiting-answer')) return false
  update(db, id, { stage: 'answered', patch: { ...bound, question: null, reason: '' } })
  return true
}
