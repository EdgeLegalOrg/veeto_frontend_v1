export const formatFileSize = (size) => {
  if (!Number.isFinite(size) || size < 0) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} KB`;
  return `${(size / (1024 * 1024)).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`;
};
export const attachmentDate = (value) => {
  const date = new Date(typeof value === "number" ? value * 1000 : value);
  return value != null && Number.isFinite(date.getTime()) ? date.toISOString() : null;
};
export const isFileDrag = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");
export function droppedFiles(transfer) {
  const items = Array.from(transfer?.items || []);
  if (items.some((item) => item.kind === "file" && item.webkitGetAsEntry?.()?.isDirectory))
    throw new Error("Folders cannot be attached. Drop individual files instead.");
  return Array.from(transfer?.files || []);
}

/** Match authoritative policy before uploading; the backend validates again independently. */
export function validateAttachmentSelection(files, policy, existingCount) {
  const accepted = [],
    errors = [];
  const blocked = new Set(policy.blockedExtensions.map((value) => value.toLowerCase()));
  for (const file of files) {
    const name = file.name?.trim() || "Unnamed file";
    const extension = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
    if (!file.size) errors.push(`${name}: empty files cannot be attached.`);
    // Match the backend: trailing dots can hide executable extensions on Windows.
    else if (name.endsWith(".")) errors.push(`${name}: filename must not end with a dot.`);
    else if (name.length > 255) errors.push(`${name.slice(0, 40)}…: filename exceeds 255 characters.`);
    else if (file.size > policy.maxFileSizeBytes)
      errors.push(`${name}: exceeds the ${formatFileSize(policy.maxFileSizeBytes)} file limit.`);
    else if (blocked.has(extension)) errors.push(`${name}: executable and script files are not allowed.`);
    else if (existingCount + accepted.length >= policy.maxFilesPerMessage)
      errors.push(`${name}: a maximum of ${policy.maxFilesPerMessage} files can be attached to one message.`);
    else accepted.push(file);
  }
  return { accepted, errors };
}
