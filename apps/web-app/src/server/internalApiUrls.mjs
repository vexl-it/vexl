// Node preloads this module before the standalone server can bind its port.
/** @param {string} name */
function internalUrl(name) {
  const url = process.env[name]
  if (
    !url ||
    !/^http:\/\/[a-z0-9-]+\.[a-z0-9-]+\.svc\.cluster\.local:8080$/.test(url)
  ) {
    throw new TypeError(
      `${name} must be an internal Kubernetes HTTP origin on port 8080`
    )
  }
  return url
}

export const userUrl = internalUrl('USER_API_INTERNAL_URL')
export const contactUrl = internalUrl('CONTACT_API_INTERNAL_URL')
