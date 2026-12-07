import {generateBmsId} from './bmsPhase2Sheets';
import {
  AuthExpiredError,
  appendSheetRow,
  getSheetRows,
  updateSheetRow,
} from './googleSheetsApi';

export const COURIER_ADJUSTMENT_TYPES = [
  'Fee_Correction',
  'Short_Payout',
  'Unmatched_Resolution',
  'Return_Deduction',
  'Other',
] as const;

export interface BmsCourierPayment {
  rowNumber: number;
  Payment_Record_ID: string;
  Steadfast_Payment_ID: string;
  Payment_Date: string;
  Status: string;
  Gross_Collected: number;
  Total_Delivery_Charges: number;
  Total_Return_Charges: number;
  Total_Other_Deductions: number;
  Net_Payable_Amount: number;
  Matched_Count: number;
  Unmatched_Count: number;
  Last_Fetched_At: string;
  Synced_By: string;
}

export interface BmsCourierPaymentOrder {
  rowNumber: number;
  Payment_Order_ID: string;
  Payment_Record_ID: string;
  Steadfast_Payment_ID: string;
  Consignment_ID: string;
  External_Invoice: string;
  Matched_Order_ID: string;
  Match_Status: string;
  Collected_Amount: number;
  Delivery_Charge: number;
  Return_Charge: number;
  Other_Deduction: number;
  Net_Amount: number;
  Updated_At: string;
}

export interface BmsCourierPaymentSnapshot {
  rowNumber: number;
  Snapshot_ID: string;
  Payment_Record_ID: string;
  Steadfast_Payment_ID: string;
  Fetched_At: string;
  Payload_Hash: string;
  Has_Changes: boolean;
  Diff_Summary: string;
  Raw_API_JSON: string;
}

export interface BmsCourierPaymentAdjustment {
  rowNumber: number;
  Adjustment_ID: string;
  Payment_Record_ID: string;
  Order_ID: string;
  Amount: number;
  Adjustment_Type: string;
  Reason: string;
  Created_By: string;
  Created_At: string;
}

export interface BmsPhase7Dataset {
  payments: BmsCourierPayment[];
  paymentOrders: BmsCourierPaymentOrder[];
  snapshots: BmsCourierPaymentSnapshot[];
  adjustments: BmsCourierPaymentAdjustment[];
}

export interface SteadfastRemotePaymentSummary {
  payment_id: string;
  amount: number;
  charges: number;
  total: number;
  status_label: string;
  created_at: string;
  paid_at: string | null;
}

const PAYMENT_HEADERS = [
  'Payment_Record_ID',
  'Steadfast_Payment_ID',
  'Payment_Date',
  'Status',
  'Gross_Collected',
  'Total_Delivery_Charges',
  'Total_Return_Charges',
  'Total_Other_Deductions',
  'Net_Payable_Amount',
  'Matched_Count',
  'Unmatched_Count',
  'Last_Fetched_At',
  'Synced_By',
];

const PAYMENT_ORDER_HEADERS = [
  'Payment_Order_ID',
  'Payment_Record_ID',
  'Steadfast_Payment_ID',
  'Consignment_ID',
  'External_Invoice',
  'Matched_Order_ID',
  'Match_Status',
  'Collected_Amount',
  'Delivery_Charge',
  'Return_Charge',
  'Other_Deduction',
  'Net_Amount',
  'Updated_At',
];

const SNAPSHOT_HEADERS = [
  'Snapshot_ID',
  'Payment_Record_ID',
  'Steadfast_Payment_ID',
  'Fetched_At',
  'Payload_Hash',
  'Has_Changes',
  'Diff_Summary',
  'Raw_API_JSON',
];

const ADJUSTMENT_HEADERS = [
  'Adjustment_ID',
  'Payment_Record_ID',
  'Order_ID',
  'Amount',
  'Adjustment_Type',
  'Reason',
  'Created_By',
  'Created_At',
];

