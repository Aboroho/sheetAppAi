import configGs from '../../apps-script/00_Config.gs?raw';
import bootstrapGs from '../../apps-script/00_DatabaseBootstrap.gs?raw';
import lockManagerGs from '../../apps-script/01_LockManager.gs?raw';
import idempotencyGs from '../../apps-script/02_IdempotencyService.gs?raw';
import authGuardGs from '../../apps-script/03_AuthGuard.gs?raw';
import repositoryGs from '../../apps-script/04_SheetsRepository.gs?raw';
import auditLoggerGs from '../../apps-script/05_AuditLogger.gs?raw';
import inventoryGs from '../../apps-script/06_InventoryService.gs?raw';
import purchaseGs from '../../apps-script/07_PurchaseService.gs?raw';
import orderGs from '../../apps-script/08_OrderService.gs?raw';
import deliveryReturnGs from '../../apps-script/09_DeliveryReturnService.gs?raw';
import courierGs from '../../apps-script/10_SteadfastCourierService.gs?raw';
import paymentSyncGs from '../../apps-script/11_PaymentSyncService.gs?raw';
import accountingGs from '../../apps-script/12_AccountingService.gs?raw';
import routerGs from '../../apps-script/13_Router.gs?raw';
import catalogGs from '../../apps-script/14_CatalogService.gs?raw';
import customerGs from '../../apps-script/15_CustomerService.gs?raw';
import employeeGs from '../../apps-script/16_EmployeeService.gs?raw';
import testRunnerGs from '../../apps-script/99_TestRunner.gs?raw';
import {AuthExpiredError, getSpreadsheetMetadata} from './googleSheetsApi';
import type {SpreadsheetMetadata} from '../types/appsheet';

export type BmsWorkbookKey =
  | 'BMS_Master_HR'
  | 'BMS_Inventory_Purchasing'
  | 'BMS_Orders_Fulfillment'
  | 'BMS_Finance_Courier';

export interface BmsTableSpec {
  name: string;
  protected: boolean;
  headers: string[];
}

export interface BmsWorkbookSpec {
  key: BmsWorkbookKey;
  title: string;
  description: string;
  tables: BmsTableSpec[];
}

export const BMS_APPS_SCRIPT_MODULES = [
  {name: '00_Config.gs', summary: 'Schema registry, prefixes, enums & ScriptProperties keys', code: configGs},
  {name: '00_DatabaseBootstrap.gs', summary: '4-workbook creator, sheet protections & seed data', code: bootstrapGs},
  {name: '01_LockManager.gs', summary: 'LockService atomic execution wrapper', code: lockManagerGs},
  {name: '02_IdempotencyService.gs', summary: 'Operation_Logs duplicate-prevention guard', code: idempotencyGs},
  {name: '03_AuthGuard.gs', summary: 'Role, capability & store-scope authorization', code: authGuardGs},
  {name: '04_SheetsRepository.gs', summary: 'Header-mapped batch Sheets I/O & ID generator', code: repositoryGs},
  {name: '05_AuditLogger.gs', summary: 'Immutable before/after Audit_Logs writer', code: auditLoggerGs},
  {name: '06_InventoryService.gs', summary: '7-bucket store balances, movements ledger, inter-store transfers & adjustments', code: inventoryGs},
  {name: '07_PurchaseService.gs', summary: 'Suppliers, purchases, landed expenses, partial/full receipts & business-wide WAC', code: purchaseGs},
  {name: '08_OrderService.gs', summary: 'Single-store orders, atomic stock reservations, pre/post-dispatch edit controls & dispatch', code: orderGs},
  {name: '09_DeliveryReturnService.gs', summary: 'Item-level deliveries, physical return receiving & inspection, and linked exchanges', code: deliveryReturnGs},
  {name: '10_SteadfastCourierService.gs', summary: 'Steadfast API v1 single/bulk booking, duplicate guard, tracking & return tracking sync', code: courierGs},
  {name: '11_PaymentSyncService.gs', summary: 'Steadfast payment ID sync, raw snapshot hashing, change detection, matched/unmatched reconciliation & adjustments', code: paymentSyncGs},
  {name: '12_AccountingService.gs', summary: 'Double-entry journals, expenses, supplier/equity/cash transfers, delivered-only COGS, order profit, P&L & Balance Sheet', code: accountingGs},
  {name: '13_Router.gs', summary: 'doGet/doPost Web App endpoint with secret verification', code: routerGs},
  {name: '14_CatalogService.gs', summary: 'Products, Variants, Shoe/Bag rules, SKU check & soft deactivation', code: catalogGs},
  {name: '15_CustomerService.gs', summary: 'Customer phone normalization, duplicate guard & order history', code: customerGs},
  {name: '16_EmployeeService.gs', summary: 'Employee profiles, Users/User_Roles, configurable Permissions, Attendance, Salaries & Advances, Activity History', code: employeeGs},
  {name: '99_TestRunner.gs', summary: 'Phase 1–9 automated verification test suites', code: testRunnerGs},
];

