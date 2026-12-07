# Changelog

All notable architectural decisions, schema revisions, and phase implementations are recorded here.

## [0.10.0] — 2026-12-06 — Phase 9: Employee Management
### Added
- Created `/apps-script/16_EmployeeService.gs` managing employee profiles (`Employees`), Google login mapping (`Users`), multi-store/role bindings (`User_Roles`), configurable `Permissions` across all 7 roles and 11 modules with sole-Administrator lockout protection, duplicate-safe daily `Attendance` & leave logging, `Salaries` advances (`Payment_Status = 'Advance'`), monthly payroll processing (`Pending` accrued vs `Paid` immediate with advance recovery limits), pending salary settlement (`2100 Salaries & Advances Payable` and `6030 Salaries & Wages Expense` double-entry posting), unified employee activity history (`Audit_Logs`, `Orders`, `Stock_Movements`, `Expenses`), and AppSheet Security Filter formulas.
- Wired `employee.*` actions into `/apps-script/13_Router.gs`, appended `runPhase9Tests()` to `/apps-script/99_TestRunner.gs`, and exported all 19 `.gs` modules via `bmsPhase1Provisioner.ts`.
- Built `bmsPhase9Sheets.ts` + `BmsPhase9EmployeesPanel.tsx` (Staff Directory, Roles & Security Filters with live `USEREMAIL()` simulator, Attendance & Leave, Salaries & Advances, Activity History), added Phase 9 confirmation modals in `ConfirmMutationModal.tsx` & `appsheet.ts`, and wired the `Employees` tab into `BmsWorkspace.tsx` & `App.tsx`.

## [0.9.0] — 2026-12-06 — Phase 8: Double-Entry Accounting & Expenses
### Added
- Created `/apps-script/12_AccountingService.gs` enforcing strict double-entry balancing (`SUM(Debit) === SUM(Credit)` across `>= 2` lines), immutable `Posted` journals with `reverseJournalEntry` (mandatory `Reason`), duplicate-safe operational hooks (`postPurchaseReceiptJournal_`, `postDeliveryJournal_` using `Delivered_Qty` ONLY for COGS, `postDamagedReturnJournal_`, and single-recognition `postCourierPaymentSettlementJournal_` preventing courier charge double-counting), `recordExpense`, `recordSupplierPayment`, `recordOwnerEquityTransaction`, `recordCashBankTransfer`, `createManualJournalEntry`, `syncOperationalJournals`, and `getAccountingReports` (Order Profitability, Trial Balance, Profit & Loss, Balance Sheet).
- Added automated accounting hooks into `07_PurchaseService.gs` (`receivePurchase`), `09_DeliveryReturnService.gs` (`confirmDelivery`, `inspectReturn`), and `11_PaymentSyncService.gs` (`syncCourierPaymentById`).
- Wired `accounting.*` actions into `/apps-script/13_Router.gs`, appended `runPhase8Tests()` to `/apps-script/99_TestRunner.gs`, and exported `12_AccountingService.gs` in `bmsPhase1Provisioner.ts`.
- Built `bmsPhase8Sheets.ts` + `BmsPhase8AccountingPanel.tsx`, added Phase 8 confirmation modals in `ConfirmMutationModal.tsx` & `appsheet.ts`, and wired the `Expenses & Accounting` tab into `BmsWorkspace.tsx` & `App.tsx`.

## [0.8.0] — 2026-12-06 — Phase 7: Courier Payment Synchronization
### Added
- Created `/apps-script/11_PaymentSyncService.gs` implementing `syncCourierPaymentById` (accepts Steadfast `Payment_ID` via `GET /payments/{payment_id}`), SHA-256 `Courier_Payment_Snapshots` hashing with re-fetch `Has_Changes` / `Diff_Summary` change detection, duplicate-safe upsert on `Courier_Payments` & `Courier_Payment_Orders`, automatic `Order_ID` matching (plus `Courier_Bookings` fallback) separating `Matched` vs. `Unmatched` orders, internal `Orders` courier payment updates, `resolveUnmatchedPaymentOrder`, and `addCourierPaymentAdjustment` with mandatory reasons and `Audit_Logs`.
- Wired `courier.listPayments`, `courier.syncPayment`, `courier.addPaymentAdjustment`, `courier.resolveUnmatchedOrder`, and `courier.getPaymentDetail` into `/apps-script/13_Router.gs`, added `runPhase7Tests()` to `/apps-script/99_TestRunner.gs`, and exported `11_PaymentSyncService.gs` in `bmsPhase1Provisioner.ts`.
- Whitelisted `GET /payments` and `GET /payments/{payment_id}` on `/api/steadfast/proxy` in `server.ts`, built `bmsPhase7Sheets.ts` + `BmsPhase7PaymentsPanel.tsx`, and wired the `Courier Payments` tab into `BmsWorkspace.tsx` & `App.tsx`.