const AUDIT_HEADERS = [
  'Audit_ID',
  'Timestamp',
  'Actor_Email',
  'Entity_Type',
  'Entity_ID',
  'Action',
  'Before_JSON',
  'After_JSON',
  'Reason',
];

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

function asNum(val: unknown): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

async function computeSha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function callSteadfastPaymentProxy<T = Record<string, unknown>>(
  token: string,
  path: string
): Promise<T> {
  const res = await fetch('/api/steadfast/proxy', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({method: 'GET', path}),
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    data?: T;
    error?: string;
  };
  if (!res.ok || !json.ok || json.data === undefined) {
    throw new Error(json.error || `Steadfast proxy error (${res.status})`);
  }
  return json.data;
}

export async function loadBmsPhase7Dataset(
  token: string,
  financeSpreadsheetId: string
): Promise<BmsPhase7Dataset> {
  const [payRes, poRes, snpRes, adjRes] = await Promise.all([
    getSheetRows(token, financeSpreadsheetId, 'Courier_Payments').catch(() => ({
      rows: [],
    })),
    getSheetRows(token, financeSpreadsheetId, 'Courier_Payment_Orders').catch(
      () => ({rows: []})
    ),
    getSheetRows(
      token,
      financeSpreadsheetId,
      'Courier_Payment_Snapshots'
    ).catch(() => ({rows: []})),
    getSheetRows(
      token,
      financeSpreadsheetId,
      'Courier_Payment_Adjustments'
    ).catch(() => ({rows: []})),
  ]);

  return {
    payments: payRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Payment_Record_ID: r.values.Payment_Record_ID ?? '',
        Steadfast_Payment_ID: r.values.Steadfast_Payment_ID ?? '',
        Payment_Date: r.values.Payment_Date ?? '',
        Status: r.values.Status ?? '',
        Gross_Collected: asNum(r.values.Gross_Collected),
        Total_Delivery_Charges: asNum(r.values.Total_Delivery_Charges),
        Total_Return_Charges: asNum(r.values.Total_Return_Charges),
        Total_Other_Deductions: asNum(r.values.Total_Other_Deductions),
        Net_Payable_Amount: asNum(r.values.Net_Payable_Amount),
        Matched_Count: asNum(r.values.Matched_Count),
        Unmatched_Count: asNum(r.values.Unmatched_Count),
        Last_Fetched_At: r.values.Last_Fetched_At ?? '',
        Synced_By: r.values.Synced_By ?? '',
      }))
      .reverse(),
    paymentOrders: poRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Payment_Order_ID: r.values.Payment_Order_ID ?? '',
        Payment_Record_ID: r.values.Payment_Record_ID ?? '',
        Steadfast_Payment_ID: r.values.Steadfast_Payment_ID ?? '',
        Consignment_ID: r.values.Consignment_ID ?? '',
        External_Invoice: r.values.External_Invoice ?? '',
        Matched_Order_ID: r.values.Matched_Order_ID ?? '',
        Match_Status: r.values.Match_Status ?? '',
        Collected_Amount: asNum(r.values.Collected_Amount),
        Delivery_Charge: asNum(r.values.Delivery_Charge),
        Return_Charge: asNum(r.values.Return_Charge),
        Other_Deduction: asNum(r.values.Other_Deduction),
        Net_Amount: asNum(r.values.Net_Amount),
        Updated_At: r.values.Updated_At ?? '',
      }))
      .reverse(),
    snapshots: snpRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Snapshot_ID: r.values.Snapshot_ID ?? '',
        Payment_Record_ID: r.values.Payment_Record_ID ?? '',
        Steadfast_Payment_ID: r.values.Steadfast_Payment_ID ?? '',
        Fetched_At: r.values.Fetched_At ?? '',
        Payload_Hash: r.values.Payload_Hash ?? '',
        Has_Changes: String(r.values.Has_Changes ?? '').toUpperCase() === 'TRUE',
        Diff_Summary: r.values.Diff_Summary ?? '',
        Raw_API_JSON: r.values.Raw_API_JSON ?? '',
      }))
      .reverse(),
    adjustments: adjRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Adjustment_ID: r.values.Adjustment_ID ?? '',
        Payment_Record_ID: r.values.Payment_Record_ID ?? '',
        Order_ID: r.values.Order_ID ?? '',
        Amount: asNum(r.values.Amount),
        Adjustment_Type: r.values.Adjustment_Type ?? '',
        Reason: r.values.Reason ?? '',
        Created_By: r.values.Created_By ?? '',
        Created_At: r.values.Created_At ?? '',
      }))
      .reverse(),
  };
}

