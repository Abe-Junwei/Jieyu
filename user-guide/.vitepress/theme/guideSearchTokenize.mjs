/** NFC + lower case for guide search only (indexing and queries). */
export function foldGuideSearchText(text) {
  return String(text).normalize('NFC').toLowerCase()
}

/**
 * CJK per character + other scripts per word. Kept local to the guide package so
 * VitePress can import it as a real module (CSP-safe) instead of serializing
 * functions into site data (which needs unsafe-eval).
 */
export function tokenizeGuideSearch(text) {
  const folded = foldGuideSearchText(text)
  const cjkChars = folded.match(/[\u4e00-\u9fff]/g) ?? []
  const words = folded
    .split(/[^\p{L}\p{M}\p{N}\u02E5-\u02E9]+/u)
    .filter((item) => item.length >= 2)
  return [...new Set([...cjkChars, ...words])]
}
