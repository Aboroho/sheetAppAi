import React, {useMemo, useState} from 'react';
import {
  ArrowUpDown,
  Columns3,
  Kanban,
  LayoutGrid,
  Monitor,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Table2,
  Trash2,
} from 'lucide-react';
import type {
  AppConfig,
  AppsScriptAction,
  ColumnSchema,
  SheetRow,
  SpreadsheetMetadata,
  ViewMode,
} from '../types/appsheet';

interface AppViewsWorkspaceProps {
  metadata: SpreadsheetMetadata;
  activeTab: string;
  columns: ColumnSchema[];
  rows: SheetRow[];
  isLoading: boolean;
  config: AppConfig;
  rowActions: AppsScriptAction[];
  onChangeTab: (tabTitle: string) => void;
  onUpdateConfig: (patch: Partial<AppConfig>) => void;
  onToggleColumnVisibility: (columnName: string) => void;
  onRefreshRows: () => void;
  onCreateRecord: () => void;
  onSelectRow: (row: SheetRow) => void;
  onEditRow: (row: SheetRow) => void;
  onDeleteRow: (row: SheetRow) => void;
  onQuickStatusUpdate: (
    row: SheetRow,
    columnName: string,
    newValue: string
  ) => void;
  onRunRowAction: (action: AppsScriptAction, row: SheetRow) => void;
}

