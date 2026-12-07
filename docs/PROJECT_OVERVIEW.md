# Project Overview — Women's Shoes & Bags Business Management System

## 1. Purpose & Business Context

This system is an end-to-end retail and omnichannel operations platform built for a **women's shoes and bags business** operating **two independent physical stores** plus online sales channels (**Facebook**, **Website**, **Physical Store**, and **Other**).

It unifies product catalog management, multi-store inventory control, purchasing with weighted average costing, order lifecycle & stock reservations, manual item-level delivery/return/exchange workflows, **Steadfast Courier** parcel booking & payment reconciliation, double-entry accounting, employee operations, and management reporting.

---

## 2. Technology Stack & Separation of Concerns

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Frontend (UI)** | **Google AppSheet** | Forms, detail views, inline child items, dependent dropdowns, barcode/SKU lookup, dashboards, user-initiated actions, and row-level Security Filters. |
| **Database** | **Google Sheets** | Persistent relational tables using immutable string Primary Keys, data validation rules, and sheet-level protection against direct manual edits. |
| **Backend (Logic & API)** | **Google Apps Script** | Authoritative business logic, concurrency locking (`LockService`), idempotency enforcement, weighted average cost calculations, double-entry journal posting, server-side role validation, and Steadfast API integration. |
| **Courier Integration** | **Steadfast API v1** | Single and bulk parcel consignment booking, status tracking, and Payment ID settlement fetching. |

### Architectural Principle
AppSheet never performs critical multi-table mutations (such as reserving inventory, posting accounting journals, or reconciling courier payments) solely through client-side AppSheet actions. All critical state transitions call **Google Apps Script** endpoints protected by `LockService` and idempotency keys.

---

## 3. Core Business Capabilities

1. **Multi-Store Inventory Isolation**: Two independent physical stores maintain separate stock balances (`Physical`, `Reserved`, `Available`, `Courier`, `In-Transit`, `Returned Awaiting Inspection`, `Damaged/Unsellable`). Every order is fulfilled entirely from one store.
2. **Shoes & Bags Variant Catalog**: Shoes support Color + Size variants; bags support Color-only (or optional Size) variants, each with a unique SKU. Historical products are deactivated rather than deleted.
3. **Purchasing & Weighted Average Cost (WAC)**: Supports partial/full receiving across multiple receipts, additional landed costs, and business-wide weighted average cost per variant while preserving historical purchase unit costs.
4. **Order Management & Concurrency-Safe Reservations**: Dynamic multi-line order entry showing real-time store availability, atomic reservation on order creation, release on pre-dispatch cancel, and audited post-dispatch change controls.
5. **Delivery, Returns & Linked Exchanges**: Item-level manual delivery confirmation, separate tracking of courier return status vs. physical store return receiving & inspection, and independent replacement dispatch records for exchanges.
6. **Steadfast Courier & Payment Synchronization**: Duplicate-safe single/bulk booking, separated courier vs. internal statuses, raw API snapshot capture, Payment ID auto-matching against `Order ID`, change detection on re-fetch, and unmatched/adjustment handling.
7. **Double-Entry Accounting**: Balanced `Journal_Entries` and `Journal_Lines` covering revenue, COGS on delivered items only, courier receivables, courier charges (without double-counting), packaging, general expenses, salaries, payables, and owner equity.
8. **Role-Based Access & Auditability**: 7 configurable roles (`Administrator`, `Manager`, `Salesperson`, `Inventory Staff`, `Purchase Manager`, `Courier Staff`, `Accountant`), employee attendance/salaries, and immutable audit/operation logs.

---

## 4. Incremental Implementation Roadmap

1. **Phase 1**: Architecture, Google Sheets database setup, protections, core Apps Script utilities (`LockService`, `Idempotency`, `AuditLogger`).
2. **Phase 2**: Stores, Employees/Roles, Categories, Products, Variants, and Customers.
3. **Phase 3**: Inventory Balances, Movements, Transfers, Adjustments, Suppliers, Purchases, and Purchase Receipts (WAC).
4. **Phase 4**: Orders, Order Items, Status History, and Concurrency-Safe Stock Reservations.
5. **Phase 5**: Item-Level Deliveries, Physical Returns & Inspection, and Linked Exchanges.
6. **Phase 6**: Steadfast Courier Integration (Single/Bulk Booking, Tracking Sync).
7. **Phase 7**: Steadfast Payment ID Synchronization, Snapshots, Re-fetch & Adjustments.
8. **Phase 8**: Double-Entry Accounting, Expenses, Salaries, and Financial Statements.
9. **Phase 9**: Employee Attendance, Leave, Advances, and Fine-Grained Security Filters.
10. **Phase 10**: Executive Dashboards, Reports, End-to-End Testing, and Production Cutover.

---

## 5. Multi-Agent Collaboration Protocol

Every AI agent or developer working on this repository MUST:
1. Read all files in `/docs/` before making architectural or code changes.
2. Never assume prior conversation history—rely exclusively on documented schemas, rules, and `IMPLEMENTATION_STATUS.md`.
3. After completing any task, update `IMPLEMENTATION_STATUS.md`, `CHANGELOG.md`, `NEXT_TASKS.md`, and any impacted specification file (`DATABASE_SCHEMA.md`, `BUSINESS_RULES.md`, etc.).
