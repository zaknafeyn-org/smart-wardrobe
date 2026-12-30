/** Scripted role answers shared by the pilot tests. */
export const implemented = (files = { 'docs/GUIDE.md': 'Wardrobe\n' }) => ({
  files,
  result: { status: 'done', summary: 'IMPLEMENTER-SUMMARY', behaviorChange: false },
})
export const passed = {
  result: { status: 'reviewed', verdict: 'pass', behaviorChange: false, findings: [] },
}
export const specPassed = { result: { ...passed.result, behaviorChange: true, specVerdict: 'pass' } }
