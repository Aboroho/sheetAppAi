# System Architecture & Technical Limitations Analysis

## 1. High-Level Architecture

```
+-------------------------------------------------------------------------+
|                       FRONTEND: GOOGLE APPSHEET                         |
|  - 11 Navigation Modules (Dashboard .. Settings)                        |
|  - Security Filters (StoreID / Role / UserEmail)                        |
|  - Forms, Dependent Dropdowns, Detail & Inline Views                    |
|  - Calls Apps Script via AppSheet Automation ("Call a script" / Webhook)|
+------------------------------------+------------------------------------+
                                     |
                                     | HTTPS / Apps Script Automation
                                     v
+-------------------------------------------------------------------------+
|                    BACKEND: GOOGLE APPS SCRIPT                          |
|  - AuthGuard (Role + Store verification against Users/Permissions)      |
|  - LockManager (LockService.getScriptLock() for atomic operations)      |
|  - IdempotencyService (Operation_Logs dedupe by IdempotencyKey)         |
|  - Domain Services:                                                     |
|      InventoryService | PurchaseService | OrderService                  |
|      DeliveryReturnService | PaymentSyncService | AccountingService     |
|  - SteadfastClient (UrlFetchApp + PropertiesService secrets)            |
|  - SheetsRepository (Batch getValues/setValues, UUID generation)        |
+-------------------+----------------------------------+------------------+
                    |                                  |
                    | Batch Sheets I/O                 | HTTPS (Api-Key / Secret-Key)
                    v                                  v
+---------------------------------------+   +-----------------------------+
|      DATABASE: GOOGLE SHEETS          |   |   STEADFAST COURIER API v1  |
|  - Workbook 1: Core Master & HR       |   |  portal.packzy.com/api/v1   |
|  - Workbook 2: Inventory & Purchasing |   |  - /create_order            |
|  - Workbook 3: Orders & Fulfillment   |   |  - /create_order/bulk-order |
|  - Workbook 4: Courier & Accounting   |   |  - /status_by_*             |
|  - Protected ranges (script-only)     |   |  - /payments/{id}           |
+---------------------------------------+   +-----------------------------+
```

---

## 2. Technical Limitations & Architectural Mitigations

### 2.1 Google Sheets Limitations
| Limitation | Impact on Business System | Mitigation Strategy |
| :--- | :--- | :--- |
| **10 Million Cell Limit per Spreadsheet** | High-volume tables (`Stock_Movements`, `Journal_Lines`, `Courier_Tracking_History`, `Audit_Logs`) grow continuously across two stores. | Partition the database across **4 logical Google Sheets workbooks** (Master/HR, Inventory/Purchases, Orders/Fulfillment, Courier/Accounting) and implement an annual archive strategy for closed fiscal years. |
| **No Native Foreign Keys or Row Locks** | Concurrent updates or manual edits can create orphan references or corrupt stock counts. | Use **immutable UUID/prefixed string PKs**, validate referential integrity inside Apps Script, and protect all ledger/balance tabs so employees cannot edit cells directly in Google Sheets. |
| **Slow Cell-by-Cell Reads/Writes** | Calling `getRange().getValue()` inside loops causes Apps Script timeouts. | Enforce **batch I/O** (`getValues()`, `setValues()`, `appendRow` avoided inside loops in favor of contiguous range writes) and single-pass in-memory indexing maps (`Map<ID, RowIndex>`). |
| **Concurrent Write Collisions** | Two employees creating orders simultaneously could reserve the last unit of a shoe size. | Wrap every inventory, order, purchase receipt, courier booking, payment sync, and journal write in `LockService.getScriptLock()` with a 25-second wait timeout and atomic re-read inside the lock. |