export const BMS_WORKBOOKS: BmsWorkbookSpec[] = [
  {
    key: 'BMS_Master_HR',
    title: 'BMS_Master_HR',
    description: 'Stores, RBAC roles/permissions, employees, categories, products, variants, customers & HR',
    tables: [
      {name: 'Stores', protected: true, headers: ['Store_ID', 'Store_Name', 'Store_Code', 'Address', 'Phone', 'Is_Active', 'Created_At']},
      {name: 'Roles', protected: true, headers: ['Role_ID', 'Role_Name', 'Description']},
      {name: 'Permissions', protected: true, headers: ['Permission_ID', 'Role_ID', 'Module', 'Can_View', 'Can_Create', 'Can_Edit', 'Can_Edit_Locked', 'Can_Approve', 'Scope_All_Stores']},
      {name: 'Employees', protected: false, headers: ['Employee_ID', 'Full_Name', 'Phone', 'Email', 'Primary_Store_ID', 'Role_ID', 'Base_Salary', 'Join_Date', 'Status']},
      {name: 'Users', protected: true, headers: ['User_ID', 'Employee_ID', 'Login_Email', 'Active_Store_ID', 'Is_Active', 'Last_Active_At']},
      {name: 'User_Roles', protected: true, headers: ['User_Role_ID', 'User_ID', 'Role_ID', 'Store_ID', 'Is_Active']},
      {name: 'Categories', protected: false, headers: ['Category_ID', 'Category_Name', 'Product_Type', 'Requires_Size', 'Is_Active']},
      {name: 'Products', protected: false, headers: ['Product_ID', 'Category_ID', 'Product_Name', 'Brand_Line', 'Default_Selling_Price', 'Image_URL', 'Description', 'Is_Active', 'Has_Transactions', 'Created_At']},
      {name: 'Variants', protected: false, headers: ['Variant_ID', 'Product_ID', 'SKU', 'Color', 'Size', 'Selling_Price', 'Weighted_Avg_Cost', 'Reorder_Level', 'Image_URL', 'Is_Active']},
      {name: 'Customers', protected: false, headers: ['Customer_ID', 'Customer_Name', 'Phone', 'Alt_Phone', 'Address', 'District', 'Area', 'Notes', 'Created_At']},
      {name: 'Attendance', protected: false, headers: ['Attendance_ID', 'Employee_ID', 'Store_ID', 'Date', 'Status', 'Check_In', 'Check_Out', 'Notes']},
      {name: 'Salaries', protected: true, headers: ['Salary_ID', 'Employee_ID', 'Month_Key', 'Base_Amount', 'Advance_Deducted', 'Bonus', 'Net_Paid', 'Payment_Status', 'Journal_ID', 'Paid_At']},
    ],
  },
  {
    key: 'BMS_Inventory_Purchasing',
    title: 'BMS_Inventory_Purchasing',
    description: '7-bucket store inventory balances, stock movements, reservations, transfers, suppliers & purchases',
    tables: [
      {name: 'Inventory_Balances', protected: true, headers: ['Balance_ID', 'Store_ID', 'Variant_ID', 'Physical_Stock', 'Reserved_Stock', 'Available_Stock', 'Courier_Stock', 'In_Transit_Stock', 'Returned_Awaiting_Inspection', 'Damaged_Stock', 'Last_Movement_ID', 'Updated_At']},
      {name: 'Stock_Movements', protected: true, headers: ['Movement_ID', 'Timestamp', 'Store_ID', 'Variant_ID', 'Movement_Type', 'Quantity', 'Bucket_From', 'Bucket_To', 'Unit_Cost', 'Reference_Type', 'Reference_ID', 'Actor_Email', 'Notes']},
      {name: 'Stock_Reservations', protected: true, headers: ['Reservation_ID', 'Order_ID', 'Order_Item_ID', 'Store_ID', 'Variant_ID', 'Quantity', 'Status', 'Created_At', 'Updated_At']},
      {name: 'Stock_Transfers', protected: false, headers: ['Transfer_ID', 'Source_Store_ID', 'Destination_Store_ID', 'Status', 'Dispatched_By', 'Dispatched_At', 'Received_By', 'Received_At', 'Notes']},
      {name: 'Stock_Transfer_Items', protected: false, headers: ['Transfer_Item_ID', 'Transfer_ID', 'Variant_ID', 'Quantity_Sent', 'Quantity_Received']},
      {name: 'Inventory_Adjustments', protected: true, headers: ['Adjustment_ID', 'Store_ID', 'Variant_ID', 'Adjustment_Type', 'Quantity', 'Reason', 'Approved_By', 'Created_By', 'Created_At']},
      {name: 'Suppliers', protected: false, headers: ['Supplier_ID', 'Supplier_Name', 'Phone', 'Address', 'Notes', 'Is_Active']},
      {name: 'Purchases', protected: false, headers: ['Purchase_ID', 'Supplier_ID', 'Receiving_Store_ID', 'Purchase_Date', 'Additional_Expense', 'Subtotal_Cost', 'Total_Cost', 'Paid_Amount', 'Payment_Status', 'Receipt_Status', 'Created_By', 'Notes']},
      {name: 'Purchase_Items', protected: false, headers: ['Purchase_Item_ID', 'Purchase_ID', 'Variant_ID', 'Ordered_Qty', 'Received_Qty', 'Unit_Cost', 'Allocated_Expense_Per_Unit', 'Landed_Unit_Cost']},
      {name: 'Purchase_Receipts', protected: true, headers: ['Receipt_ID', 'Purchase_ID', 'Receiving_Store_ID', 'Receipt_Date', 'Received_By', 'Notes']},
      {name: 'Purchase_Receipt_Items', protected: true, headers: ['Receipt_Item_ID', 'Receipt_ID', 'Purchase_Item_ID', 'Variant_ID', 'Quantity_Received', 'Unit_Cost_Snapshot']},
    ],
  },
  {
    key: 'BMS_Orders_Fulfillment',
    title: 'BMS_Orders_Fulfillment',
    description: 'Orders, line items, status history, manual deliveries, return inspections & linked exchanges',
    tables: [
      {name: 'Orders', protected: false, headers: ['Order_ID', 'Customer_ID', 'Order_Source', 'Fulfillment_Store_ID', 'Salesperson_ID', 'Order_Date', 'Order_Status', 'Items_Subtotal', 'Order_Discount', 'Packaging_Charge', 'Shipping_Charge', 'Grand_Total', 'Payment_Status', 'Courier_Collected_Amount', 'Courier_Delivery_Fee', 'Courier_Return_Fee', 'Courier_Other_Deductions', 'Courier_Net_Payable', 'Steadfast_Payment_ID', 'Is_Exchange_Order', 'Original_Order_ID', 'Notes']},
      {name: 'Order_Items', protected: false, headers: ['Order_Item_ID', 'Order_ID', 'Product_ID', 'Variant_ID', 'SKU', 'Quantity', 'Selling_Price', 'Line_Discount', 'Subtotal', 'Unit_Cost_Snapshot', 'Delivered_Qty', 'Returned_Qty']},
      {name: 'Order_Status_History', protected: true, headers: ['History_ID', 'Order_ID', 'From_Status', 'To_Status', 'Changed_By', 'Changed_At', 'Reason']},
      {name: 'Deliveries', protected: true, headers: ['Delivery_ID', 'Order_ID', 'Confirmed_By', 'Confirmed_At', 'Delivery_Outcome', 'Notes']},
      {name: 'Delivery_Items', protected: true, headers: ['Delivery_Item_ID', 'Delivery_ID', 'Order_Item_ID', 'Variant_ID', 'Delivered_Qty', 'Returned_Qty']},
      {name: 'Returns', protected: true, headers: ['Return_ID', 'Order_ID', 'Delivery_ID', 'Receiving_Store_ID', 'Received_By', 'Received_At', 'Inspected_By', 'Inspected_At', 'Status', 'Notes']},
      {name: 'Return_Items', protected: true, headers: ['Return_Item_ID', 'Return_ID', 'Order_Item_ID', 'Variant_ID', 'Quantity', 'Condition', 'Inspection_Result']},
      {name: 'Exchanges', protected: true, headers: ['Exchange_ID', 'Original_Order_ID', 'Return_ID', 'Replacement_Order_ID', 'Fulfillment_Store_ID', 'Price_Difference', 'Status', 'Created_By', 'Created_At', 'Notes']},
    ],
  },
  {
    key: 'BMS_Finance_Courier',
    title: 'BMS_Finance_Courier',
    description: 'Steadfast bookings, payment sync snapshots, Chart of Accounts, double-entry journals, expenses & logs',
    tables: [
      {name: 'Courier_Bookings', protected: true, headers: ['Booking_ID', 'Order_ID', 'Steadfast_Consignment_ID', 'Tracking_Code', 'Invoice', 'COD_Amount', 'Courier_Status', 'Booking_Status', 'Error_Message', 'Booked_By', 'Booked_At', 'Last_Synced_At']},
      {name: 'Courier_Tracking_History', protected: true, headers: ['Tracking_Log_ID', 'Booking_ID', 'Order_ID', 'Courier_Status', 'Raw_Payload_JSON', 'Checked_At']},
      {name: 'Courier_Payments', protected: true, headers: ['Payment_Record_ID', 'Steadfast_Payment_ID', 'Payment_Date', 'Status', 'Gross_Collected', 'Total_Delivery_Charges', 'Total_Return_Charges', 'Total_Other_Deductions', 'Net_Payable_Amount', 'Matched_Count', 'Unmatched_Count', 'Last_Fetched_At', 'Synced_By']},
      {name: 'Courier_Payment_Orders', protected: true, headers: ['Payment_Order_ID', 'Payment_Record_ID', 'Steadfast_Payment_ID', 'Consignment_ID', 'External_Invoice', 'Matched_Order_ID', 'Match_Status', 'Collected_Amount', 'Delivery_Charge', 'Return_Charge', 'Other_Deduction', 'Net_Amount', 'Updated_At']},
      {name: 'Courier_Payment_Snapshots', protected: true, headers: ['Snapshot_ID', 'Payment_Record_ID', 'Steadfast_Payment_ID', 'Fetched_At', 'Payload_Hash', 'Has_Changes', 'Diff_Summary', 'Raw_API_JSON']},
      {name: 'Courier_Payment_Adjustments', protected: true, headers: ['Adjustment_ID', 'Payment_Record_ID', 'Order_ID', 'Amount', 'Adjustment_Type', 'Reason', 'Created_By', 'Created_At']},
      {name: 'Accounts', protected: true, headers: ['Account_ID', 'Account_Code', 'Account_Name', 'Account_Type', 'Normal_Balance', 'Is_Active']},
      {name: 'Journal_Entries', protected: true, headers: ['Journal_ID', 'Entry_Date', 'Reference_Type', 'Reference_ID', 'Description', 'Total_Debit', 'Total_Credit', 'Status', 'Created_By', 'Created_At']},
      {name: 'Journal_Lines', protected: true, headers: ['Line_ID', 'Journal_ID', 'Account_ID', 'Store_ID', 'Debit', 'Credit', 'Memo']},
      {name: 'Expenses', protected: false, headers: ['Expense_ID', 'Store_ID', 'Expense_Date', 'Category', 'Amount', 'Payment_Account_ID', 'Description', 'Journal_ID', 'Recorded_By']},
      {name: 'Audit_Logs', protected: true, headers: ['Audit_ID', 'Timestamp', 'Actor_Email', 'Entity_Type', 'Entity_ID', 'Action', 'Before_JSON', 'After_JSON', 'Reason']},
      {name: 'Operation_Logs', protected: true, headers: ['Op_ID', 'Idempotency_Key', 'Action_Name', 'Actor_Email', 'Status', 'Result_JSON', 'Error_Message', 'Created_At', 'Completed_At']},
    ],
  },
];

