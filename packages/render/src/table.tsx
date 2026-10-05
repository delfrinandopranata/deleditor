import type { CSSProperties, HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cloneElement } from 'react';
import type { JSONContent } from '@tiptap/core';

/** The width the email is laid out at. */
const EMAIL_CANVAS_WIDTH_PX = 600;

/** Row height is a MINIMUM, not a fixed value - matches the delivered email, where `<tr height>`
 * and a cell's `min-height` never clip content taller than the stored value. */
export const MIN_ROW_HEIGHT_PX = 36;
export const MAX_ROW_HEIGHT_PX = 600;

export const clampRowHeight = (value: number): number => (
  Math.min(MAX_ROW_HEIGHT_PX, Math.max(MIN_ROW_HEIGHT_PX, value))
);

/**
 * Table borders. Every preset clears 3:1 contrast on white, so an author can restyle a border but never make
 * it faint. Email HTML cannot reference a CSS custom property, so the literals live here for the renderer and
 * an editor's border control to share.
 */
export const DEFAULT_TABLE_BORDER_COLOUR = '#7F8082';
export const DEFAULT_TABLE_BORDER_WIDTH_PX = 1;
export const TABLE_BORDER_WIDTHS_PX = [1, 2, 3];
export const TABLE_BORDER_COLOURS = [
  { label: 'Grey', color: DEFAULT_TABLE_BORDER_COLOUR },
  { label: 'Dark grey', color: '#4D4E51' },
  { label: 'Black', color: '#121317' },
];

/** Stored values are untrusted once they reach the email HTML, so anything off-list falls back to the default. */
export const resolveTableBorder = (
  colour: unknown,
  width: unknown,
): { colour: string; widthPx: number } => ({
  colour: TABLE_BORDER_COLOURS.find((option) => option.color === colour)?.color ?? DEFAULT_TABLE_BORDER_COLOUR,
  widthPx: TABLE_BORDER_WIDTHS_PX.find((option) => option === width) ?? DEFAULT_TABLE_BORDER_WIDTH_PX,
});

/**
 * `Deleditor.renderNode` throws `Node type "table" is not supported` for any node whose type name has no
 * matching method. Stock `@tiptap/extension-table*` writes `table` / `tableRow` / `tableHeader` /
 * `tableCell` nodes, so the class delegates those four to the functions at the bottom of this file.
 *
 * Column widths: `table-layout:fixed` makes the FIRST ROW govern every column's width, whatever that
 * row's cell type - "Unset Header Row" (which converts row 0 to `tableCell`) and inserting a plain
 * row above the header both still need row 0 to carry the widths. Widths are keyed on `rowIndex === 0`,
 * never on `tableHeader` - body cells rely on the fixed layout to inherit them. The usable width is the
 * 600px canvas minus a 16px safety inset - see `USABLE_TABLE_WIDTH_PX`.
 */

/** `EMAIL_CANVAS_WIDTH_PX` minus a 16px safety inset. Not measured padding - inspection of a real
 * delivered email shows the section cell has zero padding, so 584px is conservative but correct. */
const USABLE_TABLE_WIDTH_PX = EMAIL_CANVAS_WIDTH_PX - 16;
const MIN_COLUMN_WIDTH_PX = 64;

/** `mso-line-height-rule` has no entry in React's `CSSProperties` - React hyphenates any unknown
 * camelCase key the same way, so this still emits the literal `mso-line-height-rule:exactly`. */
type EmailStyle = CSSProperties & Record<string, string | number>;

/**
 * The editor's own table styling must show the author the SAME border/padding/background/font-weight the
 * email renders here, so what they see while composing is what ships. The literals stay here because inlined
 * email HTML cannot reference a CSS custom property. The border is per table (`borderColor` / `borderWidth`
 * on the table node, see `resolveTableBorder`) and is inlined on every cell as `border:Npx solid #hex`,
 * which Outlook's Word engine honours on `<td>`/`<th>`.
 */
const TABLE_STYLE: EmailStyle = {
  borderCollapse: 'collapse',
  width: '100%',
  maxWidth: '100%',
  margin: '0 0 20px 0',
  tableLayout: 'fixed',
};