### 2.2 Google Apps Script Limitations
| Limitation | Impact on Business System | Mitigation Strategy |
| :--- | :--- | :--- |
| **6-Minute Execution Limit** | Large bulk courier bookings or full tracking refreshes on 500+ active parcels could time out. | Process bulk jobs in **bounded chunks (max 50 parcels per batch)**, checkpoint progress per parcel immediately, and use resumable time-driven triggers for large background syncs. |
| **AppSheet Automation Timeout (~30s–60s)** | Long synchronous webhooks from AppSheet UI could time out on the client. | Keep interactive endpoints fast (<5 seconds via single-sheet batch writes) and offload multi-order tracking polls to scheduled Apps Script triggers (`every 30 min`). |
| **`UrlFetchApp` Daily Quotas** | 20,000/day (consumer) or 100,000/day (Workspace) URL fetches. | Poll tracking only for non-terminal courier statuses (`in_review`, `pending`, `hold`, etc.), never re-polling already settled/delivered parcels unless manually requested. |
| **No `.env` Files** | Storing Steadfast API credentials in Sheet cells exposes secrets to spreadsheet viewers. | Store `STEADFAST_API_KEY`, `STEADFAST_SECRET_KEY`, and `APPSHEET_WEBHOOK_SECRET` exclusively in **`PropertiesService.getScriptProperties()`**. |

### 2.3 Google AppSheet Limitations
| Limitation | Impact on Business System | Mitigation Strategy |
| :--- | :--- | :--- |
| **Eventual Sync & Offline Caching** | An employee's mobile AppSheet cache may show 1 unit available while another store/staff member just sold it. | AppSheet displays `Available_Stock` for UX guidance, but **Apps Script re-validates live availability inside `LockService`** before confirming reservation and rejects/flags insufficient stock cleanly. |
| **Complex Multi-Row Transactions** | AppSheet native Actions cannot atomically update 4+ tables with rollback semantics. | Delegate all multi-table transactions (Order Reserve, Purchase Receive + WAC, Return Inspection, Payment Sync, Double-Entry Posting) to Apps Script. |
| **UI Performance on Large Tables** | Syncing 50,000+ historical log/ledger rows slows AppSheet mobile clients. | Apply **AppSheet Security Filters** (e.g., active store filter, recent 90–180 days on high-volume logs, archived flag) and split read-heavy reporting views onto summary/slice layers. |

---

## 3. Critical End-to-End Workflows

### Workflow A: Order Creation & Atomic Stock Reservation
1. Salesperson selects Customer (lookup by Phone or create new), Order Source, and **Fulfillment Store** in AppSheet.
2. AppSheet dynamically adds `Order_Items` using dependent dropdowns: `Product -> Variant (SKU)` filtered with live `Available_Stock` for the selected Fulfillment Store.
3. On Order Save / Confirm, AppSheet triggers Apps Script `OrderService.createOrConfirmOrder(orderId, idempotencyKey)`.
4. Apps Script acquires `ScriptLock`:
   - Checks `Operation_Logs` for `idempotencyKey` (returns cached result if duplicate).
   - Verifies the entire order maps to **one StoreID**.
   - Reads `Inventory_Balances` for `(StoreID, VariantID)` for every line item.
   - Verifies `Available_Stock >= Requested_Qty` for **all** items (all-or-nothing validation; no partial reservation on creation failure).
   - Writes `Stock_Reservations` rows (`Active`), increments `Reserved_Stock` (reducing `Available_Stock`), logs `Stock_Movements` (`RESERVE`), sets Order status to `Confirmed` (or `Pending` if draft), and appends `Order_Status_History`.
   - Releases lock.

### Workflow B: Purchase Receiving & Weighted Average Cost (WAC)
1. Purchase Manager creates `Purchases` header + `Purchase_Items` (Variant, Ordered Qty, Unit Cost) + Additional Expenses (freight/customs) + Target Receiving Store.
2. When stock arrives (partially or fully), Inventory Staff logs a `Purchase_Receipts` record with received quantities per line.
3. Apps Script acquires `ScriptLock`:
   - Validates `Received_Qty <= Remaining_Open_Qty`.
   - Allocates proportional additional expenses onto landed unit cost if applicable.
   - Computes **business-wide Weighted Average Cost** per `VariantID`:
     `New_WAC = ((Total_Business_Physical_Qty * Current_WAC) + (Received_Qty * Landed_Unit_Cost)) / (Total_Business_Physical_Qty + Received_Qty)`
   - Preserves original `Unit_Cost` on `Purchase_Items` & `Purchase_Receipts` forever; updates `Variants.Weighted_Avg_Cost`.
   - Increments `Physical_Stock` at the receiving store, logs `Stock_Movements` (`PURCHASE_RECEIPT`), updates Purchase status (`Partially Received` / `Fully Received`), and posts Double-Entry Journal (`Dr Inventory`, `Cr Supplier Payable / Cash`).