export async function fetchSteadfastPaymentsList(
  token: string,
  page = 1
): Promise<SteadfastRemotePaymentSummary[]> {
  const path = page > 1 ? `/payments?page=${page}` : '/payments';
  const resp = await callSteadfastPaymentProxy<Record<string, unknown>>(
    token,
    path
  );
  const rawList = Array.isArray(resp.payments)
    ? resp.payments
    : Array.isArray(resp.data)
    ? resp.data
    : Array.isArray(resp)
    ? resp
    : [];

  return rawList.map((raw) => {
    const p = raw as Record<string, unknown>;
    return {
      payment_id: String(p.payment_id ?? ''),
      amount: asNum(p.amount),
      charges: asNum(p.charges),
      total: asNum(p.total),
      status_label: String(p.status_label ?? p.status ?? ''),
      created_at: String(p.created_at ?? ''),
      paid_at: p.paid_at ? String(p.paid_at) : null,
    };
  });
}

export async function syncSteadfastPaymentInSheet(
  token: string,
  ordersSpreadsheetId: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  steadfastPaymentIdInput: string
): Promise<{
  isRefetch: boolean;
  hasChanges: boolean;
  diffSummary: string;
  paymentRecordId: string;
  steadfastPaymentId: string;
  matchedCount: number;
  unmatchedCount: number;
  netPayableAmount: number;
}> {
  const trimmedId = steadfastPaymentIdInput.trim();
  if (!trimmedId) {
    throw new Error('Steadfast Payment ID is required.');
  }

  const apiResp = await callSteadfastPaymentProxy<Record<string, unknown>>(
    token,
    `/payments/${encodeURIComponent(trimmedId)}`
  );

  const paymentObj = ((apiResp.payment &&
    typeof apiResp.payment === 'object' &&
    apiResp.payment) ||
    (apiResp.data &&
      typeof apiResp.data === 'object' &&
      !Array.isArray(apiResp.data) &&
      apiResp.data) ||
    apiResp) as Record<string, unknown>;

  const rawConsignments = Array.isArray(paymentObj.consignments)
    ? paymentObj.consignments
    : Array.isArray(apiResp.consignments)
    ? apiResp.consignments
    : Array.isArray(apiResp.data)
    ? apiResp.data
    : [];

  const steadfastPaymentId = String(paymentObj.payment_id || trimmedId).trim();
  const statusLabel = String(
    paymentObj.status_label ||
      paymentObj.status ||
      (paymentObj.paid_at ? 'paid' : 'ready')
  ).trim();
  const paymentDate = String(
    paymentObj.paid_at ||
      paymentObj.ready_at ||
      paymentObj.created_at ||
      new Date().toISOString()
  ).trim();

  const normalizedConsignments = rawConsignments.map((raw) => {
    const c = raw as Record<string, unknown>;
    const cid = String(c.consignment_id ?? c.cid ?? '').trim();
    const invoice = String(c.invoice ?? c.order_id ?? '').trim();
    const collected = round2(
      asNum(
        c.collected_amount !== undefined
          ? c.collected_amount
          : c.cod_amount !== undefined
          ? c.cod_amount
          : c.amount
      )
    );
    const deliveryCharge = round2(
      asNum(
        c.delivery_charge !== undefined ? c.delivery_charge : c.shipping_charge
      )
    );
    const returnCharge = round2(asNum(c.return_charge));
    const otherDeduction = round2(
      asNum(c.cod_charge) + asNum(c.other_charge) + asNum(c.other_deduction)
    );
    const netAmount =
      c.net_amount !== undefined
        ? round2(asNum(c.net_amount))
        : round2(collected - deliveryCharge - returnCharge - otherDeduction);
    return {
      consignment_id: cid,
      invoice,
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

  if (normalizedConsignments.length > 0) {
    for (const c of normalizedConsignments) {
      grossCollected = round2(grossCollected + c.collected_amount);
      totalDelivery = round2(totalDelivery + c.delivery_charge);
      totalReturn = round2(totalReturn + c.return_charge);
      totalOther = round2(totalOther + c.other_deduction);
      netPayable = round2(netPayable + c.net_amount);
    }
  } else {
    grossCollected = round2(asNum(paymentObj.amount));
    totalDelivery = round2(asNum(paymentObj.charges));
    netPayable = round2(
      paymentObj.total !== undefined
        ? asNum(paymentObj.total)
        : grossCollected - totalDelivery
    );
  }

  const canonicalForHash = JSON.stringify({
    payment_id: steadfastPaymentId,
    status_label: statusLabel,
    payment_date: paymentDate,
    gross: grossCollected,
    delivery: totalDelivery,
    ret: totalReturn,
    other: totalOther,
    net: netPayable,
    consignments: normalizedConsignments,
  });
  const payloadHash = await computeSha256Hex(canonicalForHash);

  const [payRes, poRes, snpRes, bkgRes, ordRes] = await Promise.all([
    getSheetRows(token, financeSpreadsheetId, 'Courier_Payments').catch(() => ({
      rows: [],
    })),
    getSheetRows(token, financeSpreadsheetId, 'Courier_Payment_Orders').catch(
      () => ({rows: []})
    ),
    getSheetRows(
      token,
      financeSpreadsheetId,
      'Courier_Payment_Snapshots'
    ).catch(() => ({rows: []})),
    getSheetRows(token, financeSpreadsheetId, 'Courier_Bookings').catch(() => ({
      rows: [],
    })),
    getSheetRows(token, ordersSpreadsheetId, 'Orders'),
  ]);

  const existingPayRow = payRes.rows.find(
    (r) => r.values.Steadfast_Payment_ID === steadfastPaymentId
  );
  const isRefetch = Boolean(existingPayRow);
  const paymentRecordId = existingPayRow
    ? existingPayRow.values.Payment_Record_ID
    : generateBmsId('PAY');

  const priorSnapshots = snpRes.rows.filter(
    (r) => r.values.Steadfast_Payment_ID === steadfastPaymentId
  );
  const prevSnapshot =
    priorSnapshots.length > 0
      ? priorSnapshots[priorSnapshots.length - 1]
      : null;

  let hasChanges = true;
  let diffSummary = 'Initial Steadfast payment sync';
  if (prevSnapshot) {
    if (prevSnapshot.values.Payload_Hash === payloadHash) {
      hasChanges = false;
      diffSummary = 'No changes detected on re-fetch';
    } else {
      const diffs: string[] = [];
      const prevStatus = existingPayRow?.values.Status ?? '';
      const prevNet = asNum(existingPayRow?.values.Net_Payable_Amount);
      if (prevStatus !== statusLabel) {
        diffs.push(`Status: ${prevStatus} -> ${statusLabel}`);
      }
      if (round2(prevNet) !== netPayable) {
        diffs.push(`Net Payable: ${prevNet} -> ${netPayable}`);
      }
      diffs.push(`Consignments: ${normalizedConsignments.length}`);
      diffSummary = `Updated on re-fetch (${diffs.join('; ')})`;
    }
  }

  const ordersById = new Map(ordRes.rows.map((r) => [r.values.Order_ID, r]));
  const bookingsByCid = new Map<string, string>();
  for (const b of bkgRes.rows) {
    const cid = String(b.values.Steadfast_Consignment_ID || '').trim();
    if (cid && b.values.Booking_Status === 'Booked') {
      bookingsByCid.set(cid, b.values.Order_ID);
    }
  }

  const existingPoByKey = new Map<string, (typeof poRes.rows)[number]>();
  for (const po of poRes.rows) {
    if (po.values.Payment_Record_ID === paymentRecordId) {
      const k =
        String(po.values.Consignment_ID || '').trim() ||
        `INV:${String(po.values.External_Invoice || '').trim()}`;
      existingPoByKey.set(k, po);
    }
  }

  const now = new Date().toISOString();
  const orderPaymentStatus =
    statusLabel.toLowerCase() === 'paid' ? 'Paid' : 'Pending Settlement';

  let matchedCount = 0;
  let unmatchedCount = 0;

  for (const c of normalizedConsignments) {
    let matchedOrderId = '';
    if (c.invoice && ordersById.has(c.invoice)) {
      matchedOrderId = c.invoice;
    } else if (c.consignment_id && bookingsByCid.has(c.consignment_id)) {
      const candidateId = bookingsByCid.get(c.consignment_id) ?? '';
      if (ordersById.has(candidateId)) matchedOrderId = candidateId;
    }

    const lookupKey = c.consignment_id || `INV:${c.invoice}`;
    const existingPo = existingPoByKey.get(lookupKey);

    if (
      !matchedOrderId &&
      existingPo &&
      existingPo.values.Match_Status === 'Matched' &&
      existingPo.values.Matched_Order_ID
    ) {
      matchedOrderId = existingPo.values.Matched_Order_ID;
    }

    const matchStatus = matchedOrderId ? 'Matched' : 'Unmatched';
    if (matchedOrderId) matchedCount += 1;
    else unmatchedCount += 1;

    const poValues = {
      Payment_Order_ID: existingPo
        ? existingPo.values.Payment_Order_ID
        : generateBmsId('PYO'),
      Payment_Record_ID: paymentRecordId,
      Steadfast_Payment_ID: steadfastPaymentId,
      Consignment_ID: c.consignment_id,
      External_Invoice: c.invoice,
      Matched_Order_ID: matchedOrderId,
      Match_Status: matchStatus,
      Collected_Amount: String(c.collected_amount),
      Delivery_Charge: String(c.delivery_charge),
      Return_Charge: String(c.return_charge),
      Other_Deduction: String(c.other_deduction),
      Net_Amount: String(c.net_amount),
      Updated_At: now,
    };

    if (existingPo) {
      await updateSheetRow(
        token,
        financeSpreadsheetId,
        'Courier_Payment_Orders',
        existingPo.rowNumber,
        PAYMENT_ORDER_HEADERS,
        poValues
      );
    } else {
      await appendSheetRow(
        token,
        financeSpreadsheetId,
        'Courier_Payment_Orders',
        PAYMENT_ORDER_HEADERS,
        poValues
      );
    }

    if (matchedOrderId) {
      const ordRow = ordersById.get(matchedOrderId);
      if (ordRow) {
        await updateSheetRow(
          token,
          ordersSpreadsheetId,
          'Orders',
          ordRow.rowNumber,
          ORDER_HEADERS,
          {
            ...ordRow.values,
            Payment_Status: orderPaymentStatus,
            Courier_Collected_Amount: String(c.collected_amount),
            Courier_Delivery_Fee: String(c.delivery_charge),
            Courier_Return_Fee: String(c.return_charge),
            Courier_Other_Deductions: String(c.other_deduction),
            Courier_Net_Payable: String(c.net_amount),
            Steadfast_Payment_ID: steadfastPaymentId,
          }
        );
      }
    }
  }

  const paymentValues = {
    Payment_Record_ID: paymentRecordId,
    Steadfast_Payment_ID: steadfastPaymentId,
    Payment_Date: paymentDate,
    Status: statusLabel,
    Gross_Collected: String(grossCollected),
    Total_Delivery_Charges: String(totalDelivery),
    Total_Return_Charges: String(totalReturn),
    Total_Other_Deductions: String(totalOther),
    Net_Payable_Amount: String(netPayable),
    Matched_Count: String(matchedCount),
    Unmatched_Count: String(unmatchedCount),
    Last_Fetched_At: now,
    Synced_By: actorEmail,
  };

  if (existingPayRow) {
    await updateSheetRow(
      token,
      financeSpreadsheetId,
      'Courier_Payments',
      existingPayRow.rowNumber,
      PAYMENT_HEADERS,
      paymentValues
    );
  } else {
    await appendSheetRow(
      token,
      financeSpreadsheetId,
      'Courier_Payments',
      PAYMENT_HEADERS,
      paymentValues
    );
  }

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Courier_Payment_Snapshots',
    SNAPSHOT_HEADERS,
    {
      Snapshot_ID: generateBmsId('SNP'),
      Payment_Record_ID: paymentRecordId,
      Steadfast_Payment_ID: steadfastPaymentId,
      Fetched_At: now,
      Payload_Hash: payloadHash,
      Has_Changes: hasChanges ? 'TRUE' : 'FALSE',
      Diff_Summary: diffSummary,
      Raw_API_JSON: JSON.stringify(apiResp),
    }
  );

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Audit_Logs',
    AUDIT_HEADERS,
    {
      Audit_ID: generateBmsId('AUD'),
      Timestamp: now,
      Actor_Email: actorEmail,
      Entity_Type: 'CourierPayment',
      Entity_ID: paymentRecordId,
      Action: isRefetch ? 'REFETCH_PAYMENT' : 'SYNC_PAYMENT',
      Before_JSON: existingPayRow ? JSON.stringify(existingPayRow.values) : '',
      After_JSON: JSON.stringify(paymentValues),
      Reason: diffSummary,
    }
  );

  return {
    isRefetch,
    hasChanges,
    diffSummary,
    paymentRecordId,
    steadfastPaymentId,
    matchedCount,
    unmatchedCount,
    netPayableAmount: netPayable,
  };
}

export async function addBmsCourierPaymentAdjustmentInSheet(
  token: string,
  ordersSpreadsheetId: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Payment_Record_ID: string;
    Order_ID: string;
    Amount: number;
    Adjustment_Type: string;
    Reason: string;
  }
): Promise<string> {
  if (!payload.Reason.trim()) {
    throw new Error('A mandatory Reason is required for payment adjustments.');
  }
  const amount = round2(payload.Amount);
  if (amount === 0) {
    throw new Error('Adjustment Amount cannot be zero.');
  }

  const now = new Date().toISOString();
  const adjId = generateBmsId('PAD');

  if (payload.Order_ID.trim()) {
    const ordRes = await getSheetRows(token, ordersSpreadsheetId, 'Orders');
    const ordRow = ordRes.rows.find(
      (r) => r.values.Order_ID === payload.Order_ID.trim()
    );
    if (!ordRow) {
      throw new Error(`Order ${payload.Order_ID} not found.`);
    }
    const nextNet = round2(asNum(ordRow.values.Courier_Net_Payable) + amount);
    await updateSheetRow(
      token,
      ordersSpreadsheetId,
      'Orders',
      ordRow.rowNumber,
      ORDER_HEADERS,
      {
        ...ordRow.values,
        Courier_Net_Payable: String(nextNet),
      }
    );
  }

  const adjValues = {
    Adjustment_ID: adjId,
    Payment_Record_ID: payload.Payment_Record_ID,
    Order_ID: payload.Order_ID.trim(),
    Amount: String(amount),
    Adjustment_Type: payload.Adjustment_Type || 'Other',
    Reason: payload.Reason.trim(),
    Created_By: actorEmail,
    Created_At: now,
  };

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Courier_Payment_Adjustments',
    ADJUSTMENT_HEADERS,
    adjValues
  );

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Audit_Logs',
    AUDIT_HEADERS,
    {
      Audit_ID: generateBmsId('AUD'),
      Timestamp: now,
      Actor_Email: actorEmail,
      Entity_Type: 'CourierPaymentAdjustment',
      Entity_ID: adjId,
      Action: 'CREATE_ADJUSTMENT',
      Before_JSON: '',
      After_JSON: JSON.stringify(adjValues),
      Reason: payload.Reason.trim(),
    }
  );

  return adjId;
}

