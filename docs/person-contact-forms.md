# Person contact layout

Add Person and Person Details share `PersonFormSections` for the layout shown
in the supplied contact screenshot. Their field bindings and save logic remain
separate. Person and Organisation layouts reuse `ContactFormLayout` for grids
and address sections.

The first rows have three columns: Role/Gender/Salutation, First/Middle/Last Name,
Mobile/Home/Work Phone, then Fax/Website/Email 1. The following rows use four
columns: Email 2/Company/Place of Birth/Date of Birth, followed by Country of
Birth/Nationality/Passport/Occupation. Comments span the full width and support
multiple lines. Street and Postal Address retain distinct shaded headings,
three address lines and a four-column locality/state/postcode/country row.

Columns respond to the form's own available width, including when opened in a
modal: two columns from 480px, three-column groups from 640px and four-column
groups from 700px. Smaller forms stack fields. Add's action bar stays at the
bottom of the scrolling area; edit retains its existing Update/Close controls.

No API or database changes are required. Existing required fields, permissions,
length limits, duplicate/conflict feedback, matter roles, address lookup and
Same as Street Address behaviour are preserved. Company uses its existing
`companyId` binding on add and `organisationId` binding on edit.

Manual checks: open both entry points (Contacts and Matter Details), save and
reopen multiline comments, select address and Company options, test required
fields and duplicates, toggle the shared address, and check narrow/modal/full
page widths. Verify existing read-only and unsaved-change handling on edit.

## Organisation add and edit

Organisation forms use aligned rows for Name/Role/Title; the two phone numbers,
Mobile and Fax; Email 1/Email 2/Website; and Representative/ABN/ACN. This removes
the isolated Phone Number 1 row and empty spacer columns. Organisation Type
options wrap on smaller screens. Street and Postal Address follow the Person
layout. Existing organisation type values, single-representative selection,
permissions, required fields, conflict feedback and save behaviour are preserved.
No organisation-agent or deduplication behaviour is added.

Check all four organisation types, representative and role selection, address
lookup and copying, read-only editing, and saving from Contacts/Matter Details.
