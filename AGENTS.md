# Smart Wardrobe agent instructions

Work through IMPLEMENTATION_PLAN.md in dependency order. Read PRODUCT_SPEC.md, applicable docs/adr decisions and openspec/specs first. The specs describe the agreed target, not shipped functionality. The progress log records what actually works. Preserve existing repository guidance and local edits when integrating this package.

1. Inspect the tree, Git status and toolchain. Start with openspec/changes/validate-mobile-editor. Bootstrap a minimal disposable harness before the full workspace. Do not initialize over this OpenSpec tree.
2. Keep changes small. For later work use the pinned CLI to create a named change, record purpose, design, tests and numbered tasks. Reference approved baseline requirements. Add deltas for new behavior or changed contracts only. Never duplicate accepted requirements as ADDED. Validate affected changes and the full tree. Review archive diffs and archive only after verification.
3. Use conventional commits. Keep migrations, generated types, tests, specs and decisions together. Add a superseding ADR for a consequential reversal. No direct Supabase calls in React components, privileged keys in clients, silent quota bypasses or paid services.
4. Proceed autonomously on reversible work. Pause for destructive operations, major architectural changes or genuine ambiguity. Never deploy, upgrade billing, modify production data or send invitations as part of local implementation. Merging to `main` deploys to production (ADR 0013), so merge only when a maintainer asks for that merge.
5. Update docs/PROGRESS.md with evidence, pending physical tests and the next task. Report actual results. Continue safe independent work if credentials or hardware are missing.
