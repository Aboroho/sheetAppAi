/**
 * 06_InventoryService.gs
 * Phase 3: Store-wise 7-bucket Inventory Management, Stock Movements Ledger,
 * Inter-Store Stock Transfers (affecting inventory only), and Controlled Adjustments.
 */

function toIntOrNum_(val, fallback) {
  const n = Number(val);
  return Number.isNaN(n) ? (fallback !== undefined ? fallback : 0) : n;
}

function assertActiveStore_(storeId) {
  const sid = String(storeId || '').trim();
  if (!sid) throw new Error('Store_ID is required.');
  const storeRow = findRowByKey_('Stores', 'Store_ID', sid);
  if (!storeRow) throw new Error('Store not found: ' + sid);
  if (!isTruthy_(storeRow.record.Is_Active)) {
    throw new Error('Store "' + sid + '" is inactive.');
  }
  return storeRow.record;
}

function findBalanceRow_(storeId, variantId) {
  const rows = getTableRecords_('Inventory_Balances');
  for (let i = 0; i < rows.length; i++) {
    if (
      String(rows[i].record.Store_ID) === String(storeId) &&
      String(rows[i].record.Variant_ID) === String(variantId)
    ) {
      return rows[i];
    }
  }
  return null;
}

function getOrCreateBalanceRow_(storeId, variantId) {
  const existing = findBalanceRow_(storeId, variantId);
  if (existing) return existing;

  const balanceId = 'BAL-' + storeId + '-' + variantId;
  const now = nowIsoString();
  const record = {
    Balance_ID: balanceId,
    Store_ID: storeId,
    Variant_ID: variantId,
    Physical_Stock: 0,
    Reserved_Stock: 0,
    Available_Stock: 0,
    Courier_Stock: 0,
    In_Transit_Stock: 0,
    Returned_Awaiting_Inspection: 0,
    Damaged_Stock: 0,
    Last_Movement_ID: '',
    Updated_At: now,
  };
  appendRowObject_('Inventory_Balances', record);
  const created = findRowByKey_('Inventory_Balances', 'Balance_ID', balanceId);
  return created || {rowIndex: getTableSheet_('Inventory_Balances').getLastRow(), record: record};
}

/**
 * Atomic balance mutation + immutable Stock_Movements ledger append.
 * Must always execute inside executeIdempotent / withScriptLock.
 */
