import {LanguageCode} from '@vexl-next/domain/src/utility/LanguageCode.brand'
import {Schema} from 'effect'
import {normalizeFormattingLocale} from '../../../../utils/localization/formatting'
import {createTranslate} from '../../../../utils/localization/translate'
import {contactUsageLabel} from './contactUsageLabel'

it.each<[string, number, number, string]>([
  ['en', 0, 1, 'Using 0 of 1 contact'],
  ['en', 1, 1, 'Using 1 contact'],
  ['en', 1, 2, 'Using 1 of 2 contacts'],
  ['en', 2, 2, 'Using all 2 contacts'],
  ['en', 12345, 23456, 'Using 12,345 of 23,456 contacts'],
  ['en', 23456, 23456, 'Using all 23,456 contacts'],
  ['cs', 0, 1, 'Používáš 0 z 1 kontaktu'],
  ['cs', 1, 1, 'Používáš 1 kontakt'],
  ['cs', 1, 2, 'Používáš 1 ze 2 kontaktů'],
  ['cs', 2, 2, 'Používáš všechny 2 kontakty'],
  ['cs', 12345, 23456, 'Používáš 12 345 z 23 456 kontaktů'],
  ['cs', 23456, 23456, 'Používáš všech 23 456 kontaktů'],
])(
  'labels %s contact usage for %i of %i',
  (language, used, total, expected) => {
    const t = createTranslate(Schema.decodeSync(LanguageCode)(language))
    const locale = normalizeFormattingLocale(language)
    expect(
      contactUsageLabel({used, total}, t, locale).replace(/\s/g, ' ')
    ).toBe(expected)
  }
)
