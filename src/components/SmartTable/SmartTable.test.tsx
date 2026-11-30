// Copyright © 2026 Jalapeno Labs

import type { SmartTableProps } from './SmartTable'
import type { RowSelectionState } from '@tanstack/react-table'

// Core
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { StrictMode, useState } from 'react'

// User interface
import { SmartTable } from './SmartTable'
import { createManagedColumns } from './createManagedColumns'
import { smartTableCss } from './tableStyles'

type Person = {
  id: string
  name: string
  role: string
}

const people: Person[] = [
  { id: '1', name: 'Ada Lovelace', role: 'Engineer' },
  { id: '2', name: 'Grace Hopper', role: 'Admiral' },
  { id: '3', name: 'Katherine Johnson', role: 'Mathematician' },
]

const columns = createManagedColumns<Person, 'name' | 'role'>({
  columnKeys: [ 'name', 'role' ],
  getColumnLabel: (columnKey) => columnKey === 'name'
    ? 'Name'
    : 'Role',
  createColumnDef: ({ columnKey, columnLabel }) => ({
    accessorKey: columnKey,
    header: columnLabel,
  }),
})

let testCounter = 0

function buildIds() {
  // A unique localStorage namespace per test keeps persisted column state from
  // bleeding between tests.
  testCounter += 1
  return {
    tableElementId: `people-table-${testCounter}`,
    tableLocalStorageId: `people-table-${testCounter}`,
  }
}

type HarnessProps = {
  ids: ReturnType<typeof buildIds>
  data?: Person[]
  enableSelection?: boolean
  pagination?: { show: boolean, initialPageSize?: number }
  persistence?: SmartTableProps<Person>['persistence']
}

