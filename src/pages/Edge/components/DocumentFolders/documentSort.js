/** Shared browser rule: folders by ascending name first; emails participate in the file group. */
export const documentTimestamp = (value) => {
  const time = new Date(value || 0).getTime();
  return Number.isNaN(time) ? 0 : time;
};

const compareNames = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });

/** Selectors adapt storage folders, ordinary files and email-group rows without changing their data. */
export const documentComparator = (
  sort = "DATE",
  { isFolder = () => false, name = (item) => item.name, date = (item) => item.uploadDate, id = (item) => item.id } = {},
) => (a, b) => {
  const aIsFolder = !!isFolder(a);
  const bIsFolder = !!isFolder(b);
  const foldersFirst = Number(bIsFolder) - Number(aIsFolder);
  if (foldersFirst) return foldersFirst;
  // Folder navigation stays alphabetical regardless of file-sort selection.
  // Emails use the file group, so their upload dates still control their order.
  const dates = aIsFolder || sort === "NAME" ? 0 : documentTimestamp(date(b)) - documentTimestamp(date(a));
  return dates || compareNames(name(a), name(b)) || compareNames(id(a), id(b));
};
