# Start the build

Merge the package contents at the repository root, preserving existing instructions. The package contains planning material. The app, dependency manifests, migrations and CI workflows are deliverables of the implementation.

## First prompt for Codex or Claude Code

> Implement Smart Wardrobe using AGENTS.md and IMPLEMENTATION_PLAN.md. Inspect the repository and current progress first. Read the relevant OpenSpec requirements, design contracts and ADRs. Start with validate-mobile-editor and build the smallest working mobile canvas prototype. Run the tests, record measurable evidence, and carry the proven pieces into the workspace. Continue through the dependency order without routine approval requests. Prioritize a working private cross-device outfit journey by phase 8. Never claim untested physical-device behavior. Keep the app on free infrastructure, use local fixtures, and never merge to main without being asked, because a merge deploys to production. Report completed changes, checks, unresolved risks and the next executable task.

## Validation

From the repository root run `pnpm dlx @fission-ai/openspec@2.4.2 validate --all --strict --no-interactive`. Pin this CLI in the workspace once initialized. After phase 1 use the local executable. The first change adds prototype evidence requirements. Its checkboxes start empty.
