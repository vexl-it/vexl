import type React from 'react'

import {AnimatedNavigationBarScreen} from './AnimatedNavigationBarScreen'
import {AvatarScreen} from './AvatarScreen'
import {BannerCarouselScreen} from './BannerCarouselScreen'
import {BannerScreen} from './BannerScreen'
import {BlogCardScreen} from './BlogCardScreen'
import {ButtonScreen} from './ButtonScreen'
import {BuySellRangeSliderScreen} from './BuySellRangeSliderScreen'
import {CardButtonScreen} from './CardButtonScreen'
import {ChatMessageItemScreen} from './ChatMessageItemScreen'
import {ChecklistCellScreen} from './ChecklistCellScreen'
import {ChipScreen} from './ChipScreen'
import {ClubCardScreen} from './ClubCardScreen'
import {ClubReachCardScreen} from './ClubReachCardScreen'
import {CommonFriendsScreen} from './CommonFriendsScreen'
import {CommonFriendsSummaryScreen} from './CommonFriendsSummaryScreen'
import {DetailRowScreen} from './DetailRowScreen'
import {DialogScreen} from './DialogScreen'
import {DisclosureScreen} from './DisclosureScreen'
import {DismissKeyboardOnPressOutsideScreen} from './DismissKeyboardOnPressOutsideScreen'
import {DotScreen} from './DotScreen'
import {DotTypingIndicatorScreen} from './DotTypingIndicatorScreen'
import {EditRowScreen} from './EditRowScreen'
import {EventCardScreen} from './EventCardScreen'
import {ExchangeScreen} from './ExchangeScreen'
import {FabButtonScreen} from './FabButtonScreen'
import {FilterBarScreen} from './FilterBarScreen'
import {FilterTagScreen} from './FilterTagScreen'
import {FriendLevelScreen} from './FriendLevelScreen'
import {GraphicsScreen} from './GraphicsScreen'
import {IconButtonScreen} from './IconButtonScreen'
import {IconsScreen} from './IconsScreen'
import {IconTagScreen} from './IconTagScreen'
import {InfoBoxScreen} from './InfoBoxScreen'
import {InputHintScreen} from './InputHintScreen'
import {KeyboardAvoidingViewScreen} from './KeyboardAvoidingViewScreen'
import {LabeledDividerScreen} from './LabeledDividerScreen'
import {LabeledTextAreaScreen} from './LabeledTextAreaScreen'
import {LengthCounterScreen} from './LengthCounterScreen'
import {LoaderScreen} from './LoaderScreen'
import {MarketplaceEmptyLoaderScreen} from './MarketplaceEmptyLoaderScreen'
import {MarketplaceIntroDialogContentScreen} from './MarketplaceIntroDialogContentScreen'
import {MenuItemScreen} from './MenuItemScreen'
import {MenuScreen} from './MenuScreen'
import {NavButtonScreen} from './NavButtonScreen'
import {NavigationBarScreen} from './NavigationBarScreen'
import {NoteMetaScreen} from './NoteMetaScreen'
import {NoteScreen} from './NoteScreen'
import {NotificationCardScreen} from './NotificationCardScreen'
import {OfferCardScreen} from './OfferCardScreen'
import {OffersReencryptionStatusScreen} from './OffersReencryptionStatusScreen'
import {PickerScreen} from './PickerScreen'
import {PopoverMenuScreen} from './PopoverMenuScreen'
import {PriceBreakdownScreen} from './PriceBreakdownScreen'
import {PriceRangeInputScreen} from './PriceRangeInputScreen'
import {ProgressBarScreen} from './ProgressBarScreen'
import {PublishChangesFooterScreen} from './PublishChangesFooterScreen'
import {RadioGroupScreen} from './RadioGroupScreen'
import {RadiusSliderScreen} from './RadiusSliderScreen'
import {RangeSliderScreen} from './RangeSliderScreen'
import {ReachLabelScreen} from './ReachLabelScreen'
import {ReachStatsScreen} from './ReachStatsScreen'
import {RowButtonScreen} from './RowButtonScreen'
import {RowCheckboxScreen} from './RowCheckboxScreen'
import {RowRadiobuttonScreen} from './RowRadiobuttonScreen'
import {ScreenScreen} from './ScreenScreen'
import {SearchBarScreen} from './SearchBarScreen'
import {SegmentedPickerScreen} from './SegmentedPickerScreen'
import {SelectableItemScreen} from './SelectableItemScreen'
import {SelectClubCellScreen} from './SelectClubCellScreen'
import {SelectorScreen} from './SelectorScreen'
import {StepperCheckScreen} from './StepperCheckScreen'
import {SwipeableOfferCardScreen} from './SwipeableOfferCardScreen'
import {SwitchScreen} from './SwitchScreen'
import {TabBarScreen} from './TabBarScreen'
import {TabsScreen} from './TabsScreen'
import {TextFieldScreen} from './TextFieldScreen'
import {TextTagScreen} from './TextTagScreen'
import {ToastScreen} from './ToastScreen'
import {TrustBadgeScreen} from './TrustBadgeScreen'
import {TrustedFriendExplanationScreen} from './TrustedFriendExplanationScreen'
import {TypographyScreen} from './TypographyScreen'
import {UsageMeterScreen} from './UsageMeterScreen'

export interface ScreenEntry {
  readonly label: string
  readonly component: () => React.JSX.Element
}

