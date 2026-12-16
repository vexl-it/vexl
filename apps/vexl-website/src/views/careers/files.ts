import {Array, Option, Record} from 'effect'

const types: Record.ReadonlyRecord<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

export const acceptedFiles = Array.join(Record.keys(types), ',')

export function documentType(name: string, type: string, size: number) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > 10 * 1024 * 1024)
    return undefined
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return undefined
  const extension = name.slice(dot).toLowerCase()
  const expected = Option.getOrUndefined(Record.get(types, extension))
  return !type || type === 'application/octet-stream' || type === expected
    ? expected
    : undefined
}
