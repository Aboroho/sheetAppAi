# Testing & Verification Plan

## 1. Automated Apps Script Unit & Integration Suite (`99_TestRunner.gs`)

Every phase includes deterministic tests run directly inside Apps Script against a dedicated **Staging/Test Workbook Set** (never production data):

1. **Phase 1 — Core Infrastructure**:
   - `testIdempotencyReplay()`: Verifies submitting the same `idempotencyKey` twice executes logic once and returns `replayed: true`.
   - `testLockContention()`: Confirms `withScriptLock` properly acquires, flushes, and releases locks cleanly.
2. **Phase 2 — Catalog & Customers**:
   - `testShoeRequiresSizeBagAllowsColorOnly()`: Confirms Shoes enforce `Size` + `Color` while Bags allow `Color` only.
   - `testBlockDeleteWithTransactions()`: Verifies products with `Has_Transactions = TRUE` cannot be deleted and only deactivate.
3. **Phase 3 — Inventory & WAC**:
   - `testWeightedAverageCostCalculation()`: Verifies WAC across multiple partial receipts & landed expenses while preserving historical `Purchase_Items.Unit_Cost`.
   - `testStoreTransferIsolation()`: Confirms Store 1 -> Store 2 transfer updates `In_Transit_Stock` and destination `Physical_Stock` without creating any sales/accounting journals.
4. **Phase 4 — Orders & Stock Reservations**:
   - `testSingleStoreFulfillmentConstraint()`: Rejects orders attempting to mix items from two stores without a prior transfer.
   - `testAllOrNothingReservation()`: Verifies an order fails cleanly with zero partial reservations if the 2nd item lacks `Available_Stock`.
   - `testPreDispatchCancelReleasesStock()`: Confirms `Reserved_Stock` returns to `Available_Stock`.
5. **Phase 5 — Deliveries, Returns & Exchanges**:
   - `testCourierReturnDoesNotRestockUntilInspected()`: Confirms courier `returned` status leaves `Available_Stock` unchanged until `Returns` inspection marks `Sellable`.
   - `testDamagedReturnQuarantined()`: Confirms `Damaged/Unsellable` moves to `Damaged_Stock` and posts shrinkage write-off.
   - `testExchangeIndependentInventory()`: Verifies linked exchange creates a separate `Replacement_Order_ID` with independent stock reservation and dispatch.
6. **Phase 6 & 7 — Steadfast Courier & Payment Sync**:
   - `testDuplicateBookingPrevented()`: Rejects second booking attempt on an already-booked `Order_ID`.
   - `testBulkBookingPartialFailureIsolation()`: Confirms 1 invalid phone number in a 5-order batch does not block the other 4 bookings.
   - `testPaymentSyncIdempotencyAndChangeDetection()`: Verifies syncing the same `Payment_ID` twice creates zero duplicate orders/journals, and detects changed snapshot hashes.
7. **Phase 8 — Double-Entry Accounting**:
   - `testEveryJournalBalances()`: Asserts `SUM(Debit) === SUM(Credit)` across every generated journal.
   - `testProfitCalculationDeliveredOnly()`: Verifies `Profit = Amount Received from Courier - Delivered Product Cost - Packaging Charge` with returned items excluded from COGS and no double-counted courier fees.

---

## 2. Manual UAT Checklist (AppSheet UI)
- Test on both desktop browser and Android/iOS AppSheet app.
- Verify `Salesperson` sees only their assigned store's orders/inventory via Security Filters.
- Verify protected database sheets block direct cell edits by non-admin staff.
- Verify mobile order creation with 3+ shoe/bag variants, phone lookup, and live `Available_Stock` check.
