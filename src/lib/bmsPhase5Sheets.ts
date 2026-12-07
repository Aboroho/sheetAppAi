import {appendSheetRow, getSheetRows, updateSheetRow} from './googleSheetsApi';
import {generateBmsId} from './bmsPhase2Sheets';
import {applyBalanceDeltaInSheet} from './bmsPhase3Sheets';
import {createBmsOrderInSheet} from './bmsPhase4Sheets';

export const BMS_RETURN_CONDITIONS = [
  'New/Sealed',
  'Minor Box Damage',
  'Worn/Soiled',
  'Defective',
] as const;

export const BMS_INSPECTION_RESULTS = [
  'Sellable',
  'Damaged/Unsellable',
] as const;

export interface BmsDelivery {
  rowNumber: number;
  Delivery_ID: string;
  Order_ID: string;
  Confirmed_By: string;
  Confirmed_At: string;
  Delivery_Outcome: string;
  Notes: string;
}

export interface BmsDeliveryItem {
  Delivery_Item_ID: string;
  Delivery_ID: string;
  Order_Item_ID: string;
  Variant_ID: string;
  Delivered_Qty: number;
  Returned_Qty: number;
}

export interface BmsReturn {
  rowNumber: number;
  Return_ID: string;
  Order_ID: string;
  Delivery_ID: string;
  Receiving_Store_ID: string;
  Received_By: string;
  Received_At: string;
  Inspected_By: string;
  Inspected_At: string;
  Status: string;
  Notes: string;
}

export interface BmsReturnItem {
  rowNumber: number;
  Return_Item_ID: string;
  Return_ID: string;
  Order_Item_ID: string;
  Variant_ID: string;
  Quantity: number;
  Condition: string;
  Inspection_Result: string;
}

export interface BmsExchange {
  rowNumber: number;
  Exchange_ID: string;
  Original_Order_ID: string;
  Return_ID: string;
  Replacement_Order_ID: string;
  Fulfillment_Store_ID: string;
  Price_Difference: number;
  Status: string;
  Created_By: string;
  Created_At: string;
  Notes: string;
}

export interface BmsPhase5Dataset {
  deliveries: BmsDelivery[];
  deliveryItems: BmsDeliveryItem[];
  returns: BmsReturn[];
  returnItems: BmsReturnItem[];
  exchanges: BmsExchange[];
}

function asNum(val: string | undefined): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const ORDER_HEADERS = [
  'Order_ID',
  'Customer_ID',
  'Order_Source',
  'Fulfillment_Store_ID',
  'Salesperson_ID',
  'Order_Date',
  'Order_Status',
  'Items_Subtotal',
  'Order_Discount',
  'Packaging_Charge',
  'Shipping_Charge',
  'Grand_Total',
  'Payment_Status',
  'Courier_Collected_Amount',
  'Courier_Delivery_Fee',
  'Courier_Return_Fee',
  'Courier_Other_Deductions',
  'Courier_Net_Payable',
  'Steadfast_Payment_ID',
  'Is_Exchange_Order',
  'Original_Order_ID',
  'Notes',
];

const ORDER_ITEM_HEADERS = [
  'Order_Item_ID',
  'Order_ID',
  'Product_ID',
  'Variant_ID',
  'SKU',
  'Quantity',
  'Selling_Price',
  'Line_Discount',
  'Subtotal',
  'Unit_Cost_Snapshot',
  'Delivered_Qty',
  'Returned_Qty',
];

const ORDER_HISTORY_HEADERS = [
  'History_ID',
  'Order_ID',
  'From_Status',
  'To_Status',
  'Changed_By',
  'Changed_At',
  'Reason',
];

const DELIVERY_HEADERS = [
  'Delivery_ID',
  'Order_ID',
  'Confirmed_By',
  'Confirmed_At',
  'Delivery_Outcome',
  'Notes',
];

const DELIVERY_ITEM_HEADERS = [
  'Delivery_Item_ID',
  'Delivery_ID',
  'Order_Item_ID',
  'Variant_ID',
  'Delivered_Qty',
  'Returned_Qty',
];

