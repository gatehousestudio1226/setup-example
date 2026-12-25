const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const dayAndTime = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
})

/** 4250 becomes "$42.50". Money is whole cents everywhere else in the app. */
export function formatCents(cents: number): string {
  return dollars.format(cents / 100)
}

export function formatDay(isoDate: string): string {
  return day.format(new Date(isoDate))
}

export function formatDayAndTime(isoDate: string): string {
  return dayAndTime.format(new Date(isoDate))
}
