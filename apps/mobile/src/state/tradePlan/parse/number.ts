/** A complete number inside of folded text, "10 000,50" as well as "1.234,5". */
export const NUMBER = "\\d+(?:[.,']\\d+| \\d{3}(?!\\d))*(?![\\d]|[.,:/']\\d)"

/** "6pm,5000" is two numbers, but "1,5" and " ,5" are the end of one. */
export const AFTER_COMMA = '(?<=(?::\\d\\d|[^\\d\\s]),)'

/**
 * A separator followed by three digits groups thousands, unless the number
 * starts with 0 or `hasDecimals` is set (BTC). Undefined means that we are not
 * sure about the number.
 */
export function readNumber(
  written: string,
  hasDecimals = false
): number | undefined {
  const text = written.replace(/[ ']/g, '')
  const marks = text.match(/[.,]/g) ?? []
  const first = marks[0]
  const last = marks.at(-1)
  if (!first || !last) return Number(text)

  const areAllSame = marks.every((mark) => mark === first)
  const isGrouped = areAllSame && /^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(text)
  if (isGrouped && (marks.length > 1 || !hasDecimals)) {
    return Number(text.replace(/[.,]/g, ''))
  }
  if (marks.length === 1) {
    // "At 18,5000 CZK" is a time and an amount.
    const isTwoNumbers = !hasDecimals && /,\d{4}/.test(text)
    return isTwoNumbers ? undefined : Number(text.replace(',', '.'))
  }

  // "1.234,50": thousands marks, then one decimal mark.
  const [whole = '', ...decimals] = text.split(last)
  const isWholeGrouped = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(whole)
  return last !== first && decimals.length === 1 && isWholeGrouped
    ? Number(`${whole.replace(/[.,]/g, '')}.${decimals[0]}`)
    : undefined
}
