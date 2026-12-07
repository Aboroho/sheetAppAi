import {appendSheetRow, getSheetRows, updateSheetRow} from './googleSheetsApi';
import {generateBmsId} from './bmsPhase2Sheets';

export interface BmsFullInventoryBalance {
  rowNumber: number;
  Balance_ID: string;
  Store_ID: string;
  Variant_ID: string;
  Physical_Stock: number;
  Reserved_Stock: number;
  Available_Stock: number;
  Courier_Stock: number;
  In_Transit_Stock: number;
  Returned_Awaiting_Inspection: number;
  Damaged_Stock: number;
  Last_Movement_ID: string;
  Updated_At: string;
}

export interface BmsStockMovement {
  Movement_ID: string;
  Timestamp: string;
  Store_ID: string;
  Variant_ID: string;
  Movement_Type: string;
  Quantity: number;
  Bucket_From: string;
  Bucket_To: string;
  Unit_Cost: number;
  Reference_Type: string;
  Reference_ID: string;
  Actor_Email: string;
  Notes: string;
}

export interface BmsStockTransfer {
  rowNumber: number;
  Transfer_ID: string;
  Source_Store_ID: string;
  Destination_Store_ID: string;
  Status: string;
  Dispatched_By: string;
  Dispatched_At: string;
  Received_By: string;
  Received_At: string;
  Notes: string;
}

export interface BmsStockTransferItem {
  rowNumber: number;
  Transfer_Item_ID: string;
  Transfer_ID: string;
  Variant_ID: string;
  Quantity_Sent: number;
  Quantity_Received: number;
}

export interface BmsSupplier {
  rowNumber: number;
  Supplier_ID: string;
  Supplier_Name: string;
  Phone: string;
  Address: string;
  Notes: string;
  Is_Active: boolean;
}

export interface BmsPurchase {
  rowNumber: number;
  Purchase_ID: string;
  Supplier_ID: string;
  Receiving_Store_ID: string;
  Purchase_Date: string;
  Additional_Expense: number;
  Subtotal_Cost: number;
  Total_Cost: number;
  Paid_Amount: number;
  Payment_Status: string;
  Receipt_Status: string;
  Created_By: string;
  Notes: string;
}

export interface BmsPurchaseItem {
  rowNumber: number;
  Purchase_Item_ID: string;
  Purchase_ID: string;
  Variant_ID: string;
  Ordered_Qty: number;
  Received_Qty: number;
  Unit_Cost: number;
  Allocated_Expense_Per_Unit: number;
  Landed_Unit_Cost: number;
}

export interface BmsPurchaseReceipt {
  Receipt_ID: string;
  Purchase_ID: string;
  Receiving_Store_ID: string;
  Receipt_Date: string;
  Received_By: string;
  Notes: string;
}

export interface BmsPurchaseReceiptItem {
  Receipt_Item_ID: string;
  Receipt_ID: string;
  Purchase_Item_ID: string;
  Variant_ID: string;
  Quantity_Received: number;
  Unit_Cost_Snapshot: number;
}

export interface BmsPhase3Dataset {
  balances: BmsFullInventoryBalance[];
  movements: BmsStockMovement[];
  transfers: BmsStockTransfer[];
  transferItems: BmsStockTransferItem[];
  suppliers: BmsSupplier[];
  purchases: BmsPurchase[];
  purchaseItems: BmsPurchaseItem[];
  receipts: BmsPurchaseReceipt[];
  receiptItems: BmsPurchaseReceiptItem[];
}

function asNum(val: string | undefined): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

