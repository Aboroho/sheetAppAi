import React from 'react';
import {ExternalLink, FileSpreadsheet, RefreshCw, Table2} from 'lucide-react';
import type {
  ColumnSchema,
  SheetRow,
  SpreadsheetMetadata,
} from '../types/appsheet';

interface DataExplorerPanelProps {
  metadata: SpreadsheetMetadata;
  activeTab: string;
  columns: ColumnSchema[];
  rows: SheetRow[];
  isLoading: boolean;
  onChangeTab: (tabTitle: string) => void;
  onRefresh: () => void;
  onSwitchSpreadsheet: () => void;
}

function columnIndexToLetter(index: number): string {
  let num = index + 1;
  let letters = '';
  while (num > 0) {
    const mod = (num - 1) % 26;
    letters = String.fromCharCode(65 + mod) + letters;
    num = Math.floor((num - 1) / 26);
  }
  return letters || 'A';
}

function isSafeSheetUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export const DataExplorerPanel: React.FC<DataExplorerPanelProps> = ({
  metadata,
  activeTab,
  columns,
  rows,
  isLoading,
  onChangeTab,
  onRefresh,
  onSwitchSpreadsheet,
}) => {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-slate-900 truncate">
              {metadata.title}
            </h2>
            <div className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span className="font-mono">{metadata.spreadsheetId}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {metadata.sheets.length} tab(s)
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{rows.length} loaded rows</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isSafeSheetUrl(metadata.spreadsheetUrl) && (
            <a
              href={metadata.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <span>Open in Google Sheets</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={onSwitchSpreadsheet}
            className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Change Spreadsheet
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-6 items-start">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-700">
            Spreadsheet Tabs
          </div>
          <div className="divide-y divide-slate-100">
            {metadata.sheets.map((tab) => {
              const active = tab.title === activeTab;
              return (
                <button
                  key={tab.sheetId}
                  type="button"
                  onClick={() => onChangeTab(tab.title)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-emerald-50/70 text-emerald-900 font-medium'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0 text-sm">
                    <Table2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span className="truncate">{tab.title}</span>
                  </span>
                  <span className="text-xs text-slate-400 font-mono tabular-nums shrink-0">
                    {tab.columnCount}c
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Inferred Schema for "{activeTab}"
              </h3>
              <p className="text-xs text-slate-500">
                Column types and dropdown options are detected automatically
                from your sheet values.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Re-scan Schema
            </button>
          </div>

          {columns.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No column headers found in row 1 of "{activeTab}".
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="py-2.5 px-4 text-xs font-medium text-slate-500">
                      Col
                    </th>
                    <th className="py-2.5 px-4 text-xs font-medium text-slate-500">
                      Header Name
                    </th>
                    <th className="py-2.5 px-4 text-xs font-medium text-slate-500">
                      Inferred Type
                    </th>
                    <th className="py-2.5 px-4 text-xs font-medium text-slate-500">
                      Detected Options / Sample
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {columns.map((col) => {
                    const sample =
                      rows.find((r) => r.values[col.name]?.trim())?.values[
                        col.name
                      ] ?? '';
                    return (
                      <tr key={col.name} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 text-xs font-mono text-slate-500 tabular-nums">
                          {columnIndexToLetter(col.index)}
                        </td>
                        <td className="py-3 px-4 text-sm font-medium text-slate-900">
                          {col.name}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 capitalize">
                          {col.type}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">
                          {col.options.length > 0
                            ? col.options.join(' · ')
                            : sample || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
