# Portable formats v1

## Garment ZIP

Root manifest.csv and images/ containing each referenced file. The included examples/manifest.csv is a template. Supply matching images. Use UTF-8, optional BOM, comma delimiter, RFC 4180 quoting and LF or CRLF. Each row represents one garment.

```csv
image,name,category,subcategory,seasons,tags,size,location,brand,colors,notes,favorite
images/white-shirt.png,White shirt,Tops,Shirts,spring|summer,office|casual,M,Home,Zara,white,"Light, cotton",true
images/blue-jeans.png,Blue jeans,Bottoms,Jeans,all,casual,32,Home,Levis,blue,,false
images/sneakers.png,Sneakers,Shoes,Sneakers,summer,sport,42,Home,Nike,white|black,,false
```

Require image and category. Other columns are optional and order-independent. Reject repeated headers. Warn about unknown headers. Preserve size as text. Use true/false for favorite with blank meaning false. Split multi-values on |, escape literal pipes as %7C and percent as %25 before joining, and decode once after splitting. Accept spring, summer, autumn, winter and all alone for all four. Match trimmed case-insensitive owner labels and canonical seed names. Reject ambiguous matches. Require a matching parent for each child. Use explicit preview confirmation for new categories, subcategories and other new dictionaries. Multi-image upload without a ZIP shares this review screen.

Use fflate and Papa Parse in a worker. For garment imports cap at 100 rows, 20 MiB per source, proposed 200 MiB compressed and 400 MiB inflated total. Bound entries and decoded pixel count, track actual streamed output, reject traversal, absolute paths, duplicate normalized paths, symlinks, encrypted or nested archives and unexpected executable formats. Never fetch remote URLs. Warn on unreferenced images. Reject repeated manifest references unless explicitly resolved. Escape spreadsheet formula prefixes on export, using a documented reversible leading-apostrophe convention for dangerous and apostrophe-prefixed text.

Hash source bytes before transformation and optimized bytes separately for reimports. Compare exact hashes only within the owner or batch. Offer Skip or Keep. Review invalid rows, duplicates, estimates, new labels and remaining quota before writing. Run at most three uploads concurrently. Give each row a persistent operation key. Retry failed rows only. Server limits are authoritative. Emit errors.csv with row,image,field,code,message and no secrets. Never truncate a batch silently.

## Exports and restore

1. Garment ZIP includes optimized images and the CSV contract above. Split large inventories into numbered importable groups of 100. Include archived status in full backup only. Clearly label CSV import as creating active items.
2. Rendered outfit ZIP includes named published images with collision-safe filenames and a manifest. Exclude drafts.
3. Full backup ZIP includes backup.json, assets/<asset-id>.webp and optional checksums. Include archived garments, dictionaries, editable published and draft versions, labels, ranks, settings and transforms. Regenerate thumbnails and previews. Exclude login identity, roles, tokens, links, invitations, audit logs, quotas and storage URLs.

backup.json requires format="smart-wardrobe", version=1, exportedAt in UTC, settings, categories, subcategories, locations, colors, tags, assets, garments and outfits. Collections are arrays with backup-local IDs. Asset entries contain id, path, sha256 and dimensions. Each outfit has id and nullable published and draft objects, each holding metadata and a schemaVersion 1 composition as in ARCHITECTURE.md. Require at least one version. Validate all IDs, content hashes, reference ownership, frame bounds and required fields with a shared Zod schema before writes.

Restore is additive into the signed-in owner. Preview conflicts, allow mapping existing dictionaries explicitly and make preference replacement opt-in. Reject unsupported versions before mutation. Stream in bounded chunks of at most 100 assets, preflight the complete graph against available capacity and check each commit. Persist a scoped restore ID and old-to-new ID mappings. Restore dictionaries, assets, garments, then outfit versions and settings. Permit archived references only for verified restored historical relationships. On interruption resume without duplicates or remove only records created by that job with confirmation. Never overwrite unrelated records.
