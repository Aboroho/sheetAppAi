import {generateBmsId, normalizePhone} from './bmsPhase2Sheets';
import {
  postBalancedJournalInSheet,
  type AccountingLineInput,
  type BmsAccount,
} from './bmsPhase8Sheets';
import {
  appendSheetRow,
  getSheetRows,
  updateSheetRow,
} from './googleSheetsApi';

export const EMPLOYEE_STATUSES = ['Active', 'On Leave', 'Inactive'] as const;
export const ATTENDANCE_STATUSES = [
  'Present',
  'Absent',
  'Late',
  'Leave',
  'Half Day',
] as const;
export const PERMISSION_MODULES = [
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
] as const;

export interface BmsRole {
  rowNumber: number;
  Role_ID: string;
  Role_Name: string;
  Description: string;
}

export interface BmsPermission {
  rowNumber: number;
  Permission_ID: string;
  Role_ID: string;
  Module: string;
  Can_View: boolean;
  Can_Create: boolean;
  Can_Edit: boolean;
  Can_Edit_Locked: boolean;
  Can_Approve: boolean;
  Scope_All_Stores: boolean;
}

export interface BmsEmployee {
  rowNumber: number;
  Employee_ID: string;
  Full_Name: string;
  Phone: string;
  Email: string;
  Primary_Store_ID: string;
  Role_ID: string;
  Base_Salary: number;
  Join_Date: string;
  Status: 'Active' | 'On Leave' | 'Inactive' | string;
}

export interface BmsUser {
  rowNumber: number;
  User_ID: string;
  Employee_ID: string;
  Login_Email: string;
  Active_Store_ID: string;
  Is_Active: boolean;
  Last_Active_At: string;
}

export interface BmsUserRole {
  rowNumber: number;
  User_Role_ID: string;
  User_ID: string;
  Role_ID: string;
  Store_ID: string;
  Is_Active: boolean;
}

export interface BmsAttendance {
  rowNumber: number;
  Attendance_ID: string;
  Employee_ID: string;
  Store_ID: string;
  Date: string;
  Status: 'Present' | 'Absent' | 'Late' | 'Leave' | 'Half Day' | string;
  Check_In: string;
  Check_Out: string;
  Notes: string;
}

export interface BmsSalary {
  rowNumber: number;
  Salary_ID: string;
  Employee_ID: string;
  Month_Key: string;
  Base_Amount: number;
  Advance_Deducted: number;
  Bonus: number;
  Net_Paid: number;
  Payment_Status: 'Advance' | 'Pending' | 'Paid' | string;
  Journal_ID: string;
  Paid_At: string;
}

export interface BmsAuditLogEntry {
  rowNumber: number;
  Audit_ID: string;
  Timestamp: string;
  Actor_Email: string;
  Entity_Type: string;
  Entity_ID: string;
  Action: string;
  Before_JSON: string;
  After_JSON: string;
  Reason: string;
}

export interface BmsPhase9Dataset {
  roles: BmsRole[];
  permissions: BmsPermission[];
  employees: BmsEmployee[];
  users: BmsUser[];
  userRoles: BmsUserRole[];
  attendance: BmsAttendance[];
  salaries: BmsSalary[];
  auditLogs: BmsAuditLogEntry[];
}

export interface ResolvedOperatorContext {
  email: string;
  recognized: boolean;
  isActive: boolean;
  employee: BmsEmployee | null;
  user: BmsUser | null;
  roleIds: string[];
  roleNames: string[];
  activeStoreId: string;
  scopeAllStores: boolean;
  moduleCaps: Record<
    string,
    {
      Can_View: boolean;
      Can_Create: boolean;
      Can_Edit: boolean;
      Can_Edit_Locked: boolean;
      Can_Approve: boolean;
      Scope_All_Stores: boolean;
    }
  >;
}

export interface AppSheetSecurityFilterSpec {
  table: string;
  module: string;
  ruleSummary: string;
  appSheetFormula: string;
}

export const APPSHEET_SECURITY_FILTER_SPECS: AppSheetSecurityFilterSpec[] = [
  {
    table: 'Orders',
    module: 'Orders',
    ruleSummary: 'Users without Scope_All_Stores only sync orders for their Active_Store_ID.',
    appSheetFormula:
      'OR(IN(TRUE, SELECT(Permissions[Scope_All_Stores], AND([Module]="Orders", [Can_View]=TRUE, IN([Role_ID], SELECT(User_Roles[Role_ID], AND([User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID"), [Is_Active]=TRUE)))))), [Fulfillment_Store_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","Active_Store_ID"))',
  },
  {
    table: 'Inventory_Balances',
    module: 'Inventory',
    ruleSummary: 'Restricts store stock visibility to assigned store unless Scope_All_Stores is TRUE.',
    appSheetFormula:
      'OR(IN(TRUE, SELECT(Permissions[Scope_All_Stores], AND([Module]="Inventory", [Can_View]=TRUE, IN([Role_ID], SELECT(User_Roles[Role_ID], AND([User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID"), [Is_Active]=TRUE)))))), [Store_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","Active_Store_ID"))',
  },
  {
    table: 'Employees',
    module: 'Employees',
    ruleSummary: 'HR managers/accountants see all staff; store staff only see their own profile row.',
    appSheetFormula:
      'OR(IN(TRUE, SELECT(Permissions[Can_Approve], AND([Module]="Employees", IN([Role_ID], SELECT(User_Roles[Role_ID], AND([User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID"), [Is_Active]=TRUE)))))), LOWER([Email])=LOWER(USEREMAIL()))',
  },
  {
    table: 'Attendance',
    module: 'Employees',
    ruleSummary: 'Restricts attendance logs to assigned store or employee self-record.',
    appSheetFormula:
      'OR(IN(TRUE, SELECT(Permissions[Scope_All_Stores], AND([Module]="Employees", [Can_View]=TRUE, IN([Role_ID], SELECT(User_Roles[Role_ID], AND([User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID"), [Is_Active]=TRUE)))))), [Store_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","Active_Store_ID"))',
  },
  {
    table: 'Salaries',
    module: 'Employees',
    ruleSummary: 'Salary & advance records visible only to Payroll Approvers or the employee themselves.',
    appSheetFormula:
      'OR(IN(TRUE, SELECT(Permissions[Can_Approve], AND([Module]="Employees", IN([Role_ID], SELECT(User_Roles[Role_ID], AND([User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID"), [Is_Active]=TRUE)))))), [Employee_ID]=LOOKUP(USEREMAIL(),"Employees","Email","Employee_ID"))',
  },
  {
    table: 'Journal_Entries & Expenses',
    module: 'Accounting',
    ruleSummary: 'Accounting tables are hidden completely unless role has Accounting Can_View=TRUE.',
    appSheetFormula:
      'IN(TRUE, SELECT(Permissions[Can_View], AND([Module]="Accounting", IN([Role_ID], SELECT(User_Roles[Role_ID], AND([User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID"), [Is_Active]=TRUE))))))',
  },
];

