/**
 * 08_OrderService.gs
 * Phase 4: Order Management, Single-Store Fulfillment, Atomic Stock Reservations,
 * Pre-Dispatch Editing & Cancellation Releases, Dispatch Stock Reduction,
 * and Controlled Post-Dispatch Audited Edits.
 */

var PRE_DISPATCH_RESERVATION_STATUSES_ = [
  'Pending',
  'Confirmed',
  'Processing',
  'Ready for Dispatch',
  'On Hold',
];

function isPostDispatchStatus_(status) {
  return BMS_CONFIG.POST_DISPATCH_STATUSES.indexOf(String(status || '')) !== -1;
}

function isPreDispatchStatus_(status) {
  return PRE_DISPATCH_RESERVATION_STATUSES_.indexOf(String(status || '')) !== -1;
}

function getOrderReservations_(orderId) {
  return getTableRecords_('Stock_Reservations').filter(function (r) {
    return String(r.record.Order_ID) === String(orderId);
  });
}

function reserveOrderLines_(orderId, storeId, orderItems, actorEmail) {
  const now = nowIsoString();

  // First pass: validate Available_Stock at Fulfillment_Store_ID for all items
  for (let i = 0; i < orderItems.length; i++) {
    const item = orderItems[i];
    const balRow = getOrCreateBalanceRow_(storeId, item.Variant_ID);
    const available = toIntOrNum_(balRow.record.Available_Stock, 0);
    const needed = toIntOrNum_(item.Quantity, 0);
    if (available < needed) {
      throw new Error(
        'Insufficient available stock at ' +
          storeId +
          ' for SKU ' +
          item.SKU +
          ' (Available: ' +
          available +
          ', Requested: ' +
          needed +
          ').'
      );
    }
  }

  // Second pass: reserve atomically
  const createdReservations = [];
  for (let i = 0; i < orderItems.length; i++) {
    const item = orderItems[i];
    const qty = toIntOrNum_(item.Quantity, 0);
    const rsvId = generateId(BMS_CONFIG.ID_PREFIXES.RESERVATION);

    applyStockDelta_({
      storeId: storeId,
      variantId: item.Variant_ID,
      deltaReserved: qty,
      quantity: qty,
      movementType: 'ORDER_RESERVE',
      bucketFrom: 'Available_Stock',
      bucketTo: 'Reserved_Stock',
      unitCost: toIntOrNum_(item.Unit_Cost_Snapshot, 0),
      referenceType: 'Order',
      referenceId: orderId,
      actorEmail: actorEmail,
      notes: 'Reserved for ' + orderId + ' (' + item.SKU + ')',
    });

    const rsvRecord = {
      Reservation_ID: rsvId,
      Order_ID: orderId,
      Order_Item_ID: item.Order_Item_ID,
      Store_ID: storeId,
      Variant_ID: item.Variant_ID,
      Quantity: qty,
      Status: 'Active',
      Created_At: now,
      Updated_At: now,
    };
    createdReservations.push(rsvRecord);
  }

  appendRowObjects_('Stock_Reservations', createdReservations);
  return createdReservations;
}

function releaseActiveOrderReservations_(orderId, nextStatus, movementType, actorEmail, reason) {
  const activeRows = getOrderReservations_(orderId).filter(function (r) {
    return String(r.record.Status) === 'Active';
  });
  const now = nowIsoString();

  for (let i = 0; i < activeRows.length; i++) {
    const rsvRow = activeRows[i];
    const rsv = rsvRow.record;
    const qty = toIntOrNum_(rsv.Quantity, 0);

    if (nextStatus === 'Released' && qty > 0) {
      applyStockDelta_({
        storeId: rsv.Store_ID,
        variantId: rsv.Variant_ID,
        deltaReserved: -qty,
        quantity: qty,
        movementType: movementType || 'ORDER_RELEASE',
        bucketFrom: 'Reserved_Stock',
        bucketTo: 'Available_Stock',
        unitCost: 0,
        referenceType: 'Order',
        referenceId: orderId,
        actorEmail: actorEmail,
        notes: reason || 'Released reservation for ' + orderId,
      });
    }

    updateRowByIndex_('Stock_Reservations', rsvRow.rowIndex, {
      Status: nextStatus,
      Updated_At: now,
    });
  }
}

