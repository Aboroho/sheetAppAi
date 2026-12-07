/**
 * 09_DeliveryReturnService.gs
 * Phase 5: Manual Item-Level Delivery Confirmation, Physical Return Receiving & Inspection,
 * and Linked Exchange Replacement Orders.
 *
 * Rules enforced:
 * - Delivery is confirmed manually per Order_Item (full delivery, partial delivery, full return).
 * - Returned items move from Courier_Stock -> Returned_Awaiting_Inspection (never directly to Available_Stock).
 * - Physical return receiving records Receiving_Store_ID (cross-store returns supported).
 * - Only items inspected as "Sellable" increment Physical_Stock / Available_Stock at Receiving_Store_ID;
 *   "Damaged/Unsellable" items move into Damaged_Stock.
 * - Exchanges create an independent replacement order (Is_Exchange_Order = TRUE, Original_Order_ID)
 *   with its own Stock_Reservations and independent dispatch workflow.
 */

function confirmDelivery(actorEmail, idempotencyKey, payload) {
  const orderId = String((payload && payload.Order_ID) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  const itemsInput = payload && payload.items;

  if (!orderId) throw new Error('Order_ID is required.');
  if (!Array.isArray(itemsInput) || itemsInput.length === 0) {
    throw new Error('At least one delivery line item is required.');
  }

  const orderRow = findRowByKey_('Orders', 'Order_ID', orderId);
  if (!orderRow) throw new Error('Order not found: ' + orderId);
  const order = orderRow.record;
  const currentStatus = String(order.Order_Status || '');

  assertPermission(actorEmail, 'Deliveries', 'create', order.Fulfillment_Store_ID);

  if (currentStatus !== 'Dispatched' && currentStatus !== 'Partially Delivered') {
    throw new Error(
      'Delivery confirmation requires Order_Status to be Dispatched or Partially Delivered (current: "' +
        currentStatus +
        '").'
    );
  }

  return executeIdempotent(idempotencyKey, 'delivery.confirm', actorEmail, function () {
    const now = nowIsoString();
    const deliveryId = generateId(BMS_CONFIG.ID_PREFIXES.DELIVERY);

    const orderItemRows = getTableRecords_('Order_Items').filter(function (r) {
      return String(r.record.Order_ID) === orderId;
    });
    if (orderItemRows.length === 0) {
      throw new Error('No Order_Items found for order ' + orderId);
    }

    const orderItemMap = {};
    orderItemRows.forEach(function (row) {
      orderItemMap[String(row.record.Order_Item_ID)] = row;
    });

    const deliveryItems = [];
    let batchDelivered = 0;
    let batchReturned = 0;

    for (let i = 0; i < itemsInput.length; i++) {
      const line = itemsInput[i];
      const oiId = String(line.Order_Item_ID || '').trim();
      const delQty = Math.floor(toIntOrNum_(line.Delivered_Qty, 0));
      const retQty = Math.floor(toIntOrNum_(line.Returned_Qty, 0));

      if (delQty < 0 || retQty < 0) {
        throw new Error('Delivered_Qty and Returned_Qty cannot be negative.');
      }
      if (delQty === 0 && retQty === 0) continue;

      const oiRow = orderItemMap[oiId];
      if (!oiRow) {
        throw new Error('Order_Item_ID "' + oiId + '" does not belong to order ' + orderId);
      }

      const oi = oiRow.record;
      const ordered = toIntOrNum_(oi.Quantity, 0);
      const prevDel = toIntOrNum_(oi.Delivered_Qty, 0);
      const prevRet = toIntOrNum_(oi.Returned_Qty, 0);
      const remaining = ordered - prevDel - prevRet;

      if (delQty + retQty > remaining) {
        throw new Error(
          'Line ' +
            oi.SKU +
            ' exceeds remaining unconfirmed qty (Remaining: ' +
            remaining +
            ', Entered: ' +
            (delQty + retQty) +
            ').'
        );
      }

      const varRow = findRowByKey_('Variants', 'Variant_ID', oi.Variant_ID);
      const wacSnapshot =
        toIntOrNum_(oi.Unit_Cost_Snapshot, 0) > 0
          ? roundCurrency_(toIntOrNum_(oi.Unit_Cost_Snapshot, 0))
          : varRow
          ? roundCurrency_(toIntOrNum_(varRow.record.Weighted_Avg_Cost, 0))
          : 0;

      if (delQty > 0) {
        applyStockDelta_({
          storeId: order.Fulfillment_Store_ID,
          variantId: oi.Variant_ID,
          deltaCourier: -delQty,
          quantity: delQty,
          movementType: 'DELIVERY_CONFIRMED',
          bucketFrom: 'Courier_Stock',
          bucketTo: 'Customer_Delivered',
          unitCost: wacSnapshot,
          referenceType: 'Delivery',
          referenceId: deliveryId,
          actorEmail: actorEmail,
          notes: 'Delivered ' + delQty + ' of ' + oi.SKU + ' for ' + orderId,
        });
      }

      if (retQty > 0) {
        applyStockDelta_({
          storeId: order.Fulfillment_Store_ID,
          variantId: oi.Variant_ID,
          deltaCourier: -retQty,
          deltaReturnedAwaiting: retQty,
          quantity: retQty,
          movementType: 'RETURN_IN_TRANSIT',
          bucketFrom: 'Courier_Stock',
          bucketTo: 'Returned_Awaiting_Inspection',
          unitCost: wacSnapshot,
          referenceType: 'Delivery',
          referenceId: deliveryId,
          actorEmail: actorEmail,
          notes:
            'Courier return recorded (' +
            retQty +
            ' of ' +
            oi.SKU +
            '); awaiting physical store receipt & inspection',
        });
      }

      const nextDel = prevDel + delQty;
      const nextRet = prevRet + retQty;
      updateRowByIndex_('Order_Items', oiRow.rowIndex, {
        Delivered_Qty: nextDel,
        Returned_Qty: nextRet,
        Unit_Cost_Snapshot: wacSnapshot,
      });
      oi.Delivered_Qty = nextDel;
      oi.Returned_Qty = nextRet;

      deliveryItems.push({
        Delivery_Item_ID: generateId(BMS_CONFIG.ID_PREFIXES.DELIVERY_ITEM),
        Delivery_ID: deliveryId,
        Order_Item_ID: oiId,
        Variant_ID: oi.Variant_ID,
        Delivered_Qty: delQty,
        Returned_Qty: retQty,
      });

      batchDelivered += delQty;
      batchReturned += retQty;
    }

    if (deliveryItems.length === 0) {
      throw new Error('At least one line must have Delivered_Qty > 0 or Returned_Qty > 0.');
    }

    let totalOrdered = 0;
    let totalDelivered = 0;
    let totalReturned = 0;
    orderItemRows.forEach(function (r) {
      totalOrdered += toIntOrNum_(r.record.Quantity, 0);
      totalDelivered += toIntOrNum_(r.record.Delivered_Qty, 0);
      totalReturned += toIntOrNum_(r.record.Returned_Qty, 0);
    });

    let nextOrderStatus = currentStatus;
    if (totalDelivered === totalOrdered) {
      nextOrderStatus = 'Delivered';
    } else if (totalDelivered > 0) {
      nextOrderStatus = 'Partially Delivered';
    } else if (totalReturned > 0) {
      nextOrderStatus = 'Returned';
    }

    const batchOutcome =
      batchReturned === 0 && totalDelivered === totalOrdered
        ? 'Full Delivery'
        : batchDelivered === 0 && batchReturned > 0
        ? 'Full Return'
        : 'Partial Delivery';

    const deliveryRecord = {
      Delivery_ID: deliveryId,
      Order_ID: orderId,
      Confirmed_By: actorEmail,
      Confirmed_At: now,
      Delivery_Outcome: batchOutcome,
      Notes: notes,
    };

    appendRowObject_('Deliveries', deliveryRecord);
    appendRowObjects_('Delivery_Items', deliveryItems);

    if (typeof postDeliveryJournal_ === 'function') {
      postDeliveryJournal_(
        actorEmail,
        order,
        orderItemRows.map(function (r) { return r.record; }),
        deliveryRecord,
        deliveryItems
      );
    }

    if (nextOrderStatus !== currentStatus) {
      updateRowByIndex_('Orders', orderRow.rowIndex, {
        Order_Status: nextOrderStatus,
      });
      appendRowObject_('Order_Status_History', {
        History_ID: generateId(BMS_CONFIG.ID_PREFIXES.ORDER_HISTORY),
        Order_ID: orderId,
        From_Status: currentStatus,
        To_Status: nextOrderStatus,
        Changed_By: actorEmail,
        Changed_At: now,
        Reason:
          'Manual delivery confirmation ' +
          deliveryId +
          ' (' +
          batchOutcome +
          ': Del ' +
          batchDelivered +
          ', Ret ' +
          batchReturned +
          ')',
      });
    }

    logAudit(
      actorEmail,
      'Delivery',
      deliveryId,
      'CONFIRM_DELIVERY',
      {Order_Status: currentStatus},
      {delivery: deliveryRecord, items: deliveryItems, Order_Status: nextOrderStatus},
      notes || batchOutcome
    );

    return {
      delivery: deliveryRecord,
      items: deliveryItems,
      orderStatus: nextOrderStatus,
    };
  });
}

function receivePhysicalReturn(actorEmail, idempotencyKey, payload) {
  const orderId = String((payload && payload.Order_ID) || '').trim();
  const deliveryId = String((payload && payload.Delivery_ID) || '').trim();
  const receivingStoreId = String((payload && payload.Receiving_Store_ID) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  const itemsInput = payload && payload.items;

  if (!orderId) throw new Error('Order_ID is required.');
  if (!receivingStoreId) throw new Error('Receiving_Store_ID is required.');
  if (!Array.isArray(itemsInput) || itemsInput.length === 0) {
    throw new Error('At least one returned line item is required.');
  }

  assertPermission(actorEmail, 'Deliveries', 'create', receivingStoreId);
  assertActiveStore_(receivingStoreId);

  const orderRow = findRowByKey_('Orders', 'Order_ID', orderId);
  if (!orderRow) throw new Error('Order not found: ' + orderId);
  const order = orderRow.record;
  const originStoreId = String(order.Fulfillment_Store_ID || '');

  return executeIdempotent(idempotencyKey, 'return.receive', actorEmail, function () {
    const now = nowIsoString();
    const returnId = generateId(BMS_CONFIG.ID_PREFIXES.RETURN);

    const orderItemRows = getTableRecords_('Order_Items').filter(function (r) {
      return String(r.record.Order_ID) === orderId;
    });
    const orderItemMap = {};
    orderItemRows.forEach(function (r) {
      orderItemMap[String(r.record.Order_Item_ID)] = r.record;
    });

    // Compute already physically received return quantities per Order_Item_ID
    const existingReturns = getTableRecords_('Returns').filter(function (r) {
      return String(r.record.Order_ID) === orderId;
    });
    const existingReturnIds = {};
    existingReturns.forEach(function (r) {
      existingReturnIds[String(r.record.Return_ID)] = true;
    });
    const receivedSoFar = {};
    getTableRecords_('Return_Items').forEach(function (ri) {
      if (existingReturnIds[String(ri.record.Return_ID)]) {
        const oiId = String(ri.record.Order_Item_ID);
        receivedSoFar[oiId] = (receivedSoFar[oiId] || 0) + toIntOrNum_(ri.record.Quantity, 0);
      }
    });

    const builtItems = [];
    for (let i = 0; i < itemsInput.length; i++) {
      const line = itemsInput[i];
      const oiId = String(line.Order_Item_ID || '').trim();
      const qty = Math.floor(toIntOrNum_(line.Quantity, 0));
      if (qty <= 0) continue;

      const oi = orderItemMap[oiId];
      if (!oi) {
        throw new Error('Order_Item_ID "' + oiId + '" does not belong to order ' + orderId);
      }

      const confirmedReturned = toIntOrNum_(oi.Returned_Qty, 0);
      const alreadyReceived = receivedSoFar[oiId] || 0;
      const pendingPhysicalReceipt = confirmedReturned - alreadyReceived;
      if (qty > pendingPhysicalReceipt) {
        throw new Error(
          'Cannot physically receive ' +
            qty +
            ' of ' +
            oi.SKU +
            ' (Returned & unreceived: ' +
            pendingPhysicalReceipt +
            ').'
        );
      }

      // Check Returned_Awaiting_Inspection balance at origin fulfillment store
      const originBal = getOrCreateBalanceRow_(originStoreId, oi.Variant_ID);
      const awaitingOrigin = toIntOrNum_(originBal.record.Returned_Awaiting_Inspection, 0);
      if (awaitingOrigin < qty) {
        throw new Error(
          'Insufficient Returned_Awaiting_Inspection at ' +
            originStoreId +
            ' for ' +
            oi.SKU +
            ' (Available: ' +
            awaitingOrigin +
            ').'
        );
      }

      // If received at a different store than origin, transfer Returned_Awaiting_Inspection to receiving store
      if (receivingStoreId !== originStoreId) {
        applyStockDelta_({
          storeId: originStoreId,
          variantId: oi.Variant_ID,
          deltaReturnedAwaiting: -qty,
          quantity: qty,
          movementType: 'RETURN_CROSS_STORE_OUT',
          bucketFrom: 'Returned_Awaiting_Inspection',
          bucketTo: 'Receiving_Store_Inspection',
          unitCost: toIntOrNum_(oi.Unit_Cost_Snapshot, 0),
          referenceType: 'Return',
          referenceId: returnId,
          actorEmail: actorEmail,
          notes: 'Returned parcel from ' + orderId + ' physically received at ' + receivingStoreId,
        });
        applyStockDelta_({
          storeId: receivingStoreId,
          variantId: oi.Variant_ID,
          deltaReturnedAwaiting: qty,
          quantity: qty,
          movementType: 'RETURN_PHYSICALLY_RECEIVED',
          bucketFrom: 'Courier_Return',
          bucketTo: 'Returned_Awaiting_Inspection',
          unitCost: toIntOrNum_(oi.Unit_Cost_Snapshot, 0),
          referenceType: 'Return',
          referenceId: returnId,
          actorEmail: actorEmail,
          notes: 'Physically received at ' + receivingStoreId + ' (Origin: ' + originStoreId + ')',
        });
      } else {
        appendRowObject_('Stock_Movements', {
          Movement_ID: generateId(BMS_CONFIG.ID_PREFIXES.MOVEMENT),
          Timestamp: now,
          Store_ID: receivingStoreId,
          Variant_ID: oi.Variant_ID,
          Movement_Type: 'RETURN_PHYSICALLY_RECEIVED',
          Quantity: qty,
          Bucket_From: 'Courier_Return',
          Bucket_To: 'Returned_Awaiting_Inspection',
          Unit_Cost: toIntOrNum_(oi.Unit_Cost_Snapshot, 0),
          Reference_Type: 'Return',
          Reference_ID: returnId,
          Actor_Email: actorEmail,
          Notes: 'Physically received at ' + receivingStoreId + '; awaiting inspection',
        });
      }

      builtItems.push({
        Return_Item_ID: generateId(BMS_CONFIG.ID_PREFIXES.RETURN_ITEM),
        Return_ID: returnId,
        Order_Item_ID: oiId,
        Variant_ID: oi.Variant_ID,
        Quantity: qty,
        Condition: String(line.Condition || 'New/Sealed').trim(),
        Inspection_Result: 'Pending',
      });
      receivedSoFar[oiId] = alreadyReceived + qty;
    }

    if (builtItems.length === 0) {
      throw new Error('Specify Quantity > 0 for at least one returned item.');
    }

    const returnRecord = {
      Return_ID: returnId,
      Order_ID: orderId,
      Delivery_ID: deliveryId,
      Receiving_Store_ID: receivingStoreId,
      Received_By: actorEmail,
      Received_At: now,
      Inspected_By: '',
      Inspected_At: '',
      Status: 'Awaiting Inspection',
      Notes: notes,
    };

    appendRowObject_('Returns', returnRecord);
    appendRowObjects_('Return_Items', builtItems);

    logAudit(
      actorEmail,
      'Return',
      returnId,
      'RECEIVE_RETURN',
      null,
      {ret: returnRecord, items: builtItems},
      notes || 'Physical return received at ' + receivingStoreId
    );

    return {
      ret: returnRecord,
      items: builtItems,
    };
  });
}

function inspectReturn(actorEmail, idempotencyKey, payload) {
  const returnId = String((payload && payload.Return_ID) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  const itemsInput = payload && payload.items;

  if (!returnId) throw new Error('Return_ID is required.');
  if (!Array.isArray(itemsInput) || itemsInput.length === 0) {
    throw new Error('Inspection decisions per Return_Item_ID are required.');
  }

  const returnRow = findRowByKey_('Returns', 'Return_ID', returnId);
  if (!returnRow) throw new Error('Return not found: ' + returnId);
  const ret = returnRow.record;
  const receivingStoreId = String(ret.Receiving_Store_ID || '');

  assertPermission(actorEmail, 'Deliveries', 'edit', receivingStoreId);

  if (String(ret.Status) === 'Inspected') {
    throw new Error('Return "' + returnId + '" has already been inspected.');
  }

  return executeIdempotent(idempotencyKey, 'return.inspect', actorEmail, function () {
    const now = nowIsoString();
    const returnItemRows = getTableRecords_('Return_Items').filter(function (r) {
      return String(r.record.Return_ID) === returnId;
    });
    if (returnItemRows.length === 0) {
      throw new Error('No Return_Items found for ' + returnId);
    }

    const decisionByItemId = {};
    itemsInput.forEach(function (d) {
      decisionByItemId[String(d.Return_Item_ID || '').trim()] = d;
    });

    const updatedItems = [];
    const damagedForAccounting = [];
    for (let i = 0; i < returnItemRows.length; i++) {
      const riRow = returnItemRows[i];
      const ri = riRow.record;
      const decision = decisionByItemId[String(ri.Return_Item_ID)];
      if (!decision) {
        throw new Error('Missing inspection decision for Return_Item_ID ' + ri.Return_Item_ID);
      }

      const condition = String(decision.Condition || ri.Condition || '').trim();
      const result = String(decision.Inspection_Result || '').trim();

      if (BMS_CONFIG.RETURN_CONDITIONS.indexOf(condition) === -1) {
        throw new Error(
          'Invalid Condition "' + condition + '". Allowed: ' + BMS_CONFIG.RETURN_CONDITIONS.join(', ')
        );
      }
      if (BMS_CONFIG.INSPECTION_RESULTS.indexOf(result) === -1) {
        throw new Error(
          'Invalid Inspection_Result "' +
            result +
            '". Allowed: ' +
            BMS_CONFIG.INSPECTION_RESULTS.join(', ')
        );
      }

      const qty = toIntOrNum_(ri.Quantity, 0);
      const oiRow = findRowByKey_('Order_Items', 'Order_Item_ID', ri.Order_Item_ID);
      const wacCost = oiRow ? toIntOrNum_(oiRow.record.Unit_Cost_Snapshot, 0) : 0;

      if (result === 'Sellable') {
        // Return sellable product to Physical_Stock & Available_Stock at Receiving_Store_ID
        applyStockDelta_({
          storeId: receivingStoreId,
          variantId: ri.Variant_ID,
          deltaPhysical: qty,
          deltaReturnedAwaiting: -qty,
          quantity: qty,
          movementType: 'RETURN_INSPECT_SELLABLE',
          bucketFrom: 'Returned_Awaiting_Inspection',
          bucketTo: 'Available_Stock',
          unitCost: wacCost,
          referenceType: 'Return',
          referenceId: returnId,
          actorEmail: actorEmail,
          notes: 'Inspected Sellable (' + condition + ') at ' + receivingStoreId,
        });
      } else {
        // Damaged / Unsellable -> quarantine into Damaged_Stock (never Available_Stock)
        applyStockDelta_({
          storeId: receivingStoreId,
          variantId: ri.Variant_ID,
          deltaReturnedAwaiting: -qty,
          deltaDamaged: qty,
          quantity: qty,
          movementType: 'RETURN_INSPECT_DAMAGED',
          bucketFrom: 'Returned_Awaiting_Inspection',
          bucketTo: 'Damaged_Stock',
          unitCost: wacCost,
          referenceType: 'Return',
          referenceId: returnId,
          actorEmail: actorEmail,
          notes: 'Inspected Damaged/Unsellable (' + condition + ') at ' + receivingStoreId,
        });
        damagedForAccounting.push({
          Quantity: qty,
          Unit_Cost: wacCost,
        });
      }

      updateRowByIndex_('Return_Items', riRow.rowIndex, {
        Condition: condition,
        Inspection_Result: result,
      });
      updatedItems.push(Object.assign({}, ri, {Condition: condition, Inspection_Result: result}));
    }

    const patch = {
      Inspected_By: actorEmail,
      Inspected_At: now,
      Status: 'Inspected',
      Notes: notes ? (ret.Notes ? ret.Notes + ' | ' + notes : notes) : ret.Notes,
    };
    updateRowByIndex_('Returns', returnRow.rowIndex, patch);
    const afterReturn = Object.assign({}, ret, patch);

    if (damagedForAccounting.length > 0 && typeof postDamagedReturnJournal_ === 'function') {
      postDamagedReturnJournal_(actorEmail, afterReturn, damagedForAccounting);
    }

    logAudit(
      actorEmail,
      'Return',
      returnId,
      'INSPECT_RETURN',
      ret,
      {ret: afterReturn, items: updatedItems},
      notes || 'Return inspection completed'
    );

    return {
      ret: afterReturn,
      items: updatedItems,
    };
  });
}

function createExchange(actorEmail, idempotencyKey, payload) {
  const originalOrderId = String((payload && payload.Original_Order_ID) || '').trim();
  const returnId = String((payload && payload.Return_ID) || '').trim();
  const fulfillmentStoreId = String((payload && payload.Fulfillment_Store_ID) || '').trim();
  const orderSource = String((payload && payload.Order_Source) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  const itemsInput = payload && payload.items;

  if (!originalOrderId) throw new Error('Original_Order_ID is required.');
  const origRow = findRowByKey_('Orders', 'Order_ID', originalOrderId);
  if (!origRow) throw new Error('Original order not found: ' + originalOrderId);
  const orig = origRow.record;

  const storeId = fulfillmentStoreId || String(orig.Fulfillment_Store_ID);
  assertPermission(actorEmail, 'Orders', 'create', storeId);
  assertActiveStore_(storeId);

  if (!isPostDispatchStatus_(orig.Order_Status)) {
    throw new Error(
      'Exchanges can only be linked to post-dispatch orders (Dispatched, Partially Delivered, Delivered, or Returned).'
    );
  }

  if (returnId) {
    const retRow = findRowByKey_('Returns', 'Return_ID', returnId);
    if (!retRow) throw new Error('Return not found: ' + returnId);
    if (String(retRow.record.Order_ID) !== originalOrderId) {
      throw new Error('Return_ID "' + returnId + '" does not belong to order ' + originalOrderId);
    }
  }

  return executeIdempotent(idempotencyKey, 'exchange.create', actorEmail, function () {
    const now = nowIsoString();
    const exchangeId = generateId(BMS_CONFIG.ID_PREFIXES.EXCHANGE);
    const replacementOrderId = generateId(BMS_CONFIG.ID_PREFIXES.ORDER);

    const built = validateAndBuildOrderLines_(replacementOrderId, itemsInput);
    const orderDiscount = roundCurrency_(toIntOrNum_(payload && payload.Order_Discount, 0));
    const packagingCharge = roundCurrency_(toIntOrNum_(payload && payload.Packaging_Charge, 0));
    const shippingCharge = roundCurrency_(toIntOrNum_(payload && payload.Shipping_Charge, 0));
    const replacementTotal = roundCurrency_(
      built.itemsSubtotal - orderDiscount + packagingCharge + shippingCharge
    );
    if (replacementTotal < 0) {
      throw new Error('Replacement Order Grand Total cannot be negative.');
    }

    // Reserve stock independently for the replacement order
    reserveOrderLines_(replacementOrderId, storeId, built.items, actorEmail);

    const ctx = resolveUserContext(actorEmail);
    const replacementOrder = {
      Order_ID: replacementOrderId,
      Customer_ID: orig.Customer_ID,
      Order_Source: orderSource || orig.Order_Source || 'Other',
      Fulfillment_Store_ID: storeId,
      Salesperson_ID: String((payload && payload.Salesperson_ID) || ctx.employeeId || orig.Salesperson_ID || ''),
      Order_Date: now.slice(0, 10),
      Order_Status: 'Confirmed',
      Items_Subtotal: built.itemsSubtotal,
      Order_Discount: orderDiscount,
      Packaging_Charge: packagingCharge,
      Shipping_Charge: shippingCharge,
      Grand_Total: replacementTotal,
      Payment_Status: 'Unpaid',
      Courier_Collected_Amount: 0,
      Courier_Delivery_Fee: 0,
      Courier_Return_Fee: 0,
      Courier_Other_Deductions: 0,
      Courier_Net_Payable: 0,
      Steadfast_Payment_ID: '',
      Is_Exchange_Order: true,
      Original_Order_ID: originalOrderId,
      Notes: notes || 'Exchange replacement for ' + originalOrderId,
    };

    appendRowObject_('Orders', replacementOrder);
    appendRowObjects_('Order_Items', built.items);
    appendRowObject_('Order_Status_History', {
      History_ID: generateId(BMS_CONFIG.ID_PREFIXES.ORDER_HISTORY),
      Order_ID: replacementOrderId,
      From_Status: '',
      To_Status: 'Confirmed',
      Changed_By: actorEmail,
      Changed_At: now,
      Reason: 'Exchange replacement created for ' + originalOrderId + ' (' + exchangeId + ')',
    });

    const returnedCredit = roundCurrency_(toIntOrNum_(payload && payload.Returned_Credit_Amount, 0));
    const priceDifference =
      payload && payload.Price_Difference !== undefined
        ? roundCurrency_(toIntOrNum_(payload.Price_Difference, 0))
        : roundCurrency_(replacementTotal - returnedCredit);

    const exchangeRecord = {
      Exchange_ID: exchangeId,
      Original_Order_ID: originalOrderId,
      Return_ID: returnId,
      Replacement_Order_ID: replacementOrderId,
      Fulfillment_Store_ID: storeId,
      Price_Difference: priceDifference,
      Status: 'Replacement Created',
      Created_By: actorEmail,
      Created_At: now,
      Notes: notes,
    };
    appendRowObject_('Exchanges', exchangeRecord);

    logAudit(
      actorEmail,
      'Exchange',
      exchangeId,
      'CREATE_EXCHANGE',
      {Original_Order_ID: originalOrderId},
      {exchange: exchangeRecord, replacementOrder: replacementOrder, items: built.items},
      notes || 'Linked exchange replacement order created'
    );

    return {
      exchange: exchangeRecord,
      replacementOrder: replacementOrder,
      items: built.items,
    };
  });
}
