import {
  appendSheetRow,
  deleteSheetRow,
  getSheetRows,
  getSpreadsheetMetadata,
  updateSheetRow,
} from './googleSheetsApi';
import {generateBmsId} from './bmsPhase2Sheets';
import {
  applyBalanceDeltaInSheet,
  markProductsTransacted,
} from './bmsPhase3Sheets';

export const BMS_ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Processing',
  'Ready for Dispatch',
  'Dispatched',
  'Delivered',
  'Partially Delivered',
  'Returned',
  'Canceled',
  'On Hold',
] as const;

export const BMS_POST_DISPATCH_STATUSES = [
  'Dispatched',
  'Delivered',
  'Partially Delivered',
  'Returned',
] as const;

export const BMS_PRE_DISPATCH_STATUSES = [
  'Pending',
  'Confirmed',
  'Processing',
  'Ready for Dispatch',
  'On Hold',
] as const;

export interface BmsOrder {
  rowNumber: number;
  Order_ID: string;
  Customer_ID: string;
  Order_Source: string;
  Fulfillment_Store_ID: string;
  Salesperson_ID: string;
  Order_Date: string;
  Order_Status: string;
  Items_Subtotal: number;
  Order_Discount: number;
  Packaging_Charge: number;
  Shipping_Charge: number;
  Grand_Total: number;
  Payment_Status: string;
  Courier_Collected_Amount: number;
  Courier_Delivery_Fee: number;
  Courier_Return_Fee: number;
  Courier_Other_Deductions: number;
  Courier_Net_Payable: number;
  Steadfast_Payment_ID: string;
  Is_Exchange_Order: boolean;
  Original_Order_ID: string;
  Notes: string;
}

export interface BmsOrderItem {
  rowNumber: number;
  Order_Item_ID: string;
  Order_ID: string;
  Product_ID: string;
  Variant_ID: string;
  SKU: string;
  Quantity: number;
  Selling_Price: number;
  Line_Discount: number;
  Subtotal: number;
  Unit_Cost_Snapshot: number;
  Delivered_Qty: number;
  Returned_Qty: number;
}

export interface BmsOrderStatusHistory {
  History_ID: string;
  Order_ID: string;
  From_Status: string;
  To_Status: string;
  Changed_By: string;
  Changed_At: string;
  Reason: string;
}

export interface BmsStockReservation {
  rowNumber: number;
  Reservation_ID: string;
  Order_ID: string;
  Order_Item_ID: string;
  Store_ID: string;
  Variant_ID: string;
  Quantity: number;
  Status: string;
  Created_At: string;
  Updated_At: string;
}