function asBool(val: string | undefined): boolean {
  return String(val ?? '').trim().toUpperCase() === 'TRUE';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const INVENTORY_BALANCE_HEADERS = [
  'Balance_ID',
  'Store_ID',
  'Variant_ID',
  'Physical_Stock',
  'Reserved_Stock',
  'Available_Stock',
  'Courier_Stock',
  'In_Transit_Stock',
  'Returned_Awaiting_Inspection',
  'Damaged_Stock',
  'Last_Movement_ID',
  'Updated_At',
];

const STOCK_MOVEMENT_HEADERS = [
  'Movement_ID',
  'Timestamp',
  'Store_ID',
  'Variant_ID',
  'Movement_Type',
  'Quantity',
  'Bucket_From',
  'Bucket_To',
  'Unit_Cost',
  'Reference_Type',
  'Reference_ID',
  'Actor_Email',
  'Notes',
];

const STOCK_TRANSFER_HEADERS = [
  'Transfer_ID',
  'Source_Store_ID',
  'Destination_Store_ID',
  'Status',
  'Dispatched_By',
  'Dispatched_At',
  'Received_By',
  'Received_At',
  'Notes',
];

const STOCK_TRANSFER_ITEM_HEADERS = [
  'Transfer_Item_ID',
  'Transfer_ID',
  'Variant_ID',
  'Quantity_Sent',
  'Quantity_Received',
];

const ADJUSTMENT_HEADERS = [
  'Adjustment_ID',
  'Store_ID',
  'Variant_ID',
  'Adjustment_Type',
  'Quantity',
  'Reason',
  'Approved_By',
  'Created_By',
  'Created_At',
];

const SUPPLIER_HEADERS = [
  'Supplier_ID',
  'Supplier_Name',
  'Phone',
  'Address',
  'Notes',
  'Is_Active',
];

const PURCHASE_HEADERS = [
  'Purchase_ID',
  'Supplier_ID',
  'Receiving_Store_ID',
  'Purchase_Date',
  'Additional_Expense',
  'Subtotal_Cost',
  'Total_Cost',
  'Paid_Amount',
  'Payment_Status',
  'Receipt_Status',
  'Created_By',
  'Notes',
];

const PURCHASE_ITEM_HEADERS = [
  'Purchase_Item_ID',
  'Purchase_ID',
  'Variant_ID',
  'Ordered_Qty',
  'Received_Qty',
  'Unit_Cost',
  'Allocated_Expense_Per_Unit',
  'Landed_Unit_Cost',
];

const PURCHASE_RECEIPT_HEADERS = [
  'Receipt_ID',
  'Purchase_ID',
  'Receiving_Store_ID',
  'Receipt_Date',
  'Received_By',
  'Notes',
];

const PURCHASE_RECEIPT_ITEM_HEADERS = [
  'Receipt_Item_ID',
  'Receipt_ID',
  'Purchase_Item_ID',
  'Variant_ID',
  'Quantity_Received',
  'Unit_Cost_Snapshot',
];

const PRODUCT_HEADERS = [
  'Product_ID',
  'Category_ID',
  'Product_Name',
  'Brand_Line',
  'Default_Selling_Price',
  'Image_URL',
  'Description',
  'Is_Active',
  'Has_Transactions',
  'Created_At',
];

const VARIANT_HEADERS = [
  'Variant_ID',
  'Product_ID',
  'SKU',
  'Color',
  'Size',
  'Selling_Price',
  'Weighted_Avg_Cost',
  'Reorder_Level',
  'Image_URL',
  'Is_Active',
];

export async function loadBmsPhase3Dataset(
  token: string,
  inventorySpreadsheetId: string
): Promise<BmsPhase3Dataset> {
  const [
    balRes,
    movRes,
    trfRes,
    trfItemRes,
    supRes,
    purRes,
    purItemRes,
    rcpRes,
    rcpItemRes,
  ] = await Promise.all([
    getSheetRows(token, inventorySpreadsheetId, 'Inventory_Balances'),
    getSheetRows(token, inventorySpreadsheetId, 'Stock_Movements'),
    getSheetRows(token, inventorySpreadsheetId, 'Stock_Transfers'),
    getSheetRows(token, inventorySpreadsheetId, 'Stock_Transfer_Items'),
    getSheetRows(token, inventorySpreadsheetId, 'Suppliers'),
    getSheetRows(token, inventorySpreadsheetId, 'Purchases'),
    getSheetRows(token, inventorySpreadsheetId, 'Purchase_Items'),
    getSheetRows(token, inventorySpreadsheetId, 'Purchase_Receipts'),
    getSheetRows(token, inventorySpreadsheetId, 'Purchase_Receipt_Items'),
  ]);

  return {
    balances: balRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Balance_ID: r.values.Balance_ID ?? '',
      Store_ID: r.values.Store_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Physical_Stock: asNum(r.values.Physical_Stock),
      Reserved_Stock: asNum(r.values.Reserved_Stock),
      Available_Stock: asNum(r.values.Available_Stock),
      Courier_Stock: asNum(r.values.Courier_Stock),
      In_Transit_Stock: asNum(r.values.In_Transit_Stock),
      Returned_Awaiting_Inspection: asNum(r.values.Returned_Awaiting_Inspection),
      Damaged_Stock: asNum(r.values.Damaged_Stock),
      Last_Movement_ID: r.values.Last_Movement_ID ?? '',
      Updated_At: r.values.Updated_At ?? '',
    })),
    movements: movRes.rows
      .map((r) => ({
        Movement_ID: r.values.Movement_ID ?? '',
        Timestamp: r.values.Timestamp ?? '',
        Store_ID: r.values.Store_ID ?? '',
        Variant_ID: r.values.Variant_ID ?? '',
        Movement_Type: r.values.Movement_Type ?? '',
        Quantity: asNum(r.values.Quantity),
        Bucket_From: r.values.Bucket_From ?? '',
        Bucket_To: r.values.Bucket_To ?? '',
        Unit_Cost: asNum(r.values.Unit_Cost),
        Reference_Type: r.values.Reference_Type ?? '',
        Reference_ID: r.values.Reference_ID ?? '',
        Actor_Email: r.values.Actor_Email ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
    transfers: trfRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Transfer_ID: r.values.Transfer_ID ?? '',
        Source_Store_ID: r.values.Source_Store_ID ?? '',
        Destination_Store_ID: r.values.Destination_Store_ID ?? '',
        Status: r.values.Status ?? '',
        Dispatched_By: r.values.Dispatched_By ?? '',
        Dispatched_At: r.values.Dispatched_At ?? '',
        Received_By: r.values.Received_By ?? '',
        Received_At: r.values.Received_At ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
    transferItems: trfItemRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Transfer_Item_ID: r.values.Transfer_Item_ID ?? '',
      Transfer_ID: r.values.Transfer_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Quantity_Sent: asNum(r.values.Quantity_Sent),
      Quantity_Received: asNum(r.values.Quantity_Received),
    })),
    suppliers: supRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Supplier_ID: r.values.Supplier_ID ?? '',
      Supplier_Name: r.values.Supplier_Name ?? '',
      Phone: r.values.Phone ?? '',
      Address: r.values.Address ?? '',
      Notes: r.values.Notes ?? '',
      Is_Active: r.values.Is_Active ? asBool(r.values.Is_Active) : true,
    })),
    purchases: purRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Purchase_ID: r.values.Purchase_ID ?? '',
        Supplier_ID: r.values.Supplier_ID ?? '',
        Receiving_Store_ID: r.values.Receiving_Store_ID ?? '',
        Purchase_Date: r.values.Purchase_Date ?? '',
        Additional_Expense: asNum(r.values.Additional_Expense),
        Subtotal_Cost: asNum(r.values.Subtotal_Cost),
        Total_Cost: asNum(r.values.Total_Cost),
        Paid_Amount: asNum(r.values.Paid_Amount),
        Payment_Status: r.values.Payment_Status ?? '',
        Receipt_Status: r.values.Receipt_Status ?? '',
        Created_By: r.values.Created_By ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
    purchaseItems: purItemRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Purchase_Item_ID: r.values.Purchase_Item_ID ?? '',
      Purchase_ID: r.values.Purchase_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Ordered_Qty: asNum(r.values.Ordered_Qty),
      Received_Qty: asNum(r.values.Received_Qty),
      Unit_Cost: asNum(r.values.Unit_Cost),
      Allocated_Expense_Per_Unit: asNum(r.values.Allocated_Expense_Per_Unit),
      Landed_Unit_Cost: asNum(r.values.Landed_Unit_Cost),
    })),
    receipts: rcpRes.rows
      .map((r) => ({
        Receipt_ID: r.values.Receipt_ID ?? '',
        Purchase_ID: r.values.Purchase_ID ?? '',
        Receiving_Store_ID: r.values.Receiving_Store_ID ?? '',
        Receipt_Date: r.values.Receipt_Date ?? '',
        Received_By: r.values.Received_By ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
    receiptItems: rcpItemRes.rows.map((r) => ({
      Receipt_Item_ID: r.values.Receipt_Item_ID ?? '',
      Receipt_ID: r.values.Receipt_ID ?? '',
      Purchase_Item_ID: r.values.Purchase_Item_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Quantity_Received: asNum(r.values.Quantity_Received),
      Unit_Cost_Snapshot: asNum(r.values.Unit_Cost_Snapshot),
    })),
  };
}

export async function markProductsTransacted(
  token: string,
  masterSpreadsheetId: string,
  variantIds: string[]
) {
  if (variantIds.length === 0) return;
  const [varRes, prodRes] = await Promise.all([
    getSheetRows(token, masterSpreadsheetId, 'Variants'),
    getSheetRows(token, masterSpreadsheetId, 'Products'),
  ]);
  const prodIdsToMark = new Set<string>();
  for (const r of varRes.rows) {
    if (variantIds.includes(r.values.Variant_ID ?? '')) {
      prodIdsToMark.add(r.values.Product_ID ?? '');
    }
  }
  for (const p of prodRes.rows) {
    if (
      prodIdsToMark.has(p.values.Product_ID ?? '') &&
      String(p.values.Has_Transactions ?? '').toUpperCase() !== 'TRUE'
    ) {
      await updateSheetRow(
        token,
        masterSpreadsheetId,
        'Products',
        p.rowNumber,
        PRODUCT_HEADERS,
        {...p.values, Has_Transactions: 'TRUE'}
      );
    }
  }
}

export async function applyBalanceDeltaInSheet(
  token: string,
  inventorySpreadsheetId: string,
  params: {
    storeId: string;
    variantId: string;
    deltaPhysical?: number;
    deltaReserved?: number;
    deltaCourier?: number;
    deltaInTransit?: number;
    deltaReturnedAwaiting?: number;
    deltaDamaged?: number;
    quantity: number;
    movementType: string;
    bucketFrom: string;
    bucketTo: string;
    unitCost: number;
    referenceType: string;
    referenceId: string;
    actorEmail: string;
    notes: string;
  }
) {
  const balRes = await getSheetRows(
    token,
    inventorySpreadsheetId,
    'Inventory_Balances'
  );
  const existing = balRes.rows.find(
    (r) =>
      r.values.Store_ID === params.storeId &&
      r.values.Variant_ID === params.variantId
  );

  const curPhys = existing ? asNum(existing.values.Physical_Stock) : 0;
  const curResv = existing ? asNum(existing.values.Reserved_Stock) : 0;
  const curCour = existing ? asNum(existing.values.Courier_Stock) : 0;
  const curTran = existing ? asNum(existing.values.In_Transit_Stock) : 0;
  const curRet = existing
    ? asNum(existing.values.Returned_Awaiting_Inspection)
    : 0;
  const curDmg = existing ? asNum(existing.values.Damaged_Stock) : 0;

  const nextPhys = curPhys + (params.deltaPhysical ?? 0);
  const nextResv = curResv + (params.deltaReserved ?? 0);
  const nextAvail = nextPhys - nextResv;
  const nextCour = curCour + (params.deltaCourier ?? 0);
  const nextTran = curTran + (params.deltaInTransit ?? 0);
  const nextRet = curRet + (params.deltaReturnedAwaiting ?? 0);
  const nextDmg = curDmg + (params.deltaDamaged ?? 0);

  if (
    nextPhys < 0 ||
    nextResv < 0 ||
    nextAvail < 0 ||
    nextCour < 0 ||
    nextTran < 0 ||
    nextRet < 0 ||
    nextDmg < 0
  ) {
    throw new Error(
      `Insufficient stock at ${params.storeId} for ${params.variantId} (resulting Available=${nextAvail}, Physical=${nextPhys}).`
    );
  }

  const movementId = generateBmsId('MOV');
  const now = new Date().toISOString();

  await appendSheetRow(
    token,
    inventorySpreadsheetId,
    'Stock_Movements',
    STOCK_MOVEMENT_HEADERS,
    {
      Movement_ID: movementId,
      Timestamp: now,
      Store_ID: params.storeId,
      Variant_ID: params.variantId,
      Movement_Type: params.movementType,
      Quantity: String(Math.abs(params.quantity)),
      Bucket_From: params.bucketFrom,
      Bucket_To: params.bucketTo,
      Unit_Cost: String(params.unitCost),
      Reference_Type: params.referenceType,
      Reference_ID: params.referenceId,
      Actor_Email: params.actorEmail,
      Notes: params.notes,
    }
  );

  const nextRecord: Record<string, string> = {
    Balance_ID: existing
      ? existing.values.Balance_ID
      : `BAL-${params.storeId}-${params.variantId}`,
    Store_ID: params.storeId,
    Variant_ID: params.variantId,
    Physical_Stock: String(nextPhys),
    Reserved_Stock: String(nextResv),
    Available_Stock: String(nextAvail),
    Courier_Stock: String(nextCour),
    In_Transit_Stock: String(nextTran),
    Returned_Awaiting_Inspection: String(nextRet),
    Damaged_Stock: String(nextDmg),
    Last_Movement_ID: movementId,
    Updated_At: now,
  };

  if (existing) {
    await updateSheetRow(
      token,
      inventorySpreadsheetId,
      'Inventory_Balances',
      existing.rowNumber,
      INVENTORY_BALANCE_HEADERS,
      nextRecord
    );
  } else {
    await appendSheetRow(
      token,
      inventorySpreadsheetId,
      'Inventory_Balances',
      INVENTORY_BALANCE_HEADERS,
      nextRecord
    );
  }
}

export async function saveBmsSupplierToSheet(
  token: string,
  inventorySpreadsheetId: string,
  values: Record<string, string>,
  existingRowNumber?: number
) {
  if (existingRowNumber) {
    return updateSheetRow(
      token,
      inventorySpreadsheetId,
      'Suppliers',
      existingRowNumber,
      SUPPLIER_HEADERS,
      values
    );
  }
  return appendSheetRow(
    token,
    inventorySpreadsheetId,
    'Suppliers',
    SUPPLIER_HEADERS,
    values
  );
}

export async function adjustBmsInventoryInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  actorEmail: string,
  payload: {
    Store_ID: string;
    Variant_ID: string;
    Adjustment_Type: 'Opening' | 'Increase' | 'Decrease' | 'Damaged_WriteOff';
    Quantity: number;
    Reason: string;
    Unit_Cost: number;
  }
) {
  const adjustmentId = generateBmsId('ADJ');
  const now = new Date().toISOString();
  const qty = Math.floor(payload.Quantity);

  let deltaPhysical = 0;
  let deltaDamaged = 0;
  let bucketFrom = '';
  let bucketTo = '';

  if (
    payload.Adjustment_Type === 'Opening' ||
    payload.Adjustment_Type === 'Increase'
  ) {
    deltaPhysical = qty;
    bucketFrom = 'ADJUSTMENT';
    bucketTo = 'Physical_Stock';
  } else if (payload.Adjustment_Type === 'Decrease') {
    deltaPhysical = -qty;
    bucketFrom = 'Physical_Stock';
    bucketTo = 'ADJUSTMENT';
  } else {
    deltaPhysical = -qty;
    deltaDamaged = qty;
    bucketFrom = 'Physical_Stock';
    bucketTo = 'Damaged_Stock';
  }

  await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
    storeId: payload.Store_ID,
    variantId: payload.Variant_ID,
    deltaPhysical,
    deltaDamaged,
    quantity: qty,
    movementType: `ADJUSTMENT_${payload.Adjustment_Type.toUpperCase()}`,
    bucketFrom,
    bucketTo,
    unitCost: payload.Unit_Cost,
    referenceType: 'Inventory_Adjustment',
    referenceId: adjustmentId,
    actorEmail,
    notes: payload.Reason,
  });

  await appendSheetRow(
    token,
    inventorySpreadsheetId,
    'Inventory_Adjustments',
    ADJUSTMENT_HEADERS,
    {
      Adjustment_ID: adjustmentId,
      Store_ID: payload.Store_ID,
      Variant_ID: payload.Variant_ID,
      Adjustment_Type: payload.Adjustment_Type,
      Quantity: String(qty),
      Reason: payload.Reason,
      Approved_By:
        payload.Adjustment_Type === 'Decrease' ||
        payload.Adjustment_Type === 'Damaged_WriteOff'
          ? actorEmail
          : '',
      Created_By: actorEmail,
      Created_At: now,
    }
  );

  await markProductsTransacted(token, masterSpreadsheetId, [payload.Variant_ID]);
  return adjustmentId;
}

