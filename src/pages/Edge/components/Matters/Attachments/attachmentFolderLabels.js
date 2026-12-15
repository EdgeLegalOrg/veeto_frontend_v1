export const cleanFolderName = (name) => name.replace(/\s+-\s+[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "");
// Labels are derived only; storage names, folder IDs and rename versions stay intact.
export const folderLabels = (folders, matterNumber) => {
  const labels = new Map();
  const siblings = new Map();
  folders.forEach((folder) => {
    const parent = folder.parentId ?? null;
    if (!siblings.has(parent)) siblings.set(parent, []);
    siblings.get(parent).push(folder);
  });
  siblings.forEach((group, parent) => {
    const nameOf = (folder) => (parent === null && matterNumber != null ? `Matter #${matterNumber}` : cleanFolderName(folder.name));
    const reserved = new Set(group.map((folder) => nameOf(folder).toLowerCase()));
    const used = new Set();
    group
      .sort((a, b) => a.id - b.id)
      .forEach((folder) => {
        const base = nameOf(folder);
        let label = base;
        let suffix = 2;
        // A real sibling named e.g. "Email (2)" keeps its own label.
        while (used.has(label.toLowerCase()) || (label !== base && reserved.has(label.toLowerCase()))) {
          label = `${base} (${suffix++})`;
        }
        used.add(label.toLowerCase());
        labels.set(folder.id, label);
      });
  });
  return labels;
};
