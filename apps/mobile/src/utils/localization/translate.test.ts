import {LanguageCode} from '@vexl-next/domain/src/utility/LanguageCode.brand'
import {
  type AppLocale,
  type PluralTranslationKey,
} from '@vexl-next/localization/src/translations'
import {Array, Schema} from 'effect'
import {createTranslate, devCatalogLanguage} from './translate'

const language = (locale: AppLocale): LanguageCode =>
  Schema.decodeSync(LanguageCode)(locale)

const render = (
  locale: AppLocale,
  key: PluralTranslationKey,
  counts: readonly number[]
): readonly string[] => {
  const t = createTranslate(language(locale))
  return Array.map(counts, (count) => t(key, {count}).replace(/\s/g, ' '))
}

describe('plural translations', () => {
  it.each<[PluralTranslationKey, readonly string[]]>([
    [
      'marketplace.offersCount',
      ['0 offers', '1 offer', '2 offers', '5 offers', '1,234 offers'],
    ],
    [
      'common.commonFriendsCount',
      [
        '0 common friends',
        '1 common friend',
        '2 common friends',
        '5 common friends',
        '1,234 common friends',
      ],
    ],
    [
      'clubs.members',
      ['0 members', '1 member', '2 members', '5 members', '1,234 members'],
    ],
  ])('renders %s in English', (key, expected) => {
    expect(render('en', key, [0, 1, 2, 5, 1234])).toEqual(expected)
  })

  it('uses the Czech few and other forms', () => {
    expect(
      render('cs', 'marketplace.offersCount', [0, 1, 2, 5, 12345])
    ).toEqual([
      '0 nabídek',
      '1 nabídka',
      '2 nabídky',
      '5 nabídek',
      '12 345 nabídek',
    ])
  })

  it('uses the Polish few and many forms', () => {
    expect(
      render('pl', 'marketplace.offersCount', [0, 1, 2, 5, 12, 22, 12345])
    ).toEqual([
      '0 ofert',
      '1 oferta',
      '2 oferty',
      '5 ofert',
      '12 ofert',
      '22 oferty',
      '12 345 ofert',
    ])
  })

  it('uses the Portuguese plural for zero', () => {
    expect(render('pt', 'marketplace.offersCount', [0, 1, 2])).toEqual([
      '0 ofertas',
      '1 oferta',
      '2 ofertas',
    ])
    const t = createTranslate(language('pt'))
    expect(
      t('contacts.contactsSubmittedReach', {count: 0, localizedString: '0'})
    ).toBe('Agora alcanças 0 pessoas')
  })

  it('uses the step total for account deletion progress', () => {
    const t = createTranslate(language('en'))
    expect(
      t('account.deleteAccountProgress.closingChatsProgress', {
        current: '1',
        count: 1,
      })
    ).toBe('Closing chat (1/1)')
    expect(
      t('account.deleteAccountProgress.deletingOffersProgress', {
        current: '1',
        count: 1234,
      })
    ).toBe('Deleting offers (1/1,234)')
  })

  it('formats the count in the development catalog', () => {
    const t = createTranslate(devCatalogLanguage)
    expect(t('clubs.members', {count: 1})).toBe('1 member')
    expect(t('clubs.members', {count: 1234})).toBe('1,234 members')
  })

  it('interpolates the other values next to the count', () => {
    const t = createTranslate(language('en'))
    expect(
      t('offer.numberOfCommonAndClubs', {
        common: t('offer.numberOfCommon', {count: 3}),
        count: 1,
      })
    ).toBe('3 common and 1 club')
  })
})
