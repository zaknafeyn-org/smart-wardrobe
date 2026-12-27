## Decisions

- **Server functions, not table writes.** Admins never get write grants. Each operation is a SECURITY DEFINER function that checks `private.is_admin()`, validates input, writes an `audit_events` row and returns.
- **Admin lock.** Role and status changes take one advisory lock before counting active admins, so two admins demoting each other at once cannot leave none.
- **Content stays private.** The member list returns identifiers, role, status, limits and counters. No names of garments, previews, outfits or links.
- **Defaults are copied at activation.** Changing defaults touches only `quota_defaults`.
- **Capacity alerts are display.** The screen computes percentages of the global ceiling (stored plus reserved) and shows warnings at 80% and 90%. There is no notification service.
- **Suspension.** The existing trigger removes sessions; every function and policy already checks active membership. Tests cover each entry point with a still-valid claim.
