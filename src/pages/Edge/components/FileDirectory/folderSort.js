import { documentComparator } from "../DocumentFolders/documentSort";

const priorityNames = ["GENERAL", "REVENUE NSW", "VOI CLIENT AUTHORITIES"];
const normalizeName = (name) => String(name || "").replace(/_/g, " ").trim().replace(/\s+/g, " ").toUpperCase();

/** Matter template roots have a fixed priority; nested folders and files retain the shared sort rule. */
export const matterTemplateFolderComparator = (rootIds = []) => {
  const roots = new Set(rootIds);
  const alphabetical = documentComparator("NAME", { isFolder: (item) => !item.isFile });
  const rank = (item) => {
    const index = roots.has(item.id) ? priorityNames.indexOf(normalizeName(item.name)) : -1;
    return index < 0 ? priorityNames.length : index;
  };
  return (a, b) => {
    if (!a.isFile && !b.isFile) {
      const priority = rank(a) - rank(b);
      if (priority) return priority;
    }
    return alphabetical(a, b);
  };
};
