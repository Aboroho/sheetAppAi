/**
 * 00_DatabaseBootstrap.gs
 * Phase 1 database provisioning script:
 * 1. Creates the 4 Google Sheets workbooks if their ScriptProperties are not yet set.
 * 2. Ensures every table tab exists with exact row-1 headers, frozen header row, and bold formatting.
 * 3. Protects critical ledger, balance, journal, snapshot, and audit sheets from direct manual edits.
 * 4. Seeds initial Stores, Roles, Permissions, Categories, Accounts (Chart of Accounts),
 *    and the initial Administrator Employee/User record.
 */

function setupDatabaseWorkbooks() {
  const props = PropertiesService.getScriptProperties();
  const workbookTitles = {
    WORKBOOK_MASTER_ID: 'BMS_Master_HR',
    WORKBOOK_INVENTORY_ID: 'BMS_Inventory_Purchasing',
    WORKBOOK_ORDERS_ID: 'BMS_Orders_Fulfillment',
    WORKBOOK_FINANCE_ID: 'BMS_Finance_Courier',
  };

  const workbooks = {};
  Object.keys(workbookTitles).forEach(function (propKey) {
    let ssId = props.getProperty(propKey);
    let ss;
    if (ssId) {
      ss = SpreadsheetApp.openById(ssId);
    } else {
      ss = SpreadsheetApp.create(workbookTitles[propKey]);
      ssId = ss.getId();
      props.setProperty(propKey, ssId);
    }
    workbooks[propKey] = ss;
  });

  // Ensure every schema table exists in its target workbook
  Object.keys(BMS_SCHEMA).forEach(function (tableName) {
    const def = BMS_SCHEMA[tableName];
    const ss = workbooks[def.workbookProp];
    ensureTableSheet_(ss, tableName, def.headers, def.protected);
  });

  // Remove default empty "Sheet1" if other tabs exist
  Object.keys(workbooks).forEach(function (propKey) {
    const ss = workbooks[propKey];
    const defaultSheet = ss.getSheetByName('Sheet1');
    if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
      ss.deleteSheet(defaultSheet);
    }
  });

  seedInitialMasterData_();

  const result = {};
  Object.keys(workbooks).forEach(function (propKey) {
    result[propKey] = {
      id: workbooks[propKey].getId(),
      url: workbooks[propKey].getUrl(),
      name: workbooks[propKey].getName(),
    };
  });

  Logger.log('Database bootstrap complete: %s', JSON.stringify(result));
  return result;
}

function ensureTableSheet_(spreadsheet, tableName, headers, isProtected) {
  let sheet = spreadsheet.getSheetByName(tableName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(tableName);
  }

  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#F1F5F9');
    sheet.setFrozenRows(1);
  }

  if (isProtected) {
    const existingProtections = sheet.getProtections(SpreadsheetApp.ProtectionType.SHEET);
    if (existingProtections.length === 0) {
      const protection = sheet.protect().setDescription('System-managed table: edits allowed via Apps Script only.');
      const me = Session.getEffectiveUser();
      protection.addEditor(me);
      protection.removeEditors(protection.getEditors());
      if (protection.canDomainEdit()) {
        protection.setDomainEdit(false);
      }
    }
  }
}