function SmartTableHarness(props: HarnessProps) {
  const [ search, setSearch ] = useState('')
  const [ rowSelection, setRowSelection ] = useState<RowSelectionState>({})

  return <SmartTable
    ids={props.ids}
    tableAriaLabel='People'
    data={props.data ?? people}
    managedColumns={columns}
    getRowId={(row) => row.id}
    search={{ value: search, onChange: setSearch }}
    enableSelection={props.enableSelection}
    rowSelection={props.enableSelection ? rowSelection : undefined}
    onRowSelectionChange={props.enableSelection ? setRowSelection : undefined}
    pagination={props.pagination}
    persistence={props.persistence}
  />
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('SmartTable', () => {
  it('renders headers, rows, and the results count', () => {
    render(<SmartTableHarness ids={buildIds()} />)

    const table = screen.getByRole('table', { name: 'People' })
    expect(within(table).getByText('Name')).toBeInTheDocument()
    expect(within(table).getByText('Role')).toBeInTheDocument()
    expect(within(table).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(table).getByText('Katherine Johnson')).toBeInTheDocument()
    expect(screen.getByText('3 results')).toBeInTheDocument()
  })

  it('filters rows through the global search and can clear back', async () => {
    render(<SmartTableHarness ids={buildIds()} />)

    await userEvent.type(screen.getByPlaceholderText('Search...'), 'grace')

    const table = screen.getByRole('table', { name: 'People' })
    expect(within(table).getByText('Grace Hopper')).toBeInTheDocument()
    expect(within(table).queryByText('Ada Lovelace')).not.toBeInTheDocument()
    expect(screen.getByText('1 result')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(within(table).getByText('Ada Lovelace')).toBeInTheDocument()
  })

  it('shows the empty label when the search matches nothing', async () => {
    render(<SmartTableHarness ids={buildIds()} />)

    await userEvent.type(screen.getByPlaceholderText('Search...'), 'zzzz')

    expect(screen.getByText('No results match your search.')).toBeInTheDocument()
  })

  it('sorts rows when a header is clicked and cycles back to unsorted', async () => {
    render(<SmartTableHarness ids={buildIds()} />)

    const table = screen.getByRole('table', { name: 'People' })

    function rowTexts() {
      // Skip the header row.
      const rows = within(table).getAllByRole('row').slice(1)
      return rows.map((row) => within(row).getAllByRole('cell')[0].textContent)
    }

    expect(rowTexts()).toEqual([ 'Ada Lovelace', 'Grace Hopper', 'Katherine Johnson' ])

    const sortButtons = within(table).getAllByRole('button', { name: 'Sort' })
    const roleSortButton = sortButtons.find((button) => button.textContent?.includes('Role'))
    expect(roleSortButton).toBeDefined()

    await userEvent.click(roleSortButton!)
    expect(rowTexts()).toEqual([ 'Grace Hopper', 'Ada Lovelace', 'Katherine Johnson' ])

    await userEvent.click(within(table).getByRole('button', { name: 'Sorted ascending' }))
    expect(rowTexts()).toEqual([ 'Katherine Johnson', 'Ada Lovelace', 'Grace Hopper' ])

    await userEvent.click(within(table).getByRole('button', { name: 'Sorted descending' }))
    expect(rowTexts()).toEqual([ 'Ada Lovelace', 'Grace Hopper', 'Katherine Johnson' ])
  })

  it('toggles column visibility through the column controls and persists it', async () => {
    const ids = buildIds()
    render(<SmartTableHarness ids={ids} />)

    const table = screen.getByRole('table', { name: 'People' })
    expect(within(table).getByText('Role')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const popover = screen.getByRole('dialog', { name: 'Columns' })
    await userEvent.click(within(popover).getByRole('checkbox', { name: 'Role' }))

    expect(within(table).queryByText('Role')).not.toBeInTheDocument()
    expect(within(table).queryByText('Engineer')).not.toBeInTheDocument()

    const stored = window.localStorage.getItem(`${ids.tableLocalStorageId}.columnVisibility.v1`)
    expect(stored).toBe(JSON.stringify({ role: false }))
  })

  it('selects rows individually and via select-all', async () => {
    render(<SmartTableHarness ids={buildIds()} enableSelection />)

    const table = screen.getByRole('table', { name: 'People' })
    const rowCheckboxes = within(table).getAllByRole('checkbox', { name: 'Select row' })
    expect(rowCheckboxes).toHaveLength(3)

    await userEvent.click(rowCheckboxes[1])
    expect(rowCheckboxes[1]).toBeChecked()
    expect(rowCheckboxes[0]).not.toBeChecked()

    await userEvent.click(within(table).getByRole('checkbox', { name: 'Select all rows' }))
    rowCheckboxes.forEach((checkbox) => expect(checkbox).toBeChecked())
  })

  it('paginates rows and navigates between pages', async () => {
    const manyPeople: Person[] = Array.from({ length: 25 }, (_unused, index) => ({
      id: String(index + 1),
      name: `Person ${String(index + 1).padStart(2, '0')}`,
      role: 'Engineer',
    }))

    render(
      <SmartTableHarness
        ids={buildIds()}
        data={manyPeople}
        pagination={{ show: true, initialPageSize: 10 }}
      />,
    )

    const table = screen.getByRole('table', { name: 'People' })
    expect(within(table).getByText('Person 01')).toBeInTheDocument()
    expect(within(table).queryByText('Person 11')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '2' }))
    expect(within(table).getByText('Person 11')).toBeInTheDocument()
    expect(within(table).queryByText('Person 01')).not.toBeInTheDocument()

    // 25 rows at 10 per page = 3 pages.
    expect(screen.getByRole('button', { name: '3' })).toBeInTheDocument()
  })

  it('warns when selection is enabled without controlled props', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const ids = buildIds()

    render(
      <SmartTable
        ids={ids}
        tableAriaLabel='People'
        data={people}
        managedColumns={columns}
        getRowId={(row) => row.id}
        enableSelection
      />,
    )

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('missing controlled selection props'))
    warnSpy.mockRestore()
  })
})

describe('SmartTable default-hidden columns', () => {
  // The apps that use the kit render under StrictMode, which calls every state
  // updater twice; the default-hidden columns must survive that.
  function renderStrict(props: HarnessProps) {
    return render(
      <StrictMode>
        <SmartTableHarness {...props} />
      </StrictMode>,
    )
  }

  it('starts them hidden on a first visit', () => {
    renderStrict({ ids: buildIds(), persistence: { defaultHiddenColumnIds: [ 'role' ]}})

    const table = screen.getByRole('table', { name: 'People' })
    expect(within(table).getByText('Name')).toBeInTheDocument()
    expect(within(table).queryByText('Role')).not.toBeInTheDocument()
    expect(within(table).queryByText('Engineer')).not.toBeInTheDocument()
  })

  it('keeps one the person showed again on their next visit', async () => {
    const ids = buildIds()
    const persistence = { defaultHiddenColumnIds: [ 'role' ]}
    const firstVisit = renderStrict({ ids, persistence })

    await userEvent.click(screen.getByRole('button', { name: 'Columns' }))
    const popover = screen.getByRole('dialog', { name: 'Columns' })
    await userEvent.click(within(popover).getByRole('checkbox', { name: 'Role' }))
    expect(within(screen.getByRole('table', { name: 'People' })).getByText('Engineer')).toBeInTheDocument()
    firstVisit.unmount()

    renderStrict({ ids, persistence })
    expect(within(screen.getByRole('table', { name: 'People' })).getByText('Engineer')).toBeInTheDocument()
  })
})

