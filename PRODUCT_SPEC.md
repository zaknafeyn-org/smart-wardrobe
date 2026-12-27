# Product specification

The personal wardrobe is private by default. Family members have separate accounts. Public access exists only through a deliberately generated outfit link. The following capabilities define the MVP.

## Control private registration and session access

- The service must require verified Google identity and either an allowlisted email or a matching single-use invitation valid for seven days.
- The service must restrict private data and files to their active owner even for app administrators.

## Provide an installable mobile-first interface

- The app must show bottom tabs for Clothes, Outfits, Collections and Profile with icons above translated labels.
- The app must preserve per-user names, language, light or dark or system theme, borders, card labels, column counts and batch size.
- The PWA must require a connection for private data and saves.

## Maintain a two-level personal taxonomy

- Each garment must reference exactly one owner category and optionally one matching child.
- Owners must create, rename, reorder and remove categories and children and manage storage locations and shared tags.

## Prepare optimized assets and detect exact duplicates

- The client must accept PNG, WebP and JPEG, normalize orientation, offer crop, quarter turns, horizontal flip and transparent trimming, and store optimized WebP plus thumbnail only.
- The app must support one image per garment, multiple file selection, individual overrides and owner-scoped exact duplicate suggestions.

## Enforce adjustable personal and global quotas

- The backend must enforce count and byte limits across concurrent uploads using server-verified sizes.
- The system must preserve existing content after a quota reduction and block positive growth in an exceeded dimension.

## Browse and maintain clothes

- The app must support configurable grids, load more, filter combinations, sorting, read-only detail and a separate edit action.
- Owners must update category, tags, seasons and location, archive and restore selected items.

## Compose portable freeform looks

- The editor must enforce one layer per garment and at most 30 layers, preserving normalized geometry and layer order.
- The editor must support drag, proportional resize, rotate, pinch, flip, stacking, removal, undo, redo, guides, zoom and pan.

## Maintain editable drafts and published looks

- The app must autosave nonempty private drafts and explicitly publish only named outfits with at least one layer.
- The app must show linked outfit previews on clothing detail and offer filtering by one or more garments.

## Preserve references through archive, replacement and deletion

- Archived clothes must remain charged indefinitely, visible with a badge in existing outfits and unavailable for new placements.
- The service must preview affected drafts, publications and links and require explicit consent for permanent removal.

## Import, export and restore portable wardrobe data

- The app must validate the ZIP manifest, preview row errors, missing categories, duplicates and quotas before writes.
- The app must export clothing CSV with assets, rendered outfits, or a complete versioned backup with editable compositions.

## Publish field-limited live views

- Each link must display a flattened published image and only explicitly enabled fields.
- The public endpoint must recheck token, expiry, ownership status and revocation on every fetch.

## Manage accounts without wardrobe access

- Admins must manage allowlist, manually copied invitations, individual limits, new-user defaults, roles, suspension and global capacity from Profile.
- A user must be able to permanently delete their own account after fresh verification and confirmation.

## Field contract

| Record  | Required                                             | Optional or system-managed                                                                                                                                                               |
| ------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Garment | Image, category                                      | Name, matching child, spring/summer/autumn/winter multi-select, shared tags, free-text size, location, suggested brand, multiple colors, notes, favorite, created/updated/archived times |
| Outfit  | One to thirty distinct garments, name on publication | Description, seasons, suggested mood and occasion, shared tags, favorite, background, ratio, transforms, timestamps                                                                      |
| Profile | Google identity and immutable login email            | First name, surname, display preferences, locale and theme                                                                                                                               |

Offer case-insensitive autocomplete for tags across clothes and outfits. Trim values and preserve display spelling. Offer translated common colors and owner-defined labels with optional #RRGGBB. A season left empty means unspecified. Show a localized unnamed-item fallback. Do not require brand, size or other optional fields during quick upload.

## Seed once per account

| Parent              | Children                                     |
| ------------------- | -------------------------------------------- |
| Tops                | T-shirts, Shirts, Blouses, Sweaters, Hoodies |
| Bottoms             | Jeans, Trousers, Shorts, Skirts, Leggings    |
| Dresses & Jumpsuits | Dresses, Jumpsuits, Overalls                 |
| Outerwear           | Jackets, Coats, Raincoats, Vests             |
| Shoes               | Sneakers, Boots, Sandals, Heels, Loafers     |
| Bags                | Handbags, Backpacks, Clutches                |
| Accessories         | Hats, Scarves, Belts, Gloves, Sunglasses     |
| Swimwear            | Swimsuits, Bikinis, Swim shorts              |
| Underwear           | Bras, Briefs, Socks, Tights                  |
| Jewelry             | Earrings, Rings, Necklaces, Bracelets        |

Allow drag reorder within sibling groups and equivalent move buttons. Never reseed removed defaults at sign-in. A parent without children directly lists all its items. Require reassignment when deleting populated children, allowing parent-only placement.

## Discovery

Search garment name, tags, brand and notes. Filter by one parent and child, seasons, tags, colors, sizes, locations, favorite and used/unused. Archive is a separate view. OR within each group, AND between groups. Sort newest created, newest updated, name both directions, most or least used. No manual garment sorting. Use deterministic ID tie-breakers. Outfit search covers title, description and tags, with season, mood, occasion, favorite and garment filters. Use any selected garment by default. Display usage count, linked preview strip and View all outfits. Keep draft-only references in a separate private section.

## Editor behavior

Default portrait 4:5, also 1:1 and landscape 5:4. Preserve centers on ratio change and fit without stretching. White, transparent or custom color independent of theme. Single finger moves selected object, two fingers on it scale and rotate, gestures on empty canvas pan and zoom. Show alignment guides and layer controls. Provide lock, layers panel and desktop shortcuts as optional enhancements. Share PNG or JPEG files through native sharing when supported and offer download otherwise. Outfits can be edited, duplicated or deleted with confirmation. No outfit archive. A new copy inherits metadata and active placements but no links.

## Scope boundary

Online only. No shared family editing, subscriptions, calendar, weather, usage tracking of actual wears or AI recommendations. Experimental on-device cutouts follow release. HEIC is conditional on successful local decode and orientation testing. No manual eraser or color correction in the MVP.
