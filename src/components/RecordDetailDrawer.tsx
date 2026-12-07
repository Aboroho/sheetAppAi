import React from 'react';
import {
  ExternalLink,
  Pencil,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppsScriptAction,
  ColumnSchema,
  SheetRow,
} from '../types/appsheet';

interface RecordDetailDrawerProps {
  row: SheetRow | null;
  columns: ColumnSchema[];
  titleColumn: string;
  rowActions: AppsScriptAction[];
  onClose: () => void;
  onEdit: (row: SheetRow) => void;
  onDelete: (row: SheetRow) => void;
  onRunRowAction: (action: AppsScriptAction, row: SheetRow) => void;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const RecordDetailDrawer: React.FC<RecordDetailDrawerProps> = ({
  row,
  columns,
  titleColumn,
  rowActions,
  onClose,
  onEdit,
  onDelete,
  onRunRowAction,
}) => {
  if (!row) return null;

  const heading =
    row.values[titleColumn]?.trim() || `Row ${row.rowNumber}`;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/30"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-drawer-title"
    >
      <div className="w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col shadow-xl">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <div className="text-xs text-slate-500 tabular-nums">
              Row #{row.rowNumber}
            </div>
            <h2
              id="detail-drawer-title"
              className="mt-1 text-lg font-semibold text-slate-900 truncate"
            >
              {heading}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Close record details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
            {columns.map((col) => {
              const val = row.values[col.name] ?? '';
              const isLink = col.type === 'url' && isSafeHttpUrl(val);
              const isNumeric = col.type === 'number' || col.type === 'currency';
              return (
                <div key={col.name} className="px-4 py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-600">{col.name}</span>
                    <span className="capitalize">{col.type}</span>
                  </div>
                  {isLink ? (
                    <a
                      href={val}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:text-emerald-800 break-all"
                    >
                      <span>{val}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  ) : (
                    <div
                      className={`text-sm text-slate-900 break-words ${
                        isNumeric ? 'font-mono tabular-nums' : ''
                      }`}
                    >
                      {val || <span className="text-slate-400">—</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-medium text-slate-500">
              Apps Script Row Actions
            </div>
            {rowActions.length === 0 ? (
              <div className="border border-dashed border-slate-200 rounded-lg p-4 text-xs text-slate-500">
                No row-level Apps Script actions configured yet. Add one in the
                Apps Scripts tab to trigger custom Google Sheet scripts from
                individual records.
              </div>
            ) : (
              <div className="space-y-2">
                {rowActions.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    onClick={() => onRunRowAction(action, row)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left bg-slate-50 border border-slate-200 rounded-lg hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {action.name}
                      </div>
                      {action.description && (
                        <div className="text-xs text-slate-500 truncate">
                          {action.description}
                        </div>
                      )}
                    </div>
                    <Play className="w-4 h-4 text-emerald-700 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => onDelete(row)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => onEdit(row)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Pencil className="w-4 h-4" />
            Edit Record
          </button>
        </div>
      </div>
    </div>
  );
};
