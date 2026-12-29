/** Letters of scripts that put spaces between words, after folding. */
export const LETTER =
  'a-z\\u00df-\\u00f6\\u00f8-\\u02af\\u0370-\\u052f\\u0620-\\u064a\\u066e-\\u06d3\\u06fa-\\u06ff'

const ACCENTS = /[\u0300-\u036f\u064b-\u065f\u0670]/g
const SPECIAL_CHARACTERS =
  /[łıøæđßيىئكةأإآؤ\u200cـ，、：－–—−＋％٪٫٬．’‘ʼ〜～،؟\s\u200e\u200f\u2066-\u2069٠-٩۰-۹０-９]/g
const SPACES = / {2,}/g

const REPLACEMENTS: Readonly<Record<string, string>> = {
  'ł': 'l',
  'ı': 'i',
  'ø': 'o',
  'æ': 'ae',
  'đ': 'd',
  'ß': 'ss',
  'ي': 'ی',
  'ى': 'ی',
  'ئ': 'ی',
  'ك': 'ک',
  'ة': 'ه',
  'أ': 'ا',
  'إ': 'ا',
  'آ': 'ا',
  'ؤ': 'و',
  'ـ': '',
  '\u200e': '',
  '\u200f': '',
  '\u2066': '',
  '\u2067': '',
  '\u2068': '',
  '\u2069': '',
  '\u200c': ' ',
  '，': ',',
  '،': ',',
  '٬': ',',
  '٫': '.',
  '．': '.',
  '؟': '?',
  '：': ':',
  '－': '-',
  '–': '-',
  '—': '-',
  '−': '-',
  '〜': '-',
  '～': '-',
  '＋': '+',
  '％': '%',
  '٪': '%',
  '’': "'",
  '‘': "'",
  'ʼ': "'",
}
const DIGITS = ['٠١٢٣٤٥٦٧٨٩', '۰۱۲۳۴۵۶۷۸۹', '０１２３４５６７８９']

function replaceCharacter(character: string): string {
  const replacement = REPLACEMENTS[character]
  if (replacement !== undefined) return replacement
  for (const digits of DIGITS) {
    const digit = digits.indexOf(character)
    if (digit >= 0) return String(digit)
  }
  // Whatever else is matched is some kind of white space.
  return character === '、' ? character : ' '
}

function foldLetters(text: string): string {
  return text
    .normalize('NFD')
    .replace(ACCENTS, '')
    .normalize('NFC')
    .replace(SPECIAL_CHARACTERS, replaceCharacter)
}

/** Lower case, no accents, plain digits, one kind of space, dash and quote. */
export function fold(text: string): string {
  return foldLetters(text.toLowerCase()).replace(SPACES, ' ').trim()
}

/** Folds the words of a pack the same way and expands `~` to "any letters". */
export function foldPattern(pattern: string): string {
  return foldLetters(pattern).replaceAll('~', `[${LETTER}]*`)
}
