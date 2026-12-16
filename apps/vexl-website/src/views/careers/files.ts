export const fileTypes = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

export function validDocument(type: string, size: number): boolean {
  return (
    fileTypes.includes(type) &&
    Number.isSafeInteger(size) &&
    size > 0 &&
    size <= 10 * 1024 * 1024
  )
}