export async function dispatchBmsTransferInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  actorEmail: string,
  payload: {
    Source_Store_ID: string;
    Destination_Store_ID: string;
    Notes: string;
    items: Array<{Variant_ID: string; SKU: string; Quantity: number; WAC: number}>;
  }
) {
  const transferId = generateBmsId('TRF');
  const now = new Date().toISOString();

  for (const line of payload.items) {
    await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
      storeId: payload.Source_Store_ID,
      variantId: line.Variant_ID,
      deltaPhysical: -line.Quantity,
      deltaInTransit: line.Quantity,
      quantity: line.Quantity,
      movementType: 'TRANSFER_OUT',
      bucketFrom: 'Physical_Stock',
      bucketTo: 'In_Transit_Stock',
      unitCost: line.WAC,
      referenceType: 'Stock_Transfer',
      referenceId: transferId,
      actorEmail,
      notes: `Dispatched to ${payload.Destination_Store_ID}${payload.Notes ? ': ' + payload.Notes : ''}`,
    });

    await appendSheetRow(
      token,
      inventorySpreadsheetId,
      'Stock_Transfer_Items',
      STOCK_TRANSFER_ITEM_HEADERS,
      {
        Transfer_Item_ID: generateBmsId('TRI'),
        Transfer_ID: transferId,
        Variant_ID: line.Variant_ID,
        Quantity_Sent: String(line.Quantity),
        Quantity_Received: '0',
      }
    );
  }

  await appendSheetRow(
    token,
    inventorySpreadsheetId,
    'Stock_Transfers',
    STOCK_TRANSFER_HEADERS,
    {
      Transfer_ID: transferId,
      Source_Store_ID: payload.Source_Store_ID,
      Destination_Store_ID: payload.Destination_Store_ID,
      Status: 'In Transit',
      Dispatched_By: actorEmail,
      Dispatched_At: now,
      Received_By: '',
      Received_At: '',
      Notes: payload.Notes,
    }
  );

  await markProductsTransacted(
    token,
    masterSpreadsheetId,
    payload.items.map((i) => i.Variant_ID)
  );
  return transferId;
}