function applyStockDelta_(params) {
  const storeId = String(params.storeId || '').trim();
  const variantId = String(params.variantId || '').trim();
  if (!storeId || !variantId) {
    throw new Error('applyStockDelta_ requires storeId and variantId.');
  }

  const balRow = getOrCreateBalanceRow_(storeId, variantId);
  const cur = balRow.record;

  const nextPhysical = toIntOrNum_(cur.Physical_Stock, 0) + toIntOrNum_(params.deltaPhysical, 0);
  const nextReserved = toIntOrNum_(cur.Reserved_Stock, 0) + toIntOrNum_(params.deltaReserved, 0);
  const nextCourier = toIntOrNum_(cur.Courier_Stock, 0) + toIntOrNum_(params.deltaCourier, 0);
  const nextTransit = toIntOrNum_(cur.In_Transit_Stock, 0) + toIntOrNum_(params.deltaInTransit, 0);
  const nextAwaiting = toIntOrNum_(cur.Returned_Awaiting_Inspection, 0) + toIntOrNum_(params.deltaReturnedAwaiting, 0);
  const nextDamaged = toIntOrNum_(cur.Damaged_Stock, 0) + toIntOrNum_(params.deltaDamaged, 0);
  const nextAvailable = nextPhysical - nextReserved;

  if (nextPhysical < 0) {
    throw new Error('Insufficient Physical_Stock at ' + storeId + ' for variant ' + variantId + '.');
  }
  if (nextReserved < 0) {
    throw new Error('Reserved_Stock cannot become negative at ' + storeId + ' for variant ' + variantId + '.');
  }
  if (nextAvailable < 0) {
    throw new Error('Insufficient Available_Stock at ' + storeId + ' for variant ' + variantId + '.');
  }
  if (nextCourier < 0 || nextTransit < 0 || nextAwaiting < 0 || nextDamaged < 0) {
    throw new Error('Stock bucket invariant violated (negative bucket) for variant ' + variantId + ' at ' + storeId + '.');
  }

  const movementId = generateId(BMS_CONFIG.ID_PREFIXES.MOVEMENT);
  const now = nowIsoString();
  const qty = Math.abs(toIntOrNum_(params.quantity, 0));

  const movementRecord = {
    Movement_ID: movementId,
    Timestamp: now,
    Store_ID: storeId,
    Variant_ID: variantId,
    Movement_Type: String(params.movementType || 'ADJUSTMENT'),
    Quantity: qty,
    Bucket_From: String(params.bucketFrom || ''),
    Bucket_To: String(params.bucketTo || ''),
    Unit_Cost: toIntOrNum_(params.unitCost, 0),
    Reference_Type: String(params.referenceType || ''),
    Reference_ID: String(params.referenceId || ''),
    Actor_Email: String(params.actorEmail || 'system'),
    Notes: String(params.notes || ''),
  };
  appendRowObject_('Stock_Movements', movementRecord);

  const patch = {
    Physical_Stock: nextPhysical,
    Reserved_Stock: nextReserved,
    Available_Stock: nextAvailable,
    Courier_Stock: nextCourier,
    In_Transit_Stock: nextTransit,
    Returned_Awaiting_Inspection: nextAwaiting,
    Damaged_Stock: nextDamaged,
    Last_Movement_ID: movementId,
    Updated_At: now,
  };
  updateRowByIndex_('Inventory_Balances', balRow.rowIndex, patch);

  markVariantProductHasTransactions_(variantId);

  return {
    movement: movementRecord,
    balance: Object.assign({}, cur, patch),
  };
}

function markVariantProductHasTransactions_(variantId) {
  const variantRow = findRowByKey_('Variants', 'Variant_ID', variantId);
  if (!variantRow) return;
  const prodRow = findRowByKey_('Products', 'Product_ID', variantRow.record.Product_ID);
  if (prodRow && !isTruthy_(prodRow.record.Has_Transactions)) {
    updateRowByIndex_('Products', prodRow.rowIndex, {Has_Transactions: true});
  }
}

function getBusinessWideExistingQty_(variantId) {
  const rows = getTableRecords_('Inventory_Balances');
  let total = 0;
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].record.Variant_ID) === String(variantId)) {
      total +=
        toIntOrNum_(rows[i].record.Physical_Stock, 0) +
        toIntOrNum_(rows[i].record.Courier_Stock, 0) +
        toIntOrNum_(rows[i].record.In_Transit_Stock, 0);
    }
  }
  return total;
}