function seedInitialMasterData_() {
  const now = nowIsoString();

  // 1. Seed 2 Independent Physical Stores
  seedIfEmpty_('Stores', [
    ['STR-01', 'Main Flagship Store', 'S1', 'Store 1 Address — Update in Settings', '01700000001', true, now],
    ['STR-02', 'Branch Store 2', 'S2', 'Store 2 Address — Update in Settings', '01700000002', true, now],
  ]);

  // 2. Seed 7 Standard Roles
  const roles = [
    ['ROL-ADMIN', 'Administrator', 'Full access across all stores, accounting, settings, and locked order overrides'],
    ['ROL-MANAGER', 'Manager', 'Operations oversight across assigned or all stores, approvals, and adjustments'],
    ['ROL-SALES', 'Salesperson', 'Customer lookup, order creation, and pre-dispatch editing in assigned store'],
    ['ROL-INVENTORY', 'Inventory Staff', 'Purchase receiving, transfers, physical return receiving and inspection'],
    ['ROL-PURCHASE', 'Purchase Manager', 'Suppliers, purchase orders, and landed cost entry'],
    ['ROL-COURIER', 'Courier Staff', 'Steadfast booking, parcel dispatch, tracking, and delivery confirmation'],
    ['ROL-ACCOUNTANT', 'Accountant', 'Courier payment sync, double-entry journals, expenses, salaries, and financial reports'],
  ];
  seedIfEmpty_('Roles', roles);

  // 3. Seed Role Permissions Matrix
  const modules = [
    'Products',
    'Inventory',
    'Purchases',
    'Orders',
    'Deliveries',
    'Courier',
    'CourierPayments',
    'Accounting',
    'Employees',
    'Reports',
    'Settings',
  ];
  const permissionRows = [];
  let permCounter = 1;
  roles.forEach(function (r) {
    const roleId = r[0];
    modules.forEach(function (mod) {
      const permId = 'PRM-' + String(permCounter++).padStart(4, '0');
      const isAdmin = roleId === 'ROL-ADMIN';
      const isManager = roleId === 'ROL-MANAGER';
      const isSales = roleId === 'ROL-SALES';
      const isInv = roleId === 'ROL-INVENTORY';
      const isPur = roleId === 'ROL-PURCHASE';
      const isCour = roleId === 'ROL-COURIER';
      const isAcc = roleId === 'ROL-ACCOUNTANT';

      const canView =
        isAdmin ||
        isManager ||
        (isSales && ['Products', 'Inventory', 'Orders', 'Deliveries', 'Reports'].indexOf(mod) !== -1) ||
        (isInv && ['Products', 'Inventory', 'Purchases', 'Deliveries', 'Reports'].indexOf(mod) !== -1) ||
        (isPur && ['Products', 'Inventory', 'Purchases', 'Reports'].indexOf(mod) !== -1) ||
        (isCour && ['Orders', 'Deliveries', 'Courier', 'Reports'].indexOf(mod) !== -1) ||
        (isAcc && ['Purchases', 'Orders', 'CourierPayments', 'Accounting', 'Employees', 'Reports'].indexOf(mod) !== -1);

      const canCreate =
        isAdmin ||
        isManager ||
        (isSales && mod === 'Orders') ||
        (isInv && ['Inventory', 'Purchases', 'Deliveries'].indexOf(mod) !== -1) ||
        (isPur && ['Products', 'Purchases'].indexOf(mod) !== -1) ||
        (isCour && ['Deliveries', 'Courier'].indexOf(mod) !== -1) ||
        (isAcc && ['CourierPayments', 'Accounting', 'Employees'].indexOf(mod) !== -1);

      const canEdit = canCreate || (isAdmin || isManager);
      const canEditLocked = isAdmin || (isManager && mod === 'Orders');
      const canApprove = isAdmin || isManager || (isAcc && ['CourierPayments', 'Accounting'].indexOf(mod) !== -1);
      const scopeAllStores = isAdmin || isManager || isPur || isAcc;

      permissionRows.push([
        permId,
        roleId,
        mod,
        canView,
        canCreate,
        canEdit,
        canEditLocked,
        canApprove,
        scopeAllStores,
      ]);
    });
  });
  seedIfEmpty_('Permissions', permissionRows);

  // 4. Seed Initial Admin Employee & User (Script Owner)
  const ownerEmail = Session.getEffectiveUser().getEmail() || 'admin@tasnimshoes.com';
  seedIfEmpty_('Employees', [
    ['EMP-0001', 'System Administrator', '01700000000', ownerEmail, 'STR-01', 'ROL-ADMIN', 0, now.slice(0, 10), 'Active'],
  ]);
  seedIfEmpty_('Users', [
    ['USR-0001', 'EMP-0001', ownerEmail, 'STR-01', true, now],
  ]);
  seedIfEmpty_('User_Roles', [
    ['URL-0001', 'USR-0001', 'ROL-ADMIN', '', true],
  ]);

  // 5. Seed Default Women's Shoes & Bags Categories
  seedIfEmpty_('Categories', [
    ['CAT-HEELS', 'Heels', 'Shoes', true, true],
    ['CAT-FLATS', 'Flats & Sandals', 'Shoes', true, true],
    ['CAT-SNEAKERS', 'Sneakers', 'Shoes', true, true],
    ['CAT-TOTE', 'Tote Bags', 'Bags', false, true],
    ['CAT-CROSSBODY', 'Crossbody & Shoulder Bags', 'Bags', false, true],
    ['CAT-CLUTCH', 'Clutches & Evening Bags', 'Bags', false, true],
  ]);

  // 6. Seed Chart of Accounts
  seedIfEmpty_('Accounts', [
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
  ]);
}

function seedIfEmpty_(tableName, rows) {
  if (!rows || rows.length === 0) return;
  const sheet = getTableSheet_(tableName);
  if (sheet.getLastRow() > 1) return;
  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}
