/**
 * 12_AccountingService.gs
 * Phase 8: Double-Entry Accounting, Expenses, Supplier Payables, Cash/Bank & Owner Equity,
 * Delivered-Only COGS, Courier Charge De-duplication, Order Profitability, P&L, and Balance Sheet.
 *
 * Core Invariants:
 * - Every Journal_Entries header has SUM(Debit) === SUM(Credit) across >= 2 lines.
 * - Posted journals are immutable; corrections use reverseJournalEntry() with mandatory Reason.
 * - Automated operational journals check active (Reference_Type, Reference_ID) to prevent duplicates.
 * - Only Delivered_Qty contributes to COGS (returned units never inflate COGS).
 * - Courier charges are recognized once upon Courier_Payment settlement (never double-counted).
 */

function acctRound_(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function acctNum_(val) {
  const n = Number(val);
  return isNaN(n) ? 0 : n;
}

const EXPENSE_CATEGORY_ACCOUNT_CODE_MAP = {
  Rent: '6040',
  Utilities: '6040',
  Marketing: '6050',
  Packaging: '6020',
  Salary: '6030',
  Courier: '6010',
  Transport: '6090',
  Misc: '6090',
};

function getAccountsIndex_() {
  const rows = getTableRecords_('Accounts');
  const byId = {};
  const byCode = {};
  rows.forEach(function (r) {
    byId[String(r.record.Account_ID)] = r.record;
    byCode[String(r.record.Account_Code)] = r.record;
  });
  return {byId: byId, byCode: byCode, list: rows.map(function (r) { return r.record; })};
}

function resolveAccountOrThrow_(idOrCode, index) {
  const idx = index || getAccountsIndex_();
  const key = String(idOrCode || '').trim();
  const acc = idx.byId[key] || idx.byCode[key];
  if (!acc) {
    throw new Error('Account not found: "' + key + '".');
  }
  if (!isTruthy_(acc.Is_Active)) {
    throw new Error('Account "' + acc.Account_Code + ' — ' + acc.Account_Name + '" is inactive.');
  }
  return acc;
}

function getStoreCashAccountCode_(storeId) {
  return String(storeId || '').trim() === 'STR-02' ? '1011' : '1010';
}

function findActiveJournalByRef_(referenceType, referenceId) {
  const refT = String(referenceType || '').trim();
  const refI = String(referenceId || '').trim();
  if (!refT || !refI) return null;
  const rows = getTableRecords_('Journal_Entries');
  const match = rows.find(function (r) {
    return (
      String(r.record.Reference_Type) === refT &&
      String(r.record.Reference_ID) === refI &&
      String(r.record.Status) === 'Posted'
    );
  });
  return match || null;
}

/**
 * Core strict double-entry writer. Validates >= 2 lines and SUM(Debit) === SUM(Credit).
 */
function postBalancedJournal_(params) {
  const actorEmail = String(params.actorEmail || '').trim();
  const entryDate = String(params.entryDate || nowIsoString().slice(0, 10)).trim();
  const referenceType = String(params.referenceType || 'Manual').trim();
  const referenceId = String(params.referenceId || '').trim();
  const description = String(params.description || '').trim();
  const rawLines = Array.isArray(params.lines) ? params.lines : [];

  if (!description) {
    throw new Error('Journal Description is required.');
  }
  if (rawLines.length < 2) {
    throw new Error('Double-entry journal requires at least 2 lines.');
  }

  if (referenceId && params.preventDuplicateRef !== false) {
    const existing = findActiveJournalByRef_(referenceType, referenceId);
    if (existing) {
      return {
        reusedExisting: true,
        journal: existing.record,
        lines: [],
      };
    }
  }

  const accIdx = getAccountsIndex_();
  let totalDebit = 0;
  let totalCredit = 0;
  const journalId = generateId(BMS_CONFIG.ID_PREFIXES.JOURNAL);
  const builtLines = [];

  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i];
    const acc = resolveAccountOrThrow_(l.Account_ID || l.Account_Code, accIdx);
    const debit = acctRound_(acctNum_(l.Debit));
    const credit = acctRound_(acctNum_(l.Credit));

    if (debit < 0 || credit < 0) {
      throw new Error('Journal line Debit and Credit cannot be negative.');
    }
    if (debit > 0 && credit > 0) {
      throw new Error('A single journal line cannot have both Debit > 0 and Credit > 0.');
    }
    if (debit === 0 && credit === 0) {
      throw new Error('Every journal line must have either Debit > 0 or Credit > 0.');
    }

    totalDebit = acctRound_(totalDebit + debit);
    totalCredit = acctRound_(totalCredit + credit);

    builtLines.push({
      Line_ID: generateId(BMS_CONFIG.ID_PREFIXES.JOURNAL_LINE),
      Journal_ID: journalId,
      Account_ID: acc.Account_ID,
      Store_ID: String(l.Store_ID || '').trim(),
      Debit: debit,
      Credit: credit,
      Memo: String(l.Memo || '').trim(),
    });
  }

  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.001) {
    throw new Error(
      'Double-entry balance error: Total Debit (' +
        totalDebit +
        ') must equal Total Credit (' +
        totalCredit +
        ').'
    );
  }

  const now = nowIsoString();
  const journalRecord = {
    Journal_ID: journalId,
    Entry_Date: entryDate,
    Reference_Type: referenceType,
    Reference_ID: referenceId || journalId,
    Description: description,
    Total_Debit: totalDebit,
    Total_Credit: totalCredit,
    Status: 'Posted',
    Created_By: actorEmail,
    Created_At: now,
  };

  appendRowObject_('Journal_Entries', journalRecord);
  appendRowObjects_('Journal_Lines', builtLines);

  logAudit(
    actorEmail,
    'JournalEntry',
    journalId,
    'POST_JOURNAL',
    null,
    {journal: journalRecord, lines: builtLines},
    description
  );

  return {
    reusedExisting: false,
    journal: journalRecord,
    lines: builtLines,
  };
}

