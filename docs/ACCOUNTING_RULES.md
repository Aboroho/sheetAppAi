# Accounting Rules & Double-Entry Ledger Specification

## 1. Core Accounting Principles
1. **Strict Double-Entry Invariant**: Every `Journal_Entries` record MUST have `SUM(Journal_Lines.Debit) === SUM(Journal_Lines.Credit)` (within `0.00` tolerance) before being written to Google Sheets.
2. **Immutability**: Posted `Journal_Entries` are never deleted or silently edited. Corrections are posted as reversing entries or explicit adjustment journals linked to the original `Journal_ID`.
3. **Delivered-Only COGS**: Only confirmed `Delivered_Qty` contributes to Cost of Goods Sold (`COGS`). Returned or canceled items never inflate COGS.
4. **No Courier Charge Double-Counting**: Courier delivery/return charges are recognized once—either upon settlement in `Courier_Payments` or accrued with exact reversal on settlement—using a single authoritative posting rule (documented below).

---

## 2. Profit Formula

For every settled/delivered order:

$$\text{Basic Order Profit} = \text{Amount Received from Courier} - \text{Delivered Product Cost} - \text{Packaging Charge}$$

Where:
- **Amount Received from Courier**: Net COD cash remitted by Steadfast for that order (or Store Cash/Card collected for in-store POS sales). Note: If Steadfast deducts delivery/return fees from COD before payout, `Amount Received from Courier` equals `Collected_Amount - Courier_Delivery_Fee - Courier_Return_Fee - Courier_Other_Deductions` (net settlement), OR gross revenue minus courier expense—yielding the exact same net profit without double-counting courier fees.
- **Delivered Product Cost**: $\sum (\text{Order\_Item.Delivered\_Qty} \times \text{Order\_Item.Unit\_Cost\_Snapshot})$.
- **Packaging Charge**: `Orders.Packaging_Charge` (box, dust bag, bubble wrap, tape allocated to the order).

---

## 3. Standard Chart of Accounts (`Accounts`)

| Code | Account Name | Type | Normal Balance |
| :--- | :--- | :--- | :--- |
| `1010` | Cash in Hand — Store 1 | Asset | Debit |
| `1011` | Cash in Hand — Store 2 | Asset | Debit |
| `1020` | Bank Account (Primary) | Asset | Debit |
| `1100` | Courier Receivable — Steadfast | Asset | Debit |
| `1200` | Inventory Asset | Asset | Debit |
| `2010` | Accounts Payable — Suppliers | Liability | Credit |
| `2100` | Salaries & Advances Payable | Liability | Credit |
| `3010` | Owner Capital / Investment | Equity | Credit |
| `3020` | Owner Withdrawals / Drawings | Equity | Debit |
| `4010` | Sales Revenue | Revenue | Credit |
| `4020` | Shipping Fee Collected from Customers | Revenue | Credit |
| `5010` | Cost of Goods Sold (COGS) | COGS | Debit |
| `5020` | Inventory Shrinkage & Damaged Write-Off | Expense | Debit |
| `6010` | Courier Delivery & Return Charges | Expense | Debit |
| `6020` | Packaging Materials & Supplies | Expense | Debit |
| `6030` | Salaries & Wages Expense | Expense | Debit |
| `6040` | Store Rent & Utilities | Expense | Debit |
| `6050` | Marketing & Facebook Ads | Expense | Debit |
| `6090` | General Operating Expenses | Expense | Debit |

---

## 4. Standard Automated Journal Templates

### A. Purchase Receipt (`PurchaseService`)
- **Dr** `1200 Inventory Asset` = `Received_Qty * Landed_Unit_Cost`
- **Cr** `2010 Accounts Payable — Suppliers` = `Received_Qty * Landed_Unit_Cost`
*(When supplier is paid from Cash/Bank: **Dr** `2010 Accounts Payable`, **Cr** `1020 Bank` / `1010 Cash`.)*

### B. Delivery Confirmation — Courier Order (`DeliveryReturnService`)
For confirmed `Delivered_Qty` (proportional delivered value `Delivered_Net_COD` + `Packaging_Charge`):
1. **Revenue & Receivable**:
   - **Dr** `1100 Courier Receivable — Steadfast` = `Delivered_Receivable_Amount`
   - **Cr** `4010 Sales Revenue` = `Delivered_Items_Net_Revenue`
   - **Cr** `4020 Shipping Fee Collected` = `Shipping_Charge` (if delivered)
2. **Cost of Goods Sold (Delivered Qty ONLY)**:
   - **Dr** `5010 Cost of Goods Sold (COGS)` = `SUM(Delivered_Qty * Unit_Cost_Snapshot)`
   - **Cr** `1200 Inventory Asset` = `SUM(Delivered_Qty * Unit_Cost_Snapshot)`
3. **Packaging Charge Allocation**:
   - **Dr** `6020 Packaging Materials & Supplies` = `Orders.Packaging_Charge`
   - **Cr** `1200 Inventory Asset` / `1010 Cash` (or `2020 Packaging Accrued Expense`) = `Orders.Packaging_Charge` *(depending on whether packaging stock is tracked or expensed)*.

### C. Delivery Confirmation — Physical Store POS Sale
- **Dr** `1010/1011 Cash in Hand` (or `1020 Bank`) = `Collected_Total`
- **Cr** `4010 Sales Revenue` = `Collected_Total`
- Plus COGS entry (`Dr 5010 COGS`, `Cr 1200 Inventory Asset`) for `Delivered_Qty`.

### D. Steadfast Payment Synchronization (`PaymentSyncService`)
To **prevent double-counting courier charges**, courier fees are recorded **once** at Payment Settlement (or reversed if previously estimated):
- **Dr** `1020 Bank Account` = `Net_Payable_Amount` (cash settled by Steadfast)
- **Dr** `6010 Courier Delivery & Return Charges` = `Total_Delivery_Charges + Total_Return_Charges + Other_Deductions`
- **Cr** `1100 Courier Receivable — Steadfast` = `Gross_Collected`
*(If `Gross_Collected` differs from previously accrued `1100 Courier Receivable` due to partial/return COD variance, an explicit reconciliation line posts the variance against `4010 Sales Revenue` / `Courier_Payment_Adjustments` so `1100` zeroes out cleanly per settled order.)*

### E. Damaged Return Inspection Write-Off
- **Dr** `5020 Inventory Shrinkage & Damaged Write-Off` = `Damaged_Qty * Unit_Cost_Snapshot`
- **Cr** `1200 Inventory Asset` = `Damaged_Qty * Unit_Cost_Snapshot`

### F. General Expenses, Salaries & Owner Equity
- **General Expense**: **Dr** `60xx Expense`, **Cr** `1010/1011/1020 Cash or Bank`
- **Salary Payment**: **Dr** `6030 Salaries & Wages Expense`, **Cr** `1020 Bank / Cash` (net of any Employee Advance asset/payable)
- **Owner Investment**: **Dr** `1020 Bank`, **Cr** `3010 Owner Capital`
- **Owner Withdrawal**: **Dr** `3020 Owner Withdrawals`, **Cr** `1020 Bank`
