/**
 * 03_AuthGuard.gs
 * Server-side authorization verifying actorEmail against Users, User_Roles,
 * Roles, and Permissions, including store-scope isolation.
 */

function resolveUserContext(actorEmail) {
  const email = String(actorEmail || '').trim().toLowerCase();
  if (!email) {
    throw new Error('Unauthorized: actorEmail is required.');
  }

  const users = getTableRecords_('Users');
  const userRow = users.find(function (u) {
    return String(u.record.Login_Email || '').trim().toLowerCase() === email;
  });

  if (!userRow || !isTruthy_(userRow.record.Is_Active)) {
    throw new Error('Unauthorized: User "' + email + '" is inactive or unregistered.');
  }

  const user = userRow.record;
  const employees = getTableRecords_('Employees');
  const employeeRow = employees.find(function (e) {
    return e.record.Employee_ID === user.Employee_ID;
  });

  const userRoles = getTableRecords_('User_Roles').filter(function (ur) {
    return ur.record.User_ID === user.User_ID && isTruthy_(ur.record.Is_Active);
  });

  const roleIds = userRoles.map(function (ur) {
    return ur.record.Role_ID;
  });

  if (roleIds.length === 0 && employeeRow && employeeRow.record.Role_ID) {
    roleIds.push(employeeRow.record.Role_ID);
  }

  return {
    userId: user.User_ID,
    employeeId: user.Employee_ID,
    email: email,
    activeStoreId: user.Active_Store_ID || (employeeRow ? employeeRow.record.Primary_Store_ID : ''),
    roleIds: roleIds,
  };
}

function assertPermission(actorEmail, moduleName, capability, targetStoreId) {
  const ctx = resolveUserContext(actorEmail);
  const permissions = getTableRecords_('Permissions').filter(function (p) {
    return (
      ctx.roleIds.indexOf(p.record.Role_ID) !== -1 &&
      p.record.Module === moduleName
    );
  });

  if (permissions.length === 0) {
    throw new Error(
      'Forbidden: "' + ctx.email + '" has no permissions for module "' + moduleName + '".'
    );
  }

  const capFieldMap = {
    view: 'Can_View',
    create: 'Can_Create',
    edit: 'Can_Edit',
    edit_locked: 'Can_Edit_Locked',
    approve: 'Can_Approve',
  };

  const fieldName = capFieldMap[capability];
  if (!fieldName) {
    throw new Error('Unknown permission capability: ' + capability);
  }

  const matchingPerms = permissions.filter(function (p) {
    return isTruthy_(p.record[fieldName]);
  });

  if (matchingPerms.length === 0) {
    throw new Error(
      'Forbidden: "' +
        ctx.email +
        '" lacks "' +
        capability +
        '" permission on "' +
        moduleName +
        '".'
    );
  }

  if (targetStoreId) {
    const hasAllStoreAccess = matchingPerms.some(function (p) {
      return isTruthy_(p.record.Scope_All_Stores);
    });
    if (!hasAllStoreAccess && ctx.activeStoreId !== targetStoreId) {
      throw new Error(
        'Forbidden: "' +
          ctx.email +
          '" is scoped to store "' +
          ctx.activeStoreId +
          '" and cannot mutate store "' +
          targetStoreId +
          '".'
      );
    }
  }

  return ctx;
}

function isTruthy_(val) {
  return val === true || String(val).toUpperCase() === 'TRUE' || val === 1;
}