function buildSeedRowsForWorkbook(
  key: BmsWorkbookKey,
  ownerEmail: string
): Record<string, (string | number | boolean)[][]> {
  const now = new Date().toISOString();
  if (key === 'BMS_Master_HR') {
    const roles = [
      ['ROL-ADMIN', 'Administrator', 'Full access across all stores, accounting, settings, and locked order overrides'],
      ['ROL-MANAGER', 'Manager', 'Operations oversight across assigned or all stores, approvals, and adjustments'],
      ['ROL-SALES', 'Salesperson', 'Customer lookup, order creation, and pre-dispatch editing in assigned store'],
      ['ROL-INVENTORY', 'Inventory Staff', 'Purchase receiving, transfers, physical return receiving and inspection'],
      ['ROL-PURCHASE', 'Purchase Manager', 'Suppliers, purchase orders, and landed cost entry'],
      ['ROL-COURIER', 'Courier Staff', 'Steadfast booking, parcel dispatch, tracking, and delivery confirmation'],
      ['ROL-ACCOUNTANT', 'Accountant', 'Courier payment sync, double-entry journals, expenses, salaries, and financial reports'],
    ];

    const modules = [
      'Products', 'Inventory', 'Purchases', 'Orders', 'Deliveries',
      'Courier', 'CourierPayments', 'Accounting', 'Employees', 'Reports', 'Settings',
    ];
    const permRows: (string | boolean)[][] = [];
    let idx = 1;
    for (const r of roles) {
      const roleId = r[0];
      for (const mod of modules) {
        const permId = `PRM-${String(idx++).padStart(4, '0')}`;
        const isAdmin = roleId === 'ROL-ADMIN';
        const isManager = roleId === 'ROL-MANAGER';
        const isSales = roleId === 'ROL-SALES';
        const isInv = roleId === 'ROL-INVENTORY';
        const isPur = roleId === 'ROL-PURCHASE';
        const isCour = roleId === 'ROL-COURIER';
        const isAcc = roleId === 'ROL-ACCOUNTANT';

        const canView =
          isAdmin || isManager ||
          (isSales && ['Products', 'Inventory', 'Orders', 'Deliveries', 'Reports'].includes(mod)) ||
          (isInv && ['Products', 'Inventory', 'Purchases', 'Deliveries', 'Reports'].includes(mod)) ||
          (isPur && ['Products', 'Inventory', 'Purchases', 'Reports'].includes(mod)) ||
          (isCour && ['Orders', 'Deliveries', 'Courier', 'Reports'].includes(mod)) ||
          (isAcc && ['Purchases', 'Orders', 'CourierPayments', 'Accounting', 'Employees', 'Reports'].includes(mod));

        const canCreate =
          isAdmin || isManager ||
          (isSales && mod === 'Orders') ||
          (isInv && ['Inventory', 'Purchases', 'Deliveries'].includes(mod)) ||
          (isPur && ['Products', 'Purchases'].includes(mod)) ||
          (isCour && ['Deliveries', 'Courier'].includes(mod)) ||
          (isAcc && ['CourierPayments', 'Accounting', 'Employees'].includes(mod));

        const canEdit = canCreate || isAdmin || isManager;
        const canEditLocked = isAdmin || (isManager && mod === 'Orders');
        const canApprove = isAdmin || isManager || (isAcc && ['CourierPayments', 'Accounting'].includes(mod));
        const scopeAll = isAdmin || isManager || isPur || isAcc;

        permRows.push([permId, roleId, mod, canView, canCreate, canEdit, canEditLocked, canApprove, scopeAll]);
      }
    }

    const email = ownerEmail || 'admin@tasnimshoes.com';
    return {
      Stores: [
        ['STR-01', 'Main Flagship Store', 'S1', 'Store 1 Address — Update in Settings', '01700000001', true, now],
        ['STR-02', 'Branch Store 2', 'S2', 'Store 2 Address — Update in Settings', '01700000002', true, now],
      ],
      Roles: roles,
      Permissions: permRows,
      Employees: [
        ['EMP-0001', 'System Administrator', '01700000000', email, 'STR-01', 'ROL-ADMIN', 0, now.slice(0, 10), 'Active'],
      ],
      Users: [['USR-0001', 'EMP-0001', email, 'STR-01', true, now]],
      User_Roles: [['URL-0001', 'USR-0001', 'ROL-ADMIN', '', true]],
      Categories: [
        ['CAT-HEELS', 'Heels', 'Shoes', true, true],
        ['CAT-FLATS', 'Flats & Sandals', 'Shoes', true, true],
        ['CAT-SNEAKERS', 'Sneakers', 'Shoes', true, true],
        ['CAT-TOTE', 'Tote Bags', 'Bags', false, true],
        ['CAT-CROSSBODY', 'Crossbody & Shoulder Bags', 'Bags', false, true],
        ['CAT-CLUTCH', 'Clutches & Evening Bags', 'Bags', false, true],
      ],
    };
  }

  if (key === 'BMS_Finance_Courier') {
    return {
      Accounts: [
        ['ACC-1010', '1010', 'Cash in Hand — Store 1', 'Asset', 'Debit', true],
        ['ACC-1011', '1011', 'Cash in Hand — Store 2', 'Asset', 'Debit', true],
        ['ACC-1020', '1020', 'Bank Account (Primary)', 'Asset', 'Debit', true],
        ['ACC-1100', '1100', 'Courier Receivable — Steadfast', 'Asset', 'Debit', true],
        ['ACC-1200', '1200', 'Inventory Asset', 'Asset', 'Debit', true],
        ['ACC-2010', '2010', 'Accounts Payable — Suppliers', 'Liability', 'Credit', true],
        ['ACC-2100', '2100', 'Salaries & Advances Payable', 'Liability', 'Credit', true],
        ['ACC-3010', '3010', 'Owner Capital / Investment', 'Equity', 'Credit', true],
        ['ACC-3020', '3020', 'Owner Withdrawals / Drawings', 'Equity', 'Debit', true],
        ['ACC-4010', '4010', 'Sales Revenue', 'Revenue', 'Credit', true],
        ['ACC-4020', '4020', 'Shipping Fee Collected from Customers', 'Revenue', 'Credit', true],
        ['ACC-5010', '5010', 'Cost of Goods Sold (COGS)', 'COGS', 'Debit', true],
        ['ACC-5020', '5020', 'Inventory Shrinkage & Damaged Write-Off', 'Expense', 'Debit', true],
        ['ACC-6010', '6010', 'Courier Delivery & Return Charges', 'Expense', 'Debit', true],
        ['ACC-6020', '6020', 'Packaging Materials & Supplies', 'Expense', 'Debit', true],
        ['ACC-6030', '6030', 'Salaries & Wages Expense', 'Expense', 'Debit', true],
        ['ACC-6040', '6040', 'Store Rent & Utilities', 'Expense', 'Debit', true],
        ['ACC-6050', '6050', 'Marketing & Facebook Ads', 'Expense', 'Debit', true],
        ['ACC-6090', '6090', 'General Operating Expenses', 'Expense', 'Debit', true],
      ],
    };
  }

  return {};
}

export async function provisionBmsWorkbook(
  token: string,
  workbookKey: BmsWorkbookKey,
  ownerEmail: string
): Promise<SpreadsheetMetadata> {
  const spec = BMS_WORKBOOKS.find((w) => w.key === workbookKey);
  if (!spec) {
    throw new Error(`Unknown workbook key: ${workbookKey}`);
  }

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {title: spec.title},
      sheets: spec.tables.map((t) => ({
        properties: {
          title: t.name,
          gridProperties: {frozenRowCount: 1},
        },
      })),
    }),
  });

  if (createRes.status === 401) throw new AuthExpiredError();
  const created = await createRes.json();
  if (!createRes.ok) {
    throw new Error(created?.error?.message || `Failed to create ${spec.title}`);
  }

  const spreadsheetId = created.spreadsheetId as string;
  const seedMap = buildSeedRowsForWorkbook(workbookKey, ownerEmail);

  const valueRanges = spec.tables.map((table) => {
    const escaped = table.name.replace(/'/g, "''");
    const seedRows = seedMap[table.name] ?? [];
    return {
      range: `'${escaped}'!A1`,
      values: [table.headers, ...seedRows],
    };
  });

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: valueRanges,
      }),
    }
  );

  if (batchRes.status === 401) throw new AuthExpiredError();
  const batchData = await batchRes.json();
  if (!batchRes.ok) {
    throw new Error(
      batchData?.error?.message || `Created ${spec.title}, but failed to populate headers.`
    );
  }

  return getSpreadsheetMetadata(token, spreadsheetId);
}