export interface BmsPhase4Dataset {
  orders: BmsOrder[];
  orderItems: BmsOrderItem[];
  statusHistory: BmsOrderStatusHistory[];
  reservations: BmsStockReservation[];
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

const RESERVATION_HEADERS = [
  'Reservation_ID',
  'Order_ID',
  'Order_Item_ID',
  'Store_ID',
  'Variant_ID',
  'Quantity',
  'Status',
  'Created_At',
  'Updated_At',
];

export async function loadBmsPhase4Dataset(
  token: string,
  ordersSpreadsheetId: string,
  inventorySpreadsheetId?: string
): Promise<BmsPhase4Dataset> {
  const [ordRes, oiRes, histRes, rsvRes] = await Promise.all([
    getSheetRows(token, ordersSpreadsheetId, 'Orders'),
    getSheetRows(token, ordersSpreadsheetId, 'Order_Items'),
    getSheetRows(token, ordersSpreadsheetId, 'Order_Status_History'),
    inventorySpreadsheetId
      ? getSheetRows(token, inventorySpreadsheetId, 'Stock_Reservations').catch(
          () => ({rows: []})
        )
      : Promise.resolve({rows: []}),
  ]);

  return {
    orders: ordRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Order_ID: r.values.Order_ID ?? '',
        Customer_ID: r.values.Customer_ID ?? '',
        Order_Source: r.values.Order_Source ?? '',
        Fulfillment_Store_ID: r.values.Fulfillment_Store_ID ?? '',
        Salesperson_ID: r.values.Salesperson_ID ?? '',
        Order_Date: r.values.Order_Date ?? '',
        Order_Status: r.values.Order_Status ?? '',
        Items_Subtotal: asNum(r.values.Items_Subtotal),
        Order_Discount: asNum(r.values.Order_Discount),
        Packaging_Charge: asNum(r.values.Packaging_Charge),
        Shipping_Charge: asNum(r.values.Shipping_Charge),
        Grand_Total: asNum(r.values.Grand_Total),
        Payment_Status: r.values.Payment_Status ?? '',
        Courier_Collected_Amount: asNum(r.values.Courier_Collected_Amount),
        Courier_Delivery_Fee: asNum(r.values.Courier_Delivery_Fee),
        Courier_Return_Fee: asNum(r.values.Courier_Return_Fee),
        Courier_Other_Deductions: asNum(r.values.Courier_Other_Deductions),
        Courier_Net_Payable: asNum(r.values.Courier_Net_Payable),
        Steadfast_Payment_ID: r.values.Steadfast_Payment_ID ?? '',
        Is_Exchange_Order: asBool(r.values.Is_Exchange_Order),
        Original_Order_ID: r.values.Original_Order_ID ?? '',
        Notes: r.values.Notes ?? '',
      }))
      .reverse(),
    orderItems: oiRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Order_Item_ID: r.values.Order_Item_ID ?? '',
      Order_ID: r.values.Order_ID ?? '',
      Product_ID: r.values.Product_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      SKU: r.values.SKU ?? '',
      Quantity: asNum(r.values.Quantity),
      Selling_Price: asNum(r.values.Selling_Price),
      Line_Discount: asNum(r.values.Line_Discount),
      Subtotal: asNum(r.values.Subtotal),
      Unit_Cost_Snapshot: asNum(r.values.Unit_Cost_Snapshot),
      Delivered_Qty: asNum(r.values.Delivered_Qty),
      Returned_Qty: asNum(r.values.Returned_Qty),
    })),
    statusHistory: histRes.rows
      .map((r) => ({
        History_ID: r.values.History_ID ?? '',
        Order_ID: r.values.Order_ID ?? '',
        From_Status: r.values.From_Status ?? '',
        To_Status: r.values.To_Status ?? '',
        Changed_By: r.values.Changed_By ?? '',
        Changed_At: r.values.Changed_At ?? '',
        Reason: r.values.Reason ?? '',
      }))
      .reverse(),
    reservations: rsvRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Reservation_ID: r.values.Reservation_ID ?? '',
      Order_ID: r.values.Order_ID ?? '',
      Order_Item_ID: r.values.Order_Item_ID ?? '',
      Store_ID: r.values.Store_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Quantity: asNum(r.values.Quantity),
      Status: r.values.Status ?? '',
      Created_At: r.values.Created_At ?? '',
      Updated_At: r.values.Updated_At ?? '',
    })),
  };
}