## [0.7.0] — 2026-12-06 — Phase 6: Steadfast Courier Integration
### Added
- Created `/apps-script/10_SteadfastCourierService.gs` integrating Steadfast API v1 (`https://portal.packzy.com/api/v1`) via `PropertiesService.getScriptProperties()` (`STEADFAST_API_KEY`, `STEADFAST_SECRET_KEY`) for individual booking (`POST /create_order`), bulk booking (`POST /create_order/bulk-order`) with independent per-order success/failure isolation, duplicate active consignment blocking per `Order_ID`, balance lookup (`GET /get_balance`), and live parcel tracking sync (`GET /status_by_cid/{cid}`, `/status_by_invoice/{invoice}`) into `Courier_Bookings` & `Courier_Tracking_History` while keeping courier statuses strictly separate from `Orders.Order_Status`.
- Wired `courier.bookSingle`, `courier.bookBulk`, `courier.syncTracking`, and `courier.getBalance` into `/apps-script/13_Router.gs`, added `runPhase6Tests()` to `/apps-script/99_TestRunner.gs`, and exported `10_SteadfastCourierService.gs` in `bmsPhase1Provisioner.ts`.
- Added authenticated `/api/steadfast/proxy` server route in `server.ts` reading `STEADFAST_API_KEY` & `STEADFAST_SECRET_KEY` from `process.env`, documented in `.env.example`, and built `bmsPhase6Sheets.ts` + `BmsPhase6CourierPanel.tsx` wired into the `Courier` tab in `BmsWorkspace.tsx` & `App.tsx`.

## [0.6.0] — 2026-12-06 — Phase 5: Delivery Confirmation, Physical Returns & Exchanges
### Added
- Created `/apps-script/09_DeliveryReturnService.gs` implementing manual item-level `confirmDelivery` (full delivery, partial delivery, full return, moving `Courier_Stock` returns into `Returned_Awaiting_Inspection`), cross-store `receivePhysicalReturn` (`Status = 'Awaiting Inspection'`), `inspectReturn` (`Sellable` -> `Physical_Stock` / `Available_Stock` at `Receiving_Store_ID`; `Damaged/Unsellable` -> `Damaged_Stock`), and `createExchange` linking `Original_Order_ID` to an independent replacement order (`Is_Exchange_Order = TRUE`) with its own `Stock_Reservations` and dispatch flow.
- Wired `delivery.confirm`, `return.receive`, `return.inspect`, and `exchange.create` into `/apps-script/13_Router.gs`, added `runPhase5Tests()` to `/apps-script/99_TestRunner.gs`, and exported `09_DeliveryReturnService.gs` in `bmsPhase1Provisioner.ts`.
- Built `bmsPhase5Sheets.ts` and `BmsPhase5FulfillmentPanel.tsx` and wired the `Deliveries & Returns` tab into `BmsWorkspace.tsx` & `App.tsx` with confirmation-gated Google Sheets writes.

## [0.5.0] — 2026-12-06 — Phase 4: Order Management & Stock Reservations
### Added
- Created `/apps-script/08_OrderService.gs` enforcing single-store fulfillment (`Fulfillment_Store_ID`), live `Available_Stock` validation and atomic `Stock_Reservations` upon order creation (`ORDER_RESERVE`), pre-dispatch edits with reservation replacement (`ORDER_EDIT_RELEASE` -> `ORDER_RESERVE`), pre-dispatch cancellation release (`ORDER_CANCEL_RELEASE`), dispatch movement from `Physical_Stock` & `Reserved_Stock` into `Courier_Stock` with `Unit_Cost_Snapshot` (`Weighted_Avg_Cost`), and controlled post-dispatch locked edits requiring `Can_Edit_Locked` + mandatory audit `Reason` (`LOCKED_EDIT`).
- Wired `order.create`, `order.edit`, `order.updateStatus`, and `order.getDetail` actions into `/apps-script/13_Router.gs`, appended `runPhase4Tests()` to `/apps-script/99_TestRunner.gs`, and exported `08_OrderService.gs` in `bmsPhase1Provisioner.ts`.
- Created `bmsPhase4Sheets.ts` and `BmsPhase4OrdersPanel.tsx` and wired the `Orders` tab into `BmsWorkspace.tsx` and `App.tsx` with confirmation-gated mutations.

