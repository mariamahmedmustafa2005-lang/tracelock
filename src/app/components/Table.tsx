import type { ReactNode } from 'react'

export interface Column<T> {
  key: string
  label: string
  render?: (row: T) => ReactNode
}

/**
 * One table for the whole app, so six people do not invent six of them.
 * A column without `render` shows row[column.key] as text.
 */
export function Table<T>({
  columns,
  rows,
  getKey,
}: {
  columns: Column<T>[]
  rows: T[]
  getKey: (row: T, index: number) => string
}) {
  return (
    <div className="tl-table-wrap">
      <table className="tl-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key}>{column.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={getKey(row, index)}>
              {columns.map((column) => (
                <td key={column.key}>
                  {column.render ? column.render(row) : String((row as Record<string, unknown>)[column.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