async function reserveOrderLinesInSheet(
  token: string,
  inventorySpreadsheetId: string,
  orderId: string,
  storeId: string,
  actorEmail: string,
  items: Array<{
    Order_Item_ID: string;
    Variant_ID: string;
    SKU: string;
    Quantity: number;
    Unit_Cost_Snapshot: number;
  }>
) {
  const balRes = await getSheetRows(
    token,
    inventorySpreadsheetId,
    'Inventory_Balances'
  );
  // Check requested totals aggregated per Variant_ID in case same variant appears twice
  const neededByVar = new Map<string, number>();
  for (const it of items) {
    neededByVar.set(
      it.Variant_ID,
      (neededByVar.get(it.Variant_ID) ?? 0) + it.Quantity
    );
  }
  for (const [variantId, needed] of neededByVar.entries()) {
    const bal = balRes.rows.find(
      (b) => b.values.Store_ID === storeId && b.values.Variant_ID === variantId
    );
    const avail = bal ? asNum(bal.values.Available_Stock) : 0;
    if (avail < needed) {
      throw new Error(
        `Insufficient available stock at ${storeId} for variant ${variantId} (Available: ${avail}, Requested: ${needed}).`
      );
    }
  }

  const now = new Date().toISOString();
  for (const it of items) {
    await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
      storeId,
      variantId: it.Variant_ID,
      deltaReserved: it.Quantity,
      quantity: it.Quantity,
      movementType: 'ORDER_RESERVE',
      bucketFrom: 'Available_Stock',
      bucketTo: 'Reserved_Stock',
      unitCost: it.Unit_Cost_Snapshot,
      referenceType: 'Order',
      referenceId: orderId,
      actorEmail,
      notes: `Reserved for ${orderId} (${it.SKU})`,
    });

    await appendSheetRow(
      token,
      inventorySpreadsheetId,
      'Stock_Reservations',
      RESERVATION_HEADERS,
      {
        Reservation_ID: generateBmsId('RSV'),
        Order_ID: orderId,
        Order_Item_ID: it.Order_Item_ID,
        Store_ID: storeId,
        Variant_ID: it.Variant_ID,
        Quantity: String(it.Quantity),
        Status: 'Active',
        Created_At: now,
        Updated_At: now,
      }
    );
  }
}

async function releaseOrderReservationsInSheet(
  token: string,
  inventorySpreadsheetId: string,
  orderId: string,
  nextStatus: 'Released' | 'Fulfilled',
  movementType: string,
  actorEmail: string,
  reason: string
) {
  const rsvRes = await getSheetRows(
    token,
    inventorySpreadsheetId,
    'Stock_Reservations'
  );
  const activeRows = rsvRes.rows.filter(
    (r) => r.values.Order_ID === orderId && r.values.Status === 'Active'
  );
  const now = new Date().toISOString();

  for (const rsv of activeRows) {
    const qty = asNum(rsv.values.Quantity);
    if (nextStatus === 'Released' && qty > 0) {
      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId: rsv.values.Store_ID,
        variantId: rsv.values.Variant_ID,
        deltaReserved: -qty,
        quantity: qty,
        movementType,
        bucketFrom: 'Reserved_Stock',
        bucketTo: 'Available_Stock',
        unitCost: 0,
        referenceType: 'Order',
        referenceId: orderId,
        actorEmail,
        notes: reason,
      });
    }
    await updateSheetRow(
      token,
      inventorySpreadsheetId,
      'Stock_Reservations',
      rsv.rowNumber,
      RESERVATION_HEADERS,
      {
        ...rsv.values,
        Status: nextStatus,
        Updated_At: now,
      }
    );
  }
}

