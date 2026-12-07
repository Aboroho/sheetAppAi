import React, {useState} from 'react';
import {
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type {SpreadsheetSummary} from '../types/appsheet';
import {extractSpreadsheetId} from '../lib/googleSheetsApi';

interface SpreadsheetPickerModalProps {
  isOpen: boolean;
  spreadsheets: SpreadsheetSummary[];
  isLoading: boolean;
  activeSpreadsheetId: string | null;
  onClose: () => void;
  onSelectSpreadsheet: (spreadsheetId: string) => void;
  onRefresh: (query?: string) => void;
  onRequestCreateStarter: (title: string) => void;
}

export const SpreadsheetPickerModal: React.FC<SpreadsheetPickerModalProps> = ({
  isOpen,
  spreadsheets,
  isLoading,
  activeSpreadsheetId,
  onClose,
  onSelectSpreadsheet,
  onRefresh,
  onRequestCreateStarter,
}) => {
  const [searchText, setSearchText] = useState('');
  const [directInput, setDirectInput] = useState('');
  const [newSheetTitle, setNewSheetTitle] = useState('Operations Tracker');

  if (!isOpen) return null;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRefresh(searchText);
  };

  const handleOpenByUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(directInput);
    if (!id) return;
    onSelectSpreadsheet(id);
    setDirectInput('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="picker-modal-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="picker-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              Connect a Google Sheet
            </h2>
            <p className="text-sm text-slate-500">
              Select a spreadsheet from Google Drive or paste its URL.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close spreadsheet picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          <form onSubmit={handleOpenByUrl} className="space-y-2">
            <label
              htmlFor="sheet-url-input"
              className="block text-xs font-medium text-slate-700"
            >
              Open by Google Sheet URL or Spreadsheet ID
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="sheet-url-input"
                  type="text"
                  value={directInput}
                  onChange={(e) => setDirectInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
              <button
                type="submit"
                disabled={!directInput.trim()}
                className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                Connect Sheet
              </button>
            </div>
          </form>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <form
                onSubmit={handleSearchSubmit}
                className="flex items-center gap-2 flex-1"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Search your Google Drive spreadsheets..."
                    className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Search
                </button>
              </form>
              <button
                type="button"
                onClick={() => onRefresh(searchText)}
                disabled={isLoading}
                className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shrink-0"
                title="Refresh spreadsheets"
                aria-label="Refresh spreadsheets"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`}
                />
              </button>
            </div>

            {isLoading ? (
              <div className="space-y-2 py-2">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-12 bg-slate-100 rounded-lg animate-pulse"
                  />
                ))}
              </div>
            ) : spreadsheets.length === 0 ? (
              <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center text-sm text-slate-500">
                No spreadsheets found in Google Drive matching your filter.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {spreadsheets.map((sheet) => {
                  const isActive = sheet.id === activeSpreadsheetId;
                  const formattedDate = sheet.modifiedTime
                    ? new Date(sheet.modifiedTime).toLocaleDateString()
                    : 'Recently modified';
                  return (
                    <button
                      key={sheet.id}
                      type="button"
                      onClick={() => {
                        onSelectSpreadsheet(sheet.id);
                        onClose();
                      }}
                      className={`w-full flex items-center justify-between gap-4 px-4 py-3 text-left transition-colors ${
                        isActive
                          ? 'bg-emerald-50/70'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">
                            {sheet.name}
                          </div>
                          <div className="text-xs text-slate-500 flex items-center gap-2">
                            <span>Modified {formattedDate}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono truncate max-w-[160px]">
                              {sheet.id}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
                        {isActive ? 'Connected' : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1">
              <div className="text-xs font-medium text-slate-700">
                Or create a starter Google Sheet
              </div>
              <div className="text-xs text-slate-500">
                Generates a ready-to-use spreadsheet with sample records in your Drive.
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                aria-label="New spreadsheet title"
                className="w-44 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              <button
                type="button"
                onClick={() => {
                  if (newSheetTitle.trim()) {
                    onRequestCreateStarter(newSheetTitle.trim());
                    onClose();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Create New
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