const RETURN_HEADERS = [
  'Return_ID',
  'Order_ID',
  'Delivery_ID',
  'Receiving_Store_ID',
  'Received_By',
  'Received_At',
  'Inspected_By',
  'Inspected_At',
  'Status',
  'Notes',
];

const RETURN_ITEM_HEADERS = [
  'Return_Item_ID',
  'Return_ID',
  'Order_Item_ID',
  'Variant_ID',
  'Quantity',
  'Condition',
  'Inspection_Result',
];

const EXCHANGE_HEADERS = [
  'Exchange_ID',
  'Original_Order_ID',
  'Return_ID',
  'Replacement_Order_ID',
  'Fulfillment_Store_ID',
  'Price_Difference',
  'Status',
  'Created_By',
  'Created_At',
  'Notes',
];

const MOVEMENT_HEADERS = [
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

export async function loadBmsPhase5Dataset(
  token: string,
  ordersSpreadsheetId: string
): Promise<BmsPhase5Dataset> {
  const [delRes, diRes, retRes, riRes, excRes] = await Promise.all([
    getSheetRows(token, ordersSpreadsheetId, 'Deliveries').catch(() => ({rows: []})),
    getSheetRows(token, ordersSpreadsheetId, 'Delivery_Items').catch(() => ({rows: []})),
    getSheetRows(token, ordersSpreadsheetId, 'Returns').catch(() => ({rows: []})),
    getSheetRows(token, ordersSpreadsheetId, 'Return_Items').catch(() => ({rows: []})),
    getSheetRows(token, ordersSpreadsheetId, 'Exchanges').catch(() => ({rows: []})),
  ]);

  return {
    deliveries: delRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Delivery_ID: r.values.Delivery_ID ?? '',
        Order_ID: r.values.Order_ID ?? '',
        Confirmed_By: r.values.Confirmed_By ?? '',
        Confirmed_At: r.values.Confirmed_At ?? '',
        Delivery_Outcome: r.values.Delivery_Outcome ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
    deliveryItems: diRes.rows.map((r) => ({
      Delivery_Item_ID: r.values.Delivery_Item_ID ?? '',
      Delivery_ID: r.values.Delivery_ID ?? '',
      Order_Item_ID: r.values.Order_Item_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Delivered_Qty: asNum(r.values.Delivered_Qty),
      Returned_Qty: asNum(r.values.Returned_Qty),
    })),
    returns: retRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Return_ID: r.values.Return_ID ?? '',
        Order_ID: r.values.Order_ID ?? '',
        Delivery_ID: r.values.Delivery_ID ?? '',
        Receiving_Store_ID: r.values.Receiving_Store_ID ?? '',
        Received_By: r.values.Received_By ?? '',
        Received_At: r.values.Received_At ?? '',
        Inspected_By: r.values.Inspected_By ?? '',
        Inspected_At: r.values.Inspected_At ?? '',
        Status: r.values.Status ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
    returnItems: riRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Return_Item_ID: r.values.Return_Item_ID ?? '',
      Return_ID: r.values.Return_ID ?? '',
      Order_Item_ID: r.values.Order_Item_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Quantity: asNum(r.values.Quantity),
      Condition: r.values.Condition ?? '',
      Inspection_Result: r.values.Inspection_Result ?? '',
    })),
    exchanges: excRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Exchange_ID: r.values.Exchange_ID ?? '',
        Original_Order_ID: r.values.Original_Order_ID ?? '',
        Return_ID: r.values.Return_ID ?? '',
        Replacement_Order_ID: r.values.Replacement_Order_ID ?? '',
        Fulfillment_Store_ID: r.values.Fulfillment_Store_ID ?? '',
        Price_Difference: asNum(r.values.Price_Difference),
        Status: r.values.Status ?? '',
        Created_By: r.values.Created_By ?? '',
        Created_At: r.values.Created_At ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
  };
}

