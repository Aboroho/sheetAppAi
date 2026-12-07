/**
 * 04_SheetsRepository.gs
 * Header-mapped, batch-oriented Google Sheets repository layer.
 * Guarantees zero reliance on hardcoded column numbers or row numbers as PKs.
 */

const _workbookCache = {};

function getWorkbookForTable_(tableName) {
  const def = BMS_SCHEMA[tableName];
  if (!def) {
    throw new Error('Unknown table in BMS_SCHEMA: ' + tableName);
  }
  const ssId = getScriptProperty(def.workbookProp, true);
  if (!_workbookCache[ssId]) {
    _workbookCache[ssId] = SpreadsheetApp.openById(ssId);
  }
  return _workbookCache[ssId];
}

function getTableSheet_(tableName) {
  const ss = getWorkbookForTable_(tableName);
  const sheet = ss.getSheetByName(tableName);
  if (!sheet) {
    throw new Error('Sheet tab "' + tableName + '" does not exist. Run setupDatabaseWorkbooks().');
  }
  return sheet;
}

function getTableHeaders_(sheet, expectedHeaders) {
  const lastCol = Math.max(sheet.getLastColumn(), expectedHeaders.length);
  if (sheet.getLastRow() === 0) {
    return expectedHeaders.slice();
  }
  const raw = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  return raw.map(function (h) {
    return String(h || '').trim();
  });
}

function getTableRecords_(tableName) {
  const def = BMS_SCHEMA[tableName];
  const sheet = getTableSheet_(tableName);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) {
    return [];
  }
  const headers = getTableHeaders_(sheet, def.headers);
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();

  const records = [];
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const obj = {};
    let hasAnyValue = false;
    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c];
      if (!colName) continue;
      obj[colName] = row[c];
      if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
        hasAnyValue = true;
      }
    }
    if (hasAnyValue) {
      records.push({
        rowIndex: i + 2,
        record: obj,
      });
    }
  }
  return records;
}

function findRowByKey_(tableName, keyColumn, keyValue) {
  const records = getTableRecords_(tableName);
  for (let i = 0; i < records.length; i++) {
    if (String(records[i].record[keyColumn]) === String(keyValue)) {
      return records[i];
    }
  }
  return null;
}

function appendRowObject_(tableName, recordObj) {
  return appendRowObjects_(tableName, [recordObj]);
}

function appendRowObjects_(tableName, recordObjs) {
  if (!recordObjs || recordObjs.length === 0) return;
  const def = BMS_SCHEMA[tableName];
  const sheet = getTableSheet_(tableName);
  const headers = getTableHeaders_(sheet, def.headers);

  const matrix = recordObjs.map(function (obj) {
    return headers.map(function (h) {
      return obj[h] !== undefined && obj[h] !== null ? obj[h] : '';
    });
  });

  const startRow = sheet.getLastRow() + 1;
  sheet.getRange(startRow, 1, matrix.length, headers.length).setValues(matrix);
}

function updateRowByIndex_(tableName, rowIndex, patchObj) {
  const def = BMS_SCHEMA[tableName];
  const sheet = getTableSheet_(tableName);
  const headers = getTableHeaders_(sheet, def.headers);
  const range = sheet.getRange(rowIndex, 1, 1, headers.length);
  const current = range.getValues()[0];

  const updated = headers.map(function (h, idx) {
    if (Object.prototype.hasOwnProperty.call(patchObj, h)) {
      return patchObj[h] !== undefined && patchObj[h] !== null ? patchObj[h] : '';
    }
    return current[idx];
  });

  range.setValues([updated]);
}

function generateId(prefix) {
  const datePart = Utilities.formatDate(new Date(), BMS_CONFIG.TIMEZONE, 'yyyyMMdd');
  const randomPart = Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase();
  return prefix + '-' + datePart + '-' + randomPart;
}