export async function receiveBmsTransferInSheet(
  token: string,
  inventorySpreadsheetId: string,
  actorEmail: string,
  payload: {
    Transfer_ID: string;
    Notes: string;
  }
) {
  const [trfRes, itemsRes] = await Promise.all([
    getSheetRows(token, inventorySpreadsheetId, 'Stock_Transfers'),
    getSheetRows(token, inventorySpreadsheetId, 'Stock_Transfer_Items'),
  ]);

  const trfRow = trfRes.rows.find(
    (r) => r.values.Transfer_ID === payload.Transfer_ID
  );
  if (!trfRow) throw new Error('Transfer record not found.');
  if (trfRow.values.Status === 'Received') {
    throw new Error('Transfer is already marked Received.');
  }

  const lines = itemsRes.rows.filter(
    (r) => r.values.Transfer_ID === payload.Transfer_ID
  );

  for (const line of lines) {
    const sent = asNum(line.values.Quantity_Sent);
    const already = asNum(line.values.Quantity_Received);
    const remaining = sent - already;
    if (remaining <= 0) continue;

    await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
      storeId: trfRow.values.Source_Store_ID,
      variantId: line.values.Variant_ID,
      deltaInTransit: -remaining,
      quantity: remaining,
      movementType: 'TRANSFER_TRANSIT_CLEAR',
      bucketFrom: 'In_Transit_Stock',
      bucketTo: trfRow.values.Destination_Store_ID,
      unitCost: 0,
      referenceType: 'Stock_Transfer',
      referenceId: payload.Transfer_ID,
      actorEmail,
      notes: `Transit cleared on receipt at ${trfRow.values.Destination_Store_ID}`,
    });

    await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
      storeId: trfRow.values.Destination_Store_ID,
      variantId: line.values.Variant_ID,
      deltaPhysical: remaining,
      quantity: remaining,
      movementType: 'TRANSFER_IN',
      bucketFrom: trfRow.values.Source_Store_ID,
      bucketTo: 'Physical_Stock',
      unitCost: 0,
      referenceType: 'Stock_Transfer',
      referenceId: payload.Transfer_ID,
      actorEmail,
      notes: `Received from ${trfRow.values.Source_Store_ID}`,
    });

    await updateSheetRow(
      token,
      inventorySpreadsheetId,
      'Stock_Transfer_Items',
      line.rowNumber,
      STOCK_TRANSFER_ITEM_HEADERS,
      {...line.values, Quantity_Received: String(sent)}
    );
  }

  await updateSheetRow(
    token,
    inventorySpreadsheetId,
    'Stock_Transfers',
    trfRow.rowNumber,
    STOCK_TRANSFER_HEADERS,
    {
      ...trfRow.values,
      Status: 'Received',
      Received_By: actorEmail,
      Received_At: new Date().toISOString(),
      Notes: payload.Notes
        ? `${trfRow.values.Notes ? trfRow.values.Notes + ' | ' : ''}${payload.Notes}`
        : trfRow.values.Notes,
    }
  );
}