const CELL_STYLE: EmailStyle = {
  padding: '8px 12px',
  verticalAlign: 'top',
  fontSize: '14px',
  lineHeight: '20px',
  color: '#121317',
  wordBreak: 'normal',
  overflowWrap: 'break-word',
  wordWrap: 'break-word',
  msoLineHeightRule: 'exactly',
};

const HEADER_STYLE: EmailStyle = {
  padding: '8px 12px',
  verticalAlign: 'middle',
  backgroundColor: '#F6F6F6',
  fontSize: '14px',
  lineHeight: '20px',
  fontWeight: 600,
  color: '#121317',
  textAlign: 'left',
  msoLineHeightRule: 'exactly',
};

const getColspan = (attrs: Record<string, unknown> | undefined): number => Number(attrs?.colspan) || 1;

const getRowspan = (attrs: Record<string, unknown> | undefined): number => Number(attrs?.rowspan) || 1;

/** The author's row-resize drag stores a MINIMUM height, not a fixed one - clamped defensively here
 * too, since this renderer consumes the raw tiptap JSON directly rather than going through the
 * `TableRowWithHeight` extension's own parse/render. */
const getRowHeight = (attrs: Record<string, unknown> | undefined): number | undefined => {
  const height = Number(attrs?.height);

  return Number.isFinite(height) && height > 0 ? clampRowHeight(height) : undefined;
};

/** `colwidth` is one px number per spanned grid column, or `null`/`undefined` when the author never
 * dragged that cell's resize handle. prosemirror-tables also writes `0` as its own "not yet measured"
 * placeholder (`addColSpan` splices in a bare `0`) and treats it as falsy internally - a non-positive
 * value here is treated the same way: unset, not a real width. */
const getColwidth = (attrs: Record<string, unknown> | undefined): (number | undefined)[] | undefined => {
  const colwidth = attrs?.colwidth;

  return Array.isArray(colwidth)
    ? colwidth.map((w) => (typeof w === 'number' && w > 0 ? w : undefined))
    : undefined;
};

/** Grid column count = the widest row, counted in spanned columns rather than cell count. */
const getColumnCount = (rows: JSONContent[]): number =>
  rows.reduce((max, row) => {
    const rowSpan = (row.content ?? []).reduce((sum, cell) => sum + getColspan(cell.attrs), 0);

    return Math.max(max, rowSpan);
  }, 0);

interface IGridCell {
  cell: JSONContent;
  colIndex: number;
}

/** First free grid column at or after `colIndex` - skips columns still reserved by a `rowspan` cell
 * from an earlier row. */
const nextFreeColIndex = (occupied: number[], colIndex: number, columnCount: number): number => {
  const free = Array.from({ length: Math.max(columnCount - colIndex, 0) }, (_, i) => colIndex + i).find(
    (i) => !occupied[i],
  );

  return free ?? colIndex;
};

/** Places one row's cells onto the grid, skipping columns a `rowspan` cell from an earlier row still
 * occupies, and returns the occupancy state for the NEXT row: a column any of this row's own cells
 * spans is freshly set to `rowspan - 1`; a column left untouched (still reserved from further back)
 * ages down by one. */
const placeRowCells = (
  cells: JSONContent[],
  occupied: number[],
  columnCount: number,
): { placed: IGridCell[]; occupied: number[] } => {
  const { placed, freshReservations } = cells.reduce<{
    colIndex: number;
    placed: IGridCell[];
    freshReservations: Map<number, number>;
  }>(
    (acc, cell) => {
      const startCol = nextFreeColIndex(occupied, acc.colIndex, columnCount);
      const colspan = getColspan(cell.attrs);
      const rowspan = getRowspan(cell.attrs);
      const freshReservations = Array.from({ length: colspan }, (_, i) => startCol + i).reduce(
        (map, col) => map.set(col, rowspan - 1),
        new Map(acc.freshReservations),
      );

      return {
        colIndex: startCol + colspan,
        placed: [...acc.placed, { cell, colIndex: startCol }],
        freshReservations,
      };
    },
    { colIndex: 0, placed: [], freshReservations: new Map() },
  );
  const nextOccupied = occupied.map((remaining, i) => freshReservations.get(i) ?? Math.max(remaining - 1, 0));

  return { placed, occupied: nextOccupied };
};

