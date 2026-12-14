const numberFormatIntl = new Intl.NumberFormat('cs', {})

export function startMeasure(
  name: string
): (millisec?: boolean, text?: string) => string {
  const start = Date.now()

  return (millisec, text) => {
    const end = Date.now()

    const prettyDuration = numberFormatIntl.format(
      millisec ? end - start : (end - start) / 1000
    )

    console.log(
      `⌛️ Measuring: ${name}. ${
        text ? `${text} - ` : ''
      }Took: ${prettyDuration} ${millisec ? 'milisec' : 'sec'}`
    )

    return prettyDuration
  }
}
