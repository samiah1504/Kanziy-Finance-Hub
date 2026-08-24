import * as XLSX from 'xlsx'

export type Row = (string | number | null)[]

export interface SheetDef {
  name: string
  rows: Row[]
}

/** Build a worksheet with sensible column widths. */
function toSheet(rows: Row[]): XLSX.WorkSheet {
  const ws = XLSX.utils.aoa_to_sheet(rows)
  const widths: number[] = []
  for (const row of rows) {
    row.forEach((cell, i) => {
      const len = cell == null ? 0 : String(cell).length
      widths[i] = Math.min(48, Math.max(widths[i] ?? 10, len + 2))
    })
  }
  ws['!cols'] = widths.map(wch => ({ wch }))
  return ws
}

export function exportWorkbook(fileName: string, sheets: SheetDef[]) {
  const wb = XLSX.utils.book_new()
  for (const s of sheets) {
    // Excel sheet names: max 31 chars, no []:*?/\
    const name = s.name.replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31)
    XLSX.utils.book_append_sheet(wb, toSheet(s.rows), name)
  }
  XLSX.writeFile(wb, fileName)
}

export function exportSingleSheet(fileName: string, sheetName: string, rows: Row[]) {
  exportWorkbook(fileName, [{ name: sheetName, rows }])
}
