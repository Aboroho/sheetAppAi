import type {
  AppsScriptFile,
  ColumnSchema,
  ColumnType,
  SheetRow,
  SpreadsheetMetadata,
  SpreadsheetSummary,
} from '../types/appsheet';

export class AuthExpiredError extends Error {
  constructor(message = 'Your Google session has expired. Please sign in again.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

async function googleFetch(url: string, token: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMessage =
      data?.error?.message || `Google API request failed (${res.status})`;
    throw new Error(apiMessage);
  }
  return data;
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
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

function inferColumnType(header: string, samples: string[]): {
  type: ColumnType;
  options: string[];
} {
  const nonEmpty = samples.map((s) => s.trim()).filter(Boolean);
  const lowerHeader = header.toLowerCase();

  if (nonEmpty.length === 0) {
    if (lowerHeader.includes('email')) return {type: 'email', options: []};
    if (lowerHeader.includes('url') || lowerHeader.includes('link'))
      return {type: 'url', options: []};
    if (lowerHeader.includes('date') || lowerHeader.includes('created'))
      return {type: 'date', options: []};
    if (
      lowerHeader.includes('price') ||
      lowerHeader.includes('amount') ||
      lowerHeader.includes('total') ||
      lowerHeader.includes('cost')
    )
      return {type: 'currency', options: []};
    if (lowerHeader.includes('status') || lowerHeader.includes('stage'))
      return {type: 'status', options: []};
    return {type: 'text', options: []};
  }

  const allBool = nonEmpty.every((v) =>
    ['true', 'false', 'yes', 'no'].includes(v.toLowerCase())
  );
  if (allBool) return {type: 'boolean', options: ['TRUE', 'FALSE']};

  const allEmail = nonEmpty.every((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
  if (allEmail) return {type: 'email', options: []};

  const allUrl = nonEmpty.every((v) => /^https?:\/\/\S+$/i.test(v));
  if (allUrl) return {type: 'url', options: []};

  const allCurrency = nonEmpty.every((v) => /^[$€£¥]\s?-?[\d,.]+$/.test(v));
  if (allCurrency) return {type: 'currency', options: []};

  const allNumber = nonEmpty.every((v) => /^-?[\d,]+(\.\d+)?$/.test(v));
  if (allNumber) {
    if (
      lowerHeader.includes('price') ||
      lowerHeader.includes('amount') ||
      lowerHeader.includes('cost') ||
      lowerHeader.includes('budget') ||
      lowerHeader.includes('revenue')
    ) {
      return {type: 'currency', options: []};
    }
    return {type: 'number', options: []};
  }

  const allDate = nonEmpty.every(
    (v) =>
      /^\d{4}-\d{2}-\d{2}/.test(v) ||
      /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(v)
  );
  if (allDate) return {type: 'date', options: []};

  const distinct = Array.from(new Set(nonEmpty));
  if (
    distinct.length >= 2 &&
    distinct.length <= 8 &&
    (lowerHeader.includes('status') ||
      lowerHeader.includes('stage') ||
      lowerHeader.includes('priority') ||
      lowerHeader.includes('category') ||
      lowerHeader.includes('type') ||
      lowerHeader.includes('role') ||
      nonEmpty.length >= distinct.length * 1.5)
  ) {
    return {type: 'status', options: distinct};
  }

  return {type: 'text', options: []};
}

export async function listSpreadsheets(
  token: string,
  searchQuery = ''
): Promise<SpreadsheetSummary[]> {
  const escaped = searchQuery.trim().replace(/'/g, "\\'");
  const nameFilter = escaped ? ` and name contains '${escaped}'` : '';
  const q = `mimeType='application/vnd.google-apps.spreadsheet' and trashed=false${nameFilter}`;
  const params = new URLSearchParams({
    q,
    pageSize: '30',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });

  const data = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );
  return (data.files ?? []) as SpreadsheetSummary[];
}

export async function listAppsScriptProjects(
  token: string
): Promise<AppsScriptFile[]> {
  const q = `mimeType='application/vnd.google-apps.script' and trashed=false`;
  const params = new URLSearchParams({
    q,
    pageSize: '25',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,modifiedTime,webViewLink)',
  });

  const data = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    token
  );
  return (data.files ?? []) as AppsScriptFile[];
}

export async function getSpreadsheetMetadata(
  token: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const params = new URLSearchParams({
    includeGridData: 'false',
    fields:
      'spreadsheetId,spreadsheetUrl,properties(title),sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))',
  });
  const data = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?${params.toString()}`,
    token
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl || '',
    sheets: (data.sheets ?? []).map((s: {
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: {rowCount?: number; columnCount?: number};
      };
    }) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? 'Sheet',
      rowCount: s.properties?.gridProperties?.rowCount ?? 0,
      columnCount: s.properties?.gridProperties?.columnCount ?? 0,
    })),
  };
}

export async function createStarterSpreadsheet(
  token: string,
  title: string
): Promise<SpreadsheetMetadata> {
  const data = await googleFetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    token,
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        properties: {title},
        sheets: [{properties: {title: 'Records'}}],
      }),
    }
  );

  const spreadsheetId = data.spreadsheetId as string;

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent('Records!A1:F4')}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        values: [
          ['Title', 'Owner Email', 'Status', 'Priority', 'Amount', 'Due Date'],
          [
            'Q2 Inventory Audit',
            'ops@company.com',
            'In Progress',
            'High',
            '2450',
            '2026-05-15',
          ],
          [
            'Vendor Onboarding',
            'procurement@company.com',
            'Pending',
            'Medium',
            '1200',
            '2026-05-22',
          ],
          [
            'Warehouse Restock',
            'logistics@company.com',
            'Completed',
            'Low',
            '4890',
            '2026-05-02',
          ],
        ],
      }),
    }
  );

  return getSpreadsheetMetadata(token, spreadsheetId);
}

export async function getSheetRows(
  token: string,
  spreadsheetId: string,
  tabTitle: string
): Promise<{columns: ColumnSchema[]; rows: SheetRow[]}> {
  const escapedTab = tabTitle.replace(/'/g, "''");
  const range = `'${escapedTab}'!A1:Z1000`;
  const data = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    token
  );

  const rawValues: string[][] = data.values ?? [];
  if (rawValues.length === 0) {
    return {columns: [], rows: []};
  }

  const rawHeaders = rawValues[0] ?? [];
  const headers = rawHeaders.map((h, i) =>
    String(h ?? '').trim() || `Column ${i + 1}`
  );

  const dataRows = rawValues.slice(1);
  const columns: ColumnSchema[] = headers.map((name, index) => {
    const samples = dataRows.map((r) => String(r[index] ?? ''));
    const inferred = inferColumnType(name, samples);
    return {
      index,
      name,
      type: inferred.type,
      options: inferred.options,
      visible: true,
    };
  });

  const rows: SheetRow[] = dataRows
    .map((raw, idx) => {
      const values: Record<string, string> = {};
      headers.forEach((h, colIdx) => {
        values[h] = raw[colIdx] !== undefined ? String(raw[colIdx]) : '';
      });
      return {
        rowNumber: idx + 2,
        values,
        raw: headers.map((_, colIdx) =>
          raw[colIdx] !== undefined ? String(raw[colIdx]) : ''
        ),
      };
    })
    .filter((row) => Object.values(row.values).some((v) => v.trim() !== ''));

  return {columns, rows};
}

export async function appendSheetRow(
  token: string,
  spreadsheetId: string,
  tabTitle: string,
  headers: string[],
  values: Record<string, string>
) {
  const escapedTab = tabTitle.replace(/'/g, "''");
  const lastCol = columnIndexToLetter(Math.max(headers.length - 1, 0));
  const range = `'${escapedTab}'!A:${lastCol}`;
  const orderedRow = headers.map((h) => values[h] ?? '');

  return googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    token,
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        values: [orderedRow],
      }),
    }
  );
}

export async function updateSheetRow(
  token: string,
  spreadsheetId: string,
  tabTitle: string,
  rowNumber: number,
  headers: string[],
  values: Record<string, string>
) {
  const escapedTab = tabTitle.replace(/'/g, "''");
  const lastCol = columnIndexToLetter(Math.max(headers.length - 1, 0));
  const range = `'${escapedTab}'!A${rowNumber}:${lastCol}${rowNumber}`;
  const orderedRow = headers.map((h) => values[h] ?? '');

  return googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    token,
    {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        values: [orderedRow],
      }),
    }
  );
}

export async function deleteSheetRow(
  token: string,
  spreadsheetId: string,
  sheetId: number,
  rowNumber: number
) {
  return googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    token,
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: rowNumber - 1,
                endIndex: rowNumber,
              },
            },
          },
        ],
      }),
    }
  );
}

export async function executeAppsScriptProxy(
  token: string,
  scriptUrl: string,
  method: 'POST' | 'GET',
  payload: Record<string, unknown>
): Promise<{
  ok: boolean;
  status: number;
  durationMs: number;
  contentType: string;
  body: string;
  parsedJson: unknown;
  error?: string;
}> {
  const res = await fetch('/api/apps-script/execute', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      scriptUrl,
      method,
      payload,
    }),
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  const data = await res.json();
  if (!res.ok && data.error && data.durationMs === undefined) {
    throw new Error(data.error);
  }
  return data;
}
