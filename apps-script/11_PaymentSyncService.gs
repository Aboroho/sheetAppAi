/**
 * 11_PaymentSyncService.gs
 * Phase 7: Steadfast Courier Payment Synchronization.
 *
 * Rules enforced:
 * - Employee provides only Steadfast Payment_ID (GET /payments/{payment_id})
 * - Captures verbatim API response in Courier_Payment_Snapshots with SHA-256 Payload_Hash
 * - Detects changes across re-fetches (Has_Changes + Diff_Summary) without creating duplicates
 * - Matches consignments by Order_ID (invoice, with Courier_Bookings fallback) and isolates Matched vs Unmatched
 * - Updates Orders courier financial columns idempotently
 * - Supports manual adjustments (Courier_Payment_Adjustments) & unmatched resolution with mandatory Reason & Audit_Logs
 */

function computeSha256Hex_(inputStr) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(inputStr || ''),
    Utilities.Charset.UTF_8
  );
  return bytes
    .map(function (b) {
      const v = b < 0 ? b + 256 : b;
      return ('0' + v.toString(16)).slice(-2);
    })
    .join('');
}

function roundCurrency_(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

function numVal_(v) {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
}

function normalizeSteadfastPaymentPayload_(paymentId, apiResp) {
  const paymentObj =
    (apiResp && apiResp.payment && typeof apiResp.payment === 'object'
      ? apiResp.payment
      : apiResp && apiResp.data && typeof apiResp.data === 'object' && !Array.isArray(apiResp.data)
      ? apiResp.data
      : apiResp) || {};

  const rawConsignments = Array.isArray(paymentObj.consignments)
    ? paymentObj.consignments
    : Array.isArray(apiResp && apiResp.consignments)
    ? apiResp.consignments
    : Array.isArray(apiResp && apiResp.data)
    ? apiResp.data
    : [];

  const steadfastPaymentId = String(paymentObj.payment_id || paymentId).trim();
  const statusLabel = String(
    paymentObj.status_label || paymentObj.status || (paymentObj.paid_at ? 'paid' : 'ready')
  ).trim();
  const paymentDate = String(
    paymentObj.paid_at || paymentObj.ready_at || paymentObj.created_at || nowIsoString()
  ).trim();

  const consignments = rawConsignments.map(function (c) {
    const cid = String(c.consignment_id || c.cid || '').trim();
    const invoice = String(c.invoice || c.order_id || '').trim();
    const collected = roundCurrency_(
      c.collected_amount !== undefined
        ? c.collected_amount
        : c.cod_amount !== undefined
        ? c.cod_amount
        : c.amount
    );
    const deliveryCharge = roundCurrency_(
      c.delivery_charge !== undefined ? c.delivery_charge : c.shipping_charge
    );
    const returnCharge = roundCurrency_(c.return_charge);
    const otherDeduction = roundCurrency_(
      (numVal_(c.cod_charge) || 0) +
        (numVal_(c.other_charge) || 0) +
        (numVal_(c.other_deduction) || 0)
    );
    const netAmount =
      c.net_amount !== undefined
        ? roundCurrency_(c.net_amount)
        : roundCurrency_(collected - deliveryCharge - returnCharge - otherDeduction);

    return {
      consignment_id: cid,
      invoice: invoice,
      collected_amount: collected,
      delivery_charge: deliveryCharge,
      return_charge: returnCharge,
      other_deduction: otherDeduction,
      net_amount: netAmount,
    };
  });

  let grossCollected = 0;
  let totalDelivery = 0;
  let totalReturn = 0;
  let totalOther = 0;
  let netPayable = 0;

  if (consignments.length > 0) {
    consignments.forEach(function (c) {
      grossCollected = roundCurrency_(grossCollected + c.collected_amount);
      totalDelivery = roundCurrency_(totalDelivery + c.delivery_charge);
      totalReturn = roundCurrency_(totalReturn + c.return_charge);
      totalOther = roundCurrency_(totalOther + c.other_deduction);
      netPayable = roundCurrency_(netPayable + c.net_amount);
    });
  } else {
    grossCollected = roundCurrency_(paymentObj.amount || 0);
    totalDelivery = roundCurrency_(paymentObj.charges || 0);
    totalReturn = 0;
    totalOther = 0;
    netPayable = roundCurrency_(
      paymentObj.total !== undefined ? paymentObj.total : grossCollected - totalDelivery
    );
  }

  // Canonical summary representation for stable change detection
  const canonicalForHash = JSON.stringify({
    payment_id: steadfastPaymentId,
    status_label: statusLabel,
    payment_date: paymentDate,
    gross: grossCollected,
    delivery: totalDelivery,
    ret: totalReturn,
    other: totalOther,
    net: netPayable,
    consignments: consignments,
  });

  return {
    steadfastPaymentId: steadfastPaymentId,
    statusLabel: statusLabel,
    paymentDate: paymentDate,
    grossCollected: grossCollected,
    totalDelivery: totalDelivery,
    totalReturn: totalReturn,
    totalOther: totalOther,
    netPayable: netPayable,
    consignments: consignments,
    payloadHash: computeSha256Hex_(canonicalForHash),
  };
}

function listSteadfastPayments(actorEmail, payload) {
  assertPermission(actorEmail, 'CourierPayments', 'view');
  const transportOverride = payload && payload._transportOverride;
  return steadfastRequest_('GET', '/payments', null, transportOverride);
}

function syncCourierPaymentById(actorEmail, idempotencyKey, payload) {
  const rawPaymentId = String((payload && payload.Steadfast_Payment_ID) || '').trim();
  const transportOverride = payload && payload._transportOverride;

  if (!rawPaymentId) {
    throw new Error('Steadfast_Payment_ID is required.');
  }

  assertPermission(actorEmail, 'CourierPayments', 'create');

  return executeIdempotent(idempotencyKey, 'courier.syncPayment', actorEmail, function () {
    const now = nowIsoString();
    const apiResp = steadfastRequest_(
      'GET',
      '/payments/' + encodeURIComponent(rawPaymentId),
      null,
      transportOverride
    );

    const parsed = normalizeSteadfastPaymentPayload_(rawPaymentId, apiResp);
    const steadfastPaymentId = parsed.steadfastPaymentId;

    // Lookup existing Courier_Payments record by Steadfast_Payment_ID (never duplicate)
    const existingPaymentRow = findRowByKey_(
      'Courier_Payments',
      'Steadfast_Payment_ID',
      steadfastPaymentId
    );
    const isRefetch = Boolean(existingPaymentRow);
    const paymentRecordId = existingPaymentRow
      ? String(existingPaymentRow.record.Payment_Record_ID)
      : generateId(BMS_CONFIG.ID_PREFIXES.PAYMENT);

    // Check latest snapshot hash for change detection
    const allSnapshots = getTableRecords_('Courier_Payment_Snapshots').filter(function (s) {
      return String(s.record.Steadfast_Payment_ID) === steadfastPaymentId;
    });
    const prevSnapshot =
      allSnapshots.length > 0 ? allSnapshots[allSnapshots.length - 1].record : null;

    let hasChanges = true;
    let diffSummary = 'Initial Steadfast payment sync';
    if (prevSnapshot) {
      if (String(prevSnapshot.Payload_Hash) === parsed.payloadHash) {
        hasChanges = false;
        diffSummary = 'No changes detected on re-fetch';
      } else {
        const prevNet = numVal_(existingPaymentRow ? existingPaymentRow.record.Net_Payable_Amount : 0);
        const prevStatus = existingPaymentRow ? String(existingPaymentRow.record.Status) : '';
        const diffs = [];
        if (prevStatus !== parsed.statusLabel) {
          diffs.push('Status: ' + prevStatus + ' -> ' + parsed.statusLabel);
        }
        if (roundCurrency_(prevNet) !== roundCurrency_(parsed.netPayable)) {
          diffs.push('Net Payable: ' + prevNet + ' -> ' + parsed.netPayable);
        }
        diffs.push('Consignments: ' + parsed.consignments.length);
        diffSummary = 'Updated on re-fetch (' + diffs.join('; ') + ')';
      }
    }

    // Index existing Orders and Courier_Bookings for matching
    const allOrders = getTableRecords_('Orders');
    const ordersById = {};
    allOrders.forEach(function (r) {
      ordersById[String(r.record.Order_ID)] = r;
    });

    const bookingsByCid = {};
    getTableRecords_('Courier_Bookings').forEach(function (b) {
      const cid = String(b.record.Steadfast_Consignment_ID || '').trim();
      if (cid && String(b.record.Booking_Status) === 'Booked') {
        bookingsByCid[cid] = String(b.record.Order_ID);
      }
    });

    // Index existing Courier_Payment_Orders for this Payment_Record_ID to prevent duplicates
    const existingPaymentOrders = getTableRecords_('Courier_Payment_Orders').filter(function (r) {
      return String(r.record.Payment_Record_ID) === paymentRecordId;
    });
    const existingPoByKey = {};
    existingPaymentOrders.forEach(function (r) {
      const k =
        String(r.record.Consignment_ID || '').trim() ||
        'INV:' + String(r.record.External_Invoice || '').trim();
      existingPoByKey[k] = r;
    });

    const newPaymentOrders = [];
    const matchedOrders = [];
    const unmatchedOrders = [];
    const orderStatusTarget =
      parsed.statusLabel.toLowerCase() === 'paid' ? 'Paid' : 'Pending Settlement';

    parsed.consignments.forEach(function (c) {
      let matchedOrderId = '';
      if (c.invoice && ordersById[c.invoice]) {
        matchedOrderId = c.invoice;
      } else if (c.consignment_id && bookingsByCid[c.consignment_id] && ordersById[bookingsByCid[c.consignment_id]]) {
        matchedOrderId = bookingsByCid[c.consignment_id];
      }

      const matchStatus = matchedOrderId ? 'Matched' : 'Unmatched';
      const lookupKey = c.consignment_id || 'INV:' + c.invoice;
      const existingPo = existingPoByKey[lookupKey];

      const poPayload = {
        Payment_Record_ID: paymentRecordId,
        Steadfast_Payment_ID: steadfastPaymentId,
        Consignment_ID: c.consignment_id,
        External_Invoice: c.invoice,
        Matched_Order_ID: matchedOrderId,
        Match_Status: matchStatus,
        Collected_Amount: c.collected_amount,
        Delivery_Charge: c.delivery_charge,
        Return_Charge: c.return_charge,
        Other_Deduction: c.other_deduction,
        Net_Amount: c.net_amount,
        Updated_At: now,
      };

      if (existingPo) {
        // Preserve manual unmatched resolution if already matched internally
        if (!matchedOrderId && String(existingPo.record.Match_Status) === 'Matched' && existingPo.record.Matched_Order_ID) {
          poPayload.Matched_Order_ID = existingPo.record.Matched_Order_ID;
          poPayload.Match_Status = 'Matched';
          matchedOrderId = String(existingPo.record.Matched_Order_ID);
        }
        updateRowByIndex_('Courier_Payment_Orders', existingPo.rowIndex, poPayload);
      } else {
        poPayload.Payment_Order_ID = generateId(BMS_CONFIG.ID_PREFIXES.PAYMENT_ORDER);
        newPaymentOrders.push(poPayload);
      }

      if (matchedOrderId && ordersById[matchedOrderId]) {
        const ordRow = ordersById[matchedOrderId];
        updateRowByIndex_('Orders', ordRow.rowIndex, {
          Payment_Status: orderStatusTarget,
          Courier_Collected_Amount: c.collected_amount,
          Courier_Delivery_Fee: c.delivery_charge,
          Courier_Return_Fee: c.return_charge,
          Courier_Other_Deductions: c.other_deduction,
          Courier_Net_Payable: c.net_amount,
          Steadfast_Payment_ID: steadfastPaymentId,
        });
        matchedOrders.push({
          Order_ID: matchedOrderId,
          Consignment_ID: c.consignment_id,
          Collected_Amount: c.collected_amount,
          Delivery_Charge: c.delivery_charge,
          Return_Charge: c.return_charge,
          Other_Deduction: c.other_deduction,
          Net_Amount: c.net_amount,
        });
      } else {
        unmatchedOrders.push({
          Consignment_ID: c.consignment_id,
          External_Invoice: c.invoice,
          Collected_Amount: c.collected_amount,
          Net_Amount: c.net_amount,
        });
      }
    });

    if (newPaymentOrders.length > 0) {
      appendRowObjects_('Courier_Payment_Orders', newPaymentOrders);
    }

    const paymentSummaryRecord = {
      Payment_Record_ID: paymentRecordId,
      Steadfast_Payment_ID: steadfastPaymentId,
      Payment_Date: parsed.paymentDate,
      Status: parsed.statusLabel,
      Gross_Collected: parsed.grossCollected,
      Total_Delivery_Charges: parsed.totalDelivery,
      Total_Return_Charges: parsed.totalReturn,
      Total_Other_Deductions: parsed.totalOther,
      Net_Payable_Amount: parsed.netPayable,
      Matched_Count: matchedOrders.length,
      Unmatched_Count: unmatchedOrders.length,
      Last_Fetched_At: now,
      Synced_By: actorEmail,
    };

    if (existingPaymentRow) {
      updateRowByIndex_('Courier_Payments', existingPaymentRow.rowIndex, paymentSummaryRecord);
    } else {
      appendRowObject_('Courier_Payments', paymentSummaryRecord);
    }

    const snapshotRecord = {
      Snapshot_ID: generateId(BMS_CONFIG.ID_PREFIXES.SNAPSHOT),
      Payment_Record_ID: paymentRecordId,
      Steadfast_Payment_ID: steadfastPaymentId,
      Fetched_At: now,
      Payload_Hash: parsed.payloadHash,
      Has_Changes: hasChanges,
      Diff_Summary: diffSummary,
      Raw_API_JSON: JSON.stringify(apiResp),
    };
    appendRowObject_('Courier_Payment_Snapshots', snapshotRecord);

    if (
      parsed.statusLabel.toLowerCase() === 'paid' &&
      typeof postCourierPaymentSettlementJournal_ === 'function'
    ) {
      postCourierPaymentSettlementJournal_(actorEmail, paymentSummaryRecord);
    }

    logAudit(
      actorEmail,
      'CourierPayment',
      paymentRecordId,
      isRefetch ? 'REFETCH_PAYMENT' : 'SYNC_PAYMENT',
      existingPaymentRow ? existingPaymentRow.record : null,
      paymentSummaryRecord,
      diffSummary
    );

    return {
      isRefetch: isRefetch,
      hasChanges: hasChanges,
      diffSummary: diffSummary,
      payment: paymentSummaryRecord,
      snapshot: snapshotRecord,
      matchedOrders: matchedOrders,
      unmatchedOrders: unmatchedOrders,
    };
  });
}

function addCourierPaymentAdjustment(actorEmail, idempotencyKey, payload) {
  const paymentRecordId = String((payload && payload.Payment_Record_ID) || '').trim();
  const orderId = String((payload && payload.Order_ID) || '').trim();
  const amount = roundCurrency_(payload && payload.Amount);
  const adjType = String((payload && payload.Adjustment_Type) || 'Manual_Adjustment').trim();
  const reason = String((payload && payload.Reason) || '').trim();

  if (!paymentRecordId) throw new Error('Payment_Record_ID is required.');
  if (!reason) throw new Error('A mandatory Reason is required for courier payment adjustments.');
  if (amount === 0) throw new Error('Adjustment Amount cannot be zero.');

  assertPermission(actorEmail, 'CourierPayments', 'approve');

  return executeIdempotent(idempotencyKey, 'courier.addPaymentAdjustment', actorEmail, function () {
    const payRow = findRowByKey_('Courier_Payments', 'Payment_Record_ID', paymentRecordId);
    if (!payRow) {
      throw new Error('Courier payment record not found: ' + paymentRecordId);
    }

    if (orderId) {
      const ordRow = findRowByKey_('Orders', 'Order_ID', orderId);
      if (!ordRow) {
        throw new Error('Referenced Order_ID not found: ' + orderId);
      }
      const nextNet = roundCurrency_(numVal_(ordRow.record.Courier_Net_Payable) + amount);
      updateRowByIndex_('Orders', ordRow.rowIndex, {
        Courier_Net_Payable: nextNet,
      });
    }

    const now = nowIsoString();
    const adjRecord = {
      Adjustment_ID: generateId(BMS_CONFIG.ID_PREFIXES.PAYMENT_ADJ),
      Payment_Record_ID: paymentRecordId,
      Order_ID: orderId,
      Amount: amount,
      Adjustment_Type: adjType,
      Reason: reason,
      Created_By: actorEmail,
      Created_At: now,
    };
    appendRowObject_('Courier_Payment_Adjustments', adjRecord);

    logAudit(
      actorEmail,
      'CourierPaymentAdjustment',
      adjRecord.Adjustment_ID,
      'CREATE_ADJUSTMENT',
      null,
      adjRecord,
      reason
    );

    return adjRecord;
  });
}

function resolveUnmatchedPaymentOrder(actorEmail, idempotencyKey, payload) {
  const paymentOrderId = String((payload && payload.Payment_Order_ID) || '').trim();
  const targetOrderId = String((payload && payload.Order_ID) || '').trim();
  const reason = String((payload && payload.Reason) || '').trim();

  if (!paymentOrderId || !targetOrderId) {
    throw new Error('Payment_Order_ID and Order_ID are required.');
  }
  if (!reason) {
    throw new Error('A mandatory Reason is required to manually match an unmatched payment order.');
  }

  assertPermission(actorEmail, 'CourierPayments', 'edit');

  return executeIdempotent(idempotencyKey, 'courier.resolveUnmatchedOrder', actorEmail, function () {
    const poRow = findRowByKey_('Courier_Payment_Orders', 'Payment_Order_ID', paymentOrderId);
    if (!poRow) throw new Error('Payment order line not found: ' + paymentOrderId);

    const ordRow = findRowByKey_('Orders', 'Order_ID', targetOrderId);
    if (!ordRow) throw new Error('Target Order not found: ' + targetOrderId);

    const payRow = findRowByKey_(
      'Courier_Payments',
      'Payment_Record_ID',
      poRow.record.Payment_Record_ID
    );
    const now = nowIsoString();
    const beforePo = Object.assign({}, poRow.record);

    updateRowByIndex_('Courier_Payment_Orders', poRow.rowIndex, {
      Matched_Order_ID: targetOrderId,
      Match_Status: 'Matched',
      Updated_At: now,
    });

    const payStatus =
      payRow && String(payRow.record.Status).toLowerCase() === 'paid'
        ? 'Paid'
        : 'Pending Settlement';

    updateRowByIndex_('Orders', ordRow.rowIndex, {
      Payment_Status: payStatus,
      Courier_Collected_Amount: numVal_(poRow.record.Collected_Amount),
      Courier_Delivery_Fee: numVal_(poRow.record.Delivery_Charge),
      Courier_Return_Fee: numVal_(poRow.record.Return_Charge),
      Courier_Other_Deductions: numVal_(poRow.record.Other_Deduction),
      Courier_Net_Payable: numVal_(poRow.record.Net_Amount),
      Steadfast_Payment_ID: poRow.record.Steadfast_Payment_ID,
    });

    if (payRow) {
      const allPos = getTableRecords_('Courier_Payment_Orders').filter(function (r) {
        return String(r.record.Payment_Record_ID) === String(payRow.record.Payment_Record_ID);
      });
      const matchedCount = allPos.filter(function (r) {
        return String(r.record.Match_Status) === 'Matched';
      }).length;
      const unmatchedCount = allPos.length - matchedCount;
      updateRowByIndex_('Courier_Payments', payRow.rowIndex, {
        Matched_Count: matchedCount,
        Unmatched_Count: unmatchedCount,
      });
    }

    logAudit(
      actorEmail,
      'CourierPaymentOrder',
      paymentOrderId,
      'RESOLVE_UNMATCHED',
      beforePo,
      {Matched_Order_ID: targetOrderId, Match_Status: 'Matched'},
      reason
    );

    return {
      Payment_Order_ID: paymentOrderId,
      Matched_Order_ID: targetOrderId,
    };
  });
}

function getCourierPaymentDetail(actorEmail, paymentRecordId) {
  assertPermission(actorEmail, 'CourierPayments', 'view');
  const payRow = findRowByKey_('Courier_Payments', 'Payment_Record_ID', paymentRecordId);
  if (!payRow) throw new Error('Payment record not found: ' + paymentRecordId);

  const orders = getTableRecords_('Courier_Payment_Orders')
    .filter(function (r) {
      return String(r.record.Payment_Record_ID) === String(paymentRecordId);
    })
    .map(function (r) {
      return r.record;
    });

  const snapshots = getTableRecords_('Courier_Payment_Snapshots')
    .filter(function (r) {
      return String(r.record.Payment_Record_ID) === String(paymentRecordId);
    })
    .map(function (r) {
      return r.record;
    });

  const adjustments = getTableRecords_('Courier_Payment_Adjustments')
    .filter(function (r) {
      return String(r.record.Payment_Record_ID) === String(paymentRecordId);
    })
    .map(function (r) {
      return r.record;
    });

  return {
    payment: payRow.record,
    orders: orders,
    snapshots: snapshots,
    adjustments: adjustments,
  };
}
