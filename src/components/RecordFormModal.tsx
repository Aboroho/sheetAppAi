import React, {useEffect, useState} from 'react';
import {X} from 'lucide-react';
import type {ColumnSchema, SheetRow} from '../types/appsheet';

interface RecordFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  columns: ColumnSchema[];
  initialRow: SheetRow | null;
  onClose: () => void;
  onSubmit: (values: Record<string, string>, changedFields: string[]) => void;
}

export const RecordFormModal: React.FC<RecordFormModalProps> = ({
  isOpen,
  mode,
  columns,
  initialRow,
  onClose,
  onSubmit,
}) => {
  const [formValues, setFormValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    const next: Record<string, string> = {};
    for (const col of columns) {
      next[col.name] = initialRow ? initialRow.values[col.name] ?? '' : '';
    }
    setFormValues(next);
  }, [isOpen, columns, initialRow]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const changedFields = columns
      .filter((col) => {
        if (mode === 'create') return (formValues[col.name] ?? '') !== '';
        return (formValues[col.name] ?? '') !== (initialRow?.values[col.name] ?? '');
      })
      .map((c) => c.name);

    onSubmit(formValues, changedFields);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-form-title"
    >
      <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="record-form-title"
              className="text-lg font-semibold text-slate-900"
            >
              {mode === 'create'
                ? 'New Record'
                : `Edit Row ${initialRow?.rowNumber ?? ''}`}
            </h2>
            <p className="text-xs text-slate-500">
              Fields are mapped directly from your Google Sheet header row.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close form"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-6 space-y-4 overflow-y-auto">
            {columns.map((col) => {
              const value = formValues[col.name] ?? '';
              return (
                <div key={col.name} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`field-${col.index}`}
                      className="text-sm font-medium text-slate-800"
                    >
                      {col.name}
                    </label>
                    <span className="text-xs text-slate-400 capitalize">
                      {col.type}
                    </span>
                  </div>

                  {col.type === 'status' && col.options.length > 0 ? (
                    <select
                      id={`field-${col.index}`}
                      value={value}
                      onChange={(e) =>
                        setFormValues((prev) => ({
                          ...prev,
                          [col.name]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="">Select {col.name}...</option>
                      {col.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : col.type === 'boolean' ? (
                    <select
                      id={`field-${col.index}`}
                      value={value}
                      onChange={(e) =>
                        setFormValues((prev) => ({
                          ...prev,
                          [col.name]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    >
                      <option value="">Unset</option>
                      <option value="TRUE">TRUE</option>
                      <option value="FALSE">FALSE</option>
                    </select>
                  ) : (
                    <input
                      id={`field-${col.index}`}
                      type={
                        col.type === 'email'
                          ? 'email'
                          : col.type === 'url'
                          ? 'url'
                          : col.type === 'date'
                          ? 'date'
                          : 'text'
                      }
                      value={value}
                      onChange={(e) =>
                        setFormValues((prev) => ({
                          ...prev,
                          [col.name]: e.target.value,
                        }))
                      }
                      placeholder={`Enter ${col.name}`}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
            >
              {mode === 'create' ? 'Review & Add' : 'Review & Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
