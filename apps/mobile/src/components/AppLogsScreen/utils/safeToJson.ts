import {SCRUBBED_PLACEHOLDER} from '@vexl-next/generic-utils/src/scrubSensitiveData'
import {sensitiveHeaders} from '@vexl-next/rest-api/src/constants'

export default function safeToJson(object: unknown): string {
  try {
    return JSON.stringify(object, (key, value: unknown) =>
      sensitiveHeaders.includes(key.toLowerCase())
        ? SCRUBBED_PLACEHOLDER
        : value
    )
  } catch (e) {
    return '[[Error stringify-ing object]]'
  }
}
