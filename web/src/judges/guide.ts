import { judgeGuide } from '../../../scripts/judges.ts'

export function judgeGuideForPage(log: string) {
  const rows = log.split(/\r?\n/)
  const dated = rows.filter(row => /^\|\s*\d{4}-/.test(row))
  const recorded = rows.filter(row => {
    if (!/^\|\s*\d{4}-/.test(row)) return true
    const cells = row.split('|').map(cell => cell.trim())
    const source = cells[3] ?? ''
    const version = cells[6] ?? ''
    return !/^(?:JetBrains )?(?:Air|Junie)\b/.test(source) || /^[a-f0-9]{7,40}\b/.test(version)
  })
  return { ...judgeGuide(recorded.join('\n')), total: dated.length }
}