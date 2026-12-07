# API Documentation — Steadfast Courier v1 & Internal Apps Script Contract

## 1. Steadfast Courier API v1 (External)

- **Base URL**: `https://portal.packzy.com/api/v1`
- **Authentication Headers** (loaded strictly from `PropertiesService.getScriptProperties()`):
  ```http
  Api-Key: <STEADFAST_API_KEY>
  Secret-Key: <STEADFAST_SECRET_KEY>
  Content-Type: application/json
  Accept: application/json
  ```

### Verified Endpoints

| Operation | Method & Path | Key Request Fields / Params | Key Verified Response Fields |
| :--- | :--- | :--- | :--- |
| **Create Single Order** | `POST /create_order` | `invoice` (`Order_ID`), `recipient_name`, `recipient_phone` (11 digits), `recipient_address`, `cod_amount`, `note` (optional) | `status`, `message`, `consignment`: `{ consignment_id, invoice, tracking_code, status, cod_amount, created_at }` |
| **Create Bulk Orders** | `POST /create_order/bulk-order` | `{ "data": [ { invoice, recipient_name, recipient_phone, recipient_address, cod_amount, note } ] }` | Per-item consignment statuses (`consignment_id`, `invoice`, `tracking_code`, `status` or error) |
| **Track by Consignment ID** | `GET /status_by_cid/{cid}` | Path param `cid` (`Steadfast_Consignment_ID`) | `status`, `delivery_status` |
| **Track by Invoice** | `GET /status_by_invoice/{invoice}` | Path param `invoice` (`Order_ID`) | `status`, `delivery_status` |
| **Track by Tracking Code** | `GET /status_by_trackingcode/{code}` | Path param `code` (`Tracking_Code`) | `status`, `delivery_status` |
| **Check Balance** | `GET /get_balance` | None | `status`, `current_balance` |
| **List Payments** | `GET /payments` | Optional pagination params | Payment summary metadata (`payment_id`, `amount`, `charges`, `total`, `status_label`, `created_at`, `paid_at`) |
| **Get Payment Details** | `GET /payments/{payment_id}` | Path param `payment_id` (`Steadfast_Payment_ID`) | Associated payment metadata & consignment items |
| **Customer Fraud Check** | `GET /fraud_check?phone={phone}` | Query param `phone` | Parcel acceptance/return risk metrics |

> **Implementation Guardrail**: Before hardcoding nested field paths inside `PaymentSyncService.gs` for `GET /payments/{payment_id}`, Phase 7 MUST execute a live test fetch with valid merchant credentials, store the verbatim response in `Courier_Payment_Snapshots.Raw_API_JSON`, and map strictly against the verified live payload keys.

---

## 2. Internal Apps Script Web App Contract (`doPost`)

All AppSheet Automation webhooks and admin companion calls use a unified JSON envelope:

### Request Envelope
```json
{
  "secret": "<WEBHOOK_SHARED_SECRET>",
  "action": "order.confirm",
  "idempotencyKey": "ORD-20260501-A1B2C3-1714560000",
  "actorEmail": "staff@tasnimshoes.com",
  "payload": {}
}
```

### Standard Response Envelope
```json
{
  "ok": true,
  "action": "order.confirm",
  "idempotencyKey": "ORD-20260501-A1B2C3-1714560000",
  "replayed": false,
  "data": {},
  "error": null
}
```

### Action Catalog by Phase
- `order.confirm` — Atomic single-store reservation (`Stock_Reservations` + `Inventory_Balances`)
- `order.edit` — Pre-dispatch or audited post-dispatch order modification
- `order.cancel` — Pre-dispatch reservation release
- `order.dispatch` — Deduct `Physical_Stock` & `Reserved_Stock`, add `Courier_Stock`
- `purchase.receive` — Partial/full purchase receipt + WAC recalculation + Inventory Journal
- `transfer.dispatch` / `transfer.receive` — Inter-store stock movement (`In_Transit_Stock`)
- `delivery.confirm` — Item-level `Delivered_Qty` & `Returned_Qty` + Revenue/COGS Journal
- `return.inspect` — Physical return inspection (`Sellable` -> `Physical_Stock`, `Damaged` -> `Damaged_Stock`)
- `exchange.create` — Linked replacement order creation
- `courier.bookSingle` / `courier.bookBulk` — Duplicate-safe Steadfast consignment booking
- `courier.syncTracking` — Batch status poll for open consignments
- `courier.syncPayment` — Fetch Steadfast `Payment_ID`, snapshot, match orders, reconcile journal
- `accounting.postExpense` / `accounting.postSalary` — Balanced double-entry postings
