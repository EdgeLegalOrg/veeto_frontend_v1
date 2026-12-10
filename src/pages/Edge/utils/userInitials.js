/** First and last name initials; preserve the existing display for legacy email values. */
export const userInitials = (name) => {
  const value = (name || "").trim();
  if (!value) return "?";
  if (value.includes("@")) {
    return value.split(/[\s@]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  }
  const parts = value.split(/\s+/);
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
};