export async function confirmBmsDeliveryInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  ordersSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Order_ID: string;
    Notes: string;
    items: Array<{
      Order_Item_ID: string;
      Delivered_Qty: number;
      Returned_Qty: number;
    }>;
  }
) {
  const [ordRes, oiRes, varRes] = await Promise.all([
    getSheetRows(token, ordersSpreadsheetId, 'Orders'),
    getSheetRows(token, ordersSpreadsheetId, 'Order_Items'),
    getSheetRows(token, masterSpreadsheetId, 'Variants'),
  ]);

  const orderRow = ordRes.rows.find(
    (r) => r.values.Order_ID === payload.Order_ID
  );
  if (!orderRow) throw new Error(`Order ${payload.Order_ID} not found.`);

  const currentStatus = orderRow.values.Order_Status;
  if (currentStatus !== 'Dispatched' && currentStatus !== 'Partially Delivered') {
    throw new Error(
      `Order must be Dispatched or Partially Delivered to confirm delivery (current: ${currentStatus}).`
    );
  }

  const orderItemRows = oiRes.rows.filter(
    (r) => r.values.Order_ID === payload.Order_ID
  );
  const deliveryId = generateBmsId('DEL');
  const now = new Date().toISOString();

  // Validate all lines before mutating stock or sheets
  const validatedLines: Array<{
    oiRow: (typeof orderItemRows)[number];
    delQty: number;
    retQty: number;
    wac: number;
  }> = [];

  for (const line of payload.items) {
    const delQty = Math.floor(line.Delivered_Qty);
    const retQty = Math.floor(line.Returned_Qty);
    if (delQty < 0 || retQty < 0) {
      throw new Error('Delivered and returned quantities cannot be negative.');
    }
    if (delQty === 0 && retQty === 0) continue;

    const oiRow = orderItemRows.find(
      (r) => r.values.Order_Item_ID === line.Order_Item_ID
    );
    if (!oiRow) {
      throw new Error(`Order item ${line.Order_Item_ID} not found.`);
    }
    const ordered = asNum(oiRow.values.Quantity);
    const prevDel = asNum(oiRow.values.Delivered_Qty);
    const prevRet = asNum(oiRow.values.Returned_Qty);
    const remaining = ordered - prevDel - prevRet;
    if (delQty + retQty > remaining) {
      throw new Error(
        `${oiRow.values.SKU}: entered ${delQty + retQty} exceeds remaining ${remaining}.`
      );
    }

    const vRow = varRes.rows.find(
      (v) => v.values.Variant_ID === oiRow.values.Variant_ID
    );
    const wac =
      asNum(oiRow.values.Unit_Cost_Snapshot) > 0
        ? round2(asNum(oiRow.values.Unit_Cost_Snapshot))
        : vRow
        ? round2(asNum(vRow.values.Weighted_Avg_Cost))
        : 0;

    validatedLines.push({oiRow, delQty, retQty, wac});
  }

  if (validatedLines.length === 0) {
    throw new Error('Enter at least one delivered or returned quantity > 0.');
  }

  const storeId = orderRow.values.Fulfillment_Store_ID;
  let batchDel = 0;
  let batchRet = 0;

  for (const {oiRow, delQty, retQty, wac} of validatedLines) {
    if (delQty > 0) {
      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId,
        variantId: oiRow.values.Variant_ID,
        deltaCourier: -delQty,
        quantity: delQty,
        movementType: 'DELIVERY_CONFIRMED',
        bucketFrom: 'Courier_Stock',
        bucketTo: 'Customer_Delivered',
        unitCost: wac,
        referenceType: 'Delivery',
        referenceId: deliveryId,
        actorEmail,
        notes: `Delivered ${delQty} of ${oiRow.values.SKU} (${payload.Order_ID})`,
      });
    }

    if (retQty > 0) {
      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId,
        variantId: oiRow.values.Variant_ID,
        deltaCourier: -retQty,
        deltaReturnedAwaiting: retQty,
        quantity: retQty,
        movementType: 'RETURN_IN_TRANSIT',
        bucketFrom: 'Courier_Stock',
        bucketTo: 'Returned_Awaiting_Inspection',
        unitCost: wac,
        referenceType: 'Delivery',
        referenceId: deliveryId,
        actorEmail,
        notes: `Courier return (${retQty} of ${oiRow.values.SKU}); awaiting physical receiving & inspection`,
      });
    }

    const nextDel = asNum(oiRow.values.Delivered_Qty) + delQty;
    const nextRet = asNum(oiRow.values.Returned_Qty) + retQty;
    oiRow.values.Delivered_Qty = String(nextDel);
    oiRow.values.Returned_Qty = String(nextRet);
    oiRow.values.Unit_Cost_Snapshot = String(wac);

    await updateSheetRow(
      token,
      ordersSpreadsheetId,
      'Order_Items',
      oiRow.rowNumber,
      ORDER_ITEM_HEADERS,
      oiRow.values
    );

    await appendSheetRow(
      token,
      ordersSpreadsheetId,
      'Delivery_Items',
      DELIVERY_ITEM_HEADERS,
      {
        Delivery_Item_ID: generateBmsId('DLI'),
        Delivery_ID: deliveryId,
        Order_Item_ID: oiRow.values.Order_Item_ID,
        Variant_ID: oiRow.values.Variant_ID,
        Delivered_Qty: String(delQty),
        Returned_Qty: String(retQty),
      }
    );

    batchDel += delQty;
    batchRet += retQty;
  }

  let totalOrd = 0;
  let totalDel = 0;
  let totalRet = 0;
  for (const r of orderItemRows) {
    totalOrd += asNum(r.values.Quantity);
    totalDel += asNum(r.values.Delivered_Qty);
    totalRet += asNum(r.values.Returned_Qty);
  }

  let nextOrderStatus = currentStatus;
  if (totalDel === totalOrd) {
    nextOrderStatus = 'Delivered';
  } else if (totalDel > 0) {
    nextOrderStatus = 'Partially Delivered';
  } else if (totalRet > 0) {
    nextOrderStatus = 'Returned';
  }

  const outcome =
    batchRet === 0 && totalDel === totalOrd
      ? 'Full Delivery'
      : batchDel === 0 && batchRet > 0
      ? 'Full Return'
      : 'Partial Delivery';

  await appendSheetRow(
    token,
    ordersSpreadsheetId,
    'Deliveries',
    DELIVERY_HEADERS,
    {
      Delivery_ID: deliveryId,
      Order_ID: payload.Order_ID,
      Confirmed_By: actorEmail,
      Confirmed_At: now,
      Delivery_Outcome: outcome,
      Notes: payload.Notes,
    }
  );

  if (nextOrderStatus !== currentStatus) {
    await updateSheetRow(
      token,
      ordersSpreadsheetId,
      'Orders',
      orderRow.rowNumber,
      ORDER_HEADERS,
      {...orderRow.values, Order_Status: nextOrderStatus}
    );

    await appendSheetRow(
      token,
      ordersSpreadsheetId,
      'Order_Status_History',
      ORDER_HISTORY_HEADERS,
      {
        History_ID: generateBmsId('OSH'),
        Order_ID: payload.Order_ID,
        From_Status: currentStatus,
        To_Status: nextOrderStatus,
        Changed_By: actorEmail,
        Changed_At: now,
        Reason: `Manual delivery ${deliveryId} (${outcome}: Del ${batchDel}, Ret ${batchRet})`,
      }
    );
  }

  return deliveryId;
}