/**
 * Automated Hook A: Purchase Receipt -> Dr Inventory Asset (1200) / Cr Accounts Payable (2010)
 */
function postPurchaseReceiptJournal_(actorEmail, receiptRecord, receiptItems) {
  if (!receiptRecord || !Array.isArray(receiptItems) || receiptItems.length === 0) {
    return null;
  }
  const existing = findActiveJournalByRef_('Purchase_Receipt', receiptRecord.Receipt_ID);
  if (existing) return existing.record;

  let totalCost = 0;
  receiptItems.forEach(function (it) {
    const qty = acctNum_(it.Quantity_Received);
    const cost = acctNum_(it.Unit_Cost_Snapshot);
    totalCost = acctRound_(totalCost + qty * cost);
  });
  if (totalCost <= 0) return null;

  const storeId = String(receiptRecord.Receiving_Store_ID || '').trim();
  const posted = postBalancedJournal_({
    actorEmail: actorEmail,
    entryDate: String(receiptRecord.Receipt_Date || nowIsoString().slice(0, 10)).slice(0, 10),
    referenceType: 'Purchase_Receipt',
    referenceId: receiptRecord.Receipt_ID,
    description:
      'Purchase receipt ' +
      receiptRecord.Receipt_ID +
      ' (PO ' +
      receiptRecord.Purchase_ID +
      ')',
    lines: [
      {
        Account_Code: '1200',
        Store_ID: storeId,
        Debit: totalCost,
        Credit: 0,
        Memo: 'Inventory received under ' + receiptRecord.Receipt_ID,
      },
      {
        Account_Code: '2010',
        Store_ID: storeId,
        Debit: 0,
        Credit: totalCost,
        Memo: 'Supplier payable for PO ' + receiptRecord.Purchase_ID,
      },
    ],
  });
  return posted.journal;
}

/**
 * Automated Hook B: Delivery Confirmation ->
 * Revenue/Receivable + Delivered-Only COGS (NEVER returned qty) + Packaging Allocation (once per order)
 */
function postDeliveryJournal_(actorEmail, orderRecord, orderItems, deliveryRecord, deliveryItems) {
  if (!orderRecord || !deliveryRecord || !Array.isArray(deliveryItems)) return null;
  const existing = findActiveJournalByRef_('Delivery', deliveryRecord.Delivery_ID);
  if (existing) return existing.record;

  const oiById = {};
  let orderItemsSubtotal = 0;
  (orderItems || []).forEach(function (oi) {
    oiById[String(oi.Order_Item_ID)] = oi;
    orderItemsSubtotal = acctRound_(orderItemsSubtotal + acctNum_(oi.Subtotal));
  });

  let deliveredGrossRev = 0;
  let deliveredCogs = 0;

  deliveryItems.forEach(function (dl) {
    const delQty = acctNum_(dl.Delivered_Qty);
    if (delQty <= 0) return;
    const oi = oiById[String(dl.Order_Item_ID)];
    if (!oi) return;
    const orderedQty = Math.max(1, acctNum_(oi.Quantity));
    const unitNetPrice = acctNum_(oi.Subtotal) / orderedQty;
    const unitCost = acctNum_(oi.Unit_Cost_Snapshot);
    deliveredGrossRev = acctRound_(deliveredGrossRev + delQty * unitNetPrice);
    deliveredCogs = acctRound_(deliveredCogs + delQty * unitCost);
  });

  // Full Return (0 delivered): never recognize Revenue or COGS
  if (deliveredGrossRev <= 0 && deliveredCogs <= 0) {
    return null;
  }

  const orderDiscount = acctRound_(acctNum_(orderRecord.Order_Discount));
  const proportionalDiscount =
    orderItemsSubtotal > 0
      ? acctRound_(orderDiscount * (deliveredGrossRev / orderItemsSubtotal))
      : 0;
  const netSalesRevenue = Math.max(0, acctRound_(deliveredGrossRev - proportionalDiscount));

  // Allocate Shipping & Packaging once per order (on first delivery batch with delivered qty)
  const priorDeliveryJournals = getTableRecords_('Journal_Entries').filter(function (j) {
    return (
      String(j.record.Reference_Type) === 'Delivery' &&
      String(j.record.Status) === 'Posted' &&
      String(j.record.Description || '').indexOf('for order ' + String(orderRecord.Order_ID)) !== -1
    );
  });
  const isFirstDeliveredBatch = priorDeliveryJournals.length === 0;
  const shippingRev = isFirstDeliveredBatch
    ? acctRound_(acctNum_(orderRecord.Shipping_Charge))
    : 0;
  const packagingCost = isFirstDeliveredBatch
    ? acctRound_(acctNum_(orderRecord.Packaging_Charge))
    : 0;

  const storeId = String(orderRecord.Fulfillment_Store_ID || '').trim();
  const isPos = String(orderRecord.Order_Source || '') === 'Physical Store';
  const receivableCode = isPos ? getStoreCashAccountCode_(storeId) : '1100';
  const receivableAmount = acctRound_(netSalesRevenue + shippingRev);

  const lines = [];
  if (receivableAmount > 0) {
    lines.push({
      Account_Code: receivableCode,
      Store_ID: storeId,
      Debit: receivableAmount,
      Credit: 0,
      Memo: isPos
        ? 'POS cash collected for ' + orderRecord.Order_ID
        : 'Courier receivable for ' + orderRecord.Order_ID,
    });
    if (netSalesRevenue > 0) {
      lines.push({
        Account_Code: '4010',
        Store_ID: storeId,
        Debit: 0,
        Credit: netSalesRevenue,
        Memo: 'Delivered product sales (' + deliveryRecord.Delivery_ID + ')',
      });
    }
    if (shippingRev > 0) {
      lines.push({
        Account_Code: '4020',
        Store_ID: storeId,
        Debit: 0,
        Credit: shippingRev,
        Memo: 'Customer shipping charge (' + orderRecord.Order_ID + ')',
      });
    }
  }

  if (deliveredCogs > 0) {
    lines.push({
      Account_Code: '5010',
      Store_ID: storeId,
      Debit: deliveredCogs,
      Credit: 0,
      Memo: 'Delivered-only COGS for ' + orderRecord.Order_ID,
    });
    lines.push({
      Account_Code: '1200',
      Store_ID: storeId,
      Debit: 0,
      Credit: deliveredCogs,
      Memo: 'Inventory relief for delivered items',
    });
  }

  if (packagingCost > 0) {
    lines.push({
      Account_Code: '6020',
      Store_ID: storeId,
      Debit: packagingCost,
      Credit: 0,
      Memo: 'Packaging expense for ' + orderRecord.Order_ID,
    });
    lines.push({
      Account_Code: getStoreCashAccountCode_(storeId),
      Store_ID: storeId,
      Debit: 0,
      Credit: packagingCost,
      Memo: 'Packaging cash outlay for ' + orderRecord.Order_ID,
    });
  }

  if (lines.length < 2) return null;

  const posted = postBalancedJournal_({
    actorEmail: actorEmail,
    entryDate: String(deliveryRecord.Confirmed_At || nowIsoString()).slice(0, 10),
    referenceType: 'Delivery',
    referenceId: deliveryRecord.Delivery_ID,
    description:
      'Delivery confirmation ' +
      deliveryRecord.Delivery_ID +
      ' for order ' +
      orderRecord.Order_ID,
    lines: lines,
  });
  return posted.journal;
}

