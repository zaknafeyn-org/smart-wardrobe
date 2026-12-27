## Decisions

- **Pure core, thin worker.** Parsing, limits and matching are pure functions over bytes and strings in `@smart-wardrobe/transfer`, tested in Node with generated archives. The worker only holds the archive bytes for the session and answers `open` and `extract`.
- **Own central-directory scan, bounded inflate.** fflate's `unzipSync` sizes buffers from declared sizes, which an archive can lie about. The reader scans the central directory itself (entry count, names, encryption flag, symlink mode bits, zip64, declared sizes), applies the policy, then inflates each wanted entry with the streaming `Inflate` and stops at the per-file and total limit on the bytes actually produced. A declared size that differs from the produced size rejects the archive.
- **Limits.** 100 rows, 20 MiB per source image, 200 MiB compressed archive, 400 MiB inflated, 500 entries, 5 MiB manifest. Never truncated silently: an archive or manifest over a limit is refused whole.
- **Refused entries.** Traversal (`..`), absolute or drive paths, backslashes, NUL, duplicate normalized paths (NFC, case-folded), symlinks, encrypted entries, nested archives and executable formats. Directory entries and OS junk (`__MACOSX/`, `.DS_Store`) are ignored.
- **Matching.** A category or subcategory label matches an owner label or the canonical (English) seed name, trimmed and case-insensitively. More than one match is an error, a child needs its parent, nothing matching is a proposal that needs approval. Colors match the fixed palette first, then the owner's custom colors.
- **Approvals.** New labels are listed with the rows that need them. Nothing is created until the member approves, and rows depending on a declined label are left unimported with a row-level outcome.
- **Duplicates.** The same file referenced twice and the same source hash within the batch or already in the wardrobe are listed with Skip (default) or Keep.
- **Commit.** Per row: extract, optimize in the image worker, upload with the row's operation key, then set the remaining fields with `update_item`. Both steps are idempotent so a retry of a failed row replays safely. Operation keys derive from a random salt stored in `sessionStorage` under the archive hash, so a reload resumes and a later import of the same archive starts fresh. At most three rows run at once. A quota refusal stops dispatch and leaves the remaining rows retryable.
- **errors.csv.** `row,image,field,code,message`, written with the reversible formula-prefix escaping; messages are fixed English text without identifiers.

## Risks

A 400 MiB archive in worker memory is heavy on a phone; the limits are the proposal's values and the real device test is pending. Garment fields are set in a second request, so an interrupted import can leave an item without its extra fields until the row is retried.
