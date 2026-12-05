/**
 * True only for syntactically valid absolute `http(s)` URLs. Used to
 * scheme-check rendered `href`s for externally-supplied data, as
 * defense-in-depth over app-level validation. Blocks `javascript:`,
 * `data:`, `vbscript:`, protocol-relative `//`, and relative paths for
 * external `<a target="_blank">` links. (React already blocks
 * `javascript:`, but not `data:` or off-origin `https:`.)
 */
export function isSafeHttpUrl(value: string | null | undefined): boolean {
  if (typeof value !== "string" || value.trim() === "") return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