function validateAndBuildOrderLines_(orderId, itemsInput) {
  if (!Array.isArray(itemsInput) || itemsInput.length === 0) {
    throw new Error('At least one product variant line item is required.');
  }

  let itemsSubtotal = 0;
  const built = [];

  for (let i = 0; i < itemsInput.length; i++) {
    const line = itemsInput[i];
    const variantId = String(line.Variant_ID || '').trim();
    const qty = Math.floor(toIntOrNum_(line.Quantity, 0));
    if (!variantId || qty <= 0) {
      throw new Error('Every order line requires a valid Variant_ID and Quantity > 0.');
    }

    const varRow = findRowByKey_('Variants', 'Variant_ID', variantId);
    if (!varRow) throw new Error('Variant not found: ' + variantId);
    if (!isTruthy_(varRow.record.Is_Active)) {
      throw new Error('Variant "' + varRow.record.SKU + '" is inactive.');
    }

    const sellingPrice =
      line.Selling_Price !== undefined && line.Selling_Price !== ''
        ? roundCurrency_(toIntOrNum_(line.Selling_Price, 0))
        : roundCurrency_(toIntOrNum_(varRow.record.Selling_Price, 0));
    const lineDiscount = roundCurrency_(toIntOrNum_(line.Line_Discount, 0));
    if (sellingPrice < 0 || lineDiscount < 0) {
      throw new Error('Selling_Price and Line_Discount must be >= 0.');
    }

    const subtotal = roundCurrency_(qty * sellingPrice - lineDiscount);
    if (subtotal < 0) {
      throw new Error('Line_Discount exceeds line total for ' + varRow.record.SKU + '.');
    }
    itemsSubtotal = roundCurrency_(itemsSubtotal + subtotal);

    built.push({
      Order_Item_ID: generateId(BMS_CONFIG.ID_PREFIXES.ORDER_ITEM),
      Order_ID: orderId,
      Product_ID: varRow.record.Product_ID,
      Variant_ID: variantId,
      SKU: varRow.record.SKU,
      Quantity: qty,
      Selling_Price: sellingPrice,
      Line_Discount: lineDiscount,
      Subtotal: subtotal,
      Unit_Cost_Snapshot: roundCurrency_(toIntOrNum_(varRow.record.Weighted_Avg_Cost, 0)),
      Delivered_Qty: 0,
      Returned_Qty: 0,
    });
  }

  return {
    items: built,
    itemsSubtotal: itemsSubtotal,
  };
}

function createOrder(actorEmail, idempotencyKey, payload) {
  const storeId = String((payload && payload.Fulfillment_Store_ID) || '').trim();
  const customerId = String((payload && payload.Customer_ID) || '').trim();
  const orderSource = String((payload && payload.Order_Source) || 'Facebook').trim();
  const salespersonId = String((payload && payload.Salesperson_ID) || '').trim();
  const orderDate = String((payload && payload.Order_Date) || nowIsoString().slice(0, 10)).trim();
  const initialStatus = String((payload && payload.Order_Status) || 'Confirmed').trim();
  const orderDiscount = roundCurrency_(toIntOrNum_(payload && payload.Order_Discount, 0));
  const packagingCharge = roundCurrency_(toIntOrNum_(payload && payload.Packaging_Charge, 0));
  const shippingCharge = roundCurrency_(toIntOrNum_(payload && payload.Shipping_Charge, 0));
  const notes = String((payload && payload.Notes) || '').trim();

  assertPermission(actorEmail, 'Orders', 'create', storeId);
  assertActiveStore_(storeId);

  if (!customerId) throw new Error('Customer_ID is required.');
  const customerRow = findRowByKey_('Customers', 'Customer_ID', customerId);
  if (!customerRow) throw new Error('Customer not found: ' + customerId);

  if (BMS_CONFIG.ORDER_SOURCES.indexOf(orderSource) === -1) {
    throw new Error('Order_Source must be one of: ' + BMS_CONFIG.ORDER_SOURCES.join(', '));
  }
  if (!isPreDispatchStatus_(initialStatus)) {
    throw new Error('Initial Order_Status must be a pre-dispatch status (e.g. Pending or Confirmed).');
  }
  if (orderDiscount < 0 || packagingCharge < 0 || shippingCharge < 0) {
    throw new Error('Discounts and charges must be >= 0.');
  }

  return executeIdempotent(idempotencyKey, 'order.create', actorEmail, function () {
    const orderId = generateId(BMS_CONFIG.ID_PREFIXES.ORDER);
    const built = validateAndBuildOrderLines_(orderId, payload && payload.items);
    const grandTotal = roundCurrency_(
      built.itemsSubtotal - orderDiscount + packagingCharge + shippingCharge
    );
    if (grandTotal < 0) {
      throw new Error('Order_Discount cannot exceed Items_Subtotal + charges.');
    }

    // Reserve stock at the single Fulfillment_Store_ID on order creation
    reserveOrderLines_(orderId, storeId, built.items, actorEmail);

    const ctx = resolveUserContext(actorEmail);
    const orderRecord = {
      Order_ID: orderId,
      Customer_ID: customerId,
      Order_Source: orderSource,
      Fulfillment_Store_ID: storeId,
      Salesperson_ID: salespersonId || ctx.employeeId || '',
      Order_Date: orderDate,
      Order_Status: initialStatus,
      Items_Subtotal: built.itemsSubtotal,
      Order_Discount: orderDiscount,
      Packaging_Charge: packagingCharge,
      Shipping_Charge: shippingCharge,
      Grand_Total: grandTotal,
      Payment_Status: 'Unpaid',
      Courier_Collected_Amount: 0,
      Courier_Delivery_Fee: 0,
      Courier_Return_Fee: 0,
      Courier_Other_Deductions: 0,
      Courier_Net_Payable: 0,
      Steadfast_Payment_ID: '',
      Is_Exchange_Order: isTruthy_(payload && payload.Is_Exchange_Order),
      Original_Order_ID: String((payload && payload.Original_Order_ID) || ''),
      Notes: notes,
    };

    appendRowObject_('Orders', orderRecord);
    appendRowObjects_('Order_Items', built.items);

    const historyRecord = {
      History_ID: generateId(BMS_CONFIG.ID_PREFIXES.ORDER_HISTORY),
      Order_ID: orderId,
      From_Status: '',
      To_Status: initialStatus,
      Changed_By: actorEmail,
      Changed_At: nowIsoString(),
      Reason: 'Order created and stock reserved at ' + storeId,
    };
    appendRowObject_('Order_Status_History', historyRecord);

    logAudit(
      actorEmail,
      'Order',
      orderId,
      'CREATE',
      null,
      {order: orderRecord, items: built.items},
      'Order created'
    );

    return {
      order: orderRecord,
      items: built.items,
    };
  });
}

