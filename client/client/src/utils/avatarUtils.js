/* =========================================
   AVATAR INITIALS
========================================= */

export function initials(name = "") {

  return (
    String(name ?? "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "?"
  );

}


/* =========================================
   AVATAR COLOR
========================================= */

const COLORS = [
  "coral",
  "purple",
  "blue",
  "green",
  "gold"
];

export function colorFor(name = "") {

  const text = String(name ?? "");

  const total = [...text].reduce(
    (sum, char) => sum + char.charCodeAt(0),
    0
  );

  return COLORS[total % COLORS.length];

}