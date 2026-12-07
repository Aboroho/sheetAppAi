/**
 * 16_EmployeeService.gs
 * Phase 9: Employee Profiles, Individual Login Identification, Store Assignments,
 * Configurable Roles & Permissions, Attendance & Leave, Salaries & Advances
 * (integrated with Double-Entry Accounting), Activity History, and AppSheet Security Filters.
 */

const VALID_EMPLOYEE_STATUSES = ['Active', 'On Leave', 'Inactive'];
const VALID_ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late', 'Leave', 'Half Day'];
const VALID_PERMISSION_MODULES = [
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

function empRound_(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function empNum_(val) {
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

function empNormalizeEmail_(raw) {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmailFormat_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function countActiveAdministrators_() {
  const users = getTableRecords_('Users').map(function (r) { return r.record; });
  const userRoles = getTableRecords_('User_Roles').map(function (r) { return r.record; });
  const employees = getTableRecords_('Employees').map(function (r) { return r.record; });

  const activeUserIds = {};
  users.forEach(function (u) {
    if (isTruthy_(u.Is_Active)) {
      activeUserIds[String(u.User_ID)] = u;
    }
  });

  const activeAdminUsers = {};
  userRoles.forEach(function (ur) {
    if (
      isTruthy_(ur.Is_Active) &&
      String(ur.Role_ID) === 'ROL-ADMIN' &&
      activeUserIds[String(ur.User_ID)]
    ) {
      activeAdminUsers[String(ur.User_ID)] = true;
    }
  });

  employees.forEach(function (e) {
    if (String(e.Role_ID) === 'ROL-ADMIN' && String(e.Status) !== 'Inactive') {
      const linkedUser = users.find(function (u) {
        return String(u.Employee_ID) === String(e.Employee_ID) && isTruthy_(u.Is_Active);
      });
      if (linkedUser) {
        activeAdminUsers[String(linkedUser.User_ID)] = true;
      }
    }
  });

  return Object.keys(activeAdminUsers);
}

/**
 * Create or update an Employee profile, syncing Users & primary User_Roles rows.
 */
function saveEmployee(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Employee_ID);
  const storeId = String((payload && payload.Primary_Store_ID) || '').trim();
  assertPermission(actorEmail, 'Employees', isEdit ? 'edit' : 'create', storeId || undefined);

  const fullName = String((payload && payload.Full_Name) || '').trim();
  const phone = normalizePhone_(payload && payload.Phone);
  const email = empNormalizeEmail_(payload && payload.Email);
  const roleId = String((payload && payload.Role_ID) || '').trim();
  const baseSalary = empRound_(empNum_(payload && payload.Base_Salary));
  const joinDate = String((payload && payload.Join_Date) || nowIsoString().slice(0, 10)).trim();
  const status = String((payload && payload.Status) || 'Active').trim();

  if (!fullName) throw new Error('Full_Name is required.');
  if (!phone || phone.length < 10) {
    throw new Error('A valid Phone number is required.');
  }
  if (!email || !isValidEmailFormat_(email)) {
    throw new Error('A valid Google Workspace login Email is required.');
  }
  if (!storeId) throw new Error('Primary_Store_ID is required.');
  if (!roleId) throw new Error('Role_ID is required.');
  if (baseSalary < 0) throw new Error('Base_Salary cannot be negative.');
  if (VALID_EMPLOYEE_STATUSES.indexOf(status) === -1) {
    throw new Error('Invalid Employee Status: ' + status);
  }

  return executeIdempotent(idempotencyKey, 'employee.save', actorEmail, function () {
    const storeRow = findRowByKey_('Stores', 'Store_ID', storeId);
    if (!storeRow) throw new Error('Store not found: ' + storeId);
    const roleRow = findRowByKey_('Roles', 'Role_ID', roleId);
    if (!roleRow) throw new Error('Role not found: ' + roleId);

    const employees = getTableRecords_('Employees');
    const users = getTableRecords_('Users');
    const userRoles = getTableRecords_('User_Roles');

    const dupPhone = employees.find(function (e) {
      return (
        normalizePhone_(e.record.Phone) === phone &&
        (!isEdit || String(e.record.Employee_ID) !== String(payload.Employee_ID))
      );
    });
    if (dupPhone) {
      throw new Error(
        'Phone "' + phone + '" is already assigned to ' + dupPhone.record.Full_Name + ' (' + dupPhone.record.Employee_ID + ').'
      );
    }

    const dupEmail = employees.find(function (e) {
      return (
        empNormalizeEmail_(e.record.Email) === email &&
        (!isEdit || String(e.record.Employee_ID) !== String(payload.Employee_ID))
      );
    });
    if (dupEmail) {
      throw new Error(
        'Email "' + email + '" is already assigned to ' + dupEmail.record.Full_Name + ' (' + dupEmail.record.Employee_ID + ').'
      );
    }

    if (isEdit) {
      const empId = String(payload.Employee_ID).trim();
      const existing = employees.find(function (e) {
        return String(e.record.Employee_ID) === empId;
      });
      if (!existing) throw new Error('Employee not found: ' + empId);

      // Only Administrators may promote/edit an Administrator record
      if (String(existing.record.Role_ID) === 'ROL-ADMIN' || roleId === 'ROL-ADMIN') {
        assertPermission(actorEmail, 'Settings', 'approve');
      }

      const linkedUser = users.find(function (u) {
        return String(u.record.Employee_ID) === empId;
      });
      if (
        String(existing.record.Role_ID) === 'ROL-ADMIN' &&
        (roleId !== 'ROL-ADMIN' || status === 'Inactive') &&
        linkedUser
      ) {
        const admins = countActiveAdministrators_();
        if (admins.length <= 1 && admins.indexOf(String(linkedUser.record.User_ID)) !== -1) {
          throw new Error('Cannot remove or deactivate the sole remaining active Administrator.');
        }
      }

      const before = Object.assign({}, existing.record);
      const patch = {
        Full_Name: fullName,
        Phone: phone,
        Email: email,
        Primary_Store_ID: storeId,
        Role_ID: roleId,
        Base_Salary: baseSalary,
        Join_Date: joinDate,
        Status: status,
      };
      updateRowByIndex_('Employees', existing.rowIndex, patch);
      const after = Object.assign({}, before, patch);

      let syncedUser = linkedUser ? linkedUser.record : null;
      if (linkedUser) {
        const userPatch = {
          Login_Email: email,
          Active_Store_ID: storeId,
          Is_Active: status !== 'Inactive',
          Last_Active_At: nowIsoString(),
        };
        updateRowByIndex_('Users', linkedUser.rowIndex, userPatch);
        syncedUser = Object.assign({}, linkedUser.record, userPatch);

        // Sync primary role assignment if role, store, or active state changed
        const prevPrimaryUr = userRoles.find(function (ur) {
          return (
            String(ur.record.User_ID) === String(linkedUser.record.User_ID) &&
            String(ur.record.Role_ID) === String(before.Role_ID)
          );
        });
        if (prevPrimaryUr) {
          updateRowByIndex_('User_Roles', prevPrimaryUr.rowIndex, {
            Role_ID: roleId,
            Store_ID: storeId,
            Is_Active: status !== 'Inactive',
          });
        } else {
          appendRowObject_('User_Roles', {
            User_Role_ID: generateId(BMS_CONFIG.ID_PREFIXES.USER_ROLE),
            User_ID: linkedUser.record.User_ID,
            Role_ID: roleId,
            Store_ID: storeId,
            Is_Active: status !== 'Inactive',
          });
        }
      } else {
        const userId = generateId(BMS_CONFIG.ID_PREFIXES.USER);
        syncedUser = {
          User_ID: userId,
          Employee_ID: empId,
          Login_Email: email,
          Active_Store_ID: storeId,
          Is_Active: status !== 'Inactive',
          Last_Active_At: nowIsoString(),
        };
        appendRowObject_('Users', syncedUser);
        appendRowObject_('User_Roles', {
          User_Role_ID: generateId(BMS_CONFIG.ID_PREFIXES.USER_ROLE),
          User_ID: userId,
          Role_ID: roleId,
          Store_ID: storeId,
          Is_Active: status !== 'Inactive',
        });
      }

      logAudit(actorEmail, 'Employee', empId, 'UPDATE_EMPLOYEE', before, after, 'Employee profile updated');
      return {employee: after, user: syncedUser};
    }

    // Creating a new employee
    if (roleId === 'ROL-ADMIN') {
      assertPermission(actorEmail, 'Settings', 'approve');
    }

    const dupUserEmail = users.find(function (u) {
      return empNormalizeEmail_(u.record.Login_Email) === email;
    });
    if (dupUserEmail) {
      throw new Error('Login email "' + email + '" already exists in Users table.');
    }

    const employeeId = generateId(BMS_CONFIG.ID_PREFIXES.EMPLOYEE);
    const empRecord = {
      Employee_ID: employeeId,
      Full_Name: fullName,
      Phone: phone,
      Email: email,
      Primary_Store_ID: storeId,
      Role_ID: roleId,
      Base_Salary: baseSalary,
      Join_Date: joinDate,
      Status: status,
    };
    appendRowObject_('Employees', empRecord);

    const userId = generateId(BMS_CONFIG.ID_PREFIXES.USER);
    const userRecord = {
      User_ID: userId,
      Employee_ID: employeeId,
      Login_Email: email,
      Active_Store_ID: storeId,
      Is_Active: status !== 'Inactive',
      Last_Active_At: nowIsoString(),
    };
    appendRowObject_('Users', userRecord);

    const userRoleRecord = {
      User_Role_ID: generateId(BMS_CONFIG.ID_PREFIXES.USER_ROLE),
      User_ID: userId,
      Role_ID: roleId,
      Store_ID: storeId,
      Is_Active: status !== 'Inactive',
    };
    appendRowObject_('User_Roles', userRoleRecord);

    logAudit(actorEmail, 'Employee', employeeId, 'CREATE_EMPLOYEE', null, empRecord, 'Employee profile & login provisioned');
    return {employee: empRecord, user: userRecord, userRole: userRoleRecord};
  });
}

/**
 * Activate, place on leave, or deactivate an employee & linked login account.
 */
function setEmployeeStatus(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Employees', 'approve');
  const employeeId = String((payload && payload.Employee_ID) || '').trim();
  const nextStatus = String((payload && payload.Status) || '').trim();
  const reason = String((payload && payload.Reason) || '').trim();

  if (!employeeId) throw new Error('Employee_ID is required.');
  if (VALID_EMPLOYEE_STATUSES.indexOf(nextStatus) === -1) {
    throw new Error('Invalid Status: ' + nextStatus);
  }
  if (nextStatus === 'Inactive' && !reason) {
    throw new Error('A mandatory Reason is required to deactivate an employee.');
  }

  return executeIdempotent(idempotencyKey, 'employee.setStatus', actorEmail, function () {
    const empRow = findRowByKey_('Employees', 'Employee_ID', employeeId);
    if (!empRow) throw new Error('Employee not found: ' + employeeId);

    const users = getTableRecords_('Users');
    const linkedUser = users.find(function (u) {
      return String(u.record.Employee_ID) === employeeId;
    });

    if (nextStatus === 'Inactive' && String(empRow.record.Role_ID) === 'ROL-ADMIN' && linkedUser) {
      const admins = countActiveAdministrators_();
      if (admins.length <= 1 && admins.indexOf(String(linkedUser.record.User_ID)) !== -1) {
        throw new Error('Cannot deactivate the sole remaining active Administrator.');
      }
    }

    const before = Object.assign({}, empRow.record);
    updateRowByIndex_('Employees', empRow.rowIndex, {Status: nextStatus});
    if (linkedUser) {
      updateRowByIndex_('Users', linkedUser.rowIndex, {
        Is_Active: nextStatus !== 'Inactive',
        Last_Active_At: nowIsoString(),
      });
    }

    const after = Object.assign({}, before, {Status: nextStatus});
    logAudit(
      actorEmail,
      'Employee',
      employeeId,
      'CHANGE_STATUS',
      before,
      after,
      reason || 'Status updated to ' + nextStatus
    );
    return after;
  });
}

/**
 * Assign additional Role / Store scope override in User_Roles & sync Users.Active_Store_ID.
 */
function assignUserRole(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Employees', 'approve');
  const employeeId = String((payload && payload.Employee_ID) || '').trim();
  const roleId = String((payload && payload.Role_ID) || '').trim();
  const storeId = String((payload && payload.Store_ID) || '').trim();
  const isActive = payload && payload.Is_Active !== undefined ? isTruthy_(payload.Is_Active) : true;
  const setAsActiveStore = Boolean(payload && payload.Set_As_Active_Store);

  if (!employeeId) throw new Error('Employee_ID is required.');
  if (!roleId) throw new Error('Role_ID is required.');
  if (roleId === 'ROL-ADMIN') {
    assertPermission(actorEmail, 'Settings', 'approve');
  }

  return executeIdempotent(idempotencyKey, 'employee.assignRole', actorEmail, function () {
    const empRow = findRowByKey_('Employees', 'Employee_ID', employeeId);
    if (!empRow) throw new Error('Employee not found: ' + employeeId);
    const roleRow = findRowByKey_('Roles', 'Role_ID', roleId);
    if (!roleRow) throw new Error('Role not found: ' + roleId);
    if (storeId) {
      const stRow = findRowByKey_('Stores', 'Store_ID', storeId);
      if (!stRow) throw new Error('Store not found: ' + storeId);
    }

    const users = getTableRecords_('Users');
    const userRow = users.find(function (u) {
      return String(u.record.Employee_ID) === employeeId;
    });
    if (!userRow) throw new Error('User login record not found for ' + employeeId);

    const userRoles = getTableRecords_('User_Roles');
    const existingUr = userRoles.find(function (ur) {
      return (
        String(ur.record.User_ID) === String(userRow.record.User_ID) &&
        String(ur.record.Role_ID) === roleId &&
        String(ur.record.Store_ID || '') === storeId
      );
    });

    if (!isActive && roleId === 'ROL-ADMIN') {
      const admins = countActiveAdministrators_();
      if (admins.length <= 1 && admins.indexOf(String(userRow.record.User_ID)) !== -1) {
        throw new Error('Cannot revoke Administrator role from the sole remaining active Administrator.');
      }
    }

    let savedUr;
    if (existingUr) {
      const beforeUr = Object.assign({}, existingUr.record);
      updateRowByIndex_('User_Roles', existingUr.rowIndex, {Is_Active: isActive});
      savedUr = Object.assign({}, beforeUr, {Is_Active: isActive});
      logAudit(actorEmail, 'UserRole', savedUr.User_Role_ID, 'UPDATE_USER_ROLE', beforeUr, savedUr, 'Role assignment updated');
    } else {
      savedUr = {
        User_Role_ID: generateId(BMS_CONFIG.ID_PREFIXES.USER_ROLE),
        User_ID: userRow.record.User_ID,
        Role_ID: roleId,
        Store_ID: storeId,
        Is_Active: isActive,
      };
      appendRowObject_('User_Roles', savedUr);
      logAudit(actorEmail, 'UserRole', savedUr.User_Role_ID, 'ASSIGN_USER_ROLE', null, savedUr, 'Role assigned');
    }

    if (setAsActiveStore && storeId) {
      updateRowByIndex_('Users', userRow.rowIndex, {Active_Store_ID: storeId});
      updateRowByIndex_('Employees', empRow.rowIndex, {Primary_Store_ID: storeId});
    }

    return savedUr;
  });
}

/**
 * Configure Role × Module Permissions matrix (Administrator only).
 */
function saveRolePermission(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Settings', 'approve');

  const roleId = String((payload && payload.Role_ID) || '').trim();
  const mod = String((payload && payload.Module) || '').trim();
  if (!roleId) throw new Error('Role_ID is required.');
  if (VALID_PERMISSION_MODULES.indexOf(mod) === -1) {
    throw new Error('Invalid Module: ' + mod);
  }

  const canView = isTruthy_(payload.Can_View);
  const canCreate = isTruthy_(payload.Can_Create);
  const canEdit = isTruthy_(payload.Can_Edit);
  const canEditLocked = isTruthy_(payload.Can_Edit_Locked);
  const canApprove = isTruthy_(payload.Can_Approve);
  const scopeAllStores = isTruthy_(payload.Scope_All_Stores);
  const reason = String((payload && payload.Reason) || 'Role permission updated').trim();

  if (roleId === 'ROL-ADMIN' && mod === 'Settings' && (!canView || !canApprove)) {
    throw new Error('Safety lock: Administrator Settings view/approve permissions cannot be disabled.');
  }

  return executeIdempotent(idempotencyKey, 'employee.savePermission', actorEmail, function () {
    const roleRow = findRowByKey_('Roles', 'Role_ID', roleId);
    if (!roleRow) throw new Error('Role not found: ' + roleId);

    const perms = getTableRecords_('Permissions');
    const existing = perms.find(function (p) {
      return (
        (payload.Permission_ID && String(p.record.Permission_ID) === String(payload.Permission_ID)) ||
        (String(p.record.Role_ID) === roleId && String(p.record.Module) === mod)
      );
    });

    const patch = {
      Can_View: canView,
      Can_Create: canCreate,
      Can_Edit: canEdit,
      Can_Edit_Locked: canEditLocked,
      Can_Approve: canApprove,
      Scope_All_Stores: scopeAllStores,
    };

    if (existing) {
      const before = Object.assign({}, existing.record);
      updateRowByIndex_('Permissions', existing.rowIndex, patch);
      const after = Object.assign({}, before, patch);
      logAudit(actorEmail, 'Permission', after.Permission_ID, 'UPDATE_PERMISSION', before, after, reason);
      return after;
    }

    const created = Object.assign(
      {
        Permission_ID: generateId(BMS_CONFIG.ID_PREFIXES.PERMISSION),
        Role_ID: roleId,
        Module: mod,
      },
      patch
    );
    appendRowObject_('Permissions', created);
    logAudit(actorEmail, 'Permission', created.Permission_ID, 'CREATE_PERMISSION', null, created, reason);
    return created;
  });
}

/**
 * Record daily employee attendance or leave (duplicate-safe per Employee_ID + Date on create).
 */
function recordAttendance(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Attendance_ID);
  const storeId = String((payload && payload.Store_ID) || '').trim();
  assertPermission(actorEmail, 'Employees', isEdit ? 'edit' : 'create', storeId || undefined);

  const employeeId = String((payload && payload.Employee_ID) || '').trim();
  const dateStr = String((payload && payload.Date) || nowIsoString().slice(0, 10)).slice(0, 10);
  const status = String((payload && payload.Status) || 'Present').trim();
  const checkIn = String((payload && payload.Check_In) || '').trim();
  const checkOut = String((payload && payload.Check_Out) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();

  if (!employeeId) throw new Error('Employee_ID is required.');
  if (!storeId) throw new Error('Store_ID is required.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('Attendance Date must be YYYY-MM-DD.');
  }
  if (VALID_ATTENDANCE_STATUSES.indexOf(status) === -1) {
    throw new Error('Invalid Attendance Status: ' + status);
  }

  return executeIdempotent(idempotencyKey, 'employee.recordAttendance', actorEmail, function () {
    const empRow = findRowByKey_('Employees', 'Employee_ID', employeeId);
    if (!empRow) throw new Error('Employee not found: ' + employeeId);
    if (String(empRow.record.Status) === 'Inactive') {
      throw new Error('Cannot log attendance for an Inactive employee.');
    }
    const storeRow = findRowByKey_('Stores', 'Store_ID', storeId);
    if (!storeRow) throw new Error('Store not found: ' + storeId);

    const allAttendance = getTableRecords_('Attendance');

    if (isEdit) {
      const attId = String(payload.Attendance_ID).trim();
      const existing = allAttendance.find(function (a) {
        return String(a.record.Attendance_ID) === attId;
      });
      if (!existing) throw new Error('Attendance record not found: ' + attId);

      const before = Object.assign({}, existing.record);
      const patch = {
        Store_ID: storeId,
        Date: dateStr,
        Status: status,
        Check_In: checkIn,
        Check_Out: checkOut,
        Notes: notes,
      };
      updateRowByIndex_('Attendance', existing.rowIndex, patch);
      const after = Object.assign({}, before, patch);
      logAudit(actorEmail, 'Attendance', attId, 'UPDATE_ATTENDANCE', before, after, notes || 'Attendance updated');
      return after;
    }

    const dup = allAttendance.find(function (a) {
      return (
        String(a.record.Employee_ID) === employeeId &&
        String(a.record.Date || '').slice(0, 10) === dateStr
      );
    });
    if (dup) {
      throw new Error(
        'Attendance already recorded for ' + empRow.record.Full_Name + ' on ' + dateStr + ' (' + dup.record.Attendance_ID + '). Edit existing record instead.'
      );
    }

    const attId = generateId(BMS_CONFIG.ID_PREFIXES.ATTENDANCE);
    const created = {
      Attendance_ID: attId,
      Employee_ID: employeeId,
      Store_ID: storeId,
      Date: dateStr,
      Status: status,
      Check_In: checkIn,
      Check_Out: checkOut,
      Notes: notes,
    };
    appendRowObject_('Attendance', created);
    logAudit(actorEmail, 'Attendance', attId, 'RECORD_ATTENDANCE', null, created, notes || status + ' on ' + dateStr);
    return created;
  });
}

function getEmployeeOutstandingAdvance_(employeeId) {
  const rows = getTableRecords_('Salaries').filter(function (r) {
    return String(r.record.Employee_ID) === String(employeeId);
  });
  let issued = 0;
  let deducted = 0;
  rows.forEach(function (r) {
    const st = String(r.record.Payment_Status || '').trim();
    if (st === 'Advance') {
      issued = empRound_(issued + empNum_(r.record.Net_Paid));
    } else {
      deducted = empRound_(deducted + empNum_(r.record.Advance_Deducted));
    }
  });
  return Math.max(0, empRound_(issued - deducted));
}

/**
 * Issue a Salary Advance:
 * Dr 2100 Salaries & Advances Payable / Cr Cash or Bank
 */
function recordSalaryAdvance(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Employees', 'approve');
  assertPermission(actorEmail, 'Accounting', 'create');

  const employeeId = String((payload && payload.Employee_ID) || '').trim();
  const amount = empRound_(empNum_(payload && payload.Amount));
  const paymentAccId = String((payload && payload.Payment_Account_ID) || '').trim();
  const monthKey = String((payload && payload.Month_Key) || nowIsoString().slice(0, 7)).slice(0, 7);
  const entryDate = String((payload && payload.Entry_Date) || nowIsoString().slice(0, 10)).slice(0, 10);
  const notes = String((payload && payload.Notes) || '').trim();

  if (!employeeId) throw new Error('Employee_ID is required.');
  if (amount <= 0) throw new Error('Advance Amount must be greater than zero.');
  if (!paymentAccId) throw new Error('Payment_Account_ID (Cash/Bank) is required.');
  if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new Error('Month_Key must be YYYY-MM.');

  return executeIdempotent(idempotencyKey, 'employee.recordAdvance', actorEmail, function () {
    const empRow = findRowByKey_('Employees', 'Employee_ID', employeeId);
    if (!empRow) throw new Error('Employee not found: ' + employeeId);
    if (String(empRow.record.Status) === 'Inactive') {
      throw new Error('Cannot issue salary advance to an Inactive employee.');
    }

    const payAcc = resolveAccountOrThrow_(paymentAccId);
    if (payAcc.Account_Type !== 'Asset') {
      throw new Error('Payment_Account_ID must be a Cash/Bank Asset account.');
    }

    const salaryId = generateId(BMS_CONFIG.ID_PREFIXES.SALARY);
    const storeId = String(empRow.record.Primary_Store_ID || '');
    const posted = postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: entryDate,
      referenceType: 'Salary_Advance',
      referenceId: salaryId,
      description:
        'Salary advance to ' + empRow.record.Full_Name + ' (' + monthKey + ')' + (notes ? ' — ' + notes : ''),
      lines: [
        {
          Account_Code: '2100',
          Store_ID: storeId,
          Debit: amount,
          Credit: 0,
          Memo: 'Salary advance issued to ' + employeeId,
        },
        {
          Account_ID: payAcc.Account_ID,
          Store_ID: storeId,
          Debit: 0,
          Credit: amount,
          Memo: 'Cash/Bank payout for salary advance ' + salaryId,
        },
      ],
    });

    const salaryRecord = {
      Salary_ID: salaryId,
      Employee_ID: employeeId,
      Month_Key: monthKey,
      Base_Amount: 0,
      Advance_Deducted: 0,
      Bonus: 0,
      Net_Paid: amount,
      Payment_Status: 'Advance',
      Journal_ID: posted.journal.Journal_ID,
      Paid_At: nowIsoString(),
    };
    appendRowObject_('Salaries', salaryRecord);

    logAudit(
      actorEmail,
      'Salary',
      salaryId,
      'ISSUE_SALARY_ADVANCE',
      null,
      salaryRecord,
      notes || 'Salary advance for ' + monthKey
    );

    return {
      salary: salaryRecord,
      journal: posted.journal,
      outstandingAdvance: getEmployeeOutstandingAdvance_(employeeId),
    };
  });
}

/**
 * Process monthly salary (either 'Pending' accrual or immediate 'Paid' disbursement).
 * Automatically validates Advance_Deducted against outstanding advances and posts double-entry journals.
 */
function processMonthlySalary(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Employees', 'approve');
  assertPermission(actorEmail, 'Accounting', 'create');

  const employeeId = String((payload && payload.Employee_ID) || '').trim();
  const monthKey = String((payload && payload.Month_Key) || nowIsoString().slice(0, 7)).slice(0, 7);
  const bonus = empRound_(empNum_(payload && payload.Bonus));
  const advanceDeducted = empRound_(empNum_(payload && payload.Advance_Deducted));
  const paymentStatus = String((payload && payload.Payment_Status) || 'Paid').trim();
  const paymentAccId = String((payload && payload.Payment_Account_ID) || '').trim();
  const entryDate = String((payload && payload.Entry_Date) || nowIsoString().slice(0, 10)).slice(0, 10);

  if (!employeeId) throw new Error('Employee_ID is required.');
  if (!/^\d{4}-\d{2}$/.test(monthKey)) throw new Error('Month_Key must be YYYY-MM.');
  if (bonus < 0) throw new Error('Bonus cannot be negative.');
  if (advanceDeducted < 0) throw new Error('Advance_Deducted cannot be negative.');
  if (paymentStatus !== 'Pending' && paymentStatus !== 'Paid') {
    throw new Error('Payment_Status must be "Pending" or "Paid".');
  }

  return executeIdempotent(idempotencyKey, 'employee.processSalary', actorEmail, function () {
    const empRow = findRowByKey_('Employees', 'Employee_ID', employeeId);
    if (!empRow) throw new Error('Employee not found: ' + employeeId);

    const baseAmount =
      payload && payload.Base_Amount !== undefined && payload.Base_Amount !== ''
        ? empRound_(empNum_(payload.Base_Amount))
        : empRound_(empNum_(empRow.record.Base_Salary));

    if (baseAmount < 0) throw new Error('Base_Amount cannot be negative.');
    const grossSalary = empRound_(baseAmount + bonus);
    if (grossSalary <= 0) {
      throw new Error('Gross salary (Base_Amount + Bonus) must be greater than zero.');
    }

    const dup = getTableRecords_('Salaries').find(function (r) {
      return (
        String(r.record.Employee_ID) === employeeId &&
        String(r.record.Month_Key) === monthKey &&
        (String(r.record.Payment_Status) === 'Pending' || String(r.record.Payment_Status) === 'Paid')
      );
    });
    if (dup) {
      throw new Error(
        'Payroll for ' + empRow.record.Full_Name + ' in ' + monthKey + ' already exists (' + dup.record.Salary_ID + ').'
      );
    }

    const outstandingAdvance = getEmployeeOutstandingAdvance_(employeeId);
    if (advanceDeducted > outstandingAdvance + 0.001) {
      throw new Error(
        'Advance_Deducted (' + advanceDeducted + ') exceeds outstanding salary advance balance (' + outstandingAdvance + ').'
      );
    }
    if (advanceDeducted > grossSalary + 0.001) {
      throw new Error('Advance_Deducted cannot exceed Gross Salary (' + grossSalary + ').');
    }

    const netPaid = empRound_(grossSalary - advanceDeducted);
    const salaryId = generateId(BMS_CONFIG.ID_PREFIXES.SALARY);
    const storeId = String(empRow.record.Primary_Store_ID || '');
    const lines = [
      {
        Account_Code: '6030',
        Store_ID: storeId,
        Debit: grossSalary,
        Credit: 0,
        Memo: 'Salary expense for ' + empRow.record.Full_Name + ' (' + monthKey + ')',
      },
    ];

    if (paymentStatus === 'Paid') {
      if (netPaid > 0 && !paymentAccId) {
        throw new Error('Payment_Account_ID is required when Payment_Status is Paid.');
      }
      if (advanceDeducted > 0) {
        lines.push({
          Account_Code: '2100',
          Store_ID: storeId,
          Debit: 0,
          Credit: advanceDeducted,
          Memo: 'Recover salary advance for ' + monthKey,
        });
      }
      if (netPaid > 0) {
        const payAcc = resolveAccountOrThrow_(paymentAccId);
        if (payAcc.Account_Type !== 'Asset') {
          throw new Error('Payment_Account_ID must be a Cash/Bank Asset account.');
        }
        lines.push({
          Account_ID: payAcc.Account_ID,
          Store_ID: storeId,
          Debit: 0,
          Credit: netPaid,
          Memo: 'Net salary payout ' + salaryId,
        });
      }
    } else {
      lines.push({
        Account_Code: '2100',
        Store_ID: storeId,
        Debit: 0,
        Credit: grossSalary,
        Memo: 'Accrued payroll payable for ' + monthKey,
      });
    }

    const posted = postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: entryDate,
      referenceType: 'Salary_Payroll',
      referenceId: salaryId,
      description:
        'Payroll ' + monthKey + ' — ' + empRow.record.Full_Name + ' (' + paymentStatus + ')',
      lines: lines,
    });

    const salaryRecord = {
      Salary_ID: salaryId,
      Employee_ID: employeeId,
      Month_Key: monthKey,
      Base_Amount: baseAmount,
      Advance_Deducted: advanceDeducted,
      Bonus: bonus,
      Net_Paid: netPaid,
      Payment_Status: paymentStatus,
      Journal_ID: posted.journal.Journal_ID,
      Paid_At: paymentStatus === 'Paid' ? nowIsoString() : '',
    };
    appendRowObject_('Salaries', salaryRecord);

    logAudit(
      actorEmail,
      'Salary',
      salaryId,
      'PROCESS_SALARY',
      null,
      salaryRecord,
      'Payroll ' + monthKey + ' (' + paymentStatus + ')'
    );

    return {
      salary: salaryRecord,
      journal: posted.journal,
      outstandingAdvance: getEmployeeOutstandingAdvance_(employeeId),
    };
  });
}