export async function createBmsPurchaseInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  actorEmail: string,
  payload: {
    Supplier_ID: string;
    Receiving_Store_ID: string;
    Purchase_Date: string;
    Additional_Expense: number;
    Paid_Amount: number;
    Notes: string;
    items: Array<{Variant_ID: string; Ordered_Qty: number; Unit_Cost: number}>;
  }
) {
  const purchaseId = generateBmsId('PUR');
  const totalUnits = payload.items.reduce((acc, l) => acc + l.Ordered_Qty, 0);
  const subtotalCost = round2(
    payload.items.reduce((acc, l) => acc + l.Ordered_Qty * l.Unit_Cost, 0)
  );
  const totalCost = round2(subtotalCost + payload.Additional_Expense);
  const allocatedPerUnit =
    totalUnits > 0 ? round2(payload.Additional_Expense / totalUnits) : 0;

  let paymentStatus = 'Unpaid';
  if (payload.Paid_Amount >= totalCost && totalCost > 0) {
    paymentStatus = 'Paid';
  } else if (payload.Paid_Amount > 0) {
    paymentStatus = 'Partial';
  }

  await appendSheetRow(
    token,
    inventorySpreadsheetId,
    'Purchases',
    PURCHASE_HEADERS,
    {
      Purchase_ID: purchaseId,
      Supplier_ID: payload.Supplier_ID,
      Receiving_Store_ID: payload.Receiving_Store_ID,
      Purchase_Date: payload.Purchase_Date,
      Additional_Expense: String(round2(payload.Additional_Expense)),
      Subtotal_Cost: String(subtotalCost),
      Total_Cost: String(totalCost),
      Paid_Amount: String(round2(payload.Paid_Amount)),
      Payment_Status: paymentStatus,
      Receipt_Status: 'Pending',
      Created_By: actorEmail,
      Notes: payload.Notes,
    }
  );

  for (const line of payload.items) {
    await appendSheetRow(
      token,
      inventorySpreadsheetId,
      'Purchase_Items',
      PURCHASE_ITEM_HEADERS,
      {
        Purchase_Item_ID: generateBmsId('PUI'),
        Purchase_ID: purchaseId,
        Variant_ID: line.Variant_ID,
        Ordered_Qty: String(line.Ordered_Qty),
        Received_Qty: '0',
        Unit_Cost: String(round2(line.Unit_Cost)),
        Allocated_Expense_Per_Unit: String(allocatedPerUnit),
        Landed_Unit_Cost: String(round2(line.Unit_Cost + allocatedPerUnit)),
      }
    );
  }

  await markProductsTransacted(
    token,
    masterSpreadsheetId,
    payload.items.map((i) => i.Variant_ID)
  );
  return purchaseId;
}

