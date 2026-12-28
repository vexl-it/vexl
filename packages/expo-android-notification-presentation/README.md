# expo-android-notification-presentation

This package adds Android conversation rendering and launcher shortcuts to `expo-notifications`. Expo handles notification grouping and summaries through `threadIdentifier`.

- `androidConversation` renders the notification with `MessagingStyle`: one notification per conversation listing its messages under the sender's name and avatar (inline SVG rasterized with AndroidSVG, or an image URI). On Android 11+ the notification references the chat's long-lived shortcut (see below), which is what makes Android use its conversation layout (avatar in the collapsed row, "Conversations" section).
- `setConversationShortcuts()` publishes long-lived shortcuts, one per chat, that open the chat through a deep link. They appear on the launcher's app long-press menu (the first few, by rank) and double as the conversation reference for notifications. The list is replaced on every call; the notification path also pushes the shortcut of its own chat so it exists when a message arrives in the background. Launcher-excluded shortcuts are not an option: the shortcut service drops them unless AppSearch-backed shortcuts are enabled on the device, which is off by default.

A `NotificationsService` subclass in `android/` is registered with a higher priority than the one shipped by `expo-notifications`, so Expo routes every notification event through it. Its presentation delegate applies `MessagingStyle` only when the notification data contains `androidConversation`.
