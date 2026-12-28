## Why

When the hosted backend is paused (free projects pause after inactivity) or failing while the device itself is online, screens show scattered request errors and the person cannot tell it is the service, not their connection. The testing guide asks for a useful unavailable state.

## What Changes

- A quiet notice appears when the device is online but requests to the backend fail (no answer, or a server error), says the service is unavailable and that changes on screen stay, and offers Retry. It disappears by itself at the next successful request.
- Retry refetches what the screen is showing.
- Strings in English, Ukrainian and French. No change for offline devices, which keep their existing notice.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shell`: adds the unavailable notice next to the existing "Connectivity" behavior, which is referenced, not restated.

## Impact

`packages/database` client (an optional reachability callback), `apps/web` shared store, notices component, locales, tests. No schema or function change.