export const screens: readonly ScreenEntry[] = [
  {label: 'Animated Navigation Bar', component: AnimatedNavigationBarScreen},
  {label: 'Avatar', component: AvatarScreen},
  {label: 'Banner', component: BannerScreen},
  {label: 'Banner Carousel', component: BannerCarouselScreen},
  {label: 'Blog Card', component: BlogCardScreen},
  {label: 'Buy/Sell Range Slider', component: BuySellRangeSliderScreen},
  {label: 'Button', component: ButtonScreen},
  {label: 'Card Button', component: CardButtonScreen},
  {label: 'Chat Message Item', component: ChatMessageItemScreen},
  {label: 'Checklist Cell', component: ChecklistCellScreen},
  {label: 'Chip', component: ChipScreen},
  {label: 'Club Card', component: ClubCardScreen},
  {label: 'Club Reach Card', component: ClubReachCardScreen},
  {label: 'Common Friends', component: CommonFriendsScreen},
  {label: 'Common Friends Summary', component: CommonFriendsSummaryScreen},
  {label: 'Detail Row', component: DetailRowScreen},
  {label: 'Dialog', component: DialogScreen},
  {label: 'Disclosure', component: DisclosureScreen},
  {
    label: 'Dismiss Keyboard On Press Outside',
    component: DismissKeyboardOnPressOutsideScreen,
  },
  {label: 'Dot', component: DotScreen},
  {label: 'Dot Typing Indicator', component: DotTypingIndicatorScreen},
  {label: 'Edit Row', component: EditRowScreen},
  {label: 'Event Card', component: EventCardScreen},
  {label: 'Exchange', component: ExchangeScreen},
  {label: 'Fab Button', component: FabButtonScreen},
  {label: 'Filter Bar', component: FilterBarScreen},
  {label: 'Filter Tag', component: FilterTagScreen},
  {label: 'Friend Level', component: FriendLevelScreen},
  {label: 'Graphics', component: GraphicsScreen},
  {label: 'Icon Button', component: IconButtonScreen},
  {label: 'Icon Tag', component: IconTagScreen},
  {label: 'Icons', component: IconsScreen},
  {label: 'Info Box', component: InfoBoxScreen},
  {label: 'Input Hint', component: InputHintScreen},
  {label: 'Keyboard Avoiding View', component: KeyboardAvoidingViewScreen},
  {label: 'Labeled Divider', component: LabeledDividerScreen},
  {label: 'Labeled Text Area', component: LabeledTextAreaScreen},
  {label: 'Length Counter', component: LengthCounterScreen},
  {label: 'Loader', component: LoaderScreen},
  {label: 'Marketplace Empty Loader', component: MarketplaceEmptyLoaderScreen},
  {
    label: 'Marketplace Intro Dialog Content',
    component: MarketplaceIntroDialogContentScreen,
  },
  {label: 'Menu', component: MenuScreen},
  {label: 'Menu Item', component: MenuItemScreen},
  {label: 'Nav Button', component: NavButtonScreen},
  {label: 'Navigation Bar', component: NavigationBarScreen},
  {label: 'Note', component: NoteScreen},
  {label: 'Note Meta', component: NoteMetaScreen},
  {label: 'Notification Card', component: NotificationCardScreen},
  {label: 'Offer Card', component: OfferCardScreen},
  {
    label: 'Offers Reencryption Status',
    component: OffersReencryptionStatusScreen,
  },
  {label: 'Picker', component: PickerScreen},
  {label: 'Popover Menu', component: PopoverMenuScreen},
  {label: 'Price Breakdown', component: PriceBreakdownScreen},
  {label: 'Price Range Input', component: PriceRangeInputScreen},
  {label: 'Progress Bar', component: ProgressBarScreen},
  {label: 'Publish changes footer', component: PublishChangesFooterScreen},
  {label: 'Radio Group', component: RadioGroupScreen},
  {label: 'Range Slider', component: RangeSliderScreen},
  {label: 'Radius Slider', component: RadiusSliderScreen},
  {label: 'Reach Label', component: ReachLabelScreen},
  {label: 'Reach Stats', component: ReachStatsScreen},
  {label: 'Row Button', component: RowButtonScreen},
  {label: 'Row Checkbox', component: RowCheckboxScreen},
  {label: 'Row Radiobutton', component: RowRadiobuttonScreen},
  {label: 'Screen', component: ScreenScreen},
  {label: 'Search Bar', component: SearchBarScreen},
  {label: 'Segmented Picker', component: SegmentedPickerScreen},
  {label: 'Selectable Item', component: SelectableItemScreen},
  {label: 'Select Club Cell', component: SelectClubCellScreen},
  {label: 'Selector', component: SelectorScreen},
  {label: 'Stepper Check', component: StepperCheckScreen},
  {label: 'Swipeable Offer Card', component: SwipeableOfferCardScreen},
  {label: 'Switch', component: SwitchScreen},
  {label: 'Tab Bar', component: TabBarScreen},
  {label: 'Tabs', component: TabsScreen},
  {label: 'Text Field', component: TextFieldScreen},
  {label: 'Text Tag', component: TextTagScreen},
  {label: 'Toast', component: ToastScreen},
  {label: 'Trust Badge', component: TrustBadgeScreen},
  {
    label: 'Trusted Friend Explanation',
    component: TrustedFriendExplanationScreen,
  },
  {label: 'Typography', component: TypographyScreen},
  {label: 'Usage Meter', component: UsageMeterScreen},
]
