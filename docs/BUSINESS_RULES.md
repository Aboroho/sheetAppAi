# Business Rules & Domain State Machines

## 1. Store Structure & Fulfillment Rules
1. **Two Independent Stores**: Each physical store (`STR-01`, `STR-02`) owns isolated inventory rows in `Inventory_Balances`.
2. **Single-Store Order Fulfillment**: Every order in `Orders` has exactly one `Fulfillment_Store_ID`. All `Order_Items` on that order must be reserved and dispatched from that store. If stock is split across stores, staff must first execute an Inter-Store `Stock_Transfers` workflow or split the customer request into two separate orders.
3. **Store Transfers Are Inventory-Only**: Transfers move units from Source `Physical_Stock` -> `In_Transit_Stock` -> Destination `Physical_Stock`. Transfers never create revenue, COGS, or sales records.

---

## 2. Product & Variant Rules
1. **Category Variants**:
   - **Shoes**: Both `Color` and `Size` are mandatory on every `Variants` record.
   - **Bags**: `Color` is mandatory; `Size` defaults to `"One Size"` (or optional dimension label if `Requires_Size = FALSE`).
2. **Unique SKU**: `Variants.SKU` must be globally unique across the entire business.
3. **No Deletion With History**: If a `Product` or `Variant` appears in any `Purchase_Items`, `Order_Items`, or `Stock_Movements` (`Has_Transactions = TRUE`), deletion is strictly blocked. Staff must set `Is_Active = FALSE` instead.

---

## 3. Order Lifecycle & Editing Controls

### Valid Order Statuses
`Pending`, `Confirmed`, `Processing`, `Ready for Dispatch`, `Dispatched`, `Delivered`, `Partially Delivered`, `Returned`, `Canceled`, `On Hold`

### Reservation & Edit Rules
1. **Stock Reservation**:
   - Moving an order into `Confirmed` (or creating a confirmed order directly) atomically reserves `Available_Stock` for every `Order_Item`.
   - Creation/confirmation fails cleanly if ANY item lacks sufficient `Available_Stock` in `Fulfillment_Store_ID`.
2. **Pre-Dispatch Cancellation**:
   - Canceling an order from `Pending`, `Confirmed`, `Processing`, `Ready for Dispatch`, or `On Hold` immediately releases active `Stock_Reservations` back into `Available_Stock`.
3. **Pre-Dispatch Editing**:
   - Authorized roles (`Administrator`, `Manager`, `Salesperson`) may edit items/quantities/customer details before `Dispatched`. Quantity changes atomically adjust `Stock_Reservations` inside `LockService`.
4. **Post-Dispatch Controls**:
   - Once `Order_Status` reaches `Dispatched`, `Delivered`, `Partially Delivered`, or `Returned`, direct item/store edits are **locked**.
   - Any post-dispatch adjustment requires `Can_Edit_Locked = TRUE` (`Administrator` or `Manager`), a mandatory `Reason`, and writes a full before/after diff into `Audit_Logs`.

---

## 4. Delivery, Returns & Exchanges Rules
1. **Manual Item-Level Confirmation**: Delivery outcome is never inferred solely from courier webhooks. Authorized staff record `Deliveries` + `Delivery_Items` specifying exact `Delivered_Qty` and `Returned_Qty` per line item (`Delivered_Qty + Returned_Qty <= Ordered_Qty`).
2. **Courier Return != Store Stock**: When Steadfast reports `returned` (or `partial_delivered`), items remain out of `Available_Stock` until physically received at a store.
3. **Return Inspection Gate**:
   - Staff creates a `Returns` record specifying `Receiving_Store_ID` (which can be either store) and inspects each returned item.
   - Only items marked `Inspection_Result = Sellable` increment `Physical_Stock` (and `Available_Stock`) at `Receiving_Store_ID`.
   - Items marked `Damaged/Unsellable` move to `Damaged_Stock` for audit/write-off.
4. **Linked Exchanges**:
   - Exchanges link `Original_Order_ID` + `Return_ID` + a newly generated `Replacement_Order_ID`.
   - The replacement order runs its own independent reservation, dispatch, and Steadfast booking workflow.

---

## 5. Courier & Payment Sync Rules
1. **Duplicate Booking Prevention**: An `Order_ID` cannot have more than one active `Booked` row in `Courier_Bookings`. Bulk booking validates every selected order individually and returns per-order success/failure results.
2. **Status Separation**: `Courier_Bookings.Courier_Status` tracks Steadfast's raw state (`in_review`, `pending`, `delivered`, `partial_delivered`, `cancelled`, `hold`, etc.) independently from internal `Orders.Order_Status`.
3. **Payment ID Idempotency & Audit**:
   - Syncing a `Steadfast_Payment_ID` captures a timestamped `Courier_Payment_Snapshots` JSON record.
   - Re-fetching the same `Payment_ID` hashes the new payload against the prior snapshot; if changed, it flags `Has_Changes = TRUE` and updates deltas without creating duplicate orders or duplicate journal entries.
   - Unmatched consignments remain visible under `Match_Status = Unmatched` for manual investigation or adjustment (`Courier_Payment_Adjustments` with mandatory `Reason`).

---

## 6. Reliability & Concurrency Rules
- Every critical backend endpoint requires:
  1. Valid `Actor_Email` verified against `Users` + `Permissions`.
  2. Unique `Idempotency_Key` recorded in `Operation_Logs`.
  3. `LockService.getScriptLock()` acquisition before reading/mutating balances or financial ledgers.
  4. Full before/after entry in `Audit_Logs` for sensitive edits, cancellations, adjustments, and settlements.