### Workflow C: Dispatch & Steadfast Courier Booking
1. Order reaches `Ready for Dispatch`. Staff clicks **Dispatch & Book Courier** (single or bulk).
2. Apps Script acquires `ScriptLock`:
   - Verifies order is not already booked (`Courier_Bookings` unique check on `OrderID` for active booking).
   - Converts `Stock_Reservations` from `Active` to `Fulfilled`: decrements `Physical_Stock` & `Reserved_Stock`, increments `Courier_Stock`, writes `Stock_Movements` (`DISPATCH`).
   - Sets internal Order Status to `Dispatched` (locking pre-dispatch free editing).
   - Calls Steadfast `POST /create_order` (or `/create_order/bulk-order`) using `OrderID` as `invoice`.
   - Stores `consignment_id`, `tracking_code`, and initial `Courier_Status` in `Courier_Bookings` + `Courier_Tracking_History`.
   - For bulk booking, records success/failure per `OrderID` independently so partial failures never roll back successful bookings or double-book already booked orders.

### Workflow D: Manual Item-Level Delivery, Return Inspection & Exchange
1. Courier marks parcel `delivered` or `returned` (synced via tracking API). Note: Courier `returned` status **does not** increment `Available_Stock`.
2. **Delivery Confirmation**: Authorized staff opens the Order and logs item-level `Deliveries` (`Delivered_Qty`, `Returned_Qty` per `Order_Item`).
   - Apps Script decrements `Courier_Stock` for `Delivered_Qty` (goods sold -> COGS recognized only for `Delivered_Qty`).
   - For `Returned_Qty`, moves stock from `Courier_Stock` to `Returned_Awaiting_Inspection_Stock` (or keeps pending physical receipt if parcel hasn't arrived back at store yet).
3. **Physical Return Receiving & Inspection**: When parcel physically arrives at a store, staff creates a `Returns` record specifying `Receiving_StoreID`, `Condition`, and `Inspection_Result` (`Sellable` vs `Damaged/Unsellable`).
   - `Sellable`: Moves from `Returned_Awaiting_Inspection_Stock` -> `Physical_Stock` (increasing `Available_Stock`) at `Receiving_StoreID`.
   - `Damaged/Unsellable`: Moves from `Returned_Awaiting_Inspection_Stock` -> `Damaged_Unsellable_Stock`.
4. **Exchange**: Creates a new `Exchanges` link referencing `Original_OrderID` and generates an independent `Replacement_OrderID` with its own reservation, dispatch, and courier booking lifecycle.

### Workflow E: Courier Payment Synchronization (Payment ID)
1. Accountant enters a Steadfast `Payment_ID` in AppSheet `Courier_Payments` and clicks **Sync Payment**.
2. Apps Script acquires `ScriptLock`:
   - Checks if `Payment_ID` already exists; if re-fetching, loads prior snapshot for **change detection**.
   - Calls Steadfast `GET /payments/{payment_id}`, saves exact raw JSON response into `Courier_Payment_Snapshots`.
   - Iterates returned consignments, matching each consignment by `invoice` (`Order_ID`) or `consignment_id` against `Orders` / `Courier_Bookings`.
   - Upserts `Courier_Payment_Orders` (matched vs `Unmatched` status flag), updates `Orders` payment settlement fields without duplicating orders or financial entries.
   - Computes consolidated totals (Gross COD Collected, Delivery Charge, Return Charge, Other Deductions, Net Payable).
   - Posts or reconciles balanced Double-Entry Journal (`Dr Bank/Cash` + `Dr Courier Charges` + `Dr Deductions`, `Cr Courier Receivable`) with idempotency protection so re-syncing never double-posts.

### Workflow F: Inter-Store Stock Transfer
1. Staff creates `Stock_Transfers` from `Source_StoreID` -> `Destination_StoreID` and clicks **Dispatch Transfer**.
2. Apps Script checks `Available_Stock >= Qty` at `Source_StoreID`, decrements `Source.Physical_Stock`, increments `Source/Transfer In_Transit_Stock`, logs `TRANSFER_OUT`.
3. Destination store staff physically receives shipment and clicks **Confirm Transfer Receipt**.
4. Apps Script decrements `In_Transit_Stock`, increments `Destination.Physical_Stock` & `Available_Stock`, logs `TRANSFER_IN`. Zero sales or accounting revenue entries are created.
