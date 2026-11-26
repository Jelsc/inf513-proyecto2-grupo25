const locale = import.meta.env.VITE_APP_LOCALE || 'es-BO'
const timeZone = import.meta.env.VITE_APP_TIMEZONE || 'America/La_Paz'

const shortDate = new Intl.DateTimeFormat(locale, { timeZone })
const longDate = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'long' })
const dateTime = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'medium', timeStyle: 'medium' })
const calendarDate = new Intl.DateTimeFormat(locale, { timeZone: 'UTC' })
const calendarYear = new Intl.DateTimeFormat('en', { timeZone, year: 'numeric' })

export function formatTimestampDate(value: string, style: 'short' | 'long' = 'short') {
  return (style === 'long' ? longDate : shortDate).format(new Date(value))
}

export function formatTimestamp(value: string) {
  return dateTime.format(new Date(value))
}

export function formatCalendarDate(value: string) {
  // Date-only API values are calendar days, so no local timezone conversion is applied.
  return calendarDate.format(new Date(`${value}T00:00:00Z`))
}

export function currentRepositoryYear() {
  return Number(calendarYear.format())
}