export async function receiveBmsReturnInSheet(
  token: string,
  inventorySpreadsheetId: string,
  ordersSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Order_ID: string;
    Delivery_ID: string;
    Receiving_Store_ID: string;
    Notes: string;
    items: Array<{
      Order_Item_ID: string;
      Quantity: number;
      Condition: string;
    }>;
  }
) {
  const [ordRes, oiRes, retRes, riRes] = await Promise.all([
    getSheetRows(token, ordersSpreadsheetId, 'Orders'),
    getSheetRows(token, ordersSpreadsheetId, 'Order_Items'),
    getSheetRows(token, ordersSpreadsheetId, 'Returns').catch(() => ({rows: []})),
    getSheetRows(token, ordersSpreadsheetId, 'Return_Items').catch(() => ({rows: []})),
  ]);

  const orderRow = ordRes.rows.find(
    (r) => r.values.Order_ID === payload.Order_ID
  );
  if (!orderRow) throw new Error(`Order ${payload.Order_ID} not found.`);
  const originStoreId = orderRow.values.Fulfillment_Store_ID;

  const existingRetIds = new Set(
    retRes.rows
      .filter((r) => r.values.Order_ID === payload.Order_ID)
      .map((r) => r.values.Return_ID)
  );
  const receivedSoFar = new Map<string, number>();
  for (const ri of riRes.rows) {
    if (existingRetIds.has(ri.values.Return_ID)) {
      const oiId = ri.values.Order_Item_ID;
      receivedSoFar.set(
        oiId,
        (receivedSoFar.get(oiId) ?? 0) + asNum(ri.values.Quantity)
      );
    }
  }

  const returnId = generateBmsId('RET');
  const now = new Date().toISOString();
  const validLines: Array<{
    oiRow: (typeof oiRes.rows)[number];
    qty: number;
    condition: string;
  }> = [];

  for (const l of payload.items) {
    const qty = Math.floor(l.Quantity);
    if (qty <= 0) continue;
    const oiRow = oiRes.rows.find(
      (r) =>
        r.values.Order_ID === payload.Order_ID &&
        r.values.Order_Item_ID === l.Order_Item_ID
    );
    if (!oiRow) throw new Error(`Order item ${l.Order_Item_ID} not found.`);
    const pending =
      asNum(oiRow.values.Returned_Qty) -
      (receivedSoFar.get(l.Order_Item_ID) ?? 0);
    if (qty > pending) {
      throw new Error(
        `Cannot receive ${qty} of ${oiRow.values.SKU} (unreceived returned qty: ${pending}).`
      );
    }
    validLines.push({oiRow, qty, condition: l.Condition || 'New/Sealed'});
  }

  if (validLines.length === 0) {
    throw new Error('Specify Quantity > 0 for at least one returned item.');
  }

  for (const {oiRow, qty, condition} of validLines) {
    const unitCost = asNum(oiRow.values.Unit_Cost_Snapshot);
    if (payload.Receiving_Store_ID !== originStoreId) {
      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId: originStoreId,
        variantId: oiRow.values.Variant_ID,
        deltaReturnedAwaiting: -qty,
        quantity: qty,
        movementType: 'RETURN_CROSS_STORE_OUT',
        bucketFrom: 'Returned_Awaiting_Inspection',
        bucketTo: 'Receiving_Store_Inspection',
        unitCost,
        referenceType: 'Return',
        referenceId: returnId,
        actorEmail,
        notes: `Return from ${payload.Order_ID} received at ${payload.Receiving_Store_ID}`,
      });
      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId: payload.Receiving_Store_ID,
        variantId: oiRow.values.Variant_ID,
        deltaReturnedAwaiting: qty,
        quantity: qty,
        movementType: 'RETURN_PHYSICALLY_RECEIVED',
        bucketFrom: 'Courier_Return',
        bucketTo: 'Returned_Awaiting_Inspection',
        unitCost,
        referenceType: 'Return',
        referenceId: returnId,
        actorEmail,
        notes: `Physically received at ${payload.Receiving_Store_ID} (Origin: ${originStoreId})`,
      });
    } else {
      await appendSheetRow(
        token,
        inventorySpreadsheetId,
        'Stock_Movements',
        MOVEMENT_HEADERS,
        {
          Movement_ID: generateBmsId('MOV'),
          Timestamp: now,
          Store_ID: payload.Receiving_Store_ID,
          Variant_ID: oiRow.values.Variant_ID,
          Movement_Type: 'RETURN_PHYSICALLY_RECEIVED',
          Quantity: String(qty),
          Bucket_From: 'Courier_Return',
          Bucket_To: 'Returned_Awaiting_Inspection',
          Unit_Cost: String(unitCost),
          Reference_Type: 'Return',
          Reference_ID: returnId,
          Actor_Email: actorEmail,
          Notes: `Physically received at ${payload.Receiving_Store_ID}; awaiting inspection`,
        }
      );
    }

    await appendSheetRow(
      token,
      ordersSpreadsheetId,
      'Return_Items',
      RETURN_ITEM_HEADERS,
      {
        Return_Item_ID: generateBmsId('RTI'),
        Return_ID: returnId,
        Order_Item_ID: oiRow.values.Order_Item_ID,
        Variant_ID: oiRow.values.Variant_ID,
        Quantity: String(qty),
        Condition: condition,
        Inspection_Result: 'Pending',
      }
    );
  }

  await appendSheetRow(token, ordersSpreadsheetId, 'Returns', RETURN_HEADERS, {
    Return_ID: returnId,
    Order_ID: payload.Order_ID,
    Delivery_ID: payload.Delivery_ID,
    Receiving_Store_ID: payload.Receiving_Store_ID,
    Received_By: actorEmail,
    Received_At: now,
    Inspected_By: '',
    Inspected_At: '',
    Status: 'Awaiting Inspection',
    Notes: payload.Notes,
  });

  return returnId;
}

