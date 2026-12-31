export type VisitTotal = { day: string; visits: number; limited: boolean }

// The counter creates one zero row on launch, and new rows only on days
// with visits. Fetch 16 rows so the launch day can be identified throughout the first 15 days.
export function visitSummary(rows: VisitTotal[], now = new Date()) {
  if (!rows.length) return null
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
  const midnight = Date.parse(day + 'T00:00:00Z')
  const key = (offset: number) => new Date(midnight - offset * 86400000).toISOString().slice(0, 10)
  const byDay = new Map(rows.map(row => [row.day, row]))
  const first = rows.map(r => r.day).sort()[0]
  const period = (start: number, days: number) => {
    let total = 0, limited = false, covered = 0
    for (let i = start; i < start + days; i++) {
      const date = key(i)
      if (date < first) continue
      const record = byDay.get(date)
      total += record?.visits ?? 0
      limited ||= !!record?.limited
      covered++
    }
    return { total: covered ? total : null, partial: covered < days || (first >= key(start + days - 1) && first <= key(start)), limited }
  }
  return [period(0, 1), period(1, 1), period(1, 7), period(8, 7)]
}