/**
 * Settle a previously accrued ('Pending') salary row from Cash/Bank.
 */
function payPendingSalary(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Employees', 'approve');
  assertPermission(actorEmail, 'Accounting', 'create');

  const salaryId = String((payload && payload.Salary_ID) || '').trim();
  const paymentAccId = String((payload && payload.Payment_Account_ID) || '').trim();
  const entryDate = String((payload && payload.Entry_Date) || nowIsoString().slice(0, 10)).slice(0, 10);

  if (!salaryId) throw new Error('Salary_ID is required.');

  return executeIdempotent(idempotencyKey, 'employee.payPendingSalary', actorEmail, function () {
    const salRow = findRowByKey_('Salaries', 'Salary_ID', salaryId);
    if (!salRow) throw new Error('Salary record not found: ' + salaryId);
    if (String(salRow.record.Payment_Status) !== 'Pending') {
      throw new Error('Only Pending salary records can be settled (current: ' + salRow.record.Payment_Status + ').');
    }

    const netPaid = empRound_(empNum_(salRow.record.Net_Paid));
    const empRow = findRowByKey_('Employees', 'Employee_ID', salRow.record.Employee_ID);
    const storeId = empRow ? String(empRow.record.Primary_Store_ID || '') : '';
    const before = Object.assign({}, salRow.record);
    let settlementJournalId = salRow.record.Journal_ID;

    if (netPaid > 0) {
      if (!paymentAccId) throw new Error('Payment_Account_ID is required to pay net salary.');
      const payAcc = resolveAccountOrThrow_(paymentAccId);
      if (payAcc.Account_Type !== 'Asset') {
        throw new Error('Payment_Account_ID must be a Cash/Bank Asset account.');
      }

      const posted = postBalancedJournal_({
        actorEmail: actorEmail,
        entryDate: entryDate,
        referenceType: 'Salary_Payment',
        referenceId: salaryId,
        description:
          'Net salary settlement ' + salaryId + (empRow ? ' — ' + empRow.record.Full_Name : ''),
        lines: [
          {
            Account_Code: '2100',
            Store_ID: storeId,
            Debit: netPaid,
            Credit: 0,
            Memo: 'Clear accrued payroll payable for ' + salaryId,
          },
          {
            Account_ID: payAcc.Account_ID,
            Store_ID: storeId,
            Debit: 0,
            Credit: netPaid,
            Memo: 'Net salary paid for ' + salRow.record.Month_Key,
          },
        ],
      });
      settlementJournalId = posted.journal.Journal_ID;
    }

    const paidAt = nowIsoString();
    updateRowByIndex_('Salaries', salRow.rowIndex, {
      Payment_Status: 'Paid',
      Journal_ID: settlementJournalId,
      Paid_At: paidAt,
    });
    const after = Object.assign({}, before, {
      Payment_Status: 'Paid',
      Journal_ID: settlementJournalId,
      Paid_At: paidAt,
    });

    logAudit(actorEmail, 'Salary', salaryId, 'SETTLE_PENDING_SALARY', before, after, 'Pending salary settled');
    return after;
  });
}

