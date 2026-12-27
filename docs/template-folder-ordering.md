# Matter Details — Precedents and Forms folder order

The shared Matter Details Precedents/Forms browser displays top-level folders in this order:

1. General
2. Revenue NSW
3. VOI Client Authorities
4. All remaining folders alphabetically, using the existing case-insensitive/natural-name comparison.

The rule is applied to both the left tree and the right panel when displaying root folders, including filtered results. Priority matching ignores case, surrounding/repeated whitespace and underscore separators used by library keys. Missing priority folders are skipped; no folders are created or renamed.

Only actual root IDs receive priority. Nested folders remain alphabetical even when named General or Revenue NSW. Files retain their existing order and folders-first grouping. The automatic matter-type/subtype selection, document checkboxes, letterhead selection and generation behaviour are unchanged.

This is a frontend display rule in `FileDirectory/folderSort.js`, scoped to Matter Details. The Admin workflow document picker and Team Precedents do not receive the root priority rule. No backend API or database changes are required.

Manual acceptance: open both Precedents and Forms, verify the left root order, reset/browse roots in the right panel, filter folder names, expand a nested folder with one of the priority names and confirm it remains alphabetical. Check libraries missing one or more priority folders and confirm document selections survive navigation. Confirm the Admin picker and Team Precedents retain their existing ordering.