export async function inspectBmsReturnInSheet(
  token: string,
  inventorySpreadsheetId: string,
  ordersSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Return_ID: string;
    Notes: string;
    items: Array<{
      Return_Item_ID: string;
      Condition: string;
      Inspection_Result: 'Sellable' | 'Damaged/Unsellable';
    }>;
  }
) {
  const [retRes, riRes, oiRes] = await Promise.all([
    getSheetRows(token, ordersSpreadsheetId, 'Returns'),
    getSheetRows(token, ordersSpreadsheetId, 'Return_Items'),
    getSheetRows(token, ordersSpreadsheetId, 'Order_Items'),
  ]);

  const retRow = retRes.rows.find(
    (r) => r.values.Return_ID === payload.Return_ID
  );
  if (!retRow) throw new Error(`Return ${payload.Return_ID} not found.`);
  if (retRow.values.Status === 'Inspected') {
    throw new Error(`Return ${payload.Return_ID} is already inspected.`);
  }

  const receivingStoreId = retRow.values.Receiving_Store_ID;
  const returnItemRows = riRes.rows.filter(
    (r) => r.values.Return_ID === payload.Return_ID
  );
  const now = new Date().toISOString();

  for (const riRow of returnItemRows) {
    const decision = payload.items.find(
      (d) => d.Return_Item_ID === riRow.values.Return_Item_ID
    );
    if (!decision) {
      throw new Error(
        `Missing inspection result for ${riRow.values.Return_Item_ID}.`
      );
    }
    const qty = asNum(riRow.values.Quantity);
    const oiRow = oiRes.rows.find(
      (o) => o.values.Order_Item_ID === riRow.values.Order_Item_ID
    );
    const unitCost = oiRow ? asNum(oiRow.values.Unit_Cost_Snapshot) : 0;

    if (decision.Inspection_Result === 'Sellable') {
      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId: receivingStoreId,
        variantId: riRow.values.Variant_ID,
        deltaPhysical: qty,
        deltaReturnedAwaiting: -qty,
        quantity: qty,
        movementType: 'RETURN_INSPECT_SELLABLE',
        bucketFrom: 'Returned_Awaiting_Inspection',
        bucketTo: 'Available_Stock',
        unitCost,
        referenceType: 'Return',
        referenceId: payload.Return_ID,
        actorEmail,
        notes: `Inspected Sellable (${decision.Condition}) at ${receivingStoreId}`,
      });
    } else {
      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId: receivingStoreId,
        variantId: riRow.values.Variant_ID,
        deltaReturnedAwaiting: -qty,
        deltaDamaged: qty,
        quantity: qty,
        movementType: 'RETURN_INSPECT_DAMAGED',
        bucketFrom: 'Returned_Awaiting_Inspection',
        bucketTo: 'Damaged_Stock',
        unitCost,
        referenceType: 'Return',
        referenceId: payload.Return_ID,
        actorEmail,
        notes: `Inspected Damaged/Unsellable (${decision.Condition}) at ${receivingStoreId}`,
      });
    }

    await updateSheetRow(
      token,
      ordersSpreadsheetId,
      'Return_Items',
      riRow.rowNumber,
      RETURN_ITEM_HEADERS,
      {
        ...riRow.values,
        Condition: decision.Condition,
        Inspection_Result: decision.Inspection_Result,
      }
    );
  }

  await updateSheetRow(
    token,
    ordersSpreadsheetId,
    'Returns',
    retRow.rowNumber,
    RETURN_HEADERS,
    {
      ...retRow.values,
      Inspected_By: actorEmail,
      Inspected_At: now,
      Status: 'Inspected',
      Notes: payload.Notes
        ? retRow.values.Notes
          ? `${retRow.values.Notes} | ${payload.Notes}`
          : payload.Notes
        : retRow.values.Notes,
    }
  );
}