export const AppViewsWorkspace: React.FC<AppViewsWorkspaceProps> = ({
  metadata,
  activeTab,
  columns,
  rows,
  isLoading,
  config,
  rowActions,
  onChangeTab,
  onUpdateConfig,
  onToggleColumnVisibility,
  onRefreshRows,
  onCreateRecord,
  onSelectRow,
  onEditRow,
  onDeleteRow,
  onQuickStatusUpdate,
  onRunRowAction,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const visibleColumns = useMemo(
    () => columns.filter((c) => c.visible),
    [columns]
  );

  const categoricalColumns = useMemo(
    () => columns.filter((c) => c.type === 'status' || c.options.length > 0),
    [columns]
  );

  const activeGroupColumn =
    columns.find((c) => c.name === config.groupByColumn) ??
    categoricalColumns[0] ??
    null;

  const filterColumn = categoricalColumns[0] ?? null;

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let result = rows.filter((row) => {
      if (
        filterColumn &&
        statusFilter !== 'ALL' &&
        (row.values[filterColumn.name] ?? '') !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return Object.values(row.values).some((v) =>
        v.toLowerCase().includes(q)
      );
    });

    if (sortColumn) {
      result = [...result].sort((a, b) => {
        const av = a.values[sortColumn] ?? '';
        const bv = b.values[sortColumn] ?? '';
        const an = Number(av.replace(/[^0-9.-]/g, ''));
        const bn = Number(bv.replace(/[^0-9.-]/g, ''));
        if (av !== '' && bv !== '' && !Number.isNaN(an) && !Number.isNaN(bn)) {
          return sortAsc ? an - bn : bn - an;
        }
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }

    return result;
  }, [rows, searchQuery, filterColumn, statusFilter, sortColumn, sortAsc]);

  const boardGroups = useMemo(() => {
    if (!activeGroupColumn) return [];
    const groups = new Map<string, SheetRow[]>();
    for (const opt of activeGroupColumn.options) {
      groups.set(opt, []);
    }
    for (const row of filteredRows) {
      const key = row.values[activeGroupColumn.name]?.trim() || 'Uncategorized';
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [activeGroupColumn, filteredRows]);

  const handleSort = (colName: string) => {
    if (sortColumn === colName) {
      setSortAsc((prev) => !prev);
    } else {
      setSortColumn(colName);
      setSortAsc(true);
    }
  };

  const titleCol = config.titleColumn || columns[0]?.name || '';
  const subtitleCol = config.subtitleColumn || columns[1]?.name || '';

  const renderViewContent = () => {
    if (isLoading) {
      return (
        <div className="space-y-2 p-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="h-10 bg-slate-100 rounded-md animate-pulse"
            />
          ))}
        </div>
      );
    }

    if (columns.length === 0) {
      return (
        <div className="p-10 text-center">
          <div className="text-sm font-medium text-slate-900">
            No header columns found in "{activeTab}"
          </div>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Add column headers to row 1 of this Google Sheet tab, then refresh to
            automatically generate your AppSheet schema and views.
          </p>
          <button
            type="button"
            onClick={onRefreshRows}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reload Tab
          </button>
        </div>
      );
    }

    if (filteredRows.length === 0) {
      return (
        <div className="p-12 text-center">
          <div className="text-sm font-medium text-slate-900">
            {rows.length === 0
              ? `No records in "${activeTab}" yet`
              : 'No matching records'}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {rows.length === 0
              ? 'Add your first row directly into the connected Google Sheet.'
              : 'Adjust your search query or status filter to view records.'}
          </p>
          {rows.length === 0 && (
            <button
              type="button"
              onClick={onCreateRecord}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Record
            </button>
          )}
        </div>
      );
    }

    if (config.viewMode === 'table') {
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80">
                <th className="py-2.5 pl-4 pr-2 text-xs font-medium text-slate-500 w-12 tabular-nums">
                  #
                </th>
                {visibleColumns.map((col) => {
                  const isNumeric =
                    col.type === 'number' || col.type === 'currency';
                  return (
                    <th
                      key={col.name}
                      className={`py-2.5 px-3 text-xs font-medium text-slate-600 whitespace-nowrap ${
                        isNumeric ? 'text-right' : 'text-left'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(col.name)}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        <span>{col.name}</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </button>
                    </th>
                  );
                })}
                <th className="py-2.5 pl-2 pr-4 text-right text-xs font-medium text-slate-500 whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => (
                <tr
                  key={row.rowNumber}
                  onClick={() => onSelectRow(row)}
                  className="hover:bg-slate-50/90 cursor-pointer transition-colors group"
                >
                  <td className="py-2.5 pl-4 pr-2 text-xs text-slate-400 font-mono tabular-nums">
                    {row.rowNumber}
                  </td>
                  {visibleColumns.map((col) => {
                    const val = row.values[col.name] ?? '';
                    const isNumeric =
                      col.type === 'number' || col.type === 'currency';
                    return (
                      <td
                        key={col.name}
                        className={`py-2.5 px-3 text-sm text-slate-800 max-w-[240px] truncate ${
                          isNumeric ? 'text-right font-mono tabular-nums' : ''
                        }`}
                      >
                        {val || <span className="text-slate-300">—</span>}
                      </td>
                    );
                  })}
                  <td
                    className="py-2 pl-2 pr-4 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      {rowActions[0] && (
                        <button
                          type="button"
                          onClick={() => onRunRowAction(rowActions[0], row)}
                          title={`Run ${rowActions[0].name}`}
                          className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                          aria-label={`Run ${rowActions[0].name}`}
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditRow(row)}
                        title="Edit row"
                        className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
                        aria-label={`Edit row ${row.rowNumber}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRow(row)}
                        title="Delete row"
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        aria-label={`Delete row ${row.rowNumber}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    if (config.viewMode === 'deck') {
      const gridClass =
        config.previewDevice === 'mobile'
          ? 'grid-cols-1'
          : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3';
      const detailCols = visibleColumns.filter(
        (c) => c.name !== titleCol && c.name !== subtitleCol
      );

      return (
        <div className={`p-4 grid gap-4 ${gridClass}`}>
          {filteredRows.map((row) => {
            const titleVal =
              row.values[titleCol]?.trim() || `Row ${row.rowNumber}`;
            const subVal = subtitleCol ? row.values[subtitleCol] ?? '' : '';
            return (
              <div
                key={row.rowNumber}
                onClick={() => onSelectRow(row)}
                className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900 truncate">
                      {titleVal}
                    </h4>
                    <span className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                      #{row.rowNumber}
                    </span>
                  </div>
                  {subVal && (
                    <div className="mt-1 text-xs text-slate-500 truncate">
                      {subtitleCol} <span aria-hidden="true">·</span> {subVal}
                    </div>
                  )}

                  {detailCols.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                      {detailCols.slice(0, 4).map((col) => (
                        <div
                          key={col.name}
                          className="flex items-baseline justify-between gap-3 text-xs"
                        >
                          <span className="text-slate-500 truncate">
                            {col.name}
                          </span>
                          <span
                            className={`text-slate-800 font-medium truncate max-w-[160px] ${
                              col.type === 'number' || col.type === 'currency'
                                ? 'font-mono tabular-nums'
                                : ''
                            }`}
                          >
                            {row.values[col.name] || '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  {rowActions[0] ? (
                    <button
                      type="button"
                      onClick={() => onRunRowAction(rowActions[0], row)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span className="truncate max-w-[140px]">
                        {rowActions[0].name}
                      </span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-400">Tap to inspect</span>
                  )}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onEditRow(row)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                      aria-label={`Edit row ${row.rowNumber}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRow(row)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                      aria-label={`Delete row ${row.rowNumber}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    // Board / Kanban View
    if (!activeGroupColumn) {
      return (
        <div className="p-10 text-center text-sm text-slate-500">
          Add a categorical column (such as Status, Stage, or Priority) to group
          records into a Board view.
        </div>
      );
    }

    return (
      <div className="p-4 overflow-x-auto">
        <div className="flex items-start gap-4 min-w-max">
          {boardGroups.map(([groupName, groupRows]) => (
            <div
              key={groupName}
              className="w-72 bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3 shrink-0"
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-slate-800 truncate">
                  {groupName}
                </span>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {groupRows.length}
                </span>
              </div>
              <div className="space-y-2.5">
                {groupRows.map((row) => {
                  const cardTitle =
                    row.values[titleCol]?.trim() || `Row ${row.rowNumber}`;
                  const cardSub = subtitleCol
                    ? row.values[subtitleCol] ?? ''
                    : '';
                  return (
                    <div
                      key={row.rowNumber}
                      onClick={() => onSelectRow(row)}
                      className="bg-white border border-slate-200 rounded-lg p-3 hover:border-slate-300 cursor-pointer space-y-2.5"
                    >
                      <div>
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {cardTitle}
                        </div>
                        {cardSub && (
                          <div className="mt-0.5 text-xs text-slate-500 truncate">
                            {cardSub}
                          </div>
                        )}
                      </div>

                      {activeGroupColumn.options.length > 0 && (
                        <div onClick={(e) => e.stopPropagation()}>
                          <select
                            aria-label={`Change ${activeGroupColumn.name} for row ${row.rowNumber}`}
                            value={row.values[activeGroupColumn.name] ?? ''}
                            onChange={(e) =>
                              onQuickStatusUpdate(
                                row,
                                activeGroupColumn.name,
                                e.target.value
                              )
                            }
                            className="w-full px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          >
                            {activeGroupColumn.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[268px_minmax(0,1fr)] gap-6 items-start">
      {/* Left AppSheet Builder Configuration Panel */}
      <aside className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            App View Builder
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure how this Google Sheet renders as an app.
          </p>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="app-name-input"
            className="block text-xs font-medium text-slate-700"
          >
            App Title
          </label>
          <input
            id="app-name-input"
            type="text"
            value={config.appName}
            onChange={(e) => onUpdateConfig({appName: e.target.value})}
            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="sheet-tab-select"
            className="block text-xs font-medium text-slate-700"
          >
            Sheet Tab (Table)
          </label>
          <select
            id="sheet-tab-select"
            value={activeTab}
            onChange={(e) => onChangeTab(e.target.value)}
            className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            {metadata.sheets.map((s) => (
              <option key={s.sheetId} value={s.title}>
                {s.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-slate-700">
            View Layout
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                {id: 'table', label: 'Table', icon: Table2},
                {id: 'deck', label: 'Deck', icon: LayoutGrid},
                {id: 'board', label: 'Board', icon: Kanban},
              ] as {id: ViewMode; label: string; icon: React.ComponentType<{className?: string}>}[]
            ).map((item) => {
              const Icon = item.icon;
              const active = config.viewMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateConfig({viewMode: item.id})}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {columns.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <label
                htmlFor="title-col-select"
                className="block text-xs font-medium text-slate-700"
              >
                Primary Title Column
              </label>
              <select
                id="title-col-select"
                value={titleCol}
                onChange={(e) => onUpdateConfig({titleColumn: e.target.value})}
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="subtitle-col-select"
                className="block text-xs font-medium text-slate-700"
              >
                Secondary Column
              </label>
              <select
                id="subtitle-col-select"
                value={subtitleCol}
                onChange={(e) =>
                  onUpdateConfig({subtitleColumn: e.target.value})
                }
                className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {categoricalColumns.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="group-col-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Board Group Column
                </label>
                <select
                  id="group-col-select"
                  value={activeGroupColumn?.name ?? ''}
                  onChange={(e) =>
                    onUpdateConfig({groupByColumn: e.target.value})
                  }
                  className="w-full px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  {categoricalColumns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {columns.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Columns3 className="w-3.5 h-3.5 text-slate-500" />
              <span>Visible Columns</span>
            </div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {columns.map((col) => (
                <label
                  key={col.name}
                  className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer py-0.5"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={col.visible}
                      onChange={() => onToggleColumnVisibility(col.name)}
                      className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                    />
                    <span className="truncate">{col.name}</span>
                  </span>
                  <span className="text-slate-400 capitalize shrink-0">
                    {col.type}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* Right Live AppSheet Runtime Canvas */}
      <section className="space-y-4 min-w-0">
        {/* Workspace Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[220px]">
            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${activeTab}...`}
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {filterColumn && filterColumn.options.length > 0 && (
              <select
                aria-label={`Filter by ${filterColumn.name}`}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              >
                <option value="ALL">All {filterColumn.name}</option>
                {filterColumn.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            )}

            <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {filteredRows.length} of {rows.length} rows
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onUpdateConfig({previewDevice: 'desktop'})}
                title="Desktop preview"
                className={`p-1.5 rounded-md transition-colors ${
                  config.previewDevice === 'desktop'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                aria-label="Desktop preview"
              >
                <Monitor className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onUpdateConfig({previewDevice: 'mobile'})}
                title="Mobile AppSheet preview"
                className={`p-1.5 rounded-md transition-colors ${
                  config.previewDevice === 'mobile'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                aria-label="Mobile preview"
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={onRefreshRows}
              disabled={isLoading}
              className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              title="Sync from Google Sheets"
              aria-label="Sync from Google Sheets"
            >
              <RefreshCw
                className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={onCreateRecord}
              disabled={columns.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              New Record
            </button>
          </div>
        </div>

        {/* Live App Canvas (Desktop or Mobile Frame) */}
        {config.previewDevice === 'mobile' ? (
          <div className="flex justify-center py-2">
            <div className="w-[390px] max-w-full bg-white border border-slate-300 rounded-2xl shadow-sm overflow-hidden flex flex-col max-h-[680px]">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">
                    {config.appName || metadata.title}
                  </div>
                  <div className="text-xs text-slate-300 truncate">
                    {activeTab}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCreateRecord}
                  className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                  aria-label="Add record"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto">{renderViewContent()}</div>

              <div className="grid grid-cols-3 border-t border-slate-200 bg-slate-50">
                {(
                  [
                    {id: 'table', label: 'Table', icon: Table2},
                    {id: 'deck', label: 'Deck', icon: LayoutGrid},
                    {id: 'board', label: 'Board', icon: Kanban},
                  ] as {id: ViewMode; label: string; icon: React.ComponentType<{className?: string}>}[]
                ).map((item) => {
                  const Icon = item.icon;
                  const active = config.viewMode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onUpdateConfig({viewMode: item.id})}
                      className={`py-2.5 flex flex-col items-center gap-1 text-xs font-medium ${
                        active ? 'text-emerald-700' : 'text-slate-500'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 truncate">
                  {config.appName || metadata.title}
                </h2>
                <div className="text-xs text-slate-500 flex items-center gap-2">
                  <span>{metadata.title}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTab}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{config.viewMode} view</span>
                </div>
              </div>
            </div>
            {renderViewContent()}
          </div>
        )}
      </section>
    </div>
  );
};