/**
 * Automated Hook C: Damaged Return Write-Off -> Dr 5020 / Cr 1200
 */
function postDamagedReturnJournal_(actorEmail, returnRecord, damagedItemsWithCost) {
  if (!returnRecord || !Array.isArray(damagedItemsWithCost) || damagedItemsWithCost.length === 0) {
    return null;
  }
  const existing = findActiveJournalByRef_('Return_WriteOff', returnRecord.Return_ID);
  if (existing) return existing.record;

  let totalWriteOff = 0;
  damagedItemsWithCost.forEach(function (it) {
    totalWriteOff = acctRound_(totalWriteOff + acctNum_(it.Quantity) * acctNum_(it.Unit_Cost));
  });
  if (totalWriteOff <= 0) return null;

  const storeId = String(returnRecord.Receiving_Store_ID || '').trim();
  const posted = postBalancedJournal_({
    actorEmail: actorEmail,
    entryDate: String(returnRecord.Inspected_At || nowIsoString()).slice(0, 10),
    referenceType: 'Return_WriteOff',
    referenceId: returnRecord.Return_ID,
    description:
      'Damaged return write-off ' +
      returnRecord.Return_ID +
      ' (Order ' +
      returnRecord.Order_ID +
      ')',
    lines: [
      {
        Account_Code: '5020',
        Store_ID: storeId,
        Debit: totalWriteOff,
        Credit: 0,
        Memo: 'Damaged/unsellable returned stock write-off',
      },
      {
        Account_Code: '1200',
        Store_ID: storeId,
        Debit: 0,
        Credit: totalWriteOff,
        Memo: 'Inventory asset reduction for damaged return',
      },
    ],
  });
  return posted.journal;
}

/**
 * Automated Hook D: Courier Payment Settlement ->
 * Recognizes courier delivery/return charges ONCE (prevents double-counting).
 */
function postCourierPaymentSettlementJournal_(actorEmail, paymentRecord) {
  if (!paymentRecord) return null;
  if (String(paymentRecord.Status || '').toLowerCase() !== 'paid') {
    return null;
  }

  const existing = findActiveJournalByRef_('Courier_Payment', paymentRecord.Payment_Record_ID);
  if (existing) return existing.record;

  const gross = acctRound_(acctNum_(paymentRecord.Gross_Collected));
  const deliveryCharges = acctRound_(acctNum_(paymentRecord.Total_Delivery_Charges));
  const returnCharges = acctRound_(acctNum_(paymentRecord.Total_Return_Charges));
  const otherDeductions = acctRound_(acctNum_(paymentRecord.Total_Other_Deductions));
  const courierFees = acctRound_(deliveryCharges + returnCharges + otherDeductions);
  const netPayable = acctRound_(acctNum_(paymentRecord.Net_Payable_Amount));

  if (gross <= 0 && netPayable <= 0 && courierFees <= 0) return null;

  const lines = [];
  if (netPayable > 0) {
    lines.push({
      Account_Code: '1020',
      Store_ID: '',
      Debit: netPayable,
      Credit: 0,
      Memo: 'Steadfast bank settlement ' + paymentRecord.Steadfast_Payment_ID,
    });
  }
  if (courierFees > 0) {
    lines.push({
      Account_Code: '6010',
      Store_ID: '',
      Debit: courierFees,
      Credit: 0,
      Memo:
        'Courier charges (Del ' +
        deliveryCharges +
        ', Ret ' +
        returnCharges +
        ', Other ' +
        otherDeductions +
        ')',
    });
  }
  if (gross > 0) {
    lines.push({
      Account_Code: '1100',
      Store_ID: '',
      Debit: 0,
      Credit: gross,
      Memo: 'Clear Steadfast courier receivable ' + paymentRecord.Steadfast_Payment_ID,
    });
  }

  // Reconcile any minor variance between Net + Fees and Gross so journal always balances
  const totalDr = acctRound_(netPayable + courierFees);
  const diff = acctRound_(gross - totalDr);
  if (diff > 0) {
    lines.push({
      Account_Code: '6010',
      Store_ID: '',
      Debit: diff,
      Credit: 0,
      Memo: 'Courier settlement rounding/deduction variance',
    });
  } else if (diff < 0) {
    lines.push({
      Account_Code: '4010',
      Store_ID: '',
      Debit: 0,
      Credit: Math.abs(diff),
      Memo: 'Courier settlement over-remittance variance',
    });
  }

  if (lines.length < 2) return null;

  const posted = postBalancedJournal_({
    actorEmail: actorEmail,
    entryDate: String(paymentRecord.Payment_Date || nowIsoString()).slice(0, 10),
    referenceType: 'Courier_Payment',
    referenceId: paymentRecord.Payment_Record_ID,
    description:
      'Steadfast payout settlement ' +
      paymentRecord.Steadfast_Payment_ID +
      ' (' +
      paymentRecord.Payment_Record_ID +
      ')',
    lines: lines,
  });
  return posted.journal;
}

function saveAccount(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Account_ID);
  assertPermission(actorEmail, 'Accounting', isEdit ? 'edit' : 'create');

  const code = String((payload && payload.Account_Code) || '').trim();
  const name = String((payload && payload.Account_Name) || '').trim();
  const type = String((payload && payload.Account_Type) || '').trim();
  const normalBalance = String((payload && payload.Normal_Balance) || '').trim();
  const isActive =
    payload && payload.Is_Active !== undefined ? isTruthy_(payload.Is_Active) : true;

  const allowedTypes = ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense'];
  if (!code || !name) throw new Error('Account_Code and Account_Name are required.');
  if (allowedTypes.indexOf(type) === -1) {
    throw new Error('Invalid Account_Type: ' + type);
  }
  if (normalBalance !== 'Debit' && normalBalance !== 'Credit') {
    throw new Error('Normal_Balance must be Debit or Credit.');
  }

  return executeIdempotent(idempotencyKey, 'accounting.saveAccount', actorEmail, function () {
    if (isEdit) {
      const row = findRowByKey_('Accounts', 'Account_ID', payload.Account_ID);
      if (!row) throw new Error('Account not found: ' + payload.Account_ID);
      const patch = {
        Account_Name: name,
        Is_Active: isActive,
      };
      updateRowByIndex_('Accounts', row.rowIndex, patch);
      const after = Object.assign({}, row.record, patch);
      logAudit(actorEmail, 'Account', row.record.Account_ID, 'UPDATE', row.record, after, 'Account updated');
      return after;
    }

    const dup = findRowByKey_('Accounts', 'Account_Code', code);
    if (dup) {
      throw new Error('Duplicate Account_Code: ' + code);
    }
    const accountId = 'ACC-' + code;
    const record = {
      Account_ID: accountId,
      Account_Code: code,
      Account_Name: name,
      Account_Type: type,
      Normal_Balance: normalBalance,
      Is_Active: isActive,
    };
    appendRowObject_('Accounts', record);
    logAudit(actorEmail, 'Account', accountId, 'CREATE', null, record, 'Account created');
    return record;
  });
}

function recordExpense(actorEmail, idempotencyKey, payload) {
  const storeId = String((payload && payload.Store_ID) || 'SHARED').trim();
  const expenseDate = String((payload && payload.Expense_Date) || nowIsoString().slice(0, 10)).trim();
  const category = String((payload && payload.Category) || 'Misc').trim();
  const amount = acctRound_(acctNum_(payload && payload.Amount));
  const paymentAccountId = String((payload && payload.Payment_Account_ID) || 'ACC-1020').trim();
  const expenseAccountId = String((payload && payload.Expense_Account_ID) || '').trim();
  const description = String((payload && payload.Description) || '').trim();

  if (storeId !== 'SHARED') {
    assertActiveStore_(storeId);
    assertPermission(actorEmail, 'Accounting', 'create', storeId);
  } else {
    assertPermission(actorEmail, 'Accounting', 'create');
  }

  if (amount <= 0) throw new Error('Expense Amount must be greater than zero.');
  if (!description) throw new Error('Expense Description is required.');

  return executeIdempotent(idempotencyKey, 'accounting.recordExpense', actorEmail, function () {
    const accIdx = getAccountsIndex_();
    const payAcc = resolveAccountOrThrow_(paymentAccountId, accIdx);
    const expCode = EXPENSE_CATEGORY_ACCOUNT_CODE_MAP[category] || '6090';
    const expAcc = resolveAccountOrThrow_(expenseAccountId || expCode, accIdx);

    const expenseId = generateId(BMS_CONFIG.ID_PREFIXES.EXPENSE);
    const posted = postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: expenseDate,
      referenceType: 'Expense',
      referenceId: expenseId,
      description: category + ' Expense: ' + description,
      lines: [
        {
          Account_ID: expAcc.Account_ID,
          Store_ID: storeId,
          Debit: amount,
          Credit: 0,
          Memo: description,
        },
        {
          Account_ID: payAcc.Account_ID,
          Store_ID: storeId,
          Debit: 0,
          Credit: amount,
          Memo: 'Paid via ' + payAcc.Account_Name,
        },
      ],
    });

    const expenseRecord = {
      Expense_ID: expenseId,
      Store_ID: storeId,
      Expense_Date: expenseDate,
      Category: category,
      Amount: amount,
      Payment_Account_ID: payAcc.Account_ID,
      Description: description,
      Journal_ID: posted.journal.Journal_ID,
      Recorded_By: actorEmail,
    };
    appendRowObject_('Expenses', expenseRecord);

    logAudit(
      actorEmail,
      'Expense',
      expenseId,
      'RECORD_EXPENSE',
      null,
      expenseRecord,
      description
    );

    return {
      expense: expenseRecord,
      journal: posted.journal,
      lines: posted.lines,
    };
  });
}

function recordSupplierPayment(actorEmail, idempotencyKey, payload) {
  const purchaseId = String((payload && payload.Purchase_ID) || '').trim();
  const amount = acctRound_(acctNum_(payload && payload.Amount));
  const paymentAccountId = String((payload && payload.Payment_Account_ID) || 'ACC-1020').trim();
  const entryDate = String((payload && payload.Payment_Date) || nowIsoString().slice(0, 10)).trim();
  const notes = String((payload && payload.Notes) || '').trim();

  if (!purchaseId) throw new Error('Purchase_ID is required.');
  if (amount <= 0) throw new Error('Payment Amount must be greater than zero.');

  const poRow = findRowByKey_('Purchases', 'Purchase_ID', purchaseId);
  if (!poRow) throw new Error('Purchase not found: ' + purchaseId);
  const po = poRow.record;

  assertPermission(actorEmail, 'Accounting', 'approve', po.Receiving_Store_ID);

  return executeIdempotent(idempotencyKey, 'accounting.recordSupplierPayment', actorEmail, function () {
    const totalCost = acctRound_(acctNum_(po.Total_Cost));
    const currentPaid = acctRound_(acctNum_(po.Paid_Amount));
    const remaining = acctRound_(totalCost - currentPaid);
    if (amount > remaining + 0.001) {
      throw new Error(
        'Payment amount (' + amount + ') exceeds remaining unpaid PO balance (' + remaining + ').'
      );
    }

    const nextPaid = acctRound_(currentPaid + amount);
    const nextPayStatus = nextPaid >= totalCost - 0.001 ? 'Paid' : 'Partial';
    const paymentRefId = generateId('SPP');

    const posted = postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: entryDate,
      referenceType: 'Supplier_Payment',
      referenceId: paymentRefId,
      description: 'Supplier payment for ' + purchaseId + (notes ? ' — ' + notes : ''),
      lines: [
        {
          Account_Code: '2010',
          Store_ID: po.Receiving_Store_ID,
          Debit: amount,
          Credit: 0,
          Memo: 'Clear Accounts Payable for ' + purchaseId,
        },
        {
          Account_ID: paymentAccountId,
          Store_ID: po.Receiving_Store_ID,
          Debit: 0,
          Credit: amount,
          Memo: notes || 'Supplier payment for ' + purchaseId,
        },
      ],
    });

    updateRowByIndex_('Purchases', poRow.rowIndex, {
      Paid_Amount: nextPaid,
      Payment_Status: nextPayStatus,
    });

    logAudit(
      actorEmail,
      'Purchase',
      purchaseId,
      'SUPPLIER_PAYMENT',
      {Paid_Amount: currentPaid, Payment_Status: po.Payment_Status},
      {Paid_Amount: nextPaid, Payment_Status: nextPayStatus, Journal_ID: posted.journal.Journal_ID},
      notes || 'Supplier payment recorded'
    );

    return {
      Purchase_ID: purchaseId,
      Paid_Amount: nextPaid,
      Payment_Status: nextPayStatus,
      journal: posted.journal,
    };
  });
}

function recordOwnerEquityTransaction(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Accounting', 'approve');

  const txType = String((payload && payload.Transaction_Type) || '').trim();
  const amount = acctRound_(acctNum_(payload && payload.Amount));
  const cashBankAccountId = String((payload && payload.Cash_Bank_Account_ID) || 'ACC-1020').trim();
  const entryDate = String((payload && payload.Entry_Date) || nowIsoString().slice(0, 10)).trim();
  const description = String((payload && payload.Description) || '').trim();

  if (txType !== 'Investment' && txType !== 'Withdrawal') {
    throw new Error('Transaction_Type must be Investment or Withdrawal.');
  }
  if (amount <= 0) throw new Error('Amount must be greater than zero.');
  if (!description) throw new Error('Description is required for owner equity transactions.');

  return executeIdempotent(idempotencyKey, 'accounting.recordEquity', actorEmail, function () {
    const refId = generateId('EQT');
    const lines =
      txType === 'Investment'
        ? [
            {
              Account_ID: cashBankAccountId,
              Store_ID: '',
              Debit: amount,
              Credit: 0,
              Memo: 'Owner capital deposit: ' + description,
            },
            {
              Account_Code: '3010',
              Store_ID: '',
              Debit: 0,
              Credit: amount,
              Memo: description,
            },
          ]
        : [
            {
              Account_Code: '3020',
              Store_ID: '',
              Debit: amount,
              Credit: 0,
              Memo: 'Owner withdrawal: ' + description,
            },
            {
              Account_ID: cashBankAccountId,
              Store_ID: '',
              Debit: 0,
              Credit: amount,
              Memo: description,
            },
          ];

    return postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: entryDate,
      referenceType: txType === 'Investment' ? 'Owner_Investment' : 'Owner_Withdrawal',
      referenceId: refId,
      description: 'Owner ' + txType + ': ' + description,
      lines: lines,
    });
  });
}

function recordCashBankTransfer(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Accounting', 'create');

  const fromAccId = String((payload && payload.From_Account_ID) || '').trim();
  const toAccId = String((payload && payload.To_Account_ID) || '').trim();
  const amount = acctRound_(acctNum_(payload && payload.Amount));
  const entryDate = String((payload && payload.Entry_Date) || nowIsoString().slice(0, 10)).trim();
  const description = String((payload && payload.Description) || '').trim();

  if (!fromAccId || !toAccId) throw new Error('Both From_Account_ID and To_Account_ID are required.');
  if (fromAccId === toAccId) throw new Error('Source and destination accounts cannot be identical.');
  if (amount <= 0) throw new Error('Transfer Amount must be greater than zero.');
  if (!description) throw new Error('Transfer Description is required.');

  return executeIdempotent(idempotencyKey, 'accounting.recordCashBankTransfer', actorEmail, function () {
    const refId = generateId('CBT');
    return postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: entryDate,
      referenceType: 'Cash_Bank_Transfer',
      referenceId: refId,
      description: 'Cash/Bank transfer: ' + description,
      lines: [
        {
          Account_ID: toAccId,
          Store_ID: '',
          Debit: amount,
          Credit: 0,
          Memo: 'Transfer in: ' + description,
        },
        {
          Account_ID: fromAccId,
          Store_ID: '',
          Debit: 0,
          Credit: amount,
          Memo: 'Transfer out: ' + description,
        },
      ],
    });
  });
}

function createManualJournalEntry(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Accounting', 'approve');
  const entryDate = String((payload && payload.Entry_Date) || nowIsoString().slice(0, 10)).trim();
  const description = String((payload && payload.Description) || '').trim();
  const lines = Array.isArray(payload && payload.lines) ? payload.lines : [];

  return executeIdempotent(idempotencyKey, 'accounting.createJournal', actorEmail, function () {
    return postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: entryDate,
      referenceType: 'Manual',
      referenceId: generateId('MAN'),
      description: description,
      lines: lines,
    });
  });
}

function reverseJournalEntry(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Accounting', 'approve');
  const journalId = String((payload && payload.Journal_ID) || '').trim();
  const reason = String((payload && payload.Reason) || '').trim();

  if (!journalId) throw new Error('Journal_ID is required.');
  if (!reason) throw new Error('A mandatory Reason is required to reverse a journal entry.');

  return executeIdempotent(idempotencyKey, 'accounting.reverseJournal', actorEmail, function () {
    const jRow = findRowByKey_('Journal_Entries', 'Journal_ID', journalId);
    if (!jRow) throw new Error('Journal entry not found: ' + journalId);
    if (String(jRow.record.Status) !== 'Posted') {
      throw new Error('Only Posted journal entries can be reversed (current: ' + jRow.record.Status + ').');
    }

    const lines = getTableRecords_('Journal_Lines')
      .filter(function (l) {
        return String(l.record.Journal_ID) === journalId;
      })
      .map(function (l) {
        return {
          Account_ID: l.record.Account_ID,
          Store_ID: l.record.Store_ID,
          Debit: acctNum_(l.record.Credit),
          Credit: acctNum_(l.record.Debit),
          Memo: 'Reversal of ' + journalId + ': ' + (l.record.Memo || reason),
        };
      });

    const reversal = postBalancedJournal_({
      actorEmail: actorEmail,
      entryDate: nowIsoString().slice(0, 10),
      referenceType: 'Journal_Reversal',
      referenceId: journalId,
      description: 'Reversal of ' + journalId + ' — ' + reason,
      lines: lines,
      preventDuplicateRef: false,
    });

    updateRowByIndex_('Journal_Entries', jRow.rowIndex, {
      Status: 'Reversed',
    });

    logAudit(
      actorEmail,
      'JournalEntry',
      journalId,
      'REVERSE_JOURNAL',
      jRow.record,
      {Status: 'Reversed', Reversal_Journal_ID: reversal.journal.Journal_ID},
      reason
    );

    return {
      originalJournalId: journalId,
      reversal: reversal,
    };
  });
}