function editOrder(actorEmail, idempotencyKey, payload) {
  const orderId = String((payload && payload.Order_ID) || '').trim();
  const reason = String((payload && payload.Reason) || '').trim();
  if (!orderId) throw new Error('Order_ID is required.');

  const orderRow = findRowByKey_('Orders', 'Order_ID', orderId);
  if (!orderRow) throw new Error('Order not found: ' + orderId);
  const existing = orderRow.record;
  const currentStatus = String(existing.Order_Status || '');

  if (currentStatus === 'Canceled') {
    throw new Error('Canceled orders cannot be edited.');
  }

  const postDispatch = isPostDispatchStatus_(currentStatus);
  if (postDispatch) {
    assertPermission(actorEmail, 'Orders', 'edit_locked', existing.Fulfillment_Store_ID);
    if (!reason) {
      throw new Error('Audit Reason is required to edit a post-dispatch order.');
    }
  } else {
    assertPermission(actorEmail, 'Orders', 'edit', existing.Fulfillment_Store_ID);
  }

  return executeIdempotent(idempotencyKey, 'order.edit', actorEmail, function () {
    const existingItems = getTableRecords_('Order_Items').filter(function (row) {
      return String(row.record.Order_ID) === orderId;
    });

    if (postDispatch) {
      // Controlled audit-only edits post-dispatch (cannot silently alter items or fulfillment store)
      if (Array.isArray(payload && payload.items) && payload.items.length > 0) {
        throw new Error(
          'Post-dispatch orders cannot change line items or fulfillment store directly. Use Delivery/Return/Exchange workflows.'
        );
      }

      const orderDiscount =
        payload.Order_Discount !== undefined
          ? roundCurrency_(toIntOrNum_(payload.Order_Discount, 0))
          : roundCurrency_(toIntOrNum_(existing.Order_Discount, 0));
      const packagingCharge =
        payload.Packaging_Charge !== undefined
          ? roundCurrency_(toIntOrNum_(payload.Packaging_Charge, 0))
          : roundCurrency_(toIntOrNum_(existing.Packaging_Charge, 0));
      const shippingCharge =
        payload.Shipping_Charge !== undefined
          ? roundCurrency_(toIntOrNum_(payload.Shipping_Charge, 0))
          : roundCurrency_(toIntOrNum_(existing.Shipping_Charge, 0));
      const itemsSubtotal = roundCurrency_(toIntOrNum_(existing.Items_Subtotal, 0));
      const grandTotal = roundCurrency_(
        itemsSubtotal - orderDiscount + packagingCharge + shippingCharge
      );

      const patch = {
        Order_Discount: orderDiscount,
        Packaging_Charge: packagingCharge,
        Shipping_Charge: shippingCharge,
        Grand_Total: grandTotal,
        Notes:
          payload.Notes !== undefined
            ? String(payload.Notes || '').trim()
            : existing.Notes,
      };
      updateRowByIndex_('Orders', orderRow.rowIndex, patch);
      const after = Object.assign({}, existing, patch);

      appendRowObject_('Order_Status_History', {
        History_ID: generateId(BMS_CONFIG.ID_PREFIXES.ORDER_HISTORY),
        Order_ID: orderId,
        From_Status: currentStatus,
        To_Status: currentStatus,
        Changed_By: actorEmail,
        Changed_At: nowIsoString(),
        Reason: 'LOCKED_EDIT: ' + reason,
      });

      logAudit(actorEmail, 'Order', orderId, 'LOCKED_EDIT', existing, after, reason);
      return {order: after, lockedEdit: true};
    }

    // Pre-dispatch edit: allow items, charges, customer, source, notes
    const nextStoreId = String(
      (payload && payload.Fulfillment_Store_ID) || existing.Fulfillment_Store_ID
    ).trim();
    assertActiveStore_(nextStoreId);

    const orderSource = String(
      (payload && payload.Order_Source) || existing.Order_Source
    ).trim();
    const orderDiscount =
      payload.Order_Discount !== undefined
        ? roundCurrency_(toIntOrNum_(payload.Order_Discount, 0))
        : roundCurrency_(toIntOrNum_(existing.Order_Discount, 0));
    const packagingCharge =
      payload.Packaging_Charge !== undefined
        ? roundCurrency_(toIntOrNum_(payload.Packaging_Charge, 0))
        : roundCurrency_(toIntOrNum_(existing.Packaging_Charge, 0));
    const shippingCharge =
      payload.Shipping_Charge !== undefined
        ? roundCurrency_(toIntOrNum_(payload.Shipping_Charge, 0))
        : roundCurrency_(toIntOrNum_(existing.Shipping_Charge, 0));

    let finalItems = existingItems.map(function (r) {
      return r.record;
    });
    let itemsSubtotal = roundCurrency_(toIntOrNum_(existing.Items_Subtotal, 0));

    if (Array.isArray(payload && payload.items)) {
      // Release old reservations first, then validate & reserve new lines
      releaseActiveOrderReservations_(
        orderId,
        'Released',
        'ORDER_EDIT_RELEASE',
        actorEmail,
        'Released prior reservations for order edit ' + orderId
      );

      // Zero out replaced Order_Items rows safely or mark Quantity=0 if deleting is avoided,
      // OR remove old item rows in pre-dispatch? Keeping Order_Items accurate: update in place / delete from bottom up.
      const orderItemsSheet = getTableSheet_('Order_Items');
      const sortedIndices = existingItems
        .map(function (r) {
          return r.rowIndex;
        })
        .sort(function (a, b) {
          return b - a;
        });
      sortedIndices.forEach(function (idx) {
        orderItemsSheet.deleteRow(idx);
      });

      const built = validateAndBuildOrderLines_(orderId, payload.items);
      reserveOrderLines_(orderId, nextStoreId, built.items, actorEmail);
      appendRowObjects_('Order_Items', built.items);
      finalItems = built.items;
      itemsSubtotal = built.itemsSubtotal;
    }

    const grandTotal = roundCurrency_(
      itemsSubtotal - orderDiscount + packagingCharge + shippingCharge
    );
    const patch = {
      Customer_ID: String((payload && payload.Customer_ID) || existing.Customer_ID).trim(),
      Order_Source: orderSource,
      Fulfillment_Store_ID: nextStoreId,
      Salesperson_ID: String((payload && payload.Salesperson_ID) || existing.Salesperson_ID).trim(),
      Order_Date: String((payload && payload.Order_Date) || existing.Order_Date).trim(),
      Items_Subtotal: itemsSubtotal,
      Order_Discount: orderDiscount,
      Packaging_Charge: packagingCharge,
      Shipping_Charge: shippingCharge,
      Grand_Total: grandTotal,
      Notes:
        payload.Notes !== undefined
          ? String(payload.Notes || '').trim()
          : existing.Notes,
    };
    updateRowByIndex_('Orders', orderRow.rowIndex, patch);
    const after = Object.assign({}, existing, patch);

    logAudit(
      actorEmail,
      'Order',
      orderId,
      'UPDATE',
      {order: existing, itemCount: existingItems.length},
      {order: after, items: finalItems},
      reason || 'Pre-dispatch order updated'
    );

    return {
      order: after,
      items: finalItems,
    };
  });
}