function recordStockAdjustment(actorEmail, idempotencyKey, payload) {
  const storeId = String((payload && payload.Store_ID) || '').trim();
  const variantId = String((payload && payload.Variant_ID) || '').trim();
  const adjType = String((payload && payload.Adjustment_Type) || '').trim();
  const qty = Math.floor(toIntOrNum_(payload && payload.Quantity, 0));
  const reason = String((payload && payload.Reason) || '').trim();

  const validTypes = ['Opening', 'Increase', 'Decrease', 'Damaged_WriteOff'];
  if (validTypes.indexOf(adjType) === -1) {
    throw new Error('Adjustment_Type must be one of: ' + validTypes.join(', '));
  }
  if (!variantId) throw new Error('Variant_ID is required.');
  if (qty <= 0) throw new Error('Quantity must be a positive integer.');
  if (!reason) throw new Error('Reason is required for inventory adjustments.');

  const capability = (adjType === 'Decrease' || adjType === 'Damaged_WriteOff') ? 'approve' : 'create';
  assertPermission(actorEmail, 'Inventory', capability, storeId);
  assertActiveStore_(storeId);

  const variantRow = findRowByKey_('Variants', 'Variant_ID', variantId);
  if (!variantRow) throw new Error('Variant not found: ' + variantId);

  return executeIdempotent(idempotencyKey, 'inventory.adjust', actorEmail, function () {
    const adjustmentId = generateId(BMS_CONFIG.ID_PREFIXES.ADJUSTMENT);
    const now = nowIsoString();
    const wac = toIntOrNum_(variantRow.record.Weighted_Avg_Cost, 0);

    let deltaPhysical = 0;
    let deltaDamaged = 0;
    let bucketFrom = '';
    let bucketTo = '';

    if (adjType === 'Opening' || adjType === 'Increase') {
      deltaPhysical = qty;
      bucketFrom = 'ADJUSTMENT';
      bucketTo = 'Physical_Stock';
    } else if (adjType === 'Decrease') {
      deltaPhysical = -qty;
      bucketFrom = 'Physical_Stock';
      bucketTo = 'ADJUSTMENT';
    } else if (adjType === 'Damaged_WriteOff') {
      deltaPhysical = -qty;
      deltaDamaged = qty;
      bucketFrom = 'Physical_Stock';
      bucketTo = 'Damaged_Stock';
    }

    const deltaRes = applyStockDelta_({
      storeId: storeId,
      variantId: variantId,
      deltaPhysical: deltaPhysical,
      deltaDamaged: deltaDamaged,
      quantity: qty,
      movementType: 'ADJUSTMENT_' + adjType.toUpperCase(),
      bucketFrom: bucketFrom,
      bucketTo: bucketTo,
      unitCost: wac,
      referenceType: 'Inventory_Adjustment',
      referenceId: adjustmentId,
      actorEmail: actorEmail,
      notes: reason,
    });

    const adjRecord = {
      Adjustment_ID: adjustmentId,
      Store_ID: storeId,
      Variant_ID: variantId,
      Adjustment_Type: adjType,
      Quantity: qty,
      Reason: reason,
      Approved_By: capability === 'approve' ? actorEmail : '',
      Created_By: actorEmail,
      Created_At: now,
    };
    appendRowObject_('Inventory_Adjustments', adjRecord);
    logAudit(actorEmail, 'Inventory_Adjustment', adjustmentId, 'CREATE', null, adjRecord, reason);

    return {
      adjustment: adjRecord,
      balance: deltaRes.balance,
      movement: deltaRes.movement,
    };
  });
}

