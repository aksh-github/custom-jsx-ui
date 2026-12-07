// URL safety helpers shared by ui-cla.js (el / setAttr) and router-cla.js (Link, navigate, href),
// so both read a URL the same way. Internal: not re-exported from the public modules.

const SCRIPT_SCHEMES = new Set(["javascript:", "vbscript:"]);

// The URL as the browser reads its scheme: whitespace and control characters are ignored
// around and inside it ("  java\tscript:"), and a backslash counts as a slash ("\\host" is
// protocol-relative like "//host"). For checks only; never write the result to the DOM.
export function normalizeUrl(value) {
  return String(value)
    .replace(/[\u0000-\u0020]/g, "")
    .replace(/\\/g, "/");
}

// The lowercase scheme of a URL ("https:", "javascript:"), or null for a relative URL
export function urlScheme(value) {
  const match = /^[a-z][a-z\d+.-]*:/i.exec(normalizeUrl(value));
  return match ? match[0].toLowerCase() : null;
}

// True for URLs that run script when followed or loaded (javascript:, vbscript:)
export function isScriptUrl(value) {
  return SCRIPT_SCHEMES.has(urlScheme(value));
}