function syncOperationalJournals(actorEmail, idempotencyKey) {
  assertPermission(actorEmail, 'Accounting', 'approve');

  return executeIdempotent(idempotencyKey, 'accounting.syncOperational', actorEmail, function () {
    let postedReceipts = 0;
    let postedDeliveries = 0;
    let postedDamagedReturns = 0;
    let postedCourierSettlements = 0;

    // 1. Purchase Receipts
    const receipts = getTableRecords_('Purchase_Receipts').map(function (r) { return r.record; });
    const receiptItems = getTableRecords_('Purchase_Receipt_Items').map(function (r) { return r.record; });
    receipts.forEach(function (rcp) {
      if (findActiveJournalByRef_('Purchase_Receipt', rcp.Receipt_ID)) return;
      const items = receiptItems.filter(function (i) {
        return String(i.Receipt_ID) === String(rcp.Receipt_ID);
      });
      if (postPurchaseReceiptJournal_(actorEmail, rcp, items)) {
        postedReceipts++;
      }
    });

    // 2. Deliveries (Delivered-only COGS + Revenue)
    const orders = getTableRecords_('Orders').map(function (r) { return r.record; });
    const orderMap = {};
    orders.forEach(function (o) { orderMap[String(o.Order_ID)] = o; });
    const orderItems = getTableRecords_('Order_Items').map(function (r) { return r.record; });
    const deliveries = getTableRecords_('Deliveries').map(function (r) { return r.record; });
    const deliveryItems = getTableRecords_('Delivery_Items').map(function (r) { return r.record; });

    deliveries.forEach(function (del) {
      if (findActiveJournalByRef_('Delivery', del.Delivery_ID)) return;
      const ord = orderMap[String(del.Order_ID)];
      if (!ord) return;
      const oItems = orderItems.filter(function (oi) { return String(oi.Order_ID) === String(ord.Order_ID); });
      const dItems = deliveryItems.filter(function (di) { return String(di.Delivery_ID) === String(del.Delivery_ID); });
      if (postDeliveryJournal_(actorEmail, ord, oItems, del, dItems)) {
        postedDeliveries++;
      }
    });

    // 3. Damaged Returns Write-Offs
    const returns = getTableRecords_('Returns').map(function (r) { return r.record; });
    const returnItems = getTableRecords_('Return_Items').map(function (r) { return r.record; });
    const oiCostMap = {};
    orderItems.forEach(function (oi) { oiCostMap[String(oi.Order_Item_ID)] = acctNum_(oi.Unit_Cost_Snapshot); });

    returns.forEach(function (ret) {
      if (String(ret.Status) !== 'Inspected') return;
      if (findActiveJournalByRef_('Return_WriteOff', ret.Return_ID)) return;
      const damaged = returnItems
        .filter(function (ri) {
          return (
            String(ri.Return_ID) === String(ret.Return_ID) &&
            String(ri.Inspection_Result) === 'Damaged/Unsellable'
          );
        })
        .map(function (ri) {
          return {
            Quantity: acctNum_(ri.Quantity),
            Unit_Cost: oiCostMap[String(ri.Order_Item_ID)] || 0,
          };
        });
      if (postDamagedReturnJournal_(actorEmail, ret, damaged)) {
        postedDamagedReturns++;
      }
    });

    // 4. Paid Courier Settlements (single recognition, no double-counting)
    const payments = getTableRecords_('Courier_Payments').map(function (r) { return r.record; });
    payments.forEach(function (pay) {
      if (String(pay.Status || '').toLowerCase() !== 'paid') return;
      if (findActiveJournalByRef_('Courier_Payment', pay.Payment_Record_ID)) return;
      if (postCourierPaymentSettlementJournal_(actorEmail, pay)) {
        postedCourierSettlements++;
      }
    });

    return {
      postedReceipts: postedReceipts,
      postedDeliveries: postedDeliveries,
      postedDamagedReturns: postedDamagedReturns,
      postedCourierSettlements: postedCourierSettlements,
    };
  });
}

