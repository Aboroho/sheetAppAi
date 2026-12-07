# AppSheet Interface & UX Specification

## 1. Navigation Structure (11 Primary Modules)

### Primary Bottom/Top Navigation (5 Core Daily Views)
1. **Dashboard**: Store selector, daily/monthly orders, gross vs. net profit KPIs, low-stock alerts, pending return inspections, unsettled courier orders.
2. **Orders**: Searchable order list (filter by Store, Status, Source, Date), inline `Order_Items`, dynamic multi-variant line creation showing live `Available_Stock`, status actions.
3. **Products**: Shoes & Bags catalog with photo gallery, variant inline grid (Color, Size, SKU, WAC, Price), store-wise stock breakdown, deactivate action.
4. **Inventory**: Store-wise `Inventory_Balances` (all 7 stock buckets), `Stock_Transfers` dispatch/receive, `Inventory_Adjustments`, and read-only `Stock_Movements` ledger.
5. **Courier**: `Ready for Dispatch` queue for single or bulk Steadfast booking, active consignment tracking, and Steadfast status history.

### Menu Navigation (6 Operational & Admin Modules)
6. **Purchases**: `Purchases` form, supplier selection, additional expenses, partial/full `Purchase_Receipts` workflow.
7. **Courier Payments**: `Courier_Payments` entry (enter **Payment ID** only -> Trigger Sync), matched vs. unmatched orders, snapshot history, adjustments.
8. **Employees**: Employee profiles, store assignments, roles/permissions matrix, attendance/leave log, salary & advances.
9. **Expenses & Accounting**: `Expenses` entry, `Journal_Entries` viewer (read-only), Chart of Accounts.
10. **Reports**: Filterable slices & charts (Daily/Monthly Sales, P&L, Balance Sheet, Low Stock, Pending Receipts, Employee Activity).
11. **Settings**: `Stores`, `Categories`, `Roles`, `Permissions`, and system diagnostics (`Operation_Logs`, `Audit_Logs`).

---

## 2. Key AppSheet Design Patterns

### A. Customer Phone Lookup & Order Entry
- **Phone Lookup**: On the `Orders` form, typing `Customer_Phone` triggers a lookup/ref selector against `Customers[Phone]`. Existing customers auto-fill `Name`, `Address`, `District`, `Area`, and show inline `Customer Order History`.
- **Dynamic Multi-Line `Order_Items` (`IsAPartOf = TRUE`)**:
  - Dependent dropdowns: `Product_ID` (active products only) -> `Variant_ID` (active variants for selected product, showing `Color / Size / SKU`).
  - Virtual Column on `Order_Items` / `Variants`: `Available_In_Selected_Store = LOOKUP([_THISROW].[Order_ID].[Fulfillment_Store_ID] & "__" & [Variant_ID], "Inventory_Balances", "Balance_ID", "Available_Stock")`.
  - Valid_If prevents submitting quantities exceeding `Available_In_Selected_Store` (backed by server-side `LockService` validation in Apps Script).

### B. Security Filters & Role Enforcement
- **Store Filtering**: Non-`Scope_All_Stores` roles (`Salesperson`, `Inventory Staff`) see `Orders`, `Inventory_Balances`, `Stock_Transfers`, and `Expenses` filtered to `[Store_ID] = ANY(SELECT(Users[Active_Store_ID], [Login_Email] = USEREMAIL()))`.
- **Update Mode Rules**: Ledger/accounting/snapshot tables (`Stock_Movements`, `Journal_Entries`, `Journal_Lines`, `Courier_Payment_Snapshots`, `Audit_Logs`, `Operation_Logs`) are set to **Read-Only** in AppSheet.
- **Role-Based Action Visibility (`Only if this condition is true`)**:
  - `Confirm Order`, `Dispatch`, `Confirm Delivery`, `Inspect Return`, `Bulk Book Steadfast`, `Sync Payment ID`, `Approve Adjustment` check `USEREMAIL()` permissions against `Users -> Roles -> Permissions`.

### C. AppSheet -> Apps Script Integration Pattern
- Prefer **AppSheet Automation Bots** calling **Apps Script (`Call a script`)** or **Webhook (`POST` to Apps Script Web App)** passing:
  - `action`
  - `idempotencyKey`: `CONCATENATE([Order_ID], "-", TEXT(NOW(), "YYYYMMDDHHmmss"), "-", UNIQUEID())`
  - `actorEmail`: `USEREMAIL()`
  - `payload`: Record keys & parameters.
- AppSheet displays an instant `"Processing..."` or `"Pending Sync"` status until Apps Script writes back the authoritative result.
