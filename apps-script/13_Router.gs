/**
 * 13_Router.gs
 * Web App entry point for AppSheet Automation webhooks and companion console calls.
 * Validates WEBHOOK_SHARED_SECRET, routes actions, enforces AuthGuard & IdempotencyService.
 */

function doGet(e) {
  return jsonResponse_({
    ok: true,
    service: 'Tasnim BMS Apps Script Backend',
    phase: 'Phase 9 Employee Management',
    timestamp: nowIsoString(),
  });
}

function doPost(e) {
  let req = {};
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    req = JSON.parse(raw);

    const expectedSecret = getScriptProperty(BMS_CONFIG.PROP_KEYS.WEBHOOK_SHARED_SECRET, true);
    if (!constantTimeEqual_(String(req.secret || ''), expectedSecret)) {
      return jsonResponse_({
        ok: false,
        action: req.action || null,
        error: 'Unauthorized: invalid webhook secret.',
      });
    }

    const action = String(req.action || '').trim();
    const actorEmail = String(req.actorEmail || '').trim();
    const idempotencyKey = String(req.idempotencyKey || '').trim();
    const payload = req.payload || {};

    if (!action) {
      throw new Error('Missing required "action" field.');
    }

    let output;
    if (action === 'system.health') {
      output = {
        replayed: false,
        data: {
          healthy: true,
          timestamp: nowIsoString(),
          configuredWorkbooks: getConfiguredWorkbookSummary_(),
        },
      };
    } else if (action === 'auth.whoami') {
      const ctx = resolveUserContext(actorEmail);
      output = {replayed: false, data: ctx};
    } else if (action === 'system.bootstrap') {
      assertPermission(actorEmail, 'Settings', 'approve');
      output = executeIdempotent(idempotencyKey, action, actorEmail, function () {
        const res = setupDatabaseWorkbooks();
        logAudit(actorEmail, 'System', 'DATABASE', 'BOOTSTRAP_WORKBOOKS', null, res, 'Phase 1 database initialization');
        return res;
      });
    } else if (action === 'catalog.saveCategory') {
      output = saveCategory(actorEmail, idempotencyKey, payload);
    } else if (action === 'catalog.saveProduct') {
      output = saveProduct(actorEmail, idempotencyKey, payload);
    } else if (action === 'catalog.saveVariant') {
      output = saveVariant(actorEmail, idempotencyKey, payload);
    } else if (action === 'catalog.deactivateProduct') {
      output = deactivateProduct(actorEmail, idempotencyKey, payload);
    } else if (action === 'catalog.deactivateVariant') {
      output = deactivateVariant(actorEmail, idempotencyKey, payload);
    } else if (action === 'catalog.deleteEntity') {
      output = deleteProductOrVariant(actorEmail, idempotencyKey, payload);
    } else if (action === 'catalog.getProductDetail') {
      output = {
        replayed: false,
        data: getProductDetailsWithStockAndHistory(actorEmail, payload.Product_ID),
      };
    } else if (action === 'customer.save') {
      output = saveCustomer(actorEmail, idempotencyKey, payload);
    } else if (action === 'customer.lookupByPhone') {
      output = {
        replayed: false,
        data: lookupCustomerByPhone(actorEmail, payload.Phone),
      };
    } else if (action === 'inventory.adjust') {
      output = recordStockAdjustment(actorEmail, idempotencyKey, payload);
    } else if (action === 'inventory.transferDispatch') {
      output = createAndDispatchTransfer(actorEmail, idempotencyKey, payload);
    } else if (action === 'inventory.transferReceive') {
      output = receiveTransfer(actorEmail, idempotencyKey, payload);
    } else if (action === 'inventory.getSummary') {
      output = {
        replayed: false,
        data: getStoreInventorySummary(actorEmail, payload),
      };
    } else if (action === 'purchase.saveSupplier') {
      output = saveSupplier(actorEmail, idempotencyKey, payload);
    } else if (action === 'purchase.create') {
      output = createPurchase(actorEmail, idempotencyKey, payload);
    } else if (action === 'purchase.receive') {
      output = receivePurchase(actorEmail, idempotencyKey, payload);
    } else if (action === 'order.create') {
      output = createOrder(actorEmail, idempotencyKey, payload);
    } else if (action === 'order.edit') {
      output = editOrder(actorEmail, idempotencyKey, payload);
    } else if (action === 'order.updateStatus') {
      output = updateOrderStatus(actorEmail, idempotencyKey, payload);
    } else if (action === 'order.getDetail') {
      output = {
        replayed: false,
        data: getOrderDetail(actorEmail, payload.Order_ID),
      };
    } else if (action === 'delivery.confirm') {
      output = confirmDelivery(actorEmail, idempotencyKey, payload);
    } else if (action === 'return.receive') {
      output = receivePhysicalReturn(actorEmail, idempotencyKey, payload);
    } else if (action === 'return.inspect') {
      output = inspectReturn(actorEmail, idempotencyKey, payload);
    } else if (action === 'exchange.create') {
      output = createExchange(actorEmail, idempotencyKey, payload);
    } else if (action === 'courier.bookSingle') {
      output = bookSingleOrder(actorEmail, idempotencyKey, payload);
    } else if (action === 'courier.bookBulk') {
      output = bookBulkOrders(actorEmail, idempotencyKey, payload);
    } else if (action === 'courier.syncTracking') {
      output = syncTrackingStatuses(actorEmail, idempotencyKey, payload);
    } else if (action === 'courier.getBalance') {
      output = {
        replayed: false,
        data: getSteadfastBalance(actorEmail, payload),
      };
    } else if (action === 'courier.listPayments') {
      output = {
        replayed: false,
        data: listSteadfastPayments(actorEmail, payload),
      };
    } else if (action === 'courier.syncPayment') {
      output = syncCourierPaymentById(actorEmail, idempotencyKey, payload);
    } else if (action === 'courier.addPaymentAdjustment') {
      output = addCourierPaymentAdjustment(actorEmail, idempotencyKey, payload);
    } else if (action === 'courier.resolveUnmatchedOrder') {
      output = resolveUnmatchedPaymentOrder(actorEmail, idempotencyKey, payload);
    } else if (action === 'courier.getPaymentDetail') {
      output = {
        replayed: false,
        data: getCourierPaymentDetail(actorEmail, payload.Payment_Record_ID),
      };
    } else if (action === 'accounting.saveAccount') {
      output = saveAccount(actorEmail, idempotencyKey, payload);
    } else if (action === 'accounting.recordExpense') {
      output = recordExpense(actorEmail, idempotencyKey, payload);
    } else if (action === 'accounting.recordSupplierPayment') {
      output = recordSupplierPayment(actorEmail, idempotencyKey, payload);
    } else if (action === 'accounting.recordEquity') {
      output = recordOwnerEquityTransaction(actorEmail, idempotencyKey, payload);
    } else if (action === 'accounting.recordCashBankTransfer') {
      output = recordCashBankTransfer(actorEmail, idempotencyKey, payload);
    } else if (action === 'accounting.createJournal') {
      output = createManualJournalEntry(actorEmail, idempotencyKey, payload);
    } else if (action === 'accounting.reverseJournal') {
      output = reverseJournalEntry(actorEmail, idempotencyKey, payload);
    } else if (action === 'accounting.syncOperational') {
      output = syncOperationalJournals(actorEmail, idempotencyKey);
    } else if (action === 'accounting.getReports') {
      output = {
        replayed: false,
        data: getAccountingReports(actorEmail, payload),
      };
    } else if (action === 'employee.save') {
      output = saveEmployee(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.setStatus') {
      output = setEmployeeStatus(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.assignRole') {
      output = assignUserRole(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.savePermission') {
      output = saveRolePermission(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.recordAttendance') {
      output = recordAttendance(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.recordAdvance') {
      output = recordSalaryAdvance(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.processSalary') {
      output = processMonthlySalary(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.payPendingSalary') {
      output = payPendingSalary(actorEmail, idempotencyKey, payload);
    } else if (action === 'employee.getSummary') {
      output = {
        replayed: false,
        data: getEmployeeActivityAndSecuritySummary(actorEmail, payload),
      };
    } else {
      throw new Error('Unsupported or unimplemented action: "' + action + '".');
    }

    return jsonResponse_({
      ok: true,
      action: action,
      idempotencyKey: idempotencyKey || null,
      replayed: Boolean(output.replayed),
      data: output.data,
      error: null,
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      action: req.action || null,
      idempotencyKey: req.idempotencyKey || null,
      replayed: false,
      data: null,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function getConfiguredWorkbookSummary_() {
  const props = PropertiesService.getScriptProperties();
  return {
    master: Boolean(props.getProperty(BMS_CONFIG.PROP_KEYS.WORKBOOK_MASTER_ID)),
    inventory: Boolean(props.getProperty(BMS_CONFIG.PROP_KEYS.WORKBOOK_INVENTORY_ID)),
    orders: Boolean(props.getProperty(BMS_CONFIG.PROP_KEYS.WORKBOOK_ORDERS_ID)),
    finance: Boolean(props.getProperty(BMS_CONFIG.PROP_KEYS.WORKBOOK_FINANCE_ID)),
  };
}

function constantTimeEqual_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
