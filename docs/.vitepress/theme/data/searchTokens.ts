/** The build and browser must agree on term boundaries. Index adjacent Han
 * characters so a query can start in the middle of an unspaced sentence. */
export function searchTokens(text: string): string[] {
  const runs = text.normalize('NFKC').match(/\p{Script=Han}+|[a-z0-9]+|[\p{L}\p{N}]/giu) ?? []
  return runs.flatMap((run) => {
    if (!/^\p{Script=Han}/u.test(run)) return [run]
    const chars = [...run]
    if (chars.length < 2) return [run]
    return chars.slice(1).map((char, i) => chars[i] + char)
  })
}
