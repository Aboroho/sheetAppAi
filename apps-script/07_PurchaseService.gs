/**
 * 07_PurchaseService.gs
 * Phase 3: Suppliers, Purchase Orders, Additional Landed Expenses,
 * Partial/Full Multiple Purchase Receipts, and Business-Wide Weighted Average Cost (WAC).
 */

function roundCurrency_(val) {
  return Math.round(Number(val || 0) * 100) / 100;
}

function saveSupplier(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Supplier_ID);
  assertPermission(actorEmail, 'Purchases', isEdit ? 'edit' : 'create');

  const name = String((payload && payload.Supplier_Name) || '').trim();
  const phone = String((payload && payload.Phone) || '').trim();
  const address = String((payload && payload.Address) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  const isActive =
    payload && payload.Is_Active !== undefined ? isTruthy_(payload.Is_Active) : true;

  if (!name) throw new Error('Supplier_Name is required.');

  return executeIdempotent(idempotencyKey, 'purchase.saveSupplier', actorEmail, function () {
    if (isEdit) {
      const existing = findRowByKey_('Suppliers', 'Supplier_ID', payload.Supplier_ID);
      if (!existing) throw new Error('Supplier not found: ' + payload.Supplier_ID);

      const patch = {
        Supplier_Name: name,
        Phone: phone,
        Address: address,
        Notes: notes,
        Is_Active: isActive,
      };
      updateRowByIndex_('Suppliers', existing.rowIndex, patch);
      const after = Object.assign({}, existing.record, patch);
      logAudit(actorEmail, 'Supplier', existing.record.Supplier_ID, 'UPDATE', existing.record, after, 'Supplier updated');
      return after;
    }

    const supplierId = generateId(BMS_CONFIG.ID_PREFIXES.SUPPLIER);
    const record = {
      Supplier_ID: supplierId,
      Supplier_Name: name,
      Phone: phone,
      Address: address,
      Notes: notes,
      Is_Active: isActive,
    };
    appendRowObject_('Suppliers', record);
    logAudit(actorEmail, 'Supplier', supplierId, 'CREATE', null, record, 'Supplier created');
    return record;
  });
}

function createPurchase(actorEmail, idempotencyKey, payload) {
  const supplierId = String((payload && payload.Supplier_ID) || '').trim();
  const storeId = String((payload && payload.Receiving_Store_ID) || '').trim();
  const purchaseDate = String((payload && payload.Purchase_Date) || nowIsoString().slice(0, 10)).trim();
  const additionalExpense = roundCurrency_(toIntOrNum_(payload && payload.Additional_Expense, 0));
  const paidAmount = roundCurrency_(toIntOrNum_(payload && payload.Paid_Amount, 0));
  const notes = String((payload && payload.Notes) || '').trim();
  const items = Array.isArray(payload && payload.items) ? payload.items : [];

  assertPermission(actorEmail, 'Purchases', 'create', storeId);
  assertActiveStore_(storeId);

  if (!supplierId) throw new Error('Supplier_ID is required.');
  const supplierRow = findRowByKey_('Suppliers', 'Supplier_ID', supplierId);
  if (!supplierRow) throw new Error('Supplier not found: ' + supplierId);

  if (additionalExpense < 0) throw new Error('Additional_Expense must be >= 0.');
  if (paidAmount < 0) throw new Error('Paid_Amount must be >= 0.');
  if (items.length === 0) throw new Error('At least one purchase item is required.');

  return executeIdempotent(idempotencyKey, 'purchase.create', actorEmail, function () {
    let totalUnits = 0;
    let subtotalCost = 0;
    const validatedLines = [];

    for (let i = 0; i < items.length; i++) {
      const line = items[i];
      const variantId = String(line.Variant_ID || '').trim();
      const orderedQty = Math.floor(toIntOrNum_(line.Ordered_Qty, 0));
      const unitCost = roundCurrency_(toIntOrNum_(line.Unit_Cost, 0));

      if (!variantId) throw new Error('Variant_ID is required on every purchase line.');
      if (orderedQty <= 0) throw new Error('Ordered_Qty must be > 0.');
      if (unitCost < 0) throw new Error('Unit_Cost must be >= 0.');

      const variantRow = findRowByKey_('Variants', 'Variant_ID', variantId);
      if (!variantRow) throw new Error('Variant not found: ' + variantId);

      totalUnits += orderedQty;
      subtotalCost = roundCurrency_(subtotalCost + orderedQty * unitCost);
      validatedLines.push({
        Variant_ID: variantId,
        Ordered_Qty: orderedQty,
        Unit_Cost: unitCost,
      });
    }

    const totalCost = roundCurrency_(subtotalCost + additionalExpense);
    const allocatedPerUnit = totalUnits > 0 ? roundCurrency_(additionalExpense / totalUnits) : 0;

    let paymentStatus = 'Unpaid';
    if (paidAmount >= totalCost && totalCost > 0) {
      paymentStatus = 'Paid';
    } else if (paidAmount > 0) {
      paymentStatus = 'Partial';
    }

    const purchaseId = generateId(BMS_CONFIG.ID_PREFIXES.PURCHASE);
    const purchaseRecord = {
      Purchase_ID: purchaseId,
      Supplier_ID: supplierId,
      Receiving_Store_ID: storeId,
      Purchase_Date: purchaseDate,
      Additional_Expense: additionalExpense,
      Subtotal_Cost: subtotalCost,
      Total_Cost: totalCost,
      Paid_Amount: paidAmount,
      Payment_Status: paymentStatus,
      Receipt_Status: 'Pending',
      Created_By: actorEmail,
      Notes: notes,
    };

    const purchaseItems = validatedLines.map(function (line) {
      markVariantProductHasTransactions_(line.Variant_ID);
      return {
        Purchase_Item_ID: generateId(BMS_CONFIG.ID_PREFIXES.PURCHASE_ITEM),
        Purchase_ID: purchaseId,
        Variant_ID: line.Variant_ID,
        Ordered_Qty: line.Ordered_Qty,
        Received_Qty: 0,
        Unit_Cost: line.Unit_Cost,
        Allocated_Expense_Per_Unit: allocatedPerUnit,
        Landed_Unit_Cost: roundCurrency_(line.Unit_Cost + allocatedPerUnit),
      };
    });

    appendRowObject_('Purchases', purchaseRecord);
    appendRowObjects_('Purchase_Items', purchaseItems);
    logAudit(
      actorEmail,
      'Purchase',
      purchaseId,
      'CREATE',
      null,
      {purchase: purchaseRecord, items: purchaseItems},
      'Purchase order created'
    );

    return {
      purchase: purchaseRecord,
      items: purchaseItems,
    };
  });
}