export async function resolveBmsUnmatchedPaymentOrderInSheet(
  token: string,
  ordersSpreadsheetId: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Payment_Order_ID: string;
    Target_Order_ID: string;
    Reason: string;
  }
) {
  if (!payload.Reason.trim()) {
    throw new Error('A mandatory Reason is required to match an unmatched order.');
  }

  const [poRes, payRes, ordRes] = await Promise.all([
    getSheetRows(token, financeSpreadsheetId, 'Courier_Payment_Orders'),
    getSheetRows(token, financeSpreadsheetId, 'Courier_Payments'),
    getSheetRows(token, ordersSpreadsheetId, 'Orders'),
  ]);

  const poRow = poRes.rows.find(
    (r) => r.values.Payment_Order_ID === payload.Payment_Order_ID
  );
  if (!poRow) {
    throw new Error(`Payment order line ${payload.Payment_Order_ID} not found.`);
  }

  const ordRow = ordRes.rows.find(
    (r) => r.values.Order_ID === payload.Target_Order_ID
  );
  if (!ordRow) {
    throw new Error(`Target Order ${payload.Target_Order_ID} not found.`);
  }

  const payRow = payRes.rows.find(
    (r) => r.values.Payment_Record_ID === poRow.values.Payment_Record_ID
  );
  const now = new Date().toISOString();

  await updateSheetRow(
    token,
    financeSpreadsheetId,
    'Courier_Payment_Orders',
    poRow.rowNumber,
    PAYMENT_ORDER_HEADERS,
    {
      ...poRow.values,
      Matched_Order_ID: payload.Target_Order_ID,
      Match_Status: 'Matched',
      Updated_At: now,
    }
  );

  const payStatus =
    payRow && String(payRow.values.Status).toLowerCase() === 'paid'
      ? 'Paid'
      : 'Pending Settlement';

  await updateSheetRow(
    token,
    ordersSpreadsheetId,
    'Orders',
    ordRow.rowNumber,
    ORDER_HEADERS,
    {
      ...ordRow.values,
      Payment_Status: payStatus,
      Courier_Collected_Amount: poRow.values.Collected_Amount,
      Courier_Delivery_Fee: poRow.values.Delivery_Charge,
      Courier_Return_Fee: poRow.values.Return_Charge,
      Courier_Other_Deductions: poRow.values.Other_Deduction,
      Courier_Net_Payable: poRow.values.Net_Amount,
      Steadfast_Payment_ID: poRow.values.Steadfast_Payment_ID,
    }
  );

  if (payRow) {
    const siblingPos = poRes.rows.filter(
      (r) => r.values.Payment_Record_ID === payRow.values.Payment_Record_ID
    );
    const matchedCount = siblingPos.filter((r) =>
      r.values.Payment_Order_ID === payload.Payment_Order_ID
        ? true
        : r.values.Match_Status === 'Matched'
    ).length;
    const unmatchedCount = siblingPos.length - matchedCount;
    await updateSheetRow(
      token,
      financeSpreadsheetId,
      'Courier_Payments',
      payRow.rowNumber,
      PAYMENT_HEADERS,
      {
        ...payRow.values,
        Matched_Count: String(matchedCount),
        Unmatched_Count: String(unmatchedCount),
      }
    );
  }

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Audit_Logs',
    AUDIT_HEADERS,
    {
      Audit_ID: generateBmsId('AUD'),
      Timestamp: now,
      Actor_Email: actorEmail,
      Entity_Type: 'CourierPaymentOrder',
      Entity_ID: payload.Payment_Order_ID,
      Action: 'RESOLVE_UNMATCHED',
      Before_JSON: JSON.stringify(poRow.values),
      After_JSON: JSON.stringify({
        Matched_Order_ID: payload.Target_Order_ID,
        Match_Status: 'Matched',
      }),
      Reason: payload.Reason.trim(),
    }
  );
}
