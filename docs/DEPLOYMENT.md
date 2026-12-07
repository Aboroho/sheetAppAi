# Deployment & Environment Setup Guide

## 1. Google Workspace & Google Sheets Provisioning
1. Create a dedicated Google Workspace folder `BMS_Production` (and `BMS_Staging` for testing).
2. Create the 4 workbooks defined in `DATABASE_SCHEMA.md`:
   - `BMS_Master_HR`
   - `BMS_Inventory_Purchasing`
   - `BMS_Orders_Fulfillment`
   - `BMS_Finance_Courier`
3. Run the Phase 1 bootstrap script (`setupDatabaseWorkbooks()`) to create all tabs, exact row-1 headers, data validation dropdowns, and seed initial `Stores`, `Roles`, `Permissions`, and `Accounts` (Chart of Accounts).
4. Apply Google Sheets **Sheet & Range Protection** on all ledger, balance, journal, snapshot, and audit tabs restricting edits exclusively to the Apps Script automation owner account.

---

## 2. Google Apps Script Deployment
1. Create the Apps Script project (bound to `BMS_Orders_Fulfillment` or standalone in `BMS_Production`).
2. Configure **Script Properties** (`Project Settings > Script Properties`):
   - `STEADFAST_API_KEY`: Merchant API key from Steadfast dashboard
   - `STEADFAST_SECRET_KEY`: Merchant secret key from Steadfast dashboard
   - `WEBHOOK_SHARED_SECRET`: High-entropy random secret shared with AppSheet Automation
   - `WORKBOOK_MASTER_ID`, `WORKBOOK_INVENTORY_ID`, `WORKBOOK_ORDERS_ID`, `WORKBOOK_FINANCE_ID`
3. Deploy as **Web App** (`Execute as: Me`, `Who has access: Anyone` with strict `WEBHOOK_SHARED_SECRET` verification inside `doPost(e)`) and/or connect directly via AppSheet **Call a script** integration.
4. Configure Time-Driven Triggers:
   - `syncActiveCourierTracking` — Every 30 minutes
   - `verifyDailyAccountingAndStockInvariants` — Daily at 23:30

---

## 3. Google AppSheet Deployment
1. Connect all 4 Google Sheets workbooks as Data Sources in AppSheet.
2. Configure table keys (`_ID` columns), Refs, `IsAPartOf` parent-child links, Security Filters, and Update Modes (`Read-Only` on protected ledgers).
3. Wire AppSheet Automation Bots for order confirmation, purchase receiving, dispatch, delivery/return inspection, Steadfast booking, and Payment ID sync.
4. Deploy AppSheet app to users by `Email` mapped in `Users` and `User_Roles`.