const EMPLOYEE_HEADERS = [
  'Employee_ID',
  'Full_Name',
  'Phone',
  'Email',
  'Primary_Store_ID',
  'Role_ID',
  'Base_Salary',
  'Join_Date',
  'Status',
];

const USER_HEADERS = [
  'User_ID',
  'Employee_ID',
  'Login_Email',
  'Active_Store_ID',
  'Is_Active',
  'Last_Active_At',
];

const USER_ROLE_HEADERS = [
  'User_Role_ID',
  'User_ID',
  'Role_ID',
  'Store_ID',
  'Is_Active',
];

const PERMISSION_HEADERS = [
  'Permission_ID',
  'Role_ID',
  'Module',
  'Can_View',
  'Can_Create',
  'Can_Edit',
  'Can_Edit_Locked',
  'Can_Approve',
  'Scope_All_Stores',
];

const ATTENDANCE_HEADERS = [
  'Attendance_ID',
  'Employee_ID',
  'Store_ID',
  'Date',
  'Status',
  'Check_In',
  'Check_Out',
  'Notes',
];

const SALARY_HEADERS = [
  'Salary_ID',
  'Employee_ID',
  'Month_Key',
  'Base_Amount',
  'Advance_Deducted',
  'Bonus',
  'Net_Paid',
  'Payment_Status',
  'Journal_ID',
  'Paid_At',
];

const AUDIT_HEADERS = [
  'Audit_ID',
  'Timestamp',
  'Actor_Email',
  'Entity_Type',
  'Entity_ID',
  'Action',
  'Before_JSON',
  'After_JSON',
  'Reason',
];

function asBool(val: string | undefined): boolean {
  return String(val ?? '').trim().toUpperCase() === 'TRUE';
}

function asNum(val: string | undefined): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function appendAuditLog(
  token: string,
  financeSpreadsheetId: string | undefined,
  actorEmail: string,
  entityType: string,
  entityId: string,
  action: string,
  beforeObj: unknown,
  afterObj: unknown,
  reason: string
): Promise<void> {
  if (!financeSpreadsheetId) return;
  await appendSheetRow(token, financeSpreadsheetId, 'Audit_Logs', AUDIT_HEADERS, {
    Audit_ID: generateBmsId('AUD'),
    Timestamp: new Date().toISOString(),
    Actor_Email: actorEmail,
    Entity_Type: entityType,
    Entity_ID: entityId,
    Action: action,
    Before_JSON: beforeObj ? JSON.stringify(beforeObj) : '',
    After_JSON: afterObj ? JSON.stringify(afterObj) : '',
    Reason: reason,
  });
}

