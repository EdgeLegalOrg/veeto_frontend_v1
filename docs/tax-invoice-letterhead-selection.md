# Tax invoice letterhead assignments

Admin → Letterheads → Tax Invoice Letterheads uses grouped type/subtype
checkboxes. A type's **All subtypes** checkbox replaces its individual subtype
choices. Uncheck it to select specific subtypes instead. One profile may cover
several types and subtypes and retains its configured default bank.
The Add/Edit dialog uses the wider large modal size, retaining responsive sizing
and a scrollable body.

**Use as site default** is independent of assignments. Only one active default
is allowed per office. To change it, clear the current default and save, then
mark the replacement. A profile with no assignments and no default flag remains
in configuration but is not used. Removing/replacing a profile preserves its old
version for issued invoices.

Invoice forms use backend priority: subtype match, type-wide match, then site
default. At the winning level, one profile is automatic; several require an
explicit choice. Valid draft choices and permitted banking overrides remain.
No match triggers automatic default selection and an explanatory warning. No
match and no default shows a configuration error and blocks generation.

The fallback reason is shown only in the invoice form. It must not appear on
invoice PDFs. Final invoices retain their existing presentation and do not reload
current selection rules into their historical branding.

Deploy with the matching backend and its
`2026-12-23-invoice-letterhead-assignments.sql` migration. The configuration API
uses an `assignments` JSON array plus a `siteDefault` flag instead of single
`matterType`/`matterSubType` request fields. Offices with multiple legacy site-wide
profiles need an Admin to choose the fallback explicitly after migration.

Manual checks: select several subtypes, select a whole type, save/reopen the
profile, attempt a second default, and test specific/type/default/missing choices
in both Add/Edit Invoice. Check paired banking, draft replacement warnings and
issued reprints. Confirm the fallback notice stays out of printed output.