/** Walks every row of a table assigning each cell its true grid column index, accounting for the
 * offset a `rowspan` cell from an earlier row introduces. Shared by width computation
 * (`getResizedWidths`) and row rendering (`tableRow`) so the two cannot drift - `table()` walks the
 * grid exactly once per render and hands the result to both. */
const walkTableGrid = (rows: JSONContent[], columnCount: number): IGridCell[][] =>
  rows.reduce<{ occupied: number[]; result: IGridCell[][] }>(
    (acc, row) => {
      const { placed, occupied } = placeRowCells(row.content ?? [], acc.occupied, columnCount);

      return { occupied, result: [...acc.result, placed] };
    },
    { occupied: Array.from({ length: columnCount }, () => 0), result: [] },
  ).result;

/** One pass over the already-walked grid, placing each cell's stored `colwidth` entries at its true
 * grid column index. The first value written to a column wins - later rows don't override an
 * earlier resize. Takes `gridRows` rather than re-walking, so `computeColumnWidths` never repeats
 * work `table()` already did. */
const getResizedWidths = (gridRows: IGridCell[][], columnCount: number): (number | undefined)[] =>
  gridRows.reduce<(number | undefined)[]>(
    (widths, gridCells) =>
      gridCells.reduce<(number | undefined)[]>((acc, { cell, colIndex }) => {
        const colspan = getColspan(cell.attrs);
        const colwidth = getColwidth(cell.attrs);

        if (!colwidth) return acc;

        return acc.map((w, i) => {
          const spanOffset = i - colIndex;
          const cellWidth = spanOffset >= 0 && spanOffset < colspan ? colwidth[spanOffset] : undefined;

          return w === undefined && cellWidth !== undefined ? cellWidth : w;
        });
      }, widths),
    Array.from({ length: columnCount }, () => undefined),
  );

/** Scales resized widths down to fit `budget`, pinning any column that the scale would push below
 * `minWidth` at that floor and redistributing the freed budget among the rest - classic
 * water-filling. A single proportional scale followed by an independent per-column floor clamp (the
 * previous approach) can push the total back over budget once any column gets bumped up to the
 * floor; this pins first and only scales what is left, so the total never needs a second correction
 * that could itself go negative. */
const waterFillScale = (
  widths: (number | undefined)[],
  budget: number,
  minWidth: number,
): (number | undefined)[] => {
  const definedSum = widths.reduce<number>((sum, w) => sum + (w ?? 0), 0);

  if (definedSum === 0 || definedSum <= budget) return widths;

  const scale = budget / definedSum;
  const pinnedAtFloor = widths.map((w) => w !== undefined && w * scale < minWidth);

  if (!pinnedAtFloor.some(Boolean)) return widths.map((w) => (w === undefined ? undefined : Math.round(w * scale)));

  const floorBudget = pinnedAtFloor.filter(Boolean).length * minWidth;
  const remainingWidths = widths.map((w, i) => (pinnedAtFloor[i] ? undefined : w));
  const scaledRemaining = waterFillScale(remainingWidths, budget - floorBudget, minWidth);

  return widths.map((w, i) => (pinnedAtFloor[i] ? minWidth : scaledRemaining[i]));
};

/** Final repair pass: clamps every defined width to `floor` (rounding can leave one a hair under
 * it) then corrects any leftover rounding drift onto the widest column, so the row sums to exactly
 * `USABLE_TABLE_WIDTH_PX` without ever taking a column below its floor - the widest column always
 * has the most room to absorb a small correction. */
const repairToBudget = (widths: (number | undefined)[], floor: number): (number | undefined)[] => {
  const clamped = widths.map((w) => (w === undefined ? undefined : Math.max(w, floor)));
  const sum = clamped.reduce<number>((s, w) => s + (w ?? 0), 0);
  const diff = USABLE_TABLE_WIDTH_PX - sum;

  if (diff === 0) return clamped;

  const maxWidth = Math.max(...clamped.map((w) => w ?? -Infinity));
  const maxIndex = clamped.findIndex((w) => w === maxWidth);

  return clamped.map((w, i) => (i === maxIndex ? (w ?? 0) + diff : w));
};

/** Throws if `computeColumnWidths` is about to return a layout that breaks either guarantee it
 * makes - a value below `floor`, or a total that isn't exactly `USABLE_TABLE_WIDTH_PX`. Cheap: the
 * array is one entry per table column. */
