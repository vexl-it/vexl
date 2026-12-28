export const HEADER_PUBLIC_KEY = 'public-key'
export const HEADER_HASH = 'hash'
export const HEADER_SIGNATURE_V2 = 'signature-v2'
export const HEADER_SIGNATURE = 'signature'
export const HEADER_PLATFORM = 'X-Platform'
export const HEADER_CLIENT_VERSION = 'client-version'

export const HEADER_AUTHORIZATION = 'authorization'
export const HEADER_ADMIN_TOKEN = 'x-admin-token'
export const AUTHORIZATION_PREFIX = 'VexlAuth '

export const sensitiveHeaders = [
  HEADER_ADMIN_TOKEN,
  HEADER_AUTHORIZATION,
  HEADER_PUBLIC_KEY,
  HEADER_HASH,
  HEADER_SIGNATURE,
  HEADER_SIGNATURE_V2,
]