export async function createBmsOrderInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  ordersSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Customer_ID: string;
    Order_Source: string;
    Fulfillment_Store_ID: string;
    Salesperson_ID: string;
    Order_Date: string;
    Order_Status: string;
    Order_Discount: number;
    Packaging_Charge: number;
    Shipping_Charge: number;
    Notes: string;
    Is_Exchange_Order?: boolean;
    Original_Order_ID?: string;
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
  const orderId = generateBmsId('ORD');
  const now = new Date().toISOString();

  const builtItems = payload.items.map((l) => {
    const subtotal = round2(l.Quantity * l.Selling_Price - l.Line_Discount);
    if (subtotal < 0) {
      throw new Error(`Line discount exceeds subtotal for ${l.SKU}.`);
    }
    return {
      Order_Item_ID: generateBmsId('OI'),
      Order_ID: orderId,
      Product_ID: l.Product_ID,
      Variant_ID: l.Variant_ID,
      SKU: l.SKU,
      Quantity: l.Quantity,
      Selling_Price: round2(l.Selling_Price),
      Line_Discount: round2(l.Line_Discount),
      Subtotal: subtotal,
      Unit_Cost_Snapshot: round2(l.WAC),
    };
  });

  const itemsSubtotal = round2(
    builtItems.reduce((sum, l) => sum + l.Subtotal, 0)
  );
  const grandTotal = round2(
    itemsSubtotal -
      payload.Order_Discount +
      payload.Packaging_Charge +
      payload.Shipping_Charge
  );
  if (grandTotal < 0) {
    throw new Error('Order discount cannot exceed total order value.');
  }

  await reserveOrderLinesInSheet(
    token,
    inventorySpreadsheetId,
    orderId,
    payload.Fulfillment_Store_ID,
    actorEmail,
    builtItems
  );

  await appendSheetRow(token, ordersSpreadsheetId, 'Orders', ORDER_HEADERS, {
    Order_ID: orderId,
    Customer_ID: payload.Customer_ID,
    Order_Source: payload.Order_Source,
    Fulfillment_Store_ID: payload.Fulfillment_Store_ID,
    Salesperson_ID: payload.Salesperson_ID,
    Order_Date: payload.Order_Date,
    Order_Status: payload.Order_Status,
    Items_Subtotal: String(itemsSubtotal),
    Order_Discount: String(round2(payload.Order_Discount)),
    Packaging_Charge: String(round2(payload.Packaging_Charge)),
    Shipping_Charge: String(round2(payload.Shipping_Charge)),
    Grand_Total: String(grandTotal),
    Payment_Status: 'Unpaid',
    Courier_Collected_Amount: '0',
    Courier_Delivery_Fee: '0',
    Courier_Return_Fee: '0',
    Courier_Other_Deductions: '0',
    Courier_Net_Payable: '0',
    Steadfast_Payment_ID: '',
    Is_Exchange_Order: payload.Is_Exchange_Order ? 'TRUE' : 'FALSE',
    Original_Order_ID: payload.Original_Order_ID ?? '',
    Notes: payload.Notes,
  });

  for (const it of builtItems) {
    await appendSheetRow(
      token,
      ordersSpreadsheetId,
      'Order_Items',
      ORDER_ITEM_HEADERS,
      {
        Order_Item_ID: it.Order_Item_ID,
        Order_ID: orderId,
        Product_ID: it.Product_ID,
        Variant_ID: it.Variant_ID,
        SKU: it.SKU,
        Quantity: String(it.Quantity),
        Selling_Price: String(it.Selling_Price),
        Line_Discount: String(it.Line_Discount),
        Subtotal: String(it.Subtotal),
        Unit_Cost_Snapshot: String(it.Unit_Cost_Snapshot),
        Delivered_Qty: '0',
        Returned_Qty: '0',
      }
    );
  }

  await appendSheetRow(
    token,
    ordersSpreadsheetId,
    'Order_Status_History',
    ORDER_HISTORY_HEADERS,
    {
      History_ID: generateBmsId('OSH'),
      Order_ID: orderId,
      From_Status: '',
      To_Status: payload.Order_Status,
      Changed_By: actorEmail,
      Changed_At: now,
      Reason: `Order created and stock reserved at ${payload.Fulfillment_Store_ID}`,
    }
  );

  await markProductsTransacted(
    token,
    masterSpreadsheetId,
    builtItems.map((i) => i.Variant_ID)
  );
  return orderId;
}