function createAndDispatchTransfer(actorEmail, idempotencyKey, payload) {
  const sourceStoreId = String((payload && payload.Source_Store_ID) || '').trim();
  const destStoreId = String((payload && payload.Destination_Store_ID) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  const items = Array.isArray(payload && payload.items) ? payload.items : [];

  if (!sourceStoreId || !destStoreId) {
    throw new Error('Source_Store_ID and Destination_Store_ID are required.');
  }
  if (sourceStoreId === destStoreId) {
    throw new Error('Source and destination stores must be different.');
  }
  if (items.length === 0) {
    throw new Error('At least one variant item is required for a stock transfer.');
  }

  assertPermission(actorEmail, 'Inventory', 'create', sourceStoreId);
  assertActiveStore_(sourceStoreId);
  assertActiveStore_(destStoreId);

  return executeIdempotent(idempotencyKey, 'inventory.transferDispatch', actorEmail, function () {
    const transferId = generateId(BMS_CONFIG.ID_PREFIXES.TRANSFER);
    const now = nowIsoString();

    const transferRecord = {
      Transfer_ID: transferId,
      Source_Store_ID: sourceStoreId,
      Destination_Store_ID: destStoreId,
      Status: 'In Transit',
      Dispatched_By: actorEmail,
      Dispatched_At: now,
      Received_By: '',
      Received_At: '',
      Notes: notes,
    };

    const transferItems = [];
    for (let i = 0; i < items.length; i++) {
      const line = items[i];
      const variantId = String(line.Variant_ID || '').trim();
      const qty = Math.floor(toIntOrNum_(line.Quantity, 0));
      if (!variantId || qty <= 0) {
        throw new Error('Every transfer item requires Variant_ID and Quantity > 0.');
      }
      const variantRow = findRowByKey_('Variants', 'Variant_ID', variantId);
      if (!variantRow) throw new Error('Variant not found: ' + variantId);

      // Moves Available/Physical into In_Transit at source; destination remains unchanged until receipt.
      applyStockDelta_({
        storeId: sourceStoreId,
        variantId: variantId,
        deltaPhysical: -qty,
        deltaInTransit: qty,
        quantity: qty,
        movementType: 'TRANSFER_OUT',
        bucketFrom: 'Physical_Stock',
        bucketTo: 'In_Transit_Stock',
        unitCost: toIntOrNum_(variantRow.record.Weighted_Avg_Cost, 0),
        referenceType: 'Stock_Transfer',
        referenceId: transferId,
        actorEmail: actorEmail,
        notes: 'Dispatched to ' + destStoreId + (notes ? ': ' + notes : ''),
      });

      const itemRecord = {
        Transfer_Item_ID: generateId(BMS_CONFIG.ID_PREFIXES.TRANSFER_ITEM),
        Transfer_ID: transferId,
        Variant_ID: variantId,
        Quantity_Sent: qty,
        Quantity_Received: 0,
      };
      transferItems.push(itemRecord);
    }

    appendRowObject_('Stock_Transfers', transferRecord);
    appendRowObjects_('Stock_Transfer_Items', transferItems);
    logAudit(
      actorEmail,
      'Stock_Transfer',
      transferId,
      'DISPATCH',
      null,
      {transfer: transferRecord, items: transferItems},
      'Inter-store stock transfer dispatched (inventory only, no sales/accounting)'
    );

    return {
      transfer: transferRecord,
      items: transferItems,
    };
  });
}

function receiveTransfer(actorEmail, idempotencyKey, payload) {
  const transferId = String((payload && payload.Transfer_ID) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  if (!transferId) throw new Error('Transfer_ID is required.');

  const trfRow = findRowByKey_('Stock_Transfers', 'Transfer_ID', transferId);
  if (!trfRow) throw new Error('Stock Transfer not found: ' + transferId);

  const trf = trfRow.record;
  if (trf.Status === 'Received' || trf.Status === 'Canceled') {
    throw new Error('Transfer "' + transferId + '" is already ' + trf.Status + '.');
  }

  assertPermission(actorEmail, 'Inventory', 'edit', trf.Destination_Store_ID);

  return executeIdempotent(idempotencyKey, 'inventory.transferReceive', actorEmail, function () {
    const allItems = getTableRecords_('Stock_Transfer_Items').filter(function (row) {
      return String(row.record.Transfer_ID) === transferId;
    });
    if (allItems.length === 0) {
      throw new Error('No transfer items found for ' + transferId);
    }

    const inputMap = {};
    if (Array.isArray(payload && payload.items)) {
      payload.items.forEach(function (it) {
        if (it.Transfer_Item_ID) {
          inputMap[String(it.Transfer_Item_ID)] = Math.floor(toIntOrNum_(it.Quantity_Received, 0));
        } else if (it.Variant_ID) {
          inputMap[String(it.Variant_ID)] = Math.floor(toIntOrNum_(it.Quantity_Received, 0));
        }
      });
    }

    const now = nowIsoString();
    let allComplete = true;
    let totalReceivedNow = 0;

    for (let i = 0; i < allItems.length; i++) {
      const row = allItems[i];
      const item = row.record;
      const sent = toIntOrNum_(item.Quantity_Sent, 0);
      const already = toIntOrNum_(item.Quantity_Received, 0);
      const remaining = sent - already;
      if (remaining <= 0) continue;

      let qtyNow = remaining;
      if (Object.prototype.hasOwnProperty.call(inputMap, item.Transfer_Item_ID)) {
        qtyNow = inputMap[item.Transfer_Item_ID];
      } else if (Object.prototype.hasOwnProperty.call(inputMap, item.Variant_ID)) {
        qtyNow = inputMap[item.Variant_ID];
      }

      if (qtyNow < 0 || qtyNow > remaining) {
        throw new Error(
          'Invalid receive quantity (' + qtyNow + ') for variant ' + item.Variant_ID + '; remaining in transit is ' + remaining + '.'
        );
      }

      if (qtyNow > 0) {
        const variantRow = findRowByKey_('Variants', 'Variant_ID', item.Variant_ID);
        const wac = variantRow ? toIntOrNum_(variantRow.record.Weighted_Avg_Cost, 0) : 0;

        // Release In_Transit at source store
        applyStockDelta_({
          storeId: trf.Source_Store_ID,
          variantId: item.Variant_ID,
          deltaInTransit: -qtyNow,
          quantity: qtyNow,
          movementType: 'TRANSFER_TRANSIT_CLEAR',
          bucketFrom: 'In_Transit_Stock',
          bucketTo: trf.Destination_Store_ID,
          unitCost: wac,
          referenceType: 'Stock_Transfer',
          referenceId: transferId,
          actorEmail: actorEmail,
          notes: 'Cleared transit on receipt at ' + trf.Destination_Store_ID,
        });

        // Credit Physical & Available at destination store
        applyStockDelta_({
          storeId: trf.Destination_Store_ID,
          variantId: item.Variant_ID,
          deltaPhysical: qtyNow,
          quantity: qtyNow,
          movementType: 'TRANSFER_IN',
          bucketFrom: trf.Source_Store_ID,
          bucketTo: 'Physical_Stock',
          unitCost: wac,
          referenceType: 'Stock_Transfer',
          referenceId: transferId,
          actorEmail: actorEmail,
          notes: 'Received from ' + trf.Source_Store_ID + (notes ? ': ' + notes : ''),
        });

        updateRowByIndex_('Stock_Transfer_Items', row.rowIndex, {
          Quantity_Received: already + qtyNow,
        });
        totalReceivedNow += qtyNow;
      }

      if (already + qtyNow < sent) {
        allComplete = false;
      }
    }

    if (totalReceivedNow <= 0) {
      throw new Error('Total received quantity must be greater than 0.');
    }

    const nextStatus = allComplete ? 'Received' : 'Partially Received';
    const trfPatch = {
      Status: nextStatus,
      Received_By: actorEmail,
      Received_At: now,
      Notes: notes ? (trf.Notes ? trf.Notes + ' | ' + notes : notes) : trf.Notes,
    };
    updateRowByIndex_('Stock_Transfers', trfRow.rowIndex, trfPatch);

    const after = Object.assign({}, trf, trfPatch);
    logAudit(actorEmail, 'Stock_Transfer', transferId, 'RECEIVE', trf, after, 'Transfer receiving confirmed');

    return after;
  });
}

function getStoreInventorySummary(actorEmail, filters) {
  const storeId = filters && filters.Store_ID ? String(filters.Store_ID).trim() : '';
  assertPermission(actorEmail, 'Inventory', 'view', storeId || undefined);

  const balances = getTableRecords_('Inventory_Balances')
    .filter(function (b) {
      return !storeId || String(b.record.Store_ID) === storeId;
    })
    .map(function (b) {
      return b.record;
    });

  const movements = getTableRecords_('Stock_Movements')
    .filter(function (m) {
      return !storeId || String(m.record.Store_ID) === storeId;
    })
    .slice(-100)
    .map(function (m) {
      return m.record;
    });

  return {
    balances: balances,
    recentMovements: movements,
  };
}
