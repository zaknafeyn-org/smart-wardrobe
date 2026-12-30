# Proposal

## Why

The issue forms make file paths optional, but scheduled dispatch skips any approved issue whose path field is blank. Reporters should be able to describe the desired change without knowing the repository layout.

## What Changes

- Scheduled dispatch accepts approved issues with no path section, a blank section or GitHub’s `_No response_` placeholder. A bounded, read-only model pass identifies the exact files the change and its tests need.
- The coordinator validates and freezes the inferred list before implementation. Explicit paths still take precedence, and malformed entries are still reported instead of ignored.
- Existing approval, low-risk policy, draft overlap protection, usage limits and independent review remain in force. Manual `pilot start` still requires explicit paths.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `factory-dispatch`: Resolve a scheduled issue’s file scope from explicit paths or bounded model discovery.

## Impact

Affects the Factory pilot dispatcher, scope binding, model roles, tests, issue forms and runbook. Pathless issues may use one additional model call. No app, release or production configuration changes. Behavior-change issues still depend on `factory-behavior-changes` for the separate OpenSpec workflow.