/**
 * Retrieve Employee Roster, Roles & Permissions, AppSheet Security Filter formulas,
 * and unified Activity History across Audit_Logs, Orders, Stock_Movements, and Expenses.
 */
function getEmployeeActivityAndSecuritySummary(actorEmail, filters) {
  assertPermission(actorEmail, 'Employees', 'view');

  const employeeFilter = String((filters && filters.Employee_ID) || '').trim();
  const storeFilter = String((filters && filters.Store_ID) || '').trim();
  const dateFrom = String((filters && filters.dateFrom) || '').slice(0, 10);
  const dateTo = String((filters && filters.dateTo) || '').slice(0, 10);

  const employees = getTableRecords_('Employees').map(function (r) { return r.record; });
  const users = getTableRecords_('Users').map(function (r) { return r.record; });
  const userRoles = getTableRecords_('User_Roles').map(function (r) { return r.record; });
  const roles = getTableRecords_('Roles').map(function (r) { return r.record; });
  const permissions = getTableRecords_('Permissions').map(function (r) { return r.record; });
  const salaries = getTableRecords_('Salaries').map(function (r) { return r.record; });
  const attendance = getTableRecords_('Attendance').map(function (r) { return r.record; });

  const targetEmployees = employeeFilter
    ? employees.filter(function (e) { return String(e.Employee_ID) === employeeFilter; })
    : storeFilter
    ? employees.filter(function (e) { return String(e.Primary_Store_ID) === storeFilter; })
    : employees;

  const emailToEmp = {};
  targetEmployees.forEach(function (e) {
    emailToEmp[empNormalizeEmail_(e.Email)] = e;
  });

  const auditLogs = getTableRecords_('Audit_Logs').map(function (r) { return r.record; });
  const activity = [];

  auditLogs.forEach(function (a) {
    const actor = empNormalizeEmail_(a.Actor_Email);
    const ts = String(a.Timestamp || '');
    const d = ts.slice(0, 10);
    if (dateFrom && d < dateFrom) return;
    if (dateTo && d > dateTo) return;
    if (employeeFilter && !emailToEmp[actor] && String(a.Entity_ID) !== employeeFilter) return;
    if (storeFilter && !emailToEmp[actor] && !employeeFilter) return;

    activity.push({
      id: a.Audit_ID,
      timestamp: ts,
      actorEmail: a.Actor_Email,
      source: 'Audit_Logs',
      entityType: a.Entity_Type,
      entityId: a.Entity_ID,
      action: a.Action,
      summary: a.Reason || a.Action,
    });
  });

  activity.sort(function (a, b) {
    return String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
  });

  const outstandingAdvances = {};
  employees.forEach(function (e) {
    outstandingAdvances[e.Employee_ID] = getEmployeeOutstandingAdvance_(e.Employee_ID);
  });

  return {
    employees: employees,
    users: users,
    userRoles: userRoles,
    roles: roles,
    permissions: permissions,
    attendance: attendance,
    salaries: salaries,
    outstandingAdvances: outstandingAdvances,
    activityHistory: activity.slice(0, 200),
    appSheetSecurityFilters: {
      Orders: 'OR(LOOKUP(USEREMAIL(),"Users","Login_Email","Role_Scope_All")=TRUE, [Fulfillment_Store_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","Active_Store_ID"))',
      Inventory_Balances: 'OR(ANY(SELECT(Permissions[Scope_All_Stores], AND([Module]="Inventory", IN([Role_ID], SELECT(User_Roles[Role_ID], [User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID")))))) = TRUE, [Store_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","Active_Store_ID"))',
      Employees: 'OR(ANY(SELECT(Permissions[Can_Approve], AND([Module]="Employees", IN([Role_ID], SELECT(User_Roles[Role_ID], [User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID")))))) = TRUE, [Email]=USEREMAIL())',
      Salaries: 'OR(ANY(SELECT(Permissions[Can_Approve], AND([Module]="Employees", IN([Role_ID], SELECT(User_Roles[Role_ID], [User_ID]=LOOKUP(USEREMAIL(),"Users","Login_Email","User_ID")))))) = TRUE, [Employee_ID]=LOOKUP(USEREMAIL(),"Employees","Email","Employee_ID"))',
    },
  };
}