export async function loadBmsPhase9Dataset(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId?: string
): Promise<BmsPhase9Dataset> {
  const [roleRes, permRes, empRes, userRes, urRes, attRes, salRes, auditRes] =
    await Promise.all([
      getSheetRows(token, masterSpreadsheetId, 'Roles').catch(() => ({rows: []})),
      getSheetRows(token, masterSpreadsheetId, 'Permissions').catch(() => ({rows: []})),
      getSheetRows(token, masterSpreadsheetId, 'Employees').catch(() => ({rows: []})),
      getSheetRows(token, masterSpreadsheetId, 'Users').catch(() => ({rows: []})),
      getSheetRows(token, masterSpreadsheetId, 'User_Roles').catch(() => ({rows: []})),
      getSheetRows(token, masterSpreadsheetId, 'Attendance').catch(() => ({rows: []})),
      getSheetRows(token, masterSpreadsheetId, 'Salaries').catch(() => ({rows: []})),
      financeSpreadsheetId
        ? getSheetRows(token, financeSpreadsheetId, 'Audit_Logs').catch(() => ({rows: []}))
        : Promise.resolve({rows: []}),
    ]);

  return {
    roles: roleRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Role_ID: r.values.Role_ID ?? '',
      Role_Name: r.values.Role_Name ?? '',
      Description: r.values.Description ?? '',
    })),
    permissions: permRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Permission_ID: r.values.Permission_ID ?? '',
      Role_ID: r.values.Role_ID ?? '',
      Module: r.values.Module ?? '',
      Can_View: asBool(r.values.Can_View),
      Can_Create: asBool(r.values.Can_Create),
      Can_Edit: asBool(r.values.Can_Edit),
      Can_Edit_Locked: asBool(r.values.Can_Edit_Locked),
      Can_Approve: asBool(r.values.Can_Approve),
      Scope_All_Stores: asBool(r.values.Scope_All_Stores),
    })),
    employees: empRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Employee_ID: r.values.Employee_ID ?? '',
      Full_Name: r.values.Full_Name ?? '',
      Phone: r.values.Phone ?? '',
      Email: r.values.Email ?? '',
      Primary_Store_ID: r.values.Primary_Store_ID ?? '',
      Role_ID: r.values.Role_ID ?? '',
      Base_Salary: asNum(r.values.Base_Salary),
      Join_Date: r.values.Join_Date ?? '',
      Status: r.values.Status ?? 'Active',
    })),
    users: userRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      User_ID: r.values.User_ID ?? '',
      Employee_ID: r.values.Employee_ID ?? '',
      Login_Email: r.values.Login_Email ?? '',
      Active_Store_ID: r.values.Active_Store_ID ?? '',
      Is_Active: asBool(r.values.Is_Active),
      Last_Active_At: r.values.Last_Active_At ?? '',
    })),
    userRoles: urRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      User_Role_ID: r.values.User_Role_ID ?? '',
      User_ID: r.values.User_ID ?? '',
      Role_ID: r.values.Role_ID ?? '',
      Store_ID: r.values.Store_ID ?? '',
      Is_Active: asBool(r.values.Is_Active),
    })),
    attendance: attRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Attendance_ID: r.values.Attendance_ID ?? '',
      Employee_ID: r.values.Employee_ID ?? '',
      Store_ID: r.values.Store_ID ?? '',
      Date: r.values.Date ?? '',
      Status: r.values.Status ?? 'Present',
      Check_In: r.values.Check_In ?? '',
      Check_Out: r.values.Check_Out ?? '',
      Notes: r.values.Notes ?? '',
    })),
    salaries: salRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Salary_ID: r.values.Salary_ID ?? '',
      Employee_ID: r.values.Employee_ID ?? '',
      Month_Key: r.values.Month_Key ?? '',
      Base_Amount: asNum(r.values.Base_Amount),
      Advance_Deducted: asNum(r.values.Advance_Deducted),
      Bonus: asNum(r.values.Bonus),
      Net_Paid: asNum(r.values.Net_Paid),
      Payment_Status: r.values.Payment_Status ?? 'Paid',
      Journal_ID: r.values.Journal_ID ?? '',
      Paid_At: r.values.Paid_At ?? '',
    })),
    auditLogs: auditRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Audit_ID: r.values.Audit_ID ?? '',
      Timestamp: r.values.Timestamp ?? '',
      Actor_Email: r.values.Actor_Email ?? '',
      Entity_Type: r.values.Entity_Type ?? '',
      Entity_ID: r.values.Entity_ID ?? '',
      Action: r.values.Action ?? '',
      Before_JSON: r.values.Before_JSON ?? '',
      After_JSON: r.values.After_JSON ?? '',
      Reason: r.values.Reason ?? '',
    })),
  };
}

export function computeOutstandingAdvance(
  salaries: BmsSalary[],
  employeeId: string
): number {
  let issued = 0;
  let deducted = 0;
  for (const s of salaries) {
    if (s.Employee_ID !== employeeId) continue;
    if (s.Payment_Status === 'Advance') {
      issued = round2(issued + s.Net_Paid);
    } else {
      deducted = round2(deducted + s.Advance_Deducted);
    }
  }
  return Math.max(0, round2(issued - deducted));
}

export function resolveEffectiveUserContext(
  actorEmail: string,
  phase9: BmsPhase9Dataset
): ResolvedOperatorContext {
  const email = actorEmail.trim().toLowerCase();
  const user =
    phase9.users.find((u) => u.Login_Email.trim().toLowerCase() === email) ?? null;
  const employee =
    (user
      ? phase9.employees.find((e) => e.Employee_ID === user.Employee_ID)
      : phase9.employees.find((e) => e.Email.trim().toLowerCase() === email)) ?? null;

  const activeUserRoles = user
    ? phase9.userRoles.filter((ur) => ur.User_ID === user.User_ID && ur.Is_Active)
    : [];

  const roleSet = new Set<string>();
  for (const ur of activeUserRoles) {
    if (ur.Role_ID) roleSet.add(ur.Role_ID);
  }
  if (roleSet.size === 0 && employee?.Role_ID) {
    roleSet.add(employee.Role_ID);
  }
  const roleIds = Array.from(roleSet);
  const roleMap = new Map(phase9.roles.map((r) => [r.Role_ID, r.Role_Name]));
  const roleNames = roleIds.map((id) => roleMap.get(id) ?? id);

  const moduleCaps: ResolvedOperatorContext['moduleCaps'] = {};
  let scopeAllStores = false;
  for (const mod of PERMISSION_MODULES) {
    const matching = phase9.permissions.filter(
      (p) => roleIds.includes(p.Role_ID) && p.Module === mod
    );
    const caps = {
      Can_View: matching.some((p) => p.Can_View),
      Can_Create: matching.some((p) => p.Can_Create),
      Can_Edit: matching.some((p) => p.Can_Edit),
      Can_Edit_Locked: matching.some((p) => p.Can_Edit_Locked),
      Can_Approve: matching.some((p) => p.Can_Approve),
      Scope_All_Stores: matching.some((p) => p.Scope_All_Stores),
    };
    if (caps.Scope_All_Stores) scopeAllStores = true;
    moduleCaps[mod] = caps;
  }

  return {
    email,
    recognized: Boolean(user || employee),
    isActive: user ? user.Is_Active : employee ? employee.Status !== 'Inactive' : false,
    employee,
    user,
    roleIds,
    roleNames,
    activeStoreId: user?.Active_Store_ID || employee?.Primary_Store_ID || '',
    scopeAllStores,
    moduleCaps,
  };
}

function countActiveAdminUsers(phase9: BmsPhase9Dataset): string[] {
  const activeUsers = new Map(
    phase9.users.filter((u) => u.Is_Active).map((u) => [u.User_ID, u])
  );
  const adminIds = new Set<string>();
  for (const ur of phase9.userRoles) {
    if (ur.Is_Active && ur.Role_ID === 'ROL-ADMIN' && activeUsers.has(ur.User_ID)) {
      adminIds.add(ur.User_ID);
    }
  }
  for (const e of phase9.employees) {
    if (e.Role_ID === 'ROL-ADMIN' && e.Status !== 'Inactive') {
      const u = phase9.users.find((x) => x.Employee_ID === e.Employee_ID && x.Is_Active);
      if (u) adminIds.add(u.User_ID);
    }
  }
  return Array.from(adminIds);
}