export async function receiveBmsPurchaseInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  actorEmail: string,
  payload: {
    Purchase_ID: string;
    Receipt_Date: string;
    Notes: string;
    items: Array<{Purchase_Item_ID: string; Quantity_Received: number}>;
  }
) {
  const [poRes, poItemRes, balRes, varRes] = await Promise.all([
    getSheetRows(token, inventorySpreadsheetId, 'Purchases'),
    getSheetRows(token, inventorySpreadsheetId, 'Purchase_Items'),
    getSheetRows(token, inventorySpreadsheetId, 'Inventory_Balances'),
    getSheetRows(token, masterSpreadsheetId, 'Variants'),
  ]);

  const poRow = poRes.rows.find(
    (r) => r.values.Purchase_ID === payload.Purchase_ID
  );
  if (!poRow) throw new Error(`Purchase ${payload.Purchase_ID} not found.`);
  if (poRow.values.Receipt_Status === 'Received') {
    throw new Error(`Purchase ${payload.Purchase_ID} is already Received.`);
  }

  const receiptId = generateBmsId('RCP');
  const receivingStoreId = poRow.values.Receiving_Store_ID;
  let totalReceivedNow = 0;

  for (const inp of payload.items) {
    const qtyNow = Math.floor(inp.Quantity_Received);
    if (qtyNow <= 0) continue;

    const itemRow = poItemRes.rows.find(
      (r) => r.values.Purchase_Item_ID === inp.Purchase_Item_ID
    );
    if (!itemRow) throw new Error('Purchase item row not found.');

    const ordered = asNum(itemRow.values.Ordered_Qty);
    const already = asNum(itemRow.values.Received_Qty);
    if (qtyNow > ordered - already) {
      throw new Error(
        `Cannot receive ${qtyNow} for ${itemRow.values.Variant_ID}; only ${ordered - already} remaining.`
      );
    }

    const variantId = itemRow.values.Variant_ID;
    const varRow = varRes.rows.find((v) => v.values.Variant_ID === variantId);
    if (!varRow) throw new Error(`Variant ${variantId} not found.`);

    // Business-wide existing qty across ALL stores before receipt
    const qExisting = balRes.rows
      .filter((b) => b.values.Variant_ID === variantId)
      .reduce(
        (sum, b) =>
          sum +
          asNum(b.values.Physical_Stock) +
          asNum(b.values.Courier_Stock) +
          asNum(b.values.In_Transit_Stock),
        0
      );
    const cExisting = asNum(varRow.values.Weighted_Avg_Cost);
    const cLanded = asNum(
      itemRow.values.Landed_Unit_Cost || itemRow.values.Unit_Cost
    );
    const denom = qExisting + qtyNow;
    const newWac =
      denom > 0
        ? round2((qExisting * cExisting + qtyNow * cLanded) / denom)
        : round2(cLanded);

    await updateSheetRow(
      token,
      masterSpreadsheetId,
      'Variants',
      varRow.rowNumber,
      VARIANT_HEADERS,
      {...varRow.values, Weighted_Avg_Cost: String(newWac)}
    );

    await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
      storeId: receivingStoreId,
      variantId,
      deltaPhysical: qtyNow,
      quantity: qtyNow,
      movementType: 'PURCHASE_RECEIPT',
      bucketFrom: 'SUPPLIER',
      bucketTo: 'Physical_Stock',
      unitCost: cLanded,
      referenceType: 'Purchase_Receipt',
      referenceId: receiptId,
      actorEmail,
      notes: `PO ${payload.Purchase_ID}${payload.Notes ? ' — ' + payload.Notes : ''}`,
    });

    await updateSheetRow(
      token,
      inventorySpreadsheetId,
      'Purchase_Items',
      itemRow.rowNumber,
      PURCHASE_ITEM_HEADERS,
      {...itemRow.values, Received_Qty: String(already + qtyNow)}
    );

    await appendSheetRow(
      token,
      inventorySpreadsheetId,
      'Purchase_Receipt_Items',
      PURCHASE_RECEIPT_ITEM_HEADERS,
      {
        Receipt_Item_ID: generateBmsId('RCI'),
        Receipt_ID: receiptId,
        Purchase_Item_ID: itemRow.values.Purchase_Item_ID,
        Variant_ID: variantId,
        Quantity_Received: String(qtyNow),
        Unit_Cost_Snapshot: String(cLanded),
      }
    );

    totalReceivedNow += qtyNow;
  }

  if (totalReceivedNow <= 0) {
    throw new Error('Enter at least 1 unit to receive.');
  }

  await appendSheetRow(
    token,
    inventorySpreadsheetId,
    'Purchase_Receipts',
    PURCHASE_RECEIPT_HEADERS,
    {
      Receipt_ID: receiptId,
      Purchase_ID: payload.Purchase_ID,
      Receiving_Store_ID: receivingStoreId,
      Receipt_Date: payload.Receipt_Date,
      Received_By: actorEmail,
      Notes: payload.Notes,
    }
  );

  // Re-evaluate Purchase Receipt_Status from refreshed Purchase_Items
  const refreshedPoItems = await getSheetRows(
    token,
    inventorySpreadsheetId,
    'Purchase_Items'
  );
  const allDone = refreshedPoItems.rows
    .filter((r) => r.values.Purchase_ID === payload.Purchase_ID)
    .every((r) => asNum(r.values.Received_Qty) >= asNum(r.values.Ordered_Qty));

  await updateSheetRow(
    token,
    inventorySpreadsheetId,
    'Purchases',
    poRow.rowNumber,
    PURCHASE_HEADERS,
    {
      ...poRow.values,
      Receipt_Status: allDone ? 'Received' : 'Partially Received',
    }
  );

  return receiptId;
}