const assertColumnWidthInvariants = (widths: (number | undefined)[], floor: number): void => {
  const sum = widths.reduce<number>((s, w) => s + (w ?? 0), 0);
  const hasSubFloor = widths.some((w) => w !== undefined && w < floor);

  if (hasSubFloor || sum !== USABLE_TABLE_WIDTH_PX) {
    throw new Error(
      `computeColumnWidths produced an invalid table layout (sum=${sum}, floor=${floor}): ${JSON.stringify(widths)}`,
    );
  }
};

/**
 * Column-width emission rule (spec §2): no author resize -> no widths at all, `table-layout:fixed`
 * distributes evenly. Any resize -> every column gets a width, and the row always sums to exactly
 * 584.
 *
 * Two regimes, depending on whether `MIN_COLUMN_WIDTH_PX * columnCount` fits in 584px:
 * - It fits (columnCount <= 9): no column ever drops below the 64px minimum. Resized columns keep
 *   their stored px, scaled down together if they would overflow; unresized columns split the
 *   remainder evenly.
 * - It does not fit (columnCount >= 10): honouring a 64px floor on every column is structurally
 *   impossible, so the floor is relaxed to 1px instead - a narrow column is a cosmetic problem, a
 *   zero or negative width is invalid HTML. The row still sums to exactly 584.
 */
const computeColumnWidths = (gridRows: IGridCell[][], columnCount: number): (number | undefined)[] | undefined => {
  if (columnCount === 0) return undefined;

  const resized = getResizedWidths(gridRows, columnCount);

  if (resized.every((w) => w === undefined)) return undefined;

  const floorFits = MIN_COLUMN_WIDTH_PX * columnCount <= USABLE_TABLE_WIDTH_PX;
  const floor = floorFits ? MIN_COLUMN_WIDTH_PX : 1;
  const maxResizedWidth = Math.max(USABLE_TABLE_WIDTH_PX - floor * (columnCount - 1), floor);
  const individuallyClamped = resized.map((w) =>
    w === undefined ? undefined : Math.min(Math.max(w, floor), maxResizedWidth),
  );

  const unresizedIndexes = individuallyClamped.reduce<number[]>(
    (acc, w, i) => (w === undefined ? [...acc, i] : acc),
    [],
  );
  const resizedBudget = USABLE_TABLE_WIDTH_PX - floor * unresizedIndexes.length;
  const scaledResized = waterFillScale(individuallyClamped, resizedBudget, floor);
  const resizedSum = scaledResized.reduce<number>((sum, w) => sum + (w ?? 0), 0);
  const remaining = USABLE_TABLE_WIDTH_PX - resizedSum;

  const withUnresized =
    unresizedIndexes.length === 0
      ? scaledResized
      : (() => {
          const base = Math.floor(remaining / unresizedIndexes.length);
          const leftover = remaining - base * unresizedIndexes.length;
          const lastUnresizedIndex = unresizedIndexes[unresizedIndexes.length - 1];

          return scaledResized.map((w, i) =>
            w !== undefined ? w : i === lastUnresizedIndex ? base + leftover : base,
          );
        })();

  const widths = repairToBudget(withUnresized, floor);

  assertColumnWidthInvariants(widths, floor);

  return widths;
};

/** Sum of a colspan range's column widths - a merged cell spans several grid columns. Returns
 * `undefined` (no width emitted) rather than `0` when the span is empty or out of range - a
 * `width={0}` renders as an invisible column instead of failing visibly. */
const widthForSpan = (
  columnWidths: (number | undefined)[] | undefined,
  colIndex: number,
  colspan: number,
): number | undefined => {
  if (!columnWidths) return undefined;
  const spanned = columnWidths.slice(colIndex, colIndex + colspan);

  if (spanned.length === 0 || spanned.some((w) => w === undefined)) return undefined;

  return spanned.reduce<number>((sum, w) => sum + (w ?? 0), 0);
};


/**
 * What the table renderers need from the renderer that owns them. `shouldShow` is the same "Show if" gate
 * every other block honours, and `renderContent` is the recursion point for a node's children - both are
 * private on `Deleditor`, so it hands them over explicitly rather than this file reaching into it.
 */
export interface TableHost {
  shouldShow: (node: JSONContent, options: Record<string, unknown>) => boolean;
  renderContent: (node: JSONContent, options: Record<string, unknown>) => ReactNode;
}