export async function saveBmsEmployeeInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string | undefined,
  actorEmail: string,
  payload: {
    Employee_ID?: string;
    rowNumber?: number;
    Full_Name: string;
    Phone: string;
    Email: string;
    Primary_Store_ID: string;
    Role_ID: string;
    Base_Salary: number;
    Join_Date: string;
    Status: string;
  }
): Promise<{employeeId: string; userId: string}> {
  const fullName = payload.Full_Name.trim();
  const phone = normalizePhone(payload.Phone);
  const email = payload.Email.trim().toLowerCase();
  const storeId = payload.Primary_Store_ID.trim();
  const roleId = payload.Role_ID.trim();
  const baseSalary = round2(payload.Base_Salary);
  const joinDate = payload.Join_Date.trim() || new Date().toISOString().slice(0, 10);
  const status = payload.Status.trim() || 'Active';

  if (!fullName) throw new Error('Employee Full Name is required.');
  if (!phone || phone.length < 10) throw new Error('Valid Phone number is required.');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Valid login Email is required.');
  }
  if (!storeId) throw new Error('Primary Store assignment is required.');
  if (!roleId) throw new Error('Role assignment is required.');
  if (baseSalary < 0) throw new Error('Base Salary cannot be negative.');

  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const isEdit = Boolean(payload.Employee_ID && payload.rowNumber);

  const dupPhone = phase9.employees.find(
    (e) =>
      normalizePhone(e.Phone) === phone &&
      (!isEdit || e.Employee_ID !== payload.Employee_ID)
  );
  if (dupPhone) {
    throw new Error(
      `Phone "${phone}" is already registered to ${dupPhone.Full_Name} (${dupPhone.Employee_ID}).`
    );
  }

  const dupEmail = phase9.employees.find(
    (e) =>
      e.Email.trim().toLowerCase() === email &&
      (!isEdit || e.Employee_ID !== payload.Employee_ID)
  );
  if (dupEmail) {
    throw new Error(
      `Login email "${email}" is already assigned to ${dupEmail.Full_Name} (${dupEmail.Employee_ID}).`
    );
  }

  const now = new Date().toISOString();

  if (isEdit && payload.Employee_ID && payload.rowNumber) {
    const existing = phase9.employees.find(
      (e) => e.Employee_ID === payload.Employee_ID
    );
    if (!existing) throw new Error(`Employee not found: ${payload.Employee_ID}`);
    const linkedUser = phase9.users.find(
      (u) => u.Employee_ID === existing.Employee_ID
    );

    if (
      existing.Role_ID === 'ROL-ADMIN' &&
      (roleId !== 'ROL-ADMIN' || status === 'Inactive') &&
      linkedUser
    ) {
      const admins = countActiveAdminUsers(phase9);
      if (admins.length <= 1 && admins.includes(linkedUser.User_ID)) {
        throw new Error(
          'Cannot remove or deactivate the sole remaining active Administrator.'
        );
      }
    }

    const updatedEmp = {
      Employee_ID: existing.Employee_ID,
      Full_Name: fullName,
      Phone: phone,
      Email: email,
      Primary_Store_ID: storeId,
      Role_ID: roleId,
      Base_Salary: String(baseSalary),
      Join_Date: joinDate,
      Status: status,
    };

    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'Employees',
      payload.rowNumber,
      EMPLOYEE_HEADERS,
      updatedEmp
    );

    let finalUserId = linkedUser?.User_ID ?? '';
    if (linkedUser) {
      await updateSheetRow(
        token,
        masterSpreadsheetId,
        'Users',
        linkedUser.rowNumber,
        USER_HEADERS,
        {
          User_ID: linkedUser.User_ID,
          Employee_ID: existing.Employee_ID,
          Login_Email: email,
          Active_Store_ID: storeId,
          Is_Active: status !== 'Inactive' ? 'TRUE' : 'FALSE',
          Last_Active_At: now,
        }
      );

      const primaryUr = phase9.userRoles.find(
        (ur) =>
          ur.User_ID === linkedUser.User_ID && ur.Role_ID === existing.Role_ID
      );
      if (primaryUr) {
        await updateSheetRow(
          token,
          masterSpreadsheetId,
          'User_Roles',
          primaryUr.rowNumber,
          USER_ROLE_HEADERS,
          {
            User_Role_ID: primaryUr.User_Role_ID,
            User_ID: linkedUser.User_ID,
            Role_ID: roleId,
            Store_ID: storeId,
            Is_Active: status !== 'Inactive' ? 'TRUE' : 'FALSE',
          }
        );
      } else {
        await appendSheetRow(
          token,
          masterSpreadsheetId,
          'User_Roles',
          USER_ROLE_HEADERS,
          {
            User_Role_ID: generateBmsId('URL'),
            User_ID: linkedUser.User_ID,
            Role_ID: roleId,
            Store_ID: storeId,
            Is_Active: status !== 'Inactive' ? 'TRUE' : 'FALSE',
          }
        );
      }
    } else {
      finalUserId = generateBmsId('USR');
      await appendSheetRow(token, masterSpreadsheetId, 'Users', USER_HEADERS, {
        User_ID: finalUserId,
        Employee_ID: existing.Employee_ID,
        Login_Email: email,
        Active_Store_ID: storeId,
        Is_Active: status !== 'Inactive' ? 'TRUE' : 'FALSE',
        Last_Active_At: now,
      });
      await appendSheetRow(
        token,
        masterSpreadsheetId,
        'User_Roles',
        USER_ROLE_HEADERS,
        {
          User_Role_ID: generateBmsId('URL'),
          User_ID: finalUserId,
          Role_ID: roleId,
          Store_ID: storeId,
          Is_Active: status !== 'Inactive' ? 'TRUE' : 'FALSE',
        }
      );
    }

    await appendAuditLog(
      token,
      financeSpreadsheetId,
      actorEmail,
      'Employee',
      existing.Employee_ID,
      'UPDATE_EMPLOYEE',
      existing,
      updatedEmp,
      'Employee profile updated'
    );

    return {employeeId: existing.Employee_ID, userId: finalUserId};
  }

  // Create new Employee + User + User_Role
  const dupUser = phase9.users.find(
    (u) => u.Login_Email.trim().toLowerCase() === email
  );
  if (dupUser) {
    throw new Error(`Login email "${email}" already exists in Users.`);
  }

  const employeeId = generateBmsId('EMP');
  const userId = generateBmsId('USR');
  const userRoleId = generateBmsId('URL');

  const empRow = {
    Employee_ID: employeeId,
    Full_Name: fullName,
    Phone: phone,
    Email: email,
    Primary_Store_ID: storeId,
    Role_ID: roleId,
    Base_Salary: String(baseSalary),
    Join_Date: joinDate,
    Status: status,
  };

  await appendSheetRow(
    token,
    masterSpreadsheetId,
    'Employees',
    EMPLOYEE_HEADERS,
    empRow
  );
  await appendSheetRow(token, masterSpreadsheetId, 'Users', USER_HEADERS, {
    User_ID: userId,
    Employee_ID: employeeId,
    Login_Email: email,
    Active_Store_ID: storeId,
    Is_Active: status !== 'Inactive' ? 'TRUE' : 'FALSE',
    Last_Active_At: now,
  });
  await appendSheetRow(
    token,
    masterSpreadsheetId,
    'User_Roles',
    USER_ROLE_HEADERS,
    {
      User_Role_ID: userRoleId,
      User_ID: userId,
      Role_ID: roleId,
      Store_ID: storeId,
      Is_Active: status !== 'Inactive' ? 'TRUE' : 'FALSE',
    }
  );

  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'Employee',
    employeeId,
    'CREATE_EMPLOYEE',
    null,
    empRow,
    'Employee profile & login created'
  );

  return {employeeId, userId};
}

export async function setBmsEmployeeStatusInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string | undefined,
  actorEmail: string,
  payload: {
    Employee_ID: string;
    Status: 'Active' | 'On Leave' | 'Inactive';
    Reason: string;
  }
): Promise<void> {
  if (payload.Status === 'Inactive' && !payload.Reason.trim()) {
    throw new Error('A mandatory Reason is required to deactivate an employee.');
  }
  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const emp = phase9.employees.find((e) => e.Employee_ID === payload.Employee_ID);
  if (!emp) throw new Error(`Employee not found: ${payload.Employee_ID}`);
  const linkedUser = phase9.users.find((u) => u.Employee_ID === emp.Employee_ID);

  if (payload.Status === 'Inactive' && emp.Role_ID === 'ROL-ADMIN' && linkedUser) {
    const admins = countActiveAdminUsers(phase9);
    if (admins.length <= 1 && admins.includes(linkedUser.User_ID)) {
      throw new Error('Cannot deactivate the sole remaining active Administrator.');
    }
  }

  await updateSheetRow(
    token,
    masterSpreadsheetId,
    'Employees',
    emp.rowNumber,
    EMPLOYEE_HEADERS,
    {
      Employee_ID: emp.Employee_ID,
      Full_Name: emp.Full_Name,
      Phone: emp.Phone,
      Email: emp.Email,
      Primary_Store_ID: emp.Primary_Store_ID,
      Role_ID: emp.Role_ID,
      Base_Salary: String(emp.Base_Salary),
      Join_Date: emp.Join_Date,
      Status: payload.Status,
    }
  );

  if (linkedUser) {
    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'Users',
      linkedUser.rowNumber,
      USER_HEADERS,
      {
        User_ID: linkedUser.User_ID,
        Employee_ID: linkedUser.Employee_ID,
        Login_Email: linkedUser.Login_Email,
        Active_Store_ID: linkedUser.Active_Store_ID,
        Is_Active: payload.Status !== 'Inactive' ? 'TRUE' : 'FALSE',
        Last_Active_At: new Date().toISOString(),
      }
    );
  }

  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'Employee',
    emp.Employee_ID,
    'CHANGE_STATUS',
    emp,
    {...emp, Status: payload.Status},
    payload.Reason.trim() || `Status changed to ${payload.Status}`
  );
}

