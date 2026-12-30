# Tasks

## 1. Optional issue scope

- [x] 1.1 Resolve omitted path sections from a single approved snapshot without making invalid explicit paths eligible; preserve manual `--path` and reject sensitive text before discovery. Cover missing, blank, `_No response_`, malformed and explicit inputs in dispatcher and scope tests.
- [x] 1.2 Add the bounded read-only discovery role and validate exact existing and new file paths against the pinned Git tree and policy. Test the model contract, read-only tools, and rejection of broad, escaped, sensitive, empty and oversized scopes.

## 2. Run lifecycle

- [x] 2.1 Claim the revision before discovery, record and bind the frozen list, and pass only that list into implementation and diff policy. Test one discovery per revision, no discovery for explicit paths, no extra scope on recovery and refusal of out-of-scope diffs.
- [x] 2.2 Defer inferred overlap and pause without occupying the slot or rerunning the model. Test that another issue can proceed, a waiting run rechecks approval and overlap, and discovery counts against existing limits and failure handling.
- [x] 2.3 Update the issue form hints and `docs/FACTORY.md`; reconcile the resolved-scope terminology with `factory-behavior-changes` during integration. Verify the form documents that leaving the field empty, rather than entering prose, opts into discovery.

## 3. Integration verification

- [x] 3.1 Run the full Factory suite on Node 22.18.0, exercise a scripted pathless issue through a reviewed draft in the test fixture, and run strict OpenSpec validation for the change and full tree. Record actual results and any pending host verification in `docs/PROGRESS.md`.