/** Tiptap's table extensions declare only `colspan`/`rowspan`/`colwidth` - a table node cannot carry
 * `showIfKey` unless an editor adds that attribute, so the gate below is a no-op until then. */
export const renderTable = (node: JSONContent, options: Record<string, unknown>, host: TableHost) => {
  if (!host.shouldShow(node, options)) return <></>;

  const rows = node.content ?? [];
  const columnCount = getColumnCount(rows);
  const gridRows = walkTableGrid(rows, columnCount);
  const columnWidths = computeColumnWidths(gridRows, columnCount);
  const border = resolveTableBorder(node.attrs?.borderColor, node.attrs?.borderWidth);

  return (
    <table role="presentation" width="100%" border={0} cellPadding={0} cellSpacing={0} style={TABLE_STYLE}>
      <tbody>
        {rows.map((row, rowIndex) =>
          cloneElement(
            renderTableRow(
              row,
              { ...options, parent: node, columnWidths, rowIndex, gridCells: gridRows[rowIndex], border },
              host,
            ),
            { key: rowIndex },
          ),
        )}
      </tbody>
    </table>
  );
};

export const renderTableRow = (node: JSONContent, options: Record<string, unknown>, host: TableHost) => {
  if (!host.shouldShow(node, options)) return <></>;

  const columnWidths = options.columnWidths as (number | undefined)[] | undefined;
  const rowIndex = options.rowIndex as number;
  const gridCells = options.gridCells as IGridCell[];
  const rowHeight = getRowHeight(node.attrs);
  const nodes = gridCells.map(({ cell, colIndex }) => {
    const colspan = getColspan(cell.attrs);
    const isHeader = cell.type === 'tableHeader';
    const width = rowIndex === 0 ? widthForSpan(columnWidths, colIndex, colspan) : undefined;

    return cloneElement(renderTableCell(cell, options, host, isHeader, width, rowHeight), { key: colIndex });
  });

  // Email clients disagree on whether they honour the `height` HTML attribute or CSS - the
  // per-cell `min-height` below covers the CSS side, this covers the attribute side. Both are a
  // MINIMUM in every mail client's own treatment of `<tr height>`, matching the editor semantics.
  // `height` is deprecated on <tr> and dropped from React's typings, so it is set the same way
  // `width` is on `renderTableCell`'s <th>/<td> - a locally-scoped cast, not a widened element type.
  const rowProps: HTMLAttributes<HTMLTableRowElement> & { height?: number } = { height: rowHeight };

  return <tr {...rowProps}>{nodes}</tr>;
};

export const renderTableCell = (
  node: JSONContent,
  options: Record<string, unknown>,
  host: TableHost,
  isHeader: boolean,
  width: number | undefined,
  rowHeight: number | undefined,
) => {
  if (!host.shouldShow(node, options)) return <></>;

  const { colspan = 1, rowspan = 1 }: { colspan?: number; rowspan?: number } = node.attrs ?? {};
  // `tableHeader`/`tableCell` can be called without a parent table (direct use), hence the default.
  const { colour, widthPx } = (options.border as ReturnType<typeof resolveTableBorder> | undefined)
    ?? resolveTableBorder(undefined, undefined);
  const baseStyle = { ...(isHeader ? HEADER_STYLE : CELL_STYLE), border: `${widthPx}px solid ${colour}` };
  const withWidth = width === undefined ? baseStyle : { ...baseStyle, width: `${width}px` };
  const style = rowHeight === undefined ? withWidth : { ...withWidth, minHeight: `${rowHeight}px` };
  const content = host.renderContent(node, { ...options, parent: node });
  // `width` is deprecated on <th>/<td> and dropped from React's typings, but Outlook's Word
  // rendering engine honours the HTML attribute far more reliably than the CSS `width` - keep
  // emitting both. Cast is scoped to just this prop, not the whole element.
  const cellProps: (ThHTMLAttributes<HTMLTableCellElement> | TdHTMLAttributes<HTMLTableCellElement>) & {
    width?: number;
  } = { width, colSpan: colspan, rowSpan: rowspan, style };

  return isHeader ? <th {...cellProps}>{content}</th> : <td {...cellProps}>{content}</td>;
};
