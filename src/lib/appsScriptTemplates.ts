import type {ColumnSchema} from '../types/appsheet';

export function buildAppsScriptTemplate(
  spreadsheetTitle: string,
  tabTitle: string,
  columns: ColumnSchema[]
): string {
  const safeTab = tabTitle.replace(/'/g, "\\'");
  const headersList =
    columns.length > 0
      ? columns.map((c) => `'${c.name.replace(/'/g, "\\'")}'`).join(', ')
      : "'Title', 'Status', 'Owner Email'";

  return `/**
 * Google Apps Script connector for "${spreadsheetTitle}"
 * Bound to sheet tab: "${tabTitle}"
 *
 * Setup:
 * 1. Open your Google Sheet -> Extensions -> Apps Script
 * 2. Paste this code into Code.gs and save
 * 3. Click Deploy -> New deployment -> Web app
 *    - Execute as: Me
 *    - Who has access: Anyone (or Anyone within your organization)
 * 4. Copy the Web App URL (/exec) into SheetCraft -> Apps Scripts
 */

const TARGET_SHEET_NAME = '${safeTab}';
const EXPECTED_HEADERS = [${headersList}];

function doGet(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TARGET_SHEET_NAME);
  if (!sheet) {
    return jsonResponse({ ok: false, error: 'Sheet tab not found: ' + TARGET_SHEET_NAME });
  }

  const values = sheet.getDataRange().getValues();
  const headers = values[0] || [];
  const rows = values.slice(1).map((row, idx) => {
    const record = { rowNumber: idx + 2 };
    headers.forEach((h, i) => {
      record[String(h)] = row[i];
    });
    return record;
  });

  return jsonResponse({
    ok: true,
    action: (e && e.parameter && e.parameter.action) || 'list',
    tab: TARGET_SHEET_NAME,
    count: rows.length,
    rows: rows.slice(0, 50)
  });
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents
      ? JSON.parse(e.postData.contents)
      : {};

    const action = body.action || 'process_row';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(TARGET_SHEET_NAME);
    if (!sheet) {
      return jsonResponse({ ok: false, error: 'Sheet tab not found: ' + TARGET_SHEET_NAME });
    }

    if (action === 'update_status' && body.rowNumber && body.columnName) {
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      const colIndex = headers.indexOf(body.columnName) + 1;
      if (colIndex > 0) {
        sheet.getRange(Number(body.rowNumber), colIndex).setValue(body.newValue || 'Processed');
      }
      return jsonResponse({
        ok: true,
        action: action,
        updatedRow: body.rowNumber,
        column: body.columnName,
        value: body.newValue || 'Processed'
      });
    }

    if (action === 'append_record' && body.record) {
      const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
      const row = headers.map((h) => body.record[h] !== undefined ? body.record[h] : '');
      sheet.appendRow(row);
      return jsonResponse({
        ok: true,
        action: action,
        appendedRow: sheet.getLastRow()
      });
    }

    // Default custom row handler: returns processed summary
    return jsonResponse({
      ok: true,
      action: action,
      spreadsheet: ss.getName(),
      tab: TARGET_SHEET_NAME,
      receivedRowNumber: body.rowNumber || null,
      receivedData: body,
      executedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * Optional installable/simple trigger when a user edits a cell directly in Google Sheets
 */
function onEdit(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  if (sheet.getName() !== TARGET_SHEET_NAME) return;
  Logger.log('Edited cell %s to %s', e.range.getA1Notation(), e.value);
}

function jsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
}

export function interpolatePayloadTemplate(
  template: string,
  rowValues: Record<string, string>,
  rowNumber?: number
): Record<string, unknown> {
  let interpolated = template;
  if (rowNumber !== undefined) {
    interpolated = interpolated.replaceAll('{{rowNumber}}', String(rowNumber));
  }
  for (const [key, val] of Object.entries(rowValues)) {
    const safeVal = JSON.stringify(val ?? '').slice(1, -1);
    interpolated = interpolated.replaceAll(`{{${key}}}`, safeVal);
  }
  try {
    return JSON.parse(interpolated);
  } catch {
    return {
      rowNumber: rowNumber ?? null,
      ...rowValues,
    };
  }
}
