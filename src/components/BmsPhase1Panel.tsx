import React, {useState} from 'react';
import {
  Check,
  Code2,
  Copy,
  Database,
  ExternalLink,
  FolderPlus,
  ShieldCheck,
} from 'lucide-react';
import {
  BMS_APPS_SCRIPT_MODULES,
  BMS_WORKBOOKS,
  type BmsWorkbookKey,
} from '../lib/bmsPhase1Provisioner';
import type {SpreadsheetSummary} from '../types/appsheet';

interface BmsPhase1PanelProps {
  spreadsheets: SpreadsheetSummary[];
  onRequestProvisionWorkbook: (key: BmsWorkbookKey, title: string) => void;
  onOpenSpreadsheet: (spreadsheetId: string) => void;
}

export const BmsPhase1Panel: React.FC<BmsPhase1PanelProps> = ({
  spreadsheets,
  onRequestProvisionWorkbook,
  onOpenSpreadsheet,
}) => {
  const [selectedModuleName, setSelectedModuleName] = useState(
    BMS_APPS_SCRIPT_MODULES[0].name
  );
  const [copiedModule, setCopiedModule] = useState<string | null>(null);

  const activeModule =
    BMS_APPS_SCRIPT_MODULES.find((m) => m.name === selectedModuleName) ??
    BMS_APPS_SCRIPT_MODULES[0];

  const handleCopy = async (name: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedModule(name);
      setTimeout(() => setCopiedModule(null), 2000);
    } catch {
      setCopiedModule(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            BMS Workbooks &amp; Apps Script Modules
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Provision the 4 partitioned Google Sheets workbooks in your Google
            Drive with exact schema headers and seed records, and copy the
            modular Apps Script files into your script project.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <span className="tabular-nums">
            4 Workbooks · 41 Tables · {BMS_APPS_SCRIPT_MODULES.length} Script Modules
          </span>
        </div>
      </div>

      {/* 4 Workbooks Provisioner */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {BMS_WORKBOOKS.map((wb) => {
          const existing = spreadsheets.find((s) => s.name === wb.title);
          return (
            <div
              key={wb.key}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Database className="w-4 h-4 text-emerald-700 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-900 truncate">
                      {wb.title}
                    </h3>
                  </div>
                  <span className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
                    {wb.tables.length} tabs
                  </span>
                </div>
                <p className="text-xs text-slate-600">{wb.description}</p>
                <div className="text-xs text-slate-400 truncate">
                  {wb.tables.map((t) => t.name).join(' · ')}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                {existing ? (
                  <>
                    <span className="text-xs font-medium text-emerald-700">
                      Found in Drive
                    </span>
                    <div className="flex items-center gap-2">
                      {existing.webViewLink && (
                        <a
                          href={existing.webViewLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          <span>Sheet</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenSpreadsheet(existing.id)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                      >
                        Open in App Views
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="text-xs text-slate-500">
                      Not created yet
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onRequestProvisionWorkbook(wb.key, wb.title)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      Provision Workbook
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Phase 1 Apps Script Modules */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                BMS Apps Script Modules
              </h3>
              <p className="text-xs text-slate-500">
                Copy each module into your Google Apps Script project and set
                ScriptProperties before running setupDatabaseWorkbooks().
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(activeModule.name, activeModule.code)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            {copiedModule === activeModule.name ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                Copied {activeModule.name}
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy {activeModule.name}
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="border-b lg:border-b-0 lg:border-r border-slate-200 divide-y divide-slate-100">
            {BMS_APPS_SCRIPT_MODULES.map((mod) => {
              const active = mod.name === activeModule.name;
              return (
                <button
                  key={mod.name}
                  type="button"
                  onClick={() => setSelectedModuleName(mod.name)}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    active
                      ? 'bg-emerald-50/70 text-emerald-900'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="text-xs font-mono font-semibold">
                    {mod.name}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 line-clamp-2">
                    {mod.summary}
                  </div>
                </button>
              );
            })}
          </div>
          <pre className="p-5 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto max-h-[540px] leading-relaxed">
            {activeModule.code}
          </pre>
        </div>
      </div>
    </div>
  );
};