function receivePurchase(actorEmail, idempotencyKey, payload) {
  const purchaseId = String((payload && payload.Purchase_ID) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();
  const receiptDate = String((payload && payload.Receipt_Date) || nowIsoString().slice(0, 10)).trim();
  const lineInputs = Array.isArray(payload && payload.items) ? payload.items : [];

  if (!purchaseId) throw new Error('Purchase_ID is required.');
  const poRow = findRowByKey_('Purchases', 'Purchase_ID', purchaseId);
  if (!poRow) throw new Error('Purchase not found: ' + purchaseId);

  const po = poRow.record;
  if (po.Receipt_Status === 'Received') {
    throw new Error('Purchase "' + purchaseId + '" is already fully received.');
  }
  if (lineInputs.length === 0) {
    throw new Error('At least one receiving line item with Quantity_Received > 0 is required.');
  }

  assertPermission(actorEmail, 'Purchases', 'edit', po.Receiving_Store_ID);

  return executeIdempotent(idempotencyKey, 'purchase.receive', actorEmail, function () {
    const poItems = getTableRecords_('Purchase_Items').filter(function (row) {
      return String(row.record.Purchase_ID) === purchaseId;
    });
    if (poItems.length === 0) throw new Error('Purchase has no line items.');

    const receiptId = generateId(BMS_CONFIG.ID_PREFIXES.RECEIPT);
    const receiptRecord = {
      Receipt_ID: receiptId,
      Purchase_ID: purchaseId,
      Receiving_Store_ID: po.Receiving_Store_ID,
      Receipt_Date: receiptDate,
      Received_By: actorEmail,
      Notes: notes,
    };

    const receiptItems = [];
    const wacSnapshots = [];
    let totalReceivedNow = 0;

    for (let i = 0; i < lineInputs.length; i++) {
      const inp = lineInputs[i];
      const qtyNow = Math.floor(toIntOrNum_(inp.Quantity_Received, 0));
      if (qtyNow <= 0) continue;

      const poItemRow = poItems.find(function (row) {
        if (inp.Purchase_Item_ID) {
          return String(row.record.Purchase_Item_ID) === String(inp.Purchase_Item_ID);
        }
        return String(row.record.Variant_ID) === String(inp.Variant_ID);
      });
      if (!poItemRow) {
        throw new Error('Purchase item not found on PO "' + purchaseId + '".');
      }

      const poItem = poItemRow.record;
      const ordered = toIntOrNum_(poItem.Ordered_Qty, 0);
      const alreadyReceived = toIntOrNum_(poItem.Received_Qty, 0);
      const remaining = ordered - alreadyReceived;
      if (qtyNow > remaining) {
        throw new Error(
          'Cannot receive ' + qtyNow + ' for ' + poItem.Variant_ID + '; remaining ordered qty is ' + remaining + '.'
        );
      }

      const variantRow = findRowByKey_('Variants', 'Variant_ID', poItem.Variant_ID);
      if (!variantRow) throw new Error('Variant not found: ' + poItem.Variant_ID);

      // Business-wide WAC calculation across all stores BEFORE applying receipt stock
      const qExisting = getBusinessWideExistingQty_(poItem.Variant_ID);
      const cExisting = roundCurrency_(toIntOrNum_(variantRow.record.Weighted_Avg_Cost, 0));
      const cLanded = roundCurrency_(
        toIntOrNum_(poItem.Landed_Unit_Cost, toIntOrNum_(poItem.Unit_Cost, 0))
      );

      const denom = qExisting + qtyNow;
      const newWac =
        denom > 0
          ? roundCurrency_((qExisting * cExisting + qtyNow * cLanded) / denom)
          : cLanded;

      updateRowByIndex_('Variants', variantRow.rowIndex, {
        Weighted_Avg_Cost: newWac,
      });

      applyStockDelta_({
        storeId: po.Receiving_Store_ID,
        variantId: poItem.Variant_ID,
        deltaPhysical: qtyNow,
        quantity: qtyNow,
        movementType: 'PURCHASE_RECEIPT',
        bucketFrom: 'SUPPLIER',
        bucketTo: 'Physical_Stock',
        unitCost: cLanded,
        referenceType: 'Purchase_Receipt',
        referenceId: receiptId,
        actorEmail: actorEmail,
        notes: 'PO ' + purchaseId + (notes ? ' — ' + notes : ''),
      });

      updateRowByIndex_('Purchase_Items', poItemRow.rowIndex, {
        Received_Qty: alreadyReceived + qtyNow,
      });

      receiptItems.push({
        Receipt_Item_ID: generateId(BMS_CONFIG.ID_PREFIXES.RECEIPT_ITEM),
        Receipt_ID: receiptId,
        Purchase_Item_ID: poItem.Purchase_Item_ID,
        Variant_ID: poItem.Variant_ID,
        Quantity_Received: qtyNow,
        Unit_Cost_Snapshot: cLanded,
      });

      wacSnapshots.push({
        Variant_ID: poItem.Variant_ID,
        Previous_Qty: qExisting,
        Previous_WAC: cExisting,
        Received_Qty: qtyNow,
        Landed_Unit_Cost: cLanded,
        New_WAC: newWac,
      });
      totalReceivedNow += qtyNow;
    }

    if (totalReceivedNow <= 0) {
      throw new Error('At least one line item must have Quantity_Received > 0.');
    }

    appendRowObject_('Purchase_Receipts', receiptRecord);
    appendRowObjects_('Purchase_Receipt_Items', receiptItems);

    const refreshedItems = getTableRecords_('Purchase_Items').filter(function (row) {
      return String(row.record.Purchase_ID) === purchaseId;
    });
    const allReceived = refreshedItems.every(function (row) {
      return toIntOrNum_(row.record.Received_Qty, 0) >= toIntOrNum_(row.record.Ordered_Qty, 0);
    });
    const nextReceiptStatus = allReceived ? 'Received' : 'Partially Received';
    updateRowByIndex_('Purchases', poRow.rowIndex, {
      Receipt_Status: nextReceiptStatus,
    });

    if (typeof postPurchaseReceiptJournal_ === 'function') {
      postPurchaseReceiptJournal_(actorEmail, receiptRecord, receiptItems);
    }

    logAudit(
      actorEmail,
      'Purchase_Receipt',
      receiptId,
      'CREATE',
      {Purchase_ID: purchaseId, Previous_Status: po.Receipt_Status},
      {receipt: receiptRecord, items: receiptItems, wacUpdates: wacSnapshots, Receipt_Status: nextReceiptStatus},
      'Purchase goods received'
    );

    return {
      receipt: receiptRecord,
      items: receiptItems,
      wacUpdates: wacSnapshots,
      Receipt_Status: nextReceiptStatus,
    };
  });
}