## [0.4.0] — 2026-12-06 — Phase 3: Inventory, Transfers & Purchase Management
### Added
- Created `/apps-script/06_InventoryService.gs` managing per-store 7-bucket `Inventory_Balances` (`Physical`, `Reserved`, `Available`, `Courier`, `In_Transit`, `Returned_Awaiting_Inspection`, `Damaged`), immutable `Stock_Movements` ledger, controlled `Inventory_Adjustments`, and inter-store `Stock_Transfers` (moving stock into `In_Transit` on dispatch and making it available at destination only upon receiving confirmation, with zero sales/accounting impact).
- Created `/apps-script/07_PurchaseService.gs` implementing `Suppliers`, multi-line `Purchases` with allocated `Additional_Expense` landed costs, multiple partial/full `Purchase_Receipts`, and business-wide Weighted Average Cost (`Weighted_Avg_Cost`) updates while preserving historical purchase unit costs.
- Wired `inventory.*` and `purchase.*` actions into `/apps-script/13_Router.gs` and added `runPhase3Tests()` to `/apps-script/99_TestRunner.gs`.
- Added `bmsPhase3Sheets.ts`, `BmsPhase3InventoryPanel.tsx`, and `BmsPhase3PurchasesPanel.tsx` into `BmsWorkspace.tsx` with confirmation-gated Google Sheets mutations.

## [0.3.0] — 2026-12-06 — Phase 2: Product, Variant & Customer Management
### Added
- Created `/apps-script/14_CatalogService.gs` enforcing Shoes (`Color` + `Size`) vs. Bags (`One Size`) variant rules, global uppercase `SKU` uniqueness, soft deactivation with variant cascade, hard delete blocking when `Has_Transactions` or purchase/order/movement history exists, and product detail with store-wise stock + purchase/sales history.
- Created `/apps-script/15_CustomerService.gs` with 11-digit Bangladesh phone normalization (`01...`), duplicate phone guard, and phone/alt-phone lookup returning customer profile and order history.
- Updated `/apps-script/13_Router.gs` with `catalog.*` and `customer.*` actions and added `runPhase2Tests()` to `/apps-script/99_TestRunner.gs`.
- Exported all 11 `.gs` modules in `bmsPhase1Provisioner.ts` and created `bmsPhase2Sheets.ts`, `BmsWorkspace.tsx`, `BmsPhase2CatalogPanel.tsx`, and `BmsPhase2CustomersPanel.tsx` in the `BMS App` workspace tab with confirmation-gated Google Sheets writes.

## [0.2.0] — 2026-12-06 — Phase 1: Core Infrastructure & Database Provisioning
### Added
- Created `/apps-script/00_Config.gs` with the 4-workbook registry (`BMS_SCHEMA` covering 41 tables), immutable ID prefixes, and status enums.
- Created `/apps-script/00_DatabaseBootstrap.gs` to provision all 4 Google Sheets workbooks, freeze headers, protect ledger/balance/audit sheets, and seed `Stores` (`STR-01`, `STR-02`), `Roles` (7 roles), `Permissions` matrix, `Categories` (Shoes & Bags), `Accounts` (Chart of Accounts), and initial Admin user.
- Created `/apps-script/01_LockManager.gs` (`LockService.getScriptLock()` + `SpreadsheetApp.flush()`).
- Created `/apps-script/02_IdempotencyService.gs` tracking `Idempotency_Key` in `Operation_Logs`.
- Created `/apps-script/03_AuthGuard.gs` enforcing role capabilities and store-scope filtering.
- Created `/apps-script/04_SheetsRepository.gs` for header-mapped batch I/O and immutable ID generation.
- Created `/apps-script/05_AuditLogger.gs` and `/apps-script/13_Router.gs` with constant-time webhook secret validation.
- Created `/apps-script/99_TestRunner.gs` (`runPhase1Tests()`) covering schema integrity, seed data, IDs, idempotency replay, auth checks, and audit logs.
- Added `BMS Phase 1` workspace tab (`BmsPhase1Panel.tsx` & `bmsPhase1Provisioner.ts`) in the web console to provision any of the 4 Google Sheets workbooks directly in Google Drive and inspect/copy all 9 `.gs` files.

## [0.1.0] — 2026-12-06 — Phase 0: Architecture & Documentation
### Added
- Completed full systems analysis, technical limitation mitigations, Steadfast API v1 verification, 4-workbook schema design, and 14-document specification suite under `/docs/`.
