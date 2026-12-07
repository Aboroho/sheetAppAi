# Google Apps Script Backend Architecture Guide

## 1. Modular File Structure

All Apps Script code lives in a dedicated bound or standalone project organized into focused modules:

| File | Responsibility |
| :--- | :--- |
| `00_Config.gs` | Spreadsheet workbook IDs (via `PropertiesService`), sheet tab names, enum constants, Steadfast base URL. |
| `01_LockManager.gs` | `withScriptLock(fn, timeoutMs)` wrapper using `LockService.getScriptLock()`. |
| `02_IdempotencyService.gs` | Checks/records `Operation_Logs` by `Idempotency_Key` so retries never duplicate mutations. |
| `03_AuthGuard.gs` | Validates `actorEmail` against `Users`, `Roles`, and `Permissions` (including store scope & locked-order edits). |
| `04_SheetsRepository.gs` | Batch `getValues`/`setValues`, column-header mapping (never hardcoded column numbers), indexed row lookups, and ID generation. |
| `05_AuditLogger.gs` | Appends immutable before/after JSON snapshots to `Audit_Logs` and errors to `Operation_Logs`. |
| `06_InventoryService.gs` | Atomic balance initialization, stock reservations, releases, dispatches, inter-store transfers, and adjustment approvals. |
| `07_PurchaseService.gs` | Partial/full purchase receiving, landed cost allocation, and business-wide Weighted Average Cost (WAC) updates. |
| `08_OrderService.gs` | Order validation, single-store enforcement, status transitions, pre/post-dispatch edit controls, and status history. |
| `09_DeliveryReturnService.gs` | Manual item-level delivery confirmation, physical return receiving, condition inspection, and linked exchange creation. |
| `10_SteadfastClient.gs` | `UrlFetchApp` wrapper for Steadfast API v1 (`Api-Key` / `Secret-Key` from `ScriptProperties`), retries, single & bulk booking, tracking, and payment fetch. |
| `11_PaymentSyncService.gs` | Payment ID sync, raw snapshot hashing/diffing, order matching, duplicate guard, and manual adjustment posting. |
| `12_AccountingService.gs` | Double-entry journal validator (`Debit === Credit`) and automated posting for purchases, deliveries, settlements, write-offs, expenses, and salaries. |
| `13_Router.gs` | `doPost(e)` / `doGet(e)` router & AppSheet callable entry-point functions (`onAppSheetAction(...)`). |
| `14_CatalogService.gs` | Categories, Products & Variants CRUD, Shoes (`Color` + `Size`) vs. Bags (`One Size`) validation, global SKU uniqueness, soft deactivation, delete block for transacted items, and store stock/history detail. |
| `15_CustomerService.gs` | 11-digit BD phone normalization, duplicate phone guard, customer creation/editing, and phone-based lookup with order history. |
| `99_TestRunner.gs` | Automated unit & integration tests (`runPhase1Tests()`, `runPhase2Tests()`) verifying schema, catalog/customer rules, WAC math, stock invariants, idempotency, and journal balance. |

---

## 2. Concurrency & Reliability Patterns

### A. LockService Pattern
```javascript
function withScriptLock(operationName, fn) {
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(25000);
  if (!acquired) {
    throw new Error('System busy (' + operationName + '). Please retry in a few seconds.');
  }
  try {
    return fn();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}
```

### B. Idempotency Guard Pattern
1. Every critical operation accepts `idempotencyKey`.
2. Inside `withScriptLock`:
   - Lookup `idempotencyKey` in `Operation_Logs`.
   - If `Status === 'Succeeded'`, return stored `Result_JSON` immediately without re-executing.
   - Write `Status = 'Started'`, execute domain logic, update `Status = 'Succeeded'` (or `'Failed'` with stack trace).

### C. Batch I/O & Header-Mapped Access
- Read a sheet once per operation (`sheet.getDataRange().getValues()`), map row 1 header names to column indices, and write back contiguous ranges or batched appends (`sheet.getRange(startRow, 1, rows.length, cols).setValues(rows)`).
- Never hardcode numeric column offsets (`row[4]`) inside business logic; always resolve by column name (`row[idx['Available_Stock']]`).

---

## 3. Security & Secret Management
- Store in `PropertiesService.getScriptProperties()`:
  - `STEADFAST_API_KEY`
  - `STEADFAST_SECRET_KEY`
  - `WEBHOOK_SHARED_SECRET`
  - `WORKBOOK_MASTER_ID`, `WORKBOOK_INVENTORY_ID`, `WORKBOOK_ORDERS_ID`, `WORKBOOK_FINANCE_ID`
- Never log `Api-Key` or `Secret-Key` to `Audit_Logs`, `Operation_Logs`, or `Logger.log`.
- Validate `WEBHOOK_SHARED_SECRET` on incoming `doPost(e)` calls before routing any request.
