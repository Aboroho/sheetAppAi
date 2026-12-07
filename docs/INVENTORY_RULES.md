# Inventory Rules & Stock Ledger Specification

## 1. Per-Store Variant Stock Buckets

Every `(Store_ID, Variant_ID)` pair has one authoritative row in `Inventory_Balances` tracking 7 distinct quantities:

| Bucket | Definition | Included in `Available_Stock`? |
| :--- | :--- | :--- |
| **`Physical_Stock`** | Sellable units physically on shelf at the store (includes reserved units not yet dispatched). | Base |
| **`Reserved_Stock`** | Units committed to active pre-dispatch orders (`Confirmed`, `Processing`, `Ready for Dispatch`, `On Hold`). | Subtracted |
| **`Available_Stock`** | Computed invariant: `Physical_Stock - Reserved_Stock`. Must ALWAYS be `>= 0`. | Yes |
| **`Courier_Stock`** | Units dispatched from this store and currently in courier custody awaiting delivery confirmation. | No |
| **`In_Transit_Stock`** | Units dispatched on an inter-store transfer awaiting destination physical receipt. | No |
| **`Returned_Awaiting_Inspection`** | Units returned from delivery awaiting physical inspection (`Sellable` vs `Damaged`). | No |
| **`Damaged_Stock`** | Unsellable/defective units quarantined from sale. | No |

---

## 2. Stock Bucket Transition Matrix

Every transition writes an immutable `Stock_Movements` record inside `LockService`:

| Event | Store Affected | `Physical` | `Reserved` | `Available` | `Courier` | `In_Transit` | `Awaiting_Insp` | `Damaged` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Purchase Receipt** | Receiving Store | `+Q` | `0` | `+Q` | `0` | `0` | `0` | `0` |
| **Order Confirm (Reserve)** | Fulfillment Store | `0` | `+Q` | `-Q` | `0` | `0` | `0` | `0` |
| **Order Cancel (Pre-Dispatch)** | Fulfillment Store | `0` | `-Q` | `+Q` | `0` | `0` | `0` | `0` |
| **Order Dispatch** | Fulfillment Store | `-Q` | `-Q` | `0` | `+Q` | `0` | `0` | `0` |
| **Delivery Confirmed (`Delivered_Qty = D`)** | Fulfillment Store | `0` | `0` | `0` | `-D` | `0` | `0` | `0` |
| **Delivery Confirmed (`Returned_Qty = R`)** | Fulfillment Store | `0` | `0` | `0` | `-R` | `0` | `+R` | `0` |
| **Return Inspection -> Sellable** | Receiving Store* | `+Q` | `0` | `+Q` | `0` | `0` | `-Q` | `0` |
| **Return Inspection -> Damaged** | Receiving Store* | `0` | `0` | `0` | `0` | `0` | `-Q` | `+Q` |
| **Transfer Dispatch** | Source Store | `-Q` | `0` | `-Q` | `0` | `+Q` | `0` | `0` |
| **Transfer Receive** | Dest Store / Source Transit | `+Q` (Dest) | `0` | `+Q` (Dest) | `0` | `-Q` (Src) | `0` | `0` |
| **Manual Adjustment (+ / -)** | Target Store | `+/-Q` | `0` | `+/-Q` | `0` | `0` | `0` | `0` |

*\*Note on Cross-Store Returns*: If a parcel dispatched from Store A is physically returned to Store B, `Courier_Stock` / `Awaiting_Inspection` closes against the origin `Fulfillment_Store_ID` while the inspected `Sellable` stock is credited to `Receiving_Store_ID` (Store B), with both movements linked to the same `Return_ID`.

---

## 3. Business-Wide Weighted Average Cost (WAC)

1. **Scope**: Weighted Average Cost is calculated **business-wide per `Variant_ID`** (stored on `Variants.Weighted_Avg_Cost`), while individual historical purchase unit costs remain preserved on `Purchase_Items` and `Purchase_Receipt_Items`.
2. **Formula on Purchase Receipt**:
   Let:
   - $Q_{\text{existing}}$ = Sum of (`Physical_Stock` + `Courier_Stock` + `In_Transit_Stock`) across **all stores** for `Variant_ID` immediately before the receipt.
   - $C_{\text{existing}}$ = Current `Variants.Weighted_Avg_Cost`.
   - $Q_{\text{new}}$ = Quantity received in the current `Purchase_Receipt_Item`.
   - $C_{\text{landed}}$ = `Unit_Cost + Allocated_Additional_Expense_Per_Unit`.
   Then:
   $$C_{\text{new}} = \frac{(Q_{\text{existing}} \times C_{\text{existing}}) + (Q_{\text{new}} \times C_{\text{landed}})}{Q_{\text{existing}} + Q_{\text{new}}}$$
   *(If $Q_{\text{existing}} + Q_{\text{new}} \le 0$, $C_{\text{new}} = C_{\text{landed}}$.)*
3. **Rounding**: Rounded to 2 decimal places (`Math.round(val * 100) / 100`).
4. **COGS Snapshot**: When items are delivered, `Order_Items.Unit_Cost_Snapshot` captures `Variants.Weighted_Avg_Cost` at delivery confirmation time so future purchases never retroactively alter historical order profitability.
