## Decisions

- **Deferred constraint trigger.** Publishing and preview refresh delete the published row and promote the draft in one transaction. A plain delete trigger would destroy links on every republish, so the check runs at commit and only removes links when no publication exists.
- **Impact carries the links.** `private.deletion_impact` returns, per outfit whose outcome is `delete_outfit` or `remove_publication`, the count of live (not revoked, not expired) links. Because `purge_item` compares the whole impact with what the member saw, a link created in between raises `impact_changed`.
- **One-time address.** The secret exists only in the browser state right after creation. Nothing in the list can reconstruct it. The copy button falls back to selecting the text when the clipboard is unavailable.
- **Confirmation.** Revoking asks inline before calling the server.
- **Placement.** The panel is part of the editor of a published outfit, built in `features/sharing` and used by the editor through the feature's index.