export async function editBmsOrderInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  ordersSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Order_ID: string;
    isLockedEdit: boolean;
    Order_Source: string;
    Fulfillment_Store_ID: string;
    Order_Discount: number;
    Packaging_Charge: number;
    Shipping_Charge: number;
    Notes: string;
    Reason: string;
    items?: Array<{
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
  const [ordRes, oiRes] = await Promise.all([
    getSheetRows(token, ordersSpreadsheetId, 'Orders'),
    getSheetRows(token, ordersSpreadsheetId, 'Order_Items'),
  ]);
  const orderRow = ordRes.rows.find(
    (r) => r.values.Order_ID === payload.Order_ID
  );
  if (!orderRow) throw new Error(`Order ${payload.Order_ID} not found.`);

  const isPostDispatch = (BMS_POST_DISPATCH_STATUSES as readonly string[]).includes(
    orderRow.values.Order_Status
  );

  if (isPostDispatch && !payload.Reason.trim()) {
    throw new Error('Audit reason is required for post-dispatch edits.');
  }

  let itemsSubtotal = asNum(orderRow.values.Items_Subtotal);

  if (!isPostDispatch && payload.items) {
    // Release existing active reservations first
    await releaseOrderReservationsInSheet(
      token,
      inventorySpreadsheetId,
      payload.Order_ID,
      'Released',
      'ORDER_EDIT_RELEASE',
      actorEmail,
      `Released prior reservations for pre-dispatch edit of ${payload.Order_ID}`
    );

    const builtItems = payload.items.map((l) => ({
      Order_Item_ID: generateBmsId('OI'),
      Order_ID: payload.Order_ID,
      Product_ID: l.Product_ID,
      Variant_ID: l.Variant_ID,
      SKU: l.SKU,
      Quantity: l.Quantity,
      Selling_Price: round2(l.Selling_Price),
      Line_Discount: round2(l.Line_Discount),
      Subtotal: round2(l.Quantity * l.Selling_Price - l.Line_Discount),
      Unit_Cost_Snapshot: round2(l.WAC),
    }));

    // Reserve updated line items (validates store availability before replacing rows)
    await reserveOrderLinesInSheet(
      token,
      inventorySpreadsheetId,
      payload.Order_ID,
      payload.Fulfillment_Store_ID,
      actorEmail,
      builtItems
    );

    // Delete replaced Order_Items rows from bottom up
    const meta = await getSpreadsheetMetadata(token, ordersSpreadsheetId);
    const oiSheet = meta.sheets.find((s) => s.title === 'Order_Items');
    if (oiSheet) {
      const toDelete = oiRes.rows
        .filter((r) => r.values.Order_ID === payload.Order_ID)
        .map((r) => r.rowNumber)
        .sort((a, b) => b - a);
      for (const rn of toDelete) {
        await deleteSheetRow(token, ordersSpreadsheetId, oiSheet.sheetId, rn);
      }
    }

    for (const it of builtItems) {
      await appendSheetRow(
        token,
        ordersSpreadsheetId,
        'Order_Items',
        ORDER_ITEM_HEADERS,
        {
          Order_Item_ID: it.Order_Item_ID,
          Order_ID: payload.Order_ID,
          Product_ID: it.Product_ID,
          Variant_ID: it.Variant_ID,
          SKU: it.SKU,
          Quantity: String(it.Quantity),
          Selling_Price: String(it.Selling_Price),
          Line_Discount: String(it.Line_Discount),
          Subtotal: String(it.Subtotal),
          Unit_Cost_Snapshot: String(it.Unit_Cost_Snapshot),
          Delivered_Qty: '0',
          Returned_Qty: '0',
        }
      );
    }

    itemsSubtotal = round2(builtItems.reduce((s, l) => s + l.Subtotal, 0));
    await markProductsTransacted(
      token,
      masterSpreadsheetId,
      builtItems.map((i) => i.Variant_ID)
    );
  }

  const grandTotal = round2(
    itemsSubtotal -
      payload.Order_Discount +
      payload.Packaging_Charge +
      payload.Shipping_Charge
  );

  await updateSheetRow(
    token,
    ordersSpreadsheetId,
    'Orders',
    orderRow.rowNumber,
    ORDER_HEADERS,
    {
      ...orderRow.values,
      Order_Source: isPostDispatch
        ? orderRow.values.Order_Source
        : payload.Order_Source,
      Fulfillment_Store_ID: isPostDispatch
        ? orderRow.values.Fulfillment_Store_ID
        : payload.Fulfillment_Store_ID,
      Items_Subtotal: String(itemsSubtotal),
      Order_Discount: String(round2(payload.Order_Discount)),
      Packaging_Charge: String(round2(payload.Packaging_Charge)),
      Shipping_Charge: String(round2(payload.Shipping_Charge)),
      Grand_Total: String(grandTotal),
      Notes: payload.Notes,
    }
  );

  await appendSheetRow(
    token,
    ordersSpreadsheetId,
    'Order_Status_History',
    ORDER_HISTORY_HEADERS,
    {
      History_ID: generateBmsId('OSH'),
      Order_ID: payload.Order_ID,
      From_Status: orderRow.values.Order_Status,
      To_Status: orderRow.values.Order_Status,
      Changed_By: actorEmail,
      Changed_At: new Date().toISOString(),
      Reason: isPostDispatch
        ? `LOCKED_EDIT: ${payload.Reason}`
        : payload.Reason || 'Pre-dispatch order updated',
    }
  );
}

