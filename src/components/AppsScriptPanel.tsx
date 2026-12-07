import React, {useMemo, useState} from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  AppsScriptAction,
  AppsScriptFile,
  ColumnSchema,
  ScriptExecutionLog,
  SpreadsheetMetadata,
} from '../types/appsheet';
import {buildAppsScriptTemplate} from '../lib/appsScriptTemplates';

interface AppsScriptPanelProps {
  metadata: SpreadsheetMetadata | null;
  activeTab: string;
  columns: ColumnSchema[];
  actions: AppsScriptAction[];
  driveScripts: AppsScriptFile[];
  isLoadingScripts: boolean;
  executionLogs: ScriptExecutionLog[];
  onAddAction: (action: AppsScriptAction) => void;
  onRemoveAction: (id: string) => void;
  onRunAction: (action: AppsScriptAction) => void;
  onRefreshDriveScripts: () => void;
}

function isSafeScriptHref(raw?: string): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export const AppsScriptPanel: React.FC<AppsScriptPanelProps> = ({
  metadata,
  activeTab,
  columns,
  actions,
  driveScripts,
  isLoadingScripts,
  executionLogs,
  onAddAction,
  onRemoveAction,
  onRunAction,
  onRefreshDriveScripts,
}) => {
  const [name, setName] = useState('Process Sheet Row');
  const [description, setDescription] = useState(
    'Send row payload to bound Google Sheet Apps Script'
  );
  const [scriptUrl, setScriptUrl] = useState('');
  const [method, setMethod] = useState<'POST' | 'GET'>('POST');
  const [triggerScope, setTriggerScope] = useState<'row' | 'table'>('row');
  const [payloadTemplate, setPayloadTemplate] = useState(
    JSON.stringify(
      {
        action: 'process_row',
        rowNumber: '{{rowNumber}}',
      },
      null,
      2
    )
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const generatedCode = useMemo(
    () =>
      buildAppsScriptTemplate(
        metadata?.title || 'Connected Google Sheet',
        activeTab || 'Records',
        columns
      ),
    [metadata?.title, activeTab, columns]
  );

  const handleAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(scriptUrl.trim());
    } catch {
      setFormError('Enter a valid Apps Script Web App URL.');
      return;
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      (parsedUrl.hostname !== 'script.google.com' &&
        parsedUrl.hostname !== 'script.googleusercontent.com') ||
      !parsedUrl.pathname.startsWith('/macros/')
    ) {
      setFormError(
        'URL must be a deployed Apps Script Web App endpoint (https://script.google.com/macros/s/.../exec).'
      );
      return;
    }

    if (!name.trim()) {
      setFormError('Action name is required.');
      return;
    }

    onAddAction({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim(),
      description: description.trim(),
      scriptUrl: parsedUrl.toString(),
      method,
      triggerScope,
      payloadTemplate: payloadTemplate.trim() || '{}',
    });

    setScriptUrl('');
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  const placeholderHints = useMemo(() => {
    const hints = ['{{rowNumber}}', ...columns.slice(0, 5).map((c) => `{{${c.name}}}`)];
    return hints.join(' · ');
  }, [columns]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Add & Manage Apps Script Web App Endpoints */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Connect a Google Sheet Apps Script Web App
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Bind your deployed Google Apps Script{' '}
                <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                  /exec
                </code>{' '}
                endpoint to trigger automations from SheetCraft rows or run
                sheet-wide scripts.
              </p>
            </div>

            <form onSubmit={handleAddAction} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="script-action-name"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Action Name
                  </label>
                  <input
                    id="script-action-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Approve & Notify"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="script-action-scope"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Trigger Scope
                  </label>
                  <select
                    id="script-action-scope"
                    value={triggerScope}
                    onChange={(e) =>
                      setTriggerScope(e.target.value as 'row' | 'table')
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="row">Row Action (per record button)</option>
                    <option value="table">Table Automation (manual run)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_120px] gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="script-webapp-url"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Deployed Apps Script Web App URL
                  </label>
                  <input
                    id="script-webapp-url"
                    type="url"
                    value={scriptUrl}
                    onChange={(e) => setScriptUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="script-method"
                    className="block text-xs font-medium text-slate-700"
                  >
                    HTTP Method
                  </label>
                  <select
                    id="script-method"
                    value={method}
                    onChange={(e) =>
                      setMethod(e.target.value as 'POST' | 'GET')
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  >
                    <option value="POST">POST</option>
                    <option value="GET">GET</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="script-description"
                  className="block text-xs font-medium text-slate-700"
                >
                  Description
                </label>
                <input
                  id="script-description"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="script-payload"
                    className="block text-xs font-medium text-slate-700"
                  >
                    JSON Payload Template
                  </label>
                  <span className="text-xs text-slate-400 truncate max-w-xs">
                    Tokens: {placeholderHints}
                  </span>
                </div>
                <textarea
                  id="script-payload"
                  rows={4}
                  value={payloadTemplate}
                  onChange={(e) => setPayloadTemplate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {formError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Save Script Action
                </button>
              </div>
            </form>
          </div>

          {/* Configured Actions */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Configured Apps Script Actions
                </h3>
                <p className="text-xs text-slate-500">
                  Row actions also appear directly inside Table, Deck, and
                  Record Detail views.
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {actions.length} saved
              </span>
            </div>

            {actions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No Apps Script endpoints connected yet. Add one above using your
                deployed Web App URL.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {actions.map((action) => (
                  <div
                    key={action.id}
                    className="px-6 py-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {action.name}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                        <span>{action.method}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {action.triggerScope === 'row'
                            ? 'Row Action'
                            : 'Table Automation'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono truncate max-w-[260px]">
                          {action.scriptUrl}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onRunAction(action)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Run
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveAction(action.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                        aria-label={`Remove ${action.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Execution History */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Script Executions
              </h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {executionLogs.length} runs
              </span>
            </div>
            {executionLogs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Execution responses from your Google Apps Script Web App will
                appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {executionLogs.map((log) => (
                  <div key={log.id} className="px-6 py-4 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm font-medium text-slate-900">
                        {log.actionName}
                      </div>
                      <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                        <span
                          className={
                            log.ok ? 'text-emerald-700' : 'text-red-600'
                          }
                        >
                          {log.ok ? 'Success' : 'Failed'} ({log.status})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500">
                          {log.durationMs}ms
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-400">{log.timestamp}</span>
                      </div>
                    </div>
                    <pre className="text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto text-slate-700 max-h-40">
                      {log.error
                        ? log.error
                        : log.parsedJson
                        ? JSON.stringify(log.parsedJson, null, 2)
                        : log.responseBody || 'Empty response'}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Tailored Code.gs Generator + Drive Apps Script Projects */}
        <div className="xl:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Code2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 truncate">
                    Bound Sheet Code.gs Starter
                  </h3>
                  <div className="text-xs text-slate-500 truncate">
                    Tailored to {activeTab || 'your sheet'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Code.gs
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 text-xs font-mono text-slate-800 bg-slate-50 overflow-x-auto max-h-[420px] leading-relaxed">
              {generatedCode}
            </pre>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Standalone Apps Scripts in Drive
                </h3>
                <p className="text-xs text-slate-500">
                  Standalone script projects found in your Google Drive.
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshDriveScripts}
                disabled={isLoadingScripts}
                className="p-1.5 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                aria-label="Refresh Drive Apps Script projects"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isLoadingScripts ? 'animate-spin' : ''}`}
                />
              </button>
            </div>

            {isLoadingScripts ? (
              <div className="p-5 space-y-2">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-10 bg-slate-100 rounded-lg animate-pulse"
                  />
                ))}
              </div>
            ) : driveScripts.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                No standalone Apps Script files found in Google Drive.
                Container-bound scripts live inside your Google Sheet under{' '}
                <span className="font-medium text-slate-700">
                  Extensions &gt; Apps Script
                </span>
                .
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {driveScripts.map((file) => (
                  <div
                    key={file.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileCode2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {file.name}
                        </div>
                        <div className="text-xs text-slate-500 font-mono truncate">
                          {file.id}
                        </div>
                      </div>
                    </div>
                    {isSafeScriptHref(file.webViewLink) && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
