import { useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable } from '@tanstack/react-table'
import type { ColumnDef, PaginationState, SortingState } from '@tanstack/react-table'
import { Pagination } from '@/components/base/pagination/pagination'
import { ChevronSortDown } from '@/components/foundations/icons/chevrons'
import { cx } from '@/utils/cx'

/**
 * Kashalo's table, built from BoardUI: the BoardUI table styling (`.bui-table`),
 * TanStack Table for sorting and paging (as BoardUI's data-table does), BoardUI's
 * sort chevron and Pagination.
 *
 * It renders plain <table> rows rather than React Aria's grid so cells can hold
 * live inputs: the Ledger edits in place, and a grid would take over the keys.
 */
export interface KCol<T> {
  id: string
  header: ReactNode
  cell: (row: T, index: number) => ReactNode
  /** Value to sort by. Columns without one are not sortable. */
  sort?: (row: T) => string | number
  align?: 'right' | 'center'
  width?: number | string
  /** Cells hold an input or select that fills the cell edge to edge. */
  edit?: boolean
  footer?: ReactNode
  footerSpan?: number
}

interface Props<T> {
  rows: T[]
  columns: KCol<T>[]
  getId: (row: T) => string
  ariaLabel: string
  /** Rows per page. Leave out to show every row. */
  pageSize?: number
  initialSort?: { id: string; desc?: boolean }
  minWidth?: number
  fixed?: boolean
  /** Show a running row number down the left. */
  numbered?: boolean
  rowStyle?: (row: T) => CSSProperties | undefined
  rowClassName?: (row: T) => string | undefined
  hasFooter?: boolean
  className?: string
  empty?: ReactNode
}

export function KTable<T>({ rows, columns, getId, ariaLabel, pageSize, initialSort, minWidth, fixed, numbered, rowStyle, rowClassName, hasFooter, className, empty }: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSort ? [{ id: initialSort.id, desc: !!initialSort.desc }] : [])
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: pageSize ?? 10_000 })

  const defs = useMemo<ColumnDef<T>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        accessorFn: c.sort ?? (() => 0),
        enableSorting: !!c.sort,
        sortUndefined: 'last',
        header: () => c.header,
        cell: (ctx) => c.cell(ctx.row.original, ctx.row.index),
      })),
    [columns],
  )

  const table = useReactTable({
    data: rows,
    columns: defs,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getRowId: (r) => getId(r),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
  })

  const pageCount = table.getPageCount()
  const page = Math.min(pagination.pageIndex, Math.max(0, pageCount - 1))
  if (page !== pagination.pageIndex) queueMicrotask(() => setPagination((p) => ({ ...p, pageIndex: page })))
  const visible = table.getRowModel().rows
  const start = page * pagination.pageSize

  const colOf = (id: string) => columns.find((c) => c.id === id)!

  return (
    <div className={cx('k-table', className)}>
      <div className="k-table-scroll">
        <table className={cx('bui-table bui-table-sm', fixed && 'k-fixed')} style={{ minWidth }} aria-label={ariaLabel}>
          <colgroup>
            {numbered && <col style={{ width: 44 }} />}
            {columns.map((c) => <col key={c.id} style={{ width: c.width }} />)}
          </colgroup>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {numbered && <th className="k-rownum" aria-label="Row" />}
                {hg.headers.map((h) => {
                  const c = colOf(h.column.id)
                  const dir = h.column.getIsSorted()
                  return (
                    <th
                      key={h.id}
                      className={cx(c.align === 'right' && 'k-r', c.align === 'center' && 'k-c')}
                      aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
                    >
                      {h.column.getCanSort() ? (
                        <button type="button" className="k-sort" onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          <ChevronSortDown
                            className={cx('k-sort-icon size-5 shrink-0 transition-[transform,color] duration-150', dir === 'asc' && 'rotate-180', dir ? 'text-text-secondary' : 'text-text-tertiary')}
                          />
                        </button>
                      ) : (
                        flexRender(h.column.columnDef.header, h.getContext())
                      )}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {visible.length === 0 && empty ? (
              <tr>
                <td colSpan={columns.length + (numbered ? 1 : 0)} className="k-empty"><div className="k-empty-box">{empty}</div></td>
              </tr>
            ) : (
              visible.map((r, i) => (
                <tr key={r.id} style={rowStyle?.(r.original)} className={rowClassName?.(r.original)}>
                  {numbered && <td className="k-rownum">{start + i + 1}</td>}
                  {r.getVisibleCells().map((cell) => {
                    const c = colOf(cell.column.id)
                    return (
                      <td key={cell.id} className={cx(c.align === 'right' && 'k-r', c.align === 'center' && 'k-c', c.edit && 'k-edit')}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    )
                  })}
                </tr>
              ))
            )}
          </tbody>
          {hasFooter && (
            <tfoot>
              <tr>
                {numbered && <td className="k-rownum" />}
                {columns.map((c, i) => {
                  // A spanning footer cell swallows the columns after it.
                  const covered = columns.slice(0, i).some((p, j) => p.footerSpan && j + p.footerSpan > i)
                  if (covered) return null
                  return (
                    <td key={c.id} colSpan={c.footerSpan} className={cx(c.align === 'right' && 'k-r')}>
                      {c.footer}
                    </td>
                  )
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {pageSize && pageCount > 1 && (
        <div className="k-table-foot">
          <span className="text-body-2-medium text-text-tertiary tabular-nums">
            {start + 1}–{Math.min(start + pagination.pageSize, rows.length)} of {rows.length}
          </span>
          <Pagination page={page + 1} totalPages={pageCount} onChange={(p) => setPagination((s) => ({ ...s, pageIndex: p - 1 }))} aria-label={`${ariaLabel} pages`} />
        </div>
      )}
    </div>
  )
}