export async function updateBmsOrderStatusInSheet(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId: string,
  ordersSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Order_ID: string;
    To_Status: string;
    Reason: string;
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

  const fromStatus = orderRow.values.Order_Status;
  if (fromStatus === 'Canceled') {
    throw new Error('Canceled orders cannot change status.');
  }

  if (
    ['Delivered', 'Partially Delivered', 'Returned'].includes(payload.To_Status)
  ) {
    throw new Error(
      `Status "${payload.To_Status}" is confirmed via Phase 5 item-level Delivery/Return workflows.`
    );
  }

  if (payload.To_Status === 'Canceled') {
    if ((BMS_POST_DISPATCH_STATUSES as readonly string[]).includes(fromStatus)) {
      throw new Error('Cannot cancel an order after dispatch.');
    }
    await releaseOrderReservationsInSheet(
      token,
      inventorySpreadsheetId,
      payload.Order_ID,
      'Released',
      'ORDER_CANCEL_RELEASE',
      actorEmail,
      payload.Reason || 'Canceled before dispatch'
    );
  } else if (payload.To_Status === 'Dispatched') {
    if (!(BMS_PRE_DISPATCH_STATUSES as readonly string[]).includes(fromStatus)) {
      throw new Error('Only pre-dispatch orders can be dispatched.');
    }
    const items = oiRes.rows.filter(
      (r) => r.values.Order_ID === payload.Order_ID
    );
    for (const item of items) {
      const qty = asNum(item.values.Quantity);
      const vRow = varRes.rows.find(
        (v) => v.values.Variant_ID === item.values.Variant_ID
      );
      const wac = vRow ? asNum(vRow.values.Weighted_Avg_Cost) : 0;

      await applyBalanceDeltaInSheet(token, inventorySpreadsheetId, {
        storeId: orderRow.values.Fulfillment_Store_ID,
        variantId: item.values.Variant_ID,
        deltaPhysical: -qty,
        deltaReserved: -qty,
        deltaCourier: qty,
        quantity: qty,
        movementType: 'ORDER_DISPATCH',
        bucketFrom: 'Physical_Reserved',
        bucketTo: 'Courier_Stock',
        unitCost: wac,
        referenceType: 'Order',
        referenceId: payload.Order_ID,
        actorEmail,
        notes: `Dispatched order ${payload.Order_ID}`,
      });

      await updateSheetRow(
        token,
        ordersSpreadsheetId,
        'Order_Items',
        item.rowNumber,
        ORDER_ITEM_HEADERS,
        {...item.values, Unit_Cost_Snapshot: String(wac)}
      );
    }

    await releaseOrderReservationsInSheet(
      token,
      inventorySpreadsheetId,
      payload.Order_ID,
      'Fulfilled',
      'ORDER_DISPATCH',
      actorEmail,
      'Fulfilled on dispatch'
    );
  }

  await updateSheetRow(
    token,
    ordersSpreadsheetId,
    'Orders',
    orderRow.rowNumber,
    ORDER_HEADERS,
    {...orderRow.values, Order_Status: payload.To_Status}
  );

  await appendSheetRow(
    token,
    ordersSpreadsheetId,
    'Order_Status_History',
    ORDER_HISTORY_HEADERS,
    {
      History_ID: generateBmsId('OSH'),
      Order_ID: payload.Order_ID,
      From_Status: fromStatus,
      To_Status: payload.To_Status,
      Changed_By: actorEmail,
      Changed_At: new Date().toISOString(),
      Reason: payload.Reason || `Status changed to ${payload.To_Status}`,
    }
  );
}