describe('SmartTable row classes', () => {
  const ACTIVE_BG = 'rgba(244, 244, 245, 0.6)'
  const CLEAR = [ '', 'transparent', 'rgba(0, 0, 0, 0)' ]
  let appStyle: HTMLStyleElement | null = null

  type Options = {
    appCss?: string
    highlightedRowId?: string | null
    wrapperClassName?: string
  }

  // Renders the table under an app stylesheet in <head>, where an app's own
  // CSS sits, ahead of the table's inline sheet; Grace Hopper's row is marked.
  function renderWithAppCss(options: Options) {
    appStyle = document.createElement('style')
    appStyle.textContent = options.appCss ?? ''
    document.head.appendChild(appStyle)

    render(
      <div className={options.wrapperClassName}>
        <SmartTable
          ids={buildIds()}
          tableAriaLabel='People'
          data={people}
          managedColumns={columns}
          getRowId={(row) => row.id}
          enableRowHighlight
          highlightedRowId={options.highlightedRowId ?? null}
          getRowClassName={(row) => row.original.role === 'Admiral'
            ? 'is-admiral'
            : undefined}
        />
      </div>,
    )

    const table = screen.getByRole('table', { name: 'People' })
    const markedCell = within(table).getByText('Grace Hopper').closest('td')!
    const plainCell = within(table).getByText('Ada Lovelace').closest('td')!
    return { markedCell, markedRow: markedCell.closest('tr')!, plainRow: plainCell.closest('tr')! }
  }

  function backgroundOf(element: Element) {
    return getComputedStyle(element).backgroundColor
  }

  afterEach(() => {
    appStyle?.remove()
    appStyle = null
  })

  it('adds the classes getRowClassName returns to that row alone', () => {
    const { markedRow, plainRow } = renderWithAppCss({})

    expect(markedRow).toHaveClass('jala-table-row', 'is-admiral')
    expect(plainRow).not.toHaveClass('is-admiral')
  })

  it('colours a row from a plain class that sets --row-bg, painted once, by the row', () => {
    const { markedCell, markedRow, plainRow } = renderWithAppCss({ appCss: '.is-admiral { --row-bg: red; }' })

    expect(backgroundOf(markedRow)).toBe('red')
    expect(CLEAR).toContain(backgroundOf(markedCell))
    expect(CLEAR).toContain(backgroundOf(plainRow))
  })

  it('shows the highlight over a row class of any strength', () => {
    const { markedRow } = renderWithAppCss({
      appCss: 'html .jala-table-row.is-admiral { --row-bg: red; }',
      highlightedRowId: '2',
    })

    expect(backgroundOf(markedRow)).toBe(ACTIVE_BG)
  })

  it('lets a row class set the colour a state paints on that row alone', () => {
    const { markedRow, plainRow } = renderWithAppCss({
      appCss: '.is-admiral { --row-bg: red; --jala-table-row-active-bg: darkred; }',
      highlightedRowId: '2',
    })

    expect(backgroundOf(markedRow)).toBe('darkred')
    expect(CLEAR).toContain(backgroundOf(plainRow))
  })

  it('hovers a row in the hover colour it resolves on that row, so a row class can set its own', () => {
    // happy-dom never applies :hover, so this reads the rule a browser applies.
    // A row class that sets --jala-table-row-hover-bg changes what it resolves
    // to on that row alone, as the test above shows for the highlight's token.
    const hoverRule = smartTableCss.match(/\.jala-table-row:hover \{([^}]*)\}/)?.[1] ?? ''

    expect(hoverRule).toMatch(/--jala-table-row-state-bg:\s*var\(--jala-table-row-hover-bg\)/)
  })

  it('keeps an app\'s own --row-bg from colouring the table\'s rows', () => {
    const { plainRow } = renderWithAppCss({
      appCss: '.app-panel { --row-bg: green; }',
      wrapperClassName: 'app-panel',
    })

    expect(CLEAR).toContain(backgroundOf(plainRow))
  })
})