function updateOrderStatus(actorEmail, idempotencyKey, payload) {
  const orderId = String((payload && payload.Order_ID) || '').trim();
  const nextStatus = String((payload && payload.To_Status) || '').trim();
  const reason = String((payload && payload.Reason) || '').trim();

  if (!orderId) throw new Error('Order_ID is required.');
  if (BMS_CONFIG.ORDER_STATUSES.indexOf(nextStatus) === -1) {
    throw new Error('Invalid Order_Status: "' + nextStatus + '".');
  }

  const orderRow = findRowByKey_('Orders', 'Order_ID', orderId);
  if (!orderRow) throw new Error('Order not found: ' + orderId);
  const order = orderRow.record;
  const fromStatus = String(order.Order_Status || '');

  assertPermission(actorEmail, 'Orders', 'edit', order.Fulfillment_Store_ID);

  if (fromStatus === nextStatus) {
    throw new Error('Order "' + orderId + '" is already in status "' + nextStatus + '".');
  }
  if (fromStatus === 'Canceled') {
    throw new Error('Canceled orders cannot transition to another status.');
  }

  // Delivery / Partial Delivery / Return completion belong to Phase 5 DeliveryReturnService
  if (
    ['Delivered', 'Partially Delivered', 'Returned'].indexOf(nextStatus) !== -1 &&
    !isTruthy_(payload && payload.Allow_Internal_Delivery_Transition)
  ) {
    throw new Error(
      'Status "' +
        nextStatus +
        '" must be recorded via manual item-level Delivery/Return confirmation.'
    );
  }

  if (nextStatus === 'Canceled' && isPostDispatchStatus_(fromStatus)) {
    throw new Error('Cannot cancel an order after it has been dispatched. Record a Return instead.');
  }

  return executeIdempotent(idempotencyKey, 'order.updateStatus', actorEmail, function () {
    const now = nowIsoString();

    if (nextStatus === 'Canceled') {
      releaseActiveOrderReservations_(
        orderId,
        'Released',
        'ORDER_CANCEL_RELEASE',
        actorEmail,
        reason || 'Order canceled before dispatch'
      );
    } else if (nextStatus === 'Dispatched') {
      if (!isPreDispatchStatus_(fromStatus)) {
        throw new Error('Only pre-dispatch orders can be dispatched.');
      }
      const orderItems = getTableRecords_('Order_Items').filter(function (r) {
        return String(r.record.Order_ID) === orderId;
      });
      if (orderItems.length === 0) {
        throw new Error('Cannot dispatch an order with no line items.');
      }

      const activeReservations = getOrderReservations_(orderId).filter(function (r) {
        return String(r.record.Status) === 'Active';
      });
      if (activeReservations.length === 0) {
        throw new Error('No active stock reservations found for ' + orderId + '.');
      }

      // Reduce Physical_Stock & Reserved_Stock, increment Courier_Stock
      for (let i = 0; i < orderItems.length; i++) {
        const item = orderItems[i].record;
        const qty = toIntOrNum_(item.Quantity, 0);
        const varRow = findRowByKey_('Variants', 'Variant_ID', item.Variant_ID);
        const currentWac = varRow ? roundCurrency_(toIntOrNum_(varRow.record.Weighted_Avg_Cost, 0)) : 0;

        applyStockDelta_({
          storeId: order.Fulfillment_Store_ID,
          variantId: item.Variant_ID,
          deltaPhysical: -qty,
          deltaReserved: -qty,
          deltaCourier: qty,
          quantity: qty,
          movementType: 'ORDER_DISPATCH',
          bucketFrom: 'Physical_Reserved',
          bucketTo: 'Courier_Stock',
          unitCost: currentWac,
          referenceType: 'Order',
          referenceId: orderId,
          actorEmail: actorEmail,
          notes: 'Dispatched order ' + orderId,
        });

        updateRowByIndex_('Order_Items', orderItems[i].rowIndex, {
          Unit_Cost_Snapshot: currentWac,
        });
      }

      for (let i = 0; i < activeReservations.length; i++) {
        updateRowByIndex_('Stock_Reservations', activeReservations[i].rowIndex, {
          Status: 'Fulfilled',
          Updated_At: now,
        });
      }
    }

    updateRowByIndex_('Orders', orderRow.rowIndex, {
      Order_Status: nextStatus,
    });

    const historyRecord = {
      History_ID: generateId(BMS_CONFIG.ID_PREFIXES.ORDER_HISTORY),
      Order_ID: orderId,
      From_Status: fromStatus,
      To_Status: nextStatus,
      Changed_By: actorEmail,
      Changed_At: now,
      Reason: reason || 'Status updated to ' + nextStatus,
    };
    appendRowObject_('Order_Status_History', historyRecord);

    const after = Object.assign({}, order, {Order_Status: nextStatus});
    logAudit(actorEmail, 'Order', orderId, 'STATUS_CHANGE', order, after, reason || nextStatus);
    return {
      order: after,
      history: historyRecord,
    };
  });
}

function getOrderDetail(actorEmail, orderId) {
  const oid = String(orderId || '').trim();
  if (!oid) throw new Error('Order_ID is required.');
  const orderRow = findRowByKey_('Orders', 'Order_ID', oid);
  if (!orderRow) throw new Error('Order not found: ' + oid);

  assertPermission(actorEmail, 'Orders', 'view', orderRow.record.Fulfillment_Store_ID);

  const customerRow = findRowByKey_('Customers', 'Customer_ID', orderRow.record.Customer_ID);
  const items = getTableRecords_('Order_Items')
    .filter(function (r) {
      return String(r.record.Order_ID) === oid;
    })
    .map(function (r) {
      return r.record;
    });
  const history = getTableRecords_('Order_Status_History')
    .filter(function (r) {
      return String(r.record.Order_ID) === oid;
    })
    .map(function (r) {
      return r.record;
    });
  const reservations = getOrderReservations_(oid).map(function (r) {
    return r.record;
  });

  return {
    order: orderRow.record,
    customer: customerRow ? customerRow.record : null,
    items: items,
    history: history,
    reservations: reservations,
  };
}