export async function assignBmsUserRoleInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string | undefined,
  actorEmail: string,
  payload: {
    Employee_ID: string;
    Role_ID: string;
    Store_ID: string;
    Is_Active: boolean;
    Set_As_Active_Store?: boolean;
  }
): Promise<string> {
  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const emp = phase9.employees.find((e) => e.Employee_ID === payload.Employee_ID);
  if (!emp) throw new Error(`Employee not found: ${payload.Employee_ID}`);
  const user = phase9.users.find((u) => u.Employee_ID === emp.Employee_ID);
  if (!user) throw new Error(`Login record not found for ${emp.Full_Name}`);

  if (!payload.Is_Active && payload.Role_ID === 'ROL-ADMIN') {
    const admins = countActiveAdminUsers(phase9);
    if (admins.length <= 1 && admins.includes(user.User_ID)) {
      throw new Error(
        'Cannot revoke Administrator role from the sole remaining active Administrator.'
      );
    }
  }

  const existing = phase9.userRoles.find(
    (ur) =>
      ur.User_ID === user.User_ID &&
      ur.Role_ID === payload.Role_ID &&
      ur.Store_ID === payload.Store_ID
  );

  let urId = existing?.User_Role_ID ?? '';
  if (existing) {
    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'User_Roles',
      existing.rowNumber,
      USER_ROLE_HEADERS,
      {
        User_Role_ID: existing.User_Role_ID,
        User_ID: existing.User_ID,
        Role_ID: existing.Role_ID,
        Store_ID: existing.Store_ID,
        Is_Active: payload.Is_Active ? 'TRUE' : 'FALSE',
      }
    );
  } else {
    urId = generateBmsId('URL');
    await appendSheetRow(
      token,
      masterSpreadsheetId,
      'User_Roles',
      USER_ROLE_HEADERS,
      {
        User_Role_ID: urId,
        User_ID: user.User_ID,
        Role_ID: payload.Role_ID,
        Store_ID: payload.Store_ID,
        Is_Active: payload.Is_Active ? 'TRUE' : 'FALSE',
      }
    );
  }

  if (payload.Set_As_Active_Store && payload.Store_ID) {
    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'Users',
      user.rowNumber,
      USER_HEADERS,
      {
        User_ID: user.User_ID,
        Employee_ID: user.Employee_ID,
        Login_Email: user.Login_Email,
        Active_Store_ID: payload.Store_ID,
        Is_Active: user.Is_Active ? 'TRUE' : 'FALSE',
        Last_Active_At: new Date().toISOString(),
      }
    );
    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'Employees',
      emp.rowNumber,
      EMPLOYEE_HEADERS,
      {
        Employee_ID: emp.Employee_ID,
        Full_Name: emp.Full_Name,
        Phone: emp.Phone,
        Email: emp.Email,
        Primary_Store_ID: payload.Store_ID,
        Role_ID: emp.Role_ID,
        Base_Salary: String(emp.Base_Salary),
        Join_Date: emp.Join_Date,
        Status: emp.Status,
      }
    );
  }

  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'UserRole',
    urId,
    existing ? 'UPDATE_USER_ROLE' : 'ASSIGN_USER_ROLE',
    existing ?? null,
    payload,
    `Role ${payload.Role_ID} (${payload.Store_ID || 'All Stores'}) ${
      payload.Is_Active ? 'enabled' : 'disabled'
    }`
  );

  return urId;
}

export async function saveBmsPermissionInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string | undefined,
  actorEmail: string,
  payload: {
    Permission_ID?: string;
    rowNumber?: number;
    Role_ID: string;
    Module: string;
    Can_View: boolean;
    Can_Create: boolean;
    Can_Edit: boolean;
    Can_Edit_Locked: boolean;
    Can_Approve: boolean;
    Scope_All_Stores: boolean;
    Reason?: string;
  }
): Promise<string> {
  if (
    payload.Role_ID === 'ROL-ADMIN' &&
    payload.Module === 'Settings' &&
    (!payload.Can_View || !payload.Can_Approve)
  ) {
    throw new Error(
      'Safety lock: Administrator Settings view/approve permissions cannot be disabled.'
    );
  }

  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const existing = phase9.permissions.find(
    (p) =>
      (payload.Permission_ID && p.Permission_ID === payload.Permission_ID) ||
      (p.Role_ID === payload.Role_ID && p.Module === payload.Module)
  );

  const permissionId = existing?.Permission_ID || generateBmsId('PRM');
  const rowObj = {
    Permission_ID: permissionId,
    Role_ID: payload.Role_ID,
    Module: payload.Module,
    Can_View: payload.Can_View ? 'TRUE' : 'FALSE',
    Can_Create: payload.Can_Create ? 'TRUE' : 'FALSE',
    Can_Edit: payload.Can_Edit ? 'TRUE' : 'FALSE',
    Can_Edit_Locked: payload.Can_Edit_Locked ? 'TRUE' : 'FALSE',
    Can_Approve: payload.Can_Approve ? 'TRUE' : 'FALSE',
    Scope_All_Stores: payload.Scope_All_Stores ? 'TRUE' : 'FALSE',
  };

  if (existing) {
    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'Permissions',
      existing.rowNumber,
      PERMISSION_HEADERS,
      rowObj
    );
  } else {
    await appendSheetRow(
      token,
      masterSpreadsheetId,
      'Permissions',
      PERMISSION_HEADERS,
      rowObj
    );
  }

  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'Permission',
    permissionId,
    existing ? 'UPDATE_PERMISSION' : 'CREATE_PERMISSION',
    existing ?? null,
    rowObj,
    payload.Reason?.trim() || `${payload.Role_ID} ${payload.Module} updated`
  );

  return permissionId;
}

export async function recordBmsAttendanceInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string | undefined,
  actorEmail: string,
  payload: {
    Attendance_ID?: string;
    rowNumber?: number;
    Employee_ID: string;
    Store_ID: string;
    Date: string;
    Status: string;
    Check_In: string;
    Check_Out: string;
    Notes: string;
  }
): Promise<string> {
  if (!payload.Employee_ID.trim()) throw new Error('Employee is required.');
  if (!payload.Store_ID.trim()) throw new Error('Store is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.Date.trim())) {
    throw new Error('Attendance Date must be YYYY-MM-DD.');
  }

  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const emp = phase9.employees.find((e) => e.Employee_ID === payload.Employee_ID);
  if (!emp) throw new Error(`Employee not found: ${payload.Employee_ID}`);
  if (emp.Status === 'Inactive') {
    throw new Error('Cannot record attendance for an Inactive employee.');
  }

  const isEdit = Boolean(payload.Attendance_ID && payload.rowNumber);
  if (isEdit && payload.Attendance_ID && payload.rowNumber) {
    const existing = phase9.attendance.find(
      (a) => a.Attendance_ID === payload.Attendance_ID
    );
    const updated = {
      Attendance_ID: payload.Attendance_ID,
      Employee_ID: payload.Employee_ID,
      Store_ID: payload.Store_ID,
      Date: payload.Date.trim(),
      Status: payload.Status,
      Check_In: payload.Check_In.trim(),
      Check_Out: payload.Check_Out.trim(),
      Notes: payload.Notes.trim(),
    };
    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'Attendance',
      payload.rowNumber,
      ATTENDANCE_HEADERS,
      updated
    );
    await appendAuditLog(
      token,
      financeSpreadsheetId,
      actorEmail,
      'Attendance',
      payload.Attendance_ID,
      'UPDATE_ATTENDANCE',
      existing ?? null,
      updated,
      payload.Notes.trim() || `${payload.Status} on ${payload.Date}`
    );
    return payload.Attendance_ID;
  }

  const dup = phase9.attendance.find(
    (a) => a.Employee_ID === payload.Employee_ID && a.Date.slice(0, 10) === payload.Date.trim()
  );
  if (dup) {
    throw new Error(
      `Attendance already logged for ${emp.Full_Name} on ${payload.Date} (${dup.Attendance_ID}). Edit that row instead.`
    );
  }

  const attendanceId = generateBmsId('ATT');
  const rowObj = {
    Attendance_ID: attendanceId,
    Employee_ID: payload.Employee_ID,
    Store_ID: payload.Store_ID,
    Date: payload.Date.trim(),
    Status: payload.Status,
    Check_In: payload.Check_In.trim(),
    Check_Out: payload.Check_Out.trim(),
    Notes: payload.Notes.trim(),
  };

  await appendSheetRow(
    token,
    masterSpreadsheetId,
    'Attendance',
    ATTENDANCE_HEADERS,
    rowObj
  );
  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'Attendance',
    attendanceId,
    'RECORD_ATTENDANCE',
    null,
    rowObj,
    payload.Notes.trim() || `${payload.Status} on ${payload.Date}`
  );
  return attendanceId;
}

export async function recordBmsSalaryAdvanceInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Employee_ID: string;
    Amount: number;
    Payment_Account_ID: string;
    Month_Key: string;
    Entry_Date: string;
    Notes: string;
  },
  existingAccounts?: BmsAccount[]
): Promise<{salaryId: string; journalId: string}> {
  const amount = round2(payload.Amount);
  if (amount <= 0) throw new Error('Advance Amount must be greater than zero.');
  if (!/^\d{4}-\d{2}$/.test(payload.Month_Key.trim())) {
    throw new Error('Month_Key must be YYYY-MM.');
  }

  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const emp = phase9.employees.find((e) => e.Employee_ID === payload.Employee_ID);
  if (!emp) throw new Error(`Employee not found: ${payload.Employee_ID}`);
  if (emp.Status === 'Inactive') {
    throw new Error('Cannot issue salary advance to an Inactive employee.');
  }

  const salaryId = generateBmsId('SAL');
  const {journalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: payload.Entry_Date || new Date().toISOString().slice(0, 10),
      referenceType: 'Salary_Advance',
      referenceId: salaryId,
      description: `Salary advance to ${emp.Full_Name} (${payload.Month_Key})${
        payload.Notes.trim() ? ` — ${payload.Notes.trim()}` : ''
      }`,
      lines: [
        {
          Account_Code: '2100',
          Store_ID: emp.Primary_Store_ID,
          Debit: amount,
          Credit: 0,
          Memo: `Salary advance issued to ${emp.Employee_ID}`,
        },
        {
          Account_ID: payload.Payment_Account_ID,
          Store_ID: emp.Primary_Store_ID,
          Debit: 0,
          Credit: amount,
          Memo: `Cash/Bank disbursement for advance ${salaryId}`,
        },
      ],
    },
    existingAccounts
  );

  const now = new Date().toISOString();
  const salaryRow = {
    Salary_ID: salaryId,
    Employee_ID: emp.Employee_ID,
    Month_Key: payload.Month_Key.trim(),
    Base_Amount: '0',
    Advance_Deducted: '0',
    Bonus: '0',
    Net_Paid: String(amount),
    Payment_Status: 'Advance',
    Journal_ID: journalId,
    Paid_At: now,
  };

  await appendSheetRow(
    token,
    masterSpreadsheetId,
    'Salaries',
    SALARY_HEADERS,
    salaryRow
  );
  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'Salary',
    salaryId,
    'ISSUE_SALARY_ADVANCE',
    null,
    salaryRow,
    payload.Notes.trim() || `Salary advance for ${payload.Month_Key}`
  );

  return {salaryId, journalId};
}

export async function processBmsMonthlySalaryInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Employee_ID: string;
    Month_Key: string;
    Base_Amount: number;
    Bonus: number;
    Advance_Deducted: number;
    Payment_Status: 'Pending' | 'Paid';
    Payment_Account_ID: string;
    Entry_Date: string;
  },
  existingAccounts?: BmsAccount[]
): Promise<{salaryId: string; journalId: string; netPaid: number}> {
  if (!/^\d{4}-\d{2}$/.test(payload.Month_Key.trim())) {
    throw new Error('Month_Key must be YYYY-MM.');
  }
  const baseAmount = round2(payload.Base_Amount);
  const bonus = round2(payload.Bonus);
  const advanceDeducted = round2(payload.Advance_Deducted);
  if (baseAmount < 0 || bonus < 0 || advanceDeducted < 0) {
    throw new Error('Salary amounts cannot be negative.');
  }
  const grossSalary = round2(baseAmount + bonus);
  if (grossSalary <= 0) {
    throw new Error('Gross salary (Base + Bonus) must be greater than zero.');
  }

  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const emp = phase9.employees.find((e) => e.Employee_ID === payload.Employee_ID);
  if (!emp) throw new Error(`Employee not found: ${payload.Employee_ID}`);

  const dup = phase9.salaries.find(
    (s) =>
      s.Employee_ID === emp.Employee_ID &&
      s.Month_Key === payload.Month_Key.trim() &&
      (s.Payment_Status === 'Pending' || s.Payment_Status === 'Paid')
  );
  if (dup) {
    throw new Error(
      `Payroll for ${emp.Full_Name} (${payload.Month_Key}) already exists (${dup.Salary_ID}).`
    );
  }

  const outstanding = computeOutstandingAdvance(phase9.salaries, emp.Employee_ID);
  if (advanceDeducted > outstanding + 0.001) {
    throw new Error(
      `Advance deduction (${advanceDeducted}) exceeds outstanding advance balance (${outstanding}).`
    );
  }
  if (advanceDeducted > grossSalary + 0.001) {
    throw new Error(`Advance deduction cannot exceed Gross Salary (${grossSalary}).`);
  }

  const netPaid = round2(grossSalary - advanceDeducted);
  const salaryId = generateBmsId('SAL');
  const lines: AccountingLineInput[] = [
    {
      Account_Code: '6030',
      Store_ID: emp.Primary_Store_ID,
      Debit: grossSalary,
      Credit: 0,
      Memo: `Payroll expense ${payload.Month_Key} — ${emp.Full_Name}`,
    },
  ];

  if (payload.Payment_Status === 'Paid') {
    if (netPaid > 0 && !payload.Payment_Account_ID) {
      throw new Error('Payment Account is required when settling salary immediately.');
    }
    if (advanceDeducted > 0) {
      lines.push({
        Account_Code: '2100',
        Store_ID: emp.Primary_Store_ID,
        Debit: 0,
        Credit: advanceDeducted,
        Memo: `Recover salary advance for ${payload.Month_Key}`,
      });
    }
    if (netPaid > 0) {
      lines.push({
        Account_ID: payload.Payment_Account_ID,
        Store_ID: emp.Primary_Store_ID,
        Debit: 0,
        Credit: netPaid,
        Memo: `Net salary payout ${salaryId}`,
      });
    }
  } else {
    lines.push({
      Account_Code: '2100',
      Store_ID: emp.Primary_Store_ID,
      Debit: 0,
      Credit: grossSalary,
      Memo: `Accrued salary payable for ${payload.Month_Key}`,
    });
  }

  const {journalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: payload.Entry_Date || new Date().toISOString().slice(0, 10),
      referenceType: 'Salary_Payroll',
      referenceId: salaryId,
      description: `Payroll ${payload.Month_Key} — ${emp.Full_Name} (${payload.Payment_Status})`,
      lines,
    },
    existingAccounts
  );

  const salaryRow = {
    Salary_ID: salaryId,
    Employee_ID: emp.Employee_ID,
    Month_Key: payload.Month_Key.trim(),
    Base_Amount: String(baseAmount),
    Advance_Deducted: String(advanceDeducted),
    Bonus: String(bonus),
    Net_Paid: String(netPaid),
    Payment_Status: payload.Payment_Status,
    Journal_ID: journalId,
    Paid_At: payload.Payment_Status === 'Paid' ? new Date().toISOString() : '',
  };

  await appendSheetRow(
    token,
    masterSpreadsheetId,
    'Salaries',
    SALARY_HEADERS,
    salaryRow
  );
  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'Salary',
    salaryId,
    'PROCESS_SALARY',
    null,
    salaryRow,
    `Payroll ${payload.Month_Key} (${payload.Payment_Status})`
  );

  return {salaryId, journalId, netPaid};
}

export async function payBmsPendingSalaryInSheet(
  token: string,
  masterSpreadsheetId: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Salary_ID: string;
    Payment_Account_ID: string;
    Entry_Date: string;
  },
  existingAccounts?: BmsAccount[]
): Promise<{journalId: string}> {
  const phase9 = await loadBmsPhase9Dataset(token, masterSpreadsheetId, financeSpreadsheetId);
  const sal = phase9.salaries.find((s) => s.Salary_ID === payload.Salary_ID);
  if (!sal) throw new Error(`Salary record not found: ${payload.Salary_ID}`);
  if (sal.Payment_Status !== 'Pending') {
    throw new Error(`Only Pending salary rows can be settled (current: ${sal.Payment_Status}).`);
  }

  const emp = phase9.employees.find((e) => e.Employee_ID === sal.Employee_ID);
  const storeId = emp?.Primary_Store_ID || '';
  let nextJournalId = sal.Journal_ID;

  if (sal.Net_Paid > 0) {
    if (!payload.Payment_Account_ID) {
      throw new Error('Payment Account is required to pay net salary.');
    }
    const res = await postBalancedJournalInSheet(
      token,
      financeSpreadsheetId,
      actorEmail,
      {
        entryDate: payload.Entry_Date || new Date().toISOString().slice(0, 10),
        referenceType: 'Salary_Payment',
        referenceId: sal.Salary_ID,
        description: `Net salary settlement ${sal.Salary_ID}${
          emp ? ` — ${emp.Full_Name}` : ''
        }`,
        lines: [
          {
            Account_Code: '2100',
            Store_ID: storeId,
            Debit: sal.Net_Paid,
            Credit: 0,
            Memo: `Clear accrued payroll payable for ${sal.Salary_ID}`,
          },
          {
            Account_ID: payload.Payment_Account_ID,
            Store_ID: storeId,
            Debit: 0,
            Credit: sal.Net_Paid,
            Memo: `Net salary payout for ${sal.Month_Key}`,
          },
        ],
      },
      existingAccounts
    );
    nextJournalId = res.journalId;
  }

  const paidAt = new Date().toISOString();
  const updated = {
    Salary_ID: sal.Salary_ID,
    Employee_ID: sal.Employee_ID,
    Month_Key: sal.Month_Key,
    Base_Amount: String(sal.Base_Amount),
    Advance_Deducted: String(sal.Advance_Deducted),
    Bonus: String(sal.Bonus),
    Net_Paid: String(sal.Net_Paid),
    Payment_Status: 'Paid',
    Journal_ID: nextJournalId,
    Paid_At: paidAt,
  };

  await updateSheetRow(
    token,
    masterSpreadsheetId,
    'Salaries',
    sal.rowNumber,
    SALARY_HEADERS,
    updated
  );
  await appendAuditLog(
    token,
    financeSpreadsheetId,
    actorEmail,
    'Salary',
    sal.Salary_ID,
    'SETTLE_PENDING_SALARY',
    sal,
    updated,
    `Pending salary ${sal.Month_Key} settled`
  );

  return {journalId: nextJournalId};
}