function getAccountingReports(actorEmail, filters) {
  assertPermission(actorEmail, 'Accounting', 'view');

  const dateFrom = String((filters && filters.dateFrom) || '').trim();
  const dateTo = String((filters && filters.dateTo) || '').trim();
  const storeFilter = String((filters && filters.storeId) || '').trim();

  const accounts = getTableRecords_('Accounts').map(function (r) { return r.record; });
  const journals = getTableRecords_('Journal_Entries').map(function (r) { return r.record; });
  const journalLines = getTableRecords_('Journal_Lines').map(function (r) { return r.record; });
  const orders = getTableRecords_('Orders').map(function (r) { return r.record; });
  const orderItems = getTableRecords_('Order_Items').map(function (r) { return r.record; });

  const postedJournalMap = {};
  journals.forEach(function (j) {
    if (String(j.Status) !== 'Posted') return;
    const d = String(j.Entry_Date || '').slice(0, 10);
    if (dateFrom && d < dateFrom) return;
    if (dateTo && d > dateTo) return;
    postedJournalMap[String(j.Journal_ID)] = j;
  });

  // 1. Trial Balance, P&L, and Balance Sheet from Posted Journal Lines
  const debitsByAcc = {};
  const creditsByAcc = {};
  journalLines.forEach(function (l) {
    const j = postedJournalMap[String(l.Journal_ID)];
    if (!j) return;
    if (storeFilter && String(l.Store_ID || '') && String(l.Store_ID) !== storeFilter) return;
    const accId = String(l.Account_ID);
    debitsByAcc[accId] = acctRound_((debitsByAcc[accId] || 0) + acctNum_(l.Debit));
    creditsByAcc[accId] = acctRound_((creditsByAcc[accId] || 0) + acctNum_(l.Credit));
  });

  let totalTrialDebit = 0;
  let totalTrialCredit = 0;
  const trialBalance = [];
  const revenueLines = [];
  const cogsLines = [];
  const expenseLines = [];
  const assetLines = [];
  const liabilityLines = [];
  const equityLines = [];

  let totalRevenue = 0;
  let totalCogs = 0;
  let totalExpenses = 0;
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquityAccounts = 0;

  accounts.forEach(function (acc) {
    const dr = debitsByAcc[acc.Account_ID] || 0;
    const cr = creditsByAcc[acc.Account_ID] || 0;
    const isDebitNormal = String(acc.Normal_Balance) === 'Debit';
    const balance = isDebitNormal ? acctRound_(dr - cr) : acctRound_(cr - dr);

    totalTrialDebit = acctRound_(totalTrialDebit + dr);
    totalTrialCredit = acctRound_(totalTrialCredit + cr);

    trialBalance.push({
      Account_ID: acc.Account_ID,
      Account_Code: acc.Account_Code,
      Account_Name: acc.Account_Name,
      Account_Type: acc.Account_Type,
      Normal_Balance: acc.Normal_Balance,
      Debit: dr,
      Credit: cr,
      Balance: balance,
    });

    if (acc.Account_Type === 'Revenue') {
      totalRevenue = acctRound_(totalRevenue + balance);
      revenueLines.push({Account_Code: acc.Account_Code, Account_Name: acc.Account_Name, Amount: balance});
    } else if (acc.Account_Type === 'COGS') {
      totalCogs = acctRound_(totalCogs + balance);
      cogsLines.push({Account_Code: acc.Account_Code, Account_Name: acc.Account_Name, Amount: balance});
    } else if (acc.Account_Type === 'Expense') {
      totalExpenses = acctRound_(totalExpenses + balance);
      expenseLines.push({Account_Code: acc.Account_Code, Account_Name: acc.Account_Name, Amount: balance});
    } else if (acc.Account_Type === 'Asset') {
      totalAssets = acctRound_(totalAssets + balance);
      assetLines.push({Account_Code: acc.Account_Code, Account_Name: acc.Account_Name, Amount: balance});
    } else if (acc.Account_Type === 'Liability') {
      totalLiabilities = acctRound_(totalLiabilities + balance);
      liabilityLines.push({Account_Code: acc.Account_Code, Account_Name: acc.Account_Name, Amount: balance});
    } else if (acc.Account_Type === 'Equity') {
      const signedEquity = acc.Account_Code === '3020' ? -balance : balance;
      totalEquityAccounts = acctRound_(totalEquityAccounts + signedEquity);
      equityLines.push({Account_Code: acc.Account_Code, Account_Name: acc.Account_Name, Amount: signedEquity});
    }
  });

  const grossProfit = acctRound_(totalRevenue - totalCogs);
  const netProfit = acctRound_(grossProfit - totalExpenses);
  const totalEquityWithEarnings = acctRound_(totalEquityAccounts + netProfit);
  const totalLiabilitiesAndEquity = acctRound_(totalLiabilities + totalEquityWithEarnings);

  // 2. Order-Level Profitability: Profit = Amount Received from Courier - Delivered Product Cost - Packaging Charge
  const oiByOrder = {};
  orderItems.forEach(function (oi) {
    const oid = String(oi.Order_ID);
    if (!oiByOrder[oid]) oiByOrder[oid] = [];
    oiByOrder[oid].push(oi);
  });

  const orderProfitability = [];
  orders.forEach(function (ord) {
    if (storeFilter && String(ord.Fulfillment_Store_ID) !== storeFilter) return;
    const ordDate = String(ord.Order_Date || '').slice(0, 10);
    if (dateFrom && ordDate < dateFrom) return;
    if (dateTo && ordDate > dateTo) return;

    const lines = oiByOrder[String(ord.Order_ID)] || [];
    let deliveredQty = 0;
    let returnedQty = 0;
    let deliveredProductCost = 0;
    lines.forEach(function (li) {
      const dq = acctNum_(li.Delivered_Qty);
      const rq = acctNum_(li.Returned_Qty);
      const cost = acctNum_(li.Unit_Cost_Snapshot);
      deliveredQty += dq;
      returnedQty += rq;
      deliveredProductCost = acctRound_(deliveredProductCost + dq * cost);
    });

    const amountReceivedFromCourier = acctRound_(acctNum_(ord.Courier_Net_Payable));
    const packagingCharge = acctRound_(acctNum_(ord.Packaging_Charge));
    const profit = acctRound_(amountReceivedFromCourier - deliveredProductCost - packagingCharge);

    orderProfitability.push({
      Order_ID: ord.Order_ID,
      Order_Date: ord.Order_Date,
      Fulfillment_Store_ID: ord.Fulfillment_Store_ID,
      Order_Status: ord.Order_Status,
      Payment_Status: ord.Payment_Status,
      Delivered_Qty: deliveredQty,
      Returned_Qty: returnedQty,
      Amount_Received_From_Courier: amountReceivedFromCourier,
      Delivered_Product_Cost: deliveredProductCost,
      Packaging_Charge: packagingCharge,
      Profit: profit,
    });
  });

  return {
    trialBalance: trialBalance,
    totalTrialDebit: totalTrialDebit,
    totalTrialCredit: totalTrialCredit,
    trialBalanced: Math.abs(totalTrialDebit - totalTrialCredit) <= 0.01,
    profitAndLoss: {
      totalRevenue: totalRevenue,
      totalCogs: totalCogs,
      grossProfit: grossProfit,
      totalExpenses: totalExpenses,
      netProfit: netProfit,
      revenueLines: revenueLines,
      cogsLines: cogsLines,
      expenseLines: expenseLines,
    },
    balanceSheet: {
      totalAssets: totalAssets,
      totalLiabilities: totalLiabilities,
      totalEquityAccounts: totalEquityAccounts,
      currentNetProfit: netProfit,
      totalEquityWithEarnings: totalEquityWithEarnings,
      totalLiabilitiesAndEquity: totalLiabilitiesAndEquity,
      isBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) <= 0.01,
      assetLines: assetLines,
      liabilityLines: liabilityLines,
      equityLines: equityLines,
    },
    orderProfitability: orderProfitability,
  };
}