export async function createBmsExchangeInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  ordersSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Original_Order_ID: string;
    Return_ID: string;
    Customer_ID: string;
    Order_Source: string;
    Fulfillment_Store_ID: string;
    Salesperson_ID: string;
    Order_Discount: number;
    Packaging_Charge: number;
    Shipping_Charge: number;
    Returned_Credit_Amount: number;
    Notes: string;
    items: Array<{
      Product_ID: string;
      Variant_ID: string;
      SKU: string;
      Quantity: number;
      Selling_Price: number;
      Line_Discount: number;
      WAC: number;
    }>;
  }
) {
  const now = new Date().toISOString();
  const replacementOrderId = await createBmsOrderInSheet(
    token,
    masterSpreadsheetId,
    inventorySpreadsheetId,
    ordersSpreadsheetId,
    actorEmail,
    {
      Customer_ID: payload.Customer_ID,
      Order_Source: payload.Order_Source,
      Fulfillment_Store_ID: payload.Fulfillment_Store_ID,
      Salesperson_ID: payload.Salesperson_ID,
      Order_Date: now.slice(0, 10),
      Order_Status: 'Confirmed',
      Order_Discount: payload.Order_Discount,
      Packaging_Charge: payload.Packaging_Charge,
      Shipping_Charge: payload.Shipping_Charge,
      Notes: payload.Notes || `Exchange replacement for ${payload.Original_Order_ID}`,
      Is_Exchange_Order: true,
      Original_Order_ID: payload.Original_Order_ID,
      items: payload.items,
    }
  );

  const itemsSubtotal = round2(
    payload.items.reduce(
      (s, i) => s + (i.Quantity * i.Selling_Price - i.Line_Discount),
      0
    )
  );
  const replacementTotal = round2(
    itemsSubtotal -
      payload.Order_Discount +
      payload.Packaging_Charge +
      payload.Shipping_Charge
  );
  const priceDifference = round2(replacementTotal - payload.Returned_Credit_Amount);
  const exchangeId = generateBmsId('EXC');

  await appendSheetRow(
    token,
    ordersSpreadsheetId,
    'Exchanges',
    EXCHANGE_HEADERS,
    {
      Exchange_ID: exchangeId,
      Original_Order_ID: payload.Original_Order_ID,
      Return_ID: payload.Return_ID,
      Replacement_Order_ID: replacementOrderId,
      Fulfillment_Store_ID: payload.Fulfillment_Store_ID,
      Price_Difference: String(priceDifference),
      Status: 'Replacement Created',
      Created_By: actorEmail,
      Created_At: now,
      Notes: payload.Notes,
    }
  );

  return {exchangeId, replacementOrderId};
}
