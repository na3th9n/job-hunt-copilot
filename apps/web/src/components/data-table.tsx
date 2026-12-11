"use client";
import { useEffect, useRef } from "react";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type OnChangeFn,
} from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { useHydrated } from "@/lib/use-hydrated";

/**
 * Dense, boxed table (D14) built on TanStack Table. Click a header to sort;
 * click a row (or use j/k in the page) to select it.
 */
export function DataTable<T extends { id: string }>({
  data,
  columns,
  sorting,
  onSortingChange,
  selectedId,
  onSelect,
  onRowsChange,
  empty,
}: {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Gets the rows in their on-screen (sorted) order, for j/k navigation. */
  onRowsChange?: (ids: string[]) => void;
  empty: React.ReactNode;
}) {
  // TanStack Table returns new functions each render, which React Compiler can't memoize; that's expected.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (r) => r.id,
  });
  const rows = table.getRowModel().rows;
  const order = rows.map((r) => r.id).join(",");
  useEffect(() => {
    onRowsChange?.(order ? order.split(",") : []);
  }, [order, onRowsChange]);

  const hydrated = useHydrated();
  const selectedRef = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  return (
    <div className="overflow-hidden rounded-md border border-border">
      <table className="w-full border-collapse text-sm" data-testid="data-table" data-hydrated={hydrated || undefined}>
        <thead className="sticky top-0 z-10 bg-background">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b border-border">
              {hg.headers.map((h) => {
                const sorted = h.column.getIsSorted();
                return (
                  <th
                    key={h.id}
                    style={{ width: h.column.columnDef.size }}
                    className="h-9 px-3 text-left text-xs font-medium text-muted-foreground"
                    aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                  >
                    {h.column.getCanSort() ? (
                      <button className="flex items-center gap-1 hover:text-foreground" onClick={h.column.getToggleSortingHandler()}>
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        <span className="w-2">{sorted === "asc" ? "↑" : sorted === "desc" ? "↓" : ""}</span>
                      </button>
                    ) : (
                      flexRender(h.column.columnDef.header, h.getContext())
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-muted-foreground">
                {empty}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const selected = row.id === selectedId;
              return (
                <tr
                  key={row.id}
                  ref={selected ? selectedRef : undefined}
                  data-selected={selected || undefined}
                  data-testid="row"
                  onClick={() => onSelect(row.id)}
                  className={cn(
                    "h-9 cursor-default border-b border-border last:border-b-0",
                    selected ? "bg-accent shadow-[inset_2px_0_0_var(--highlight)]" : "hover:bg-accent/50",
                  )}
                >
                  {row.getVisibleCells().map((c) => (
                    <td key={c.id} className="max-w-0 truncate px-3">
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

/** Keyboard hint, e.g. <Kbd>s</Kbd>. */
export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-border px-1 font-sans text-[11px] leading-4 text-muted-foreground">{children}</kbd>;
}
