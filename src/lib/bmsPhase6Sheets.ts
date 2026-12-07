import {generateBmsId} from './bmsPhase2Sheets';
import {
  AuthExpiredError,
  appendSheetRow,
  getSheetRows,
  updateSheetRow,
} from './googleSheetsApi';

export const STEADFAST_RETURN_STATUSES = [
  'cancelled',
  'cancelled_approval_pending',
  'partial_delivered',
  'partial_delivered_approval_pending',
] as const;

export interface BmsCourierBooking {
  rowNumber: number;
  Booking_ID: string;
  Order_ID: string;
  Steadfast_Consignment_ID: string;
  Tracking_Code: string;
  Invoice: string;
  COD_Amount: number;
  Courier_Status: string;
  Booking_Status: string;
  Error_Message: string;
  Booked_By: string;
  Booked_At: string;
  Last_Synced_At: string;
}

export interface BmsCourierTrackingLog {
  rowNumber: number;
  Tracking_Log_ID: string;
  Booking_ID: string;
  Order_ID: string;
  Courier_Status: string;
  Raw_Payload_JSON: string;
  Checked_At: string;
}

export interface BmsPhase6Dataset {
  bookings: BmsCourierBooking[];
  trackingHistory: BmsCourierTrackingLog[];
}

export interface CourierBookOrderInput {
  orderId: string;
  customerName: string;
  recipientPhone: string;
  recipientAddress: string;
  codAmount: number;
  note: string;
}

const BOOKING_HEADERS = [
  'Booking_ID',
  'Order_ID',
  'Steadfast_Consignment_ID',
  'Tracking_Code',
  'Invoice',
  'COD_Amount',
  'Courier_Status',
  'Booking_Status',
  'Error_Message',
  'Booked_By',
  'Booked_At',
  'Last_Synced_At',
];

const TRACKING_HEADERS = [
  'Tracking_Log_ID',
  'Booking_ID',
  'Order_ID',
  'Courier_Status',
  'Raw_Payload_JSON',
  'Checked_At',
];

function asNum(val: string | undefined): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function normalizeBdPhoneForCourier(raw: string): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.startsWith('880') && digits.length === 13) {
    return digits.slice(2);
  }
  if (digits.startsWith('00880') && digits.length === 15) {
    return digits.slice(4);
  }
  if (digits.length === 10 && digits.startsWith('1')) {
    return `0${digits}`;
  }
  return digits;
}

export function isCourierReturnStatus(status: string): boolean {
  const normalized = String(status || '').trim().toLowerCase();
  return STEADFAST_RETURN_STATUSES.some((s) => normalized.includes(s));
}

async function callSteadfastProxy<T = Record<string, unknown>>(
  token: string,
  method: 'GET' | 'POST',
  path: string,
  payload?: unknown
): Promise<T> {
  const res = await fetch('/api/steadfast/proxy', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({method, path, payload}),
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

export async function loadBmsPhase6Dataset(
  token: string,
  financeSpreadsheetId: string
): Promise<BmsPhase6Dataset> {
  const [bkgRes, trkRes] = await Promise.all([
    getSheetRows(token, financeSpreadsheetId, 'Courier_Bookings').catch(() => ({
      rows: [],
    })),
    getSheetRows(token, financeSpreadsheetId, 'Courier_Tracking_History').catch(
      () => ({rows: []})
    ),
  ]);

  return {
    bookings: bkgRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Booking_ID: r.values.Booking_ID ?? '',
        Order_ID: r.values.Order_ID ?? '',
        Steadfast_Consignment_ID: r.values.Steadfast_Consignment_ID ?? '',
        Tracking_Code: r.values.Tracking_Code ?? '',
        Invoice: r.values.Invoice ?? '',
        COD_Amount: asNum(r.values.COD_Amount),
        Courier_Status: r.values.Courier_Status ?? '',
        Booking_Status: r.values.Booking_Status ?? '',
        Error_Message: r.values.Error_Message ?? '',
        Booked_By: r.values.Booked_By ?? '',
        Booked_At: r.values.Booked_At ?? '',
        Last_Synced_At: r.values.Last_Synced_At ?? '',
      }))
      .reverse(),
    trackingHistory: trkRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Tracking_Log_ID: r.values.Tracking_Log_ID ?? '',
        Booking_ID: r.values.Booking_ID ?? '',
        Order_ID: r.values.Order_ID ?? '',
        Courier_Status: r.values.Courier_Status ?? '',
        Raw_Payload_JSON: r.values.Raw_Payload_JSON ?? '',
        Checked_At: r.values.Checked_At ?? '',
      }))
      .reverse(),
  };
}

export async function fetchSteadfastBalance(
  token: string
): Promise<{current_balance: number}> {
  const data = await callSteadfastProxy<{
    status?: number;
    current_balance?: number;
  }>(token, 'GET', '/get_balance');
  return {current_balance: asNum(String(data.current_balance ?? 0))};
}

export async function bookSingleSteadfastInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  item: CourierBookOrderInput
): Promise<BmsCourierBooking> {
  const existingRes = await getSheetRows(
    token,
    financeSpreadsheetId,
    'Courier_Bookings'
  ).catch(() => ({rows: []}));

  const duplicate = existingRes.rows.find(
    (r) =>
      r.values.Order_ID === item.orderId &&
      r.values.Booking_Status === 'Booked' &&
      String(r.values.Steadfast_Consignment_ID || '').trim() !== ''
  );
  if (duplicate) {
    throw new Error(
      `Duplicate booking blocked: Order ${item.orderId} is already booked (Consignment ID ${duplicate.values.Steadfast_Consignment_ID}).`
    );
  }

  const normalizedPhone = normalizeBdPhoneForCourier(item.recipientPhone);
  if (!/^01\d{9}$/.test(normalizedPhone)) {
    throw new Error(
      `Recipient phone for ${item.orderId} must be an 11-digit BD number starting with 01.`
    );
  }

  if (!item.recipientAddress.trim()) {
    throw new Error(`Recipient address is required for ${item.orderId}.`);
  }

  const requestBody = {
    invoice: item.orderId,
    recipient_name: item.customerName.trim().slice(0, 100),
    recipient_phone: normalizedPhone,
    recipient_address: item.recipientAddress.trim().slice(0, 250),
    cod_amount: Math.max(0, round2(item.codAmount)),
    note: item.note.trim().slice(0, 250),
  };

  const now = new Date().toISOString();
  const bookingId = generateBmsId('BKG');

  const apiResp = await callSteadfastProxy<{
    status?: number;
    message?: string;
    consignment?: {
      consignment_id?: string | number;
      invoice?: string;
      tracking_code?: string;
      status?: string;
      cod_amount?: number;
    };
  }>(token, 'POST', '/create_order', requestBody);

  const consignment = apiResp.consignment ?? {};
  const cid = String(consignment.consignment_id ?? '').trim();
  const trackingCode = String(consignment.tracking_code ?? '').trim();
  const courierStatus = String(consignment.status ?? 'in_review').trim();

  if (!cid) {
    const errMsg = apiResp.message || 'Steadfast did not return consignment_id.';
    await appendSheetRow(
      token,
      financeSpreadsheetId,
      'Courier_Bookings',
      BOOKING_HEADERS,
      {
        Booking_ID: bookingId,
        Order_ID: item.orderId,
        Steadfast_Consignment_ID: '',
        Tracking_Code: '',
        Invoice: item.orderId,
        COD_Amount: String(requestBody.cod_amount),
        Courier_Status: 'error',
        Booking_Status: 'Failed',
        Error_Message: errMsg,
        Booked_By: actorEmail,
        Booked_At: now,
        Last_Synced_At: now,
      }
    );
    throw new Error(`Steadfast booking failed: ${errMsg}`);
  }

  const recordValues = {
    Booking_ID: bookingId,
    Order_ID: item.orderId,
    Steadfast_Consignment_ID: cid,
    Tracking_Code: trackingCode,
    Invoice: String(consignment.invoice || item.orderId),
    COD_Amount: String(requestBody.cod_amount),
    Courier_Status: courierStatus,
    Booking_Status: 'Booked',
    Error_Message: '',
    Booked_By: actorEmail,
    Booked_At: now,
    Last_Synced_At: now,
  };

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Courier_Bookings',
    BOOKING_HEADERS,
    recordValues
  );

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Courier_Tracking_History',
    TRACKING_HEADERS,
    {
      Tracking_Log_ID: generateBmsId('TRK'),
      Booking_ID: bookingId,
      Order_ID: item.orderId,
      Courier_Status: courierStatus,
      Raw_Payload_JSON: JSON.stringify(apiResp),
      Checked_At: now,
    }
  );

  return {
    rowNumber: 0,
    ...recordValues,
    COD_Amount: requestBody.cod_amount,
  };
}

export async function bookBulkSteadfastInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  items: CourierBookOrderInput[]
): Promise<{
  succeeded: BmsCourierBooking[];
  failed: Array<{Order_ID: string; Error_Message: string}>;
}> {
  const existingRes = await getSheetRows(
    token,
    financeSpreadsheetId,
    'Courier_Bookings'
  ).catch(() => ({rows: []}));

  const bookedOrderIds = new Set(
    existingRes.rows
      .filter(
        (r) =>
          r.values.Booking_Status === 'Booked' &&
          String(r.values.Steadfast_Consignment_ID || '').trim() !== ''
      )
      .map((r) => r.values.Order_ID)
  );

  const now = new Date().toISOString();
  const seen = new Set<string>();
  const validEntries: Array<{
    input: CourierBookOrderInput;
    requestItem: {
      invoice: string;
      recipient_name: string;
      recipient_phone: string;
      recipient_address: string;
      cod_amount: number;
      note: string;
    };
  }> = [];
  const failed: Array<{Order_ID: string; Error_Message: string}> = [];
  const succeeded: BmsCourierBooking[] = [];

  for (const item of items) {
    if (!item.orderId || seen.has(item.orderId)) continue;
    seen.add(item.orderId);

    let errReason = '';
    const phone = normalizeBdPhoneForCourier(item.recipientPhone);
    if (bookedOrderIds.has(item.orderId)) {
      errReason = `Duplicate booking blocked: ${item.orderId} already has an active consignment.`;
    } else if (!/^01\d{9}$/.test(phone)) {
      errReason = 'Recipient phone must be an 11-digit BD mobile number (01XXXXXXXXX).';
    } else if (!item.recipientAddress.trim()) {
      errReason = 'Recipient address is required.';
    }

    if (errReason) {
      failed.push({Order_ID: item.orderId, Error_Message: errReason});
      await appendSheetRow(
        token,
        financeSpreadsheetId,
        'Courier_Bookings',
        BOOKING_HEADERS,
        {
          Booking_ID: generateBmsId('BKG'),
          Order_ID: item.orderId,
          Steadfast_Consignment_ID: '',
          Tracking_Code: '',
          Invoice: item.orderId,
          COD_Amount: String(Math.max(0, round2(item.codAmount))),
          Courier_Status: 'validation_failed',
          Booking_Status: 'Failed',
          Error_Message: errReason,
          Booked_By: actorEmail,
          Booked_At: now,
          Last_Synced_At: now,
        }
      );
      continue;
    }

    validEntries.push({
      input: item,
      requestItem: {
        invoice: item.orderId,
        recipient_name: item.customerName.trim().slice(0, 100),
        recipient_phone: phone,
        recipient_address: item.recipientAddress.trim().slice(0, 250),
        cod_amount: Math.max(0, round2(item.codAmount)),
        note: item.note.trim().slice(0, 250),
      },
    });
  }

  if (validEntries.length > 0) {
    type BulkRespItem = {
      invoice?: string;
      consignment_id?: string | number;
      tracking_code?: string;
      status?: string;
      message?: string;
      error?: string;
    };
    const apiResp = await callSteadfastProxy<
      BulkRespItem[] | {data?: BulkRespItem[]}
    >(token, 'POST', '/create_order/bulk-order', {
      data: validEntries.map((v) => v.requestItem),
    });

    const respList: BulkRespItem[] = Array.isArray(apiResp)
      ? apiResp
      : Array.isArray(apiResp?.data)
      ? apiResp.data
      : [];

    const byInvoice = new Map<string, BulkRespItem>();
    for (const entry of respList) {
      if (entry?.invoice) {
        byInvoice.set(String(entry.invoice), entry);
      }
    }

    for (let i = 0; i < validEntries.length; i++) {
      const {requestItem} = validEntries[i];
      const oid = requestItem.invoice;
      const itemResp = byInvoice.get(oid) ?? respList[i];
      const cid = itemResp?.consignment_id
        ? String(itemResp.consignment_id).trim()
        : '';
      const trackingCode = itemResp?.tracking_code
        ? String(itemResp.tracking_code).trim()
        : '';
      const courierStatus = itemResp?.status
        ? String(itemResp.status).trim()
        : 'error';
      const bookingId = generateBmsId('BKG');

      if (cid && courierStatus !== 'error') {
        const recordValues = {
          Booking_ID: bookingId,
          Order_ID: oid,
          Steadfast_Consignment_ID: cid,
          Tracking_Code: trackingCode,
          Invoice: oid,
          COD_Amount: String(requestItem.cod_amount),
          Courier_Status: courierStatus,
          Booking_Status: 'Booked',
          Error_Message: '',
          Booked_By: actorEmail,
          Booked_At: now,
          Last_Synced_At: now,
        };
        await appendSheetRow(
          token,
          financeSpreadsheetId,
          'Courier_Bookings',
          BOOKING_HEADERS,
          recordValues
        );
        await appendSheetRow(
          token,
          financeSpreadsheetId,
          'Courier_Tracking_History',
          TRACKING_HEADERS,
          {
            Tracking_Log_ID: generateBmsId('TRK'),
            Booking_ID: bookingId,
            Order_ID: oid,
            Courier_Status: courierStatus,
            Raw_Payload_JSON: JSON.stringify(itemResp),
            Checked_At: now,
          }
        );
        succeeded.push({
          rowNumber: 0,
          ...recordValues,
          COD_Amount: requestItem.cod_amount,
        });
      } else {
        const errMsg =
          itemResp?.message ||
          itemResp?.error ||
          `Steadfast returned status "${courierStatus}".`;
        await appendSheetRow(
          token,
          financeSpreadsheetId,
          'Courier_Bookings',
          BOOKING_HEADERS,
          {
            Booking_ID: bookingId,
            Order_ID: oid,
            Steadfast_Consignment_ID: '',
            Tracking_Code: '',
            Invoice: oid,
            COD_Amount: String(requestItem.cod_amount),
            Courier_Status: courierStatus,
            Booking_Status: 'Failed',
            Error_Message: errMsg,
            Booked_By: actorEmail,
            Booked_At: now,
            Last_Synced_At: now,
          }
        );
        failed.push({Order_ID: oid, Error_Message: errMsg});
      }
    }
  }

  return {succeeded, failed};
}

export async function syncSteadfastTrackingInSheet(
  token: string,
  financeSpreadsheetId: string,
  bookings: Array<{
    Booking_ID: string;
    Order_ID: string;
    Steadfast_Consignment_ID: string;
    Invoice: string;
    Courier_Status: string;
    rowNumber: number;
  }>
): Promise<{
  syncedCount: number;
  errorCount: number;
  errors: Array<{Order_ID: string; Error_Message: string}>;
}> {
  const bkgRes = await getSheetRows(
    token,
    financeSpreadsheetId,
    'Courier_Bookings'
  );
  const now = new Date().toISOString();

  let syncedCount = 0;
  const errors: Array<{Order_ID: string; Error_Message: string}> = [];

  for (const target of bookings) {
    const sheetRow = bkgRes.rows.find(
      (r) => r.values.Booking_ID === target.Booking_ID
    );
    if (!sheetRow) continue;

    const cid = String(target.Steadfast_Consignment_ID || '').trim();
    const invoice = String(target.Invoice || target.Order_ID).trim();
    const path = cid
      ? `/status_by_cid/${encodeURIComponent(cid)}`
      : `/status_by_invoice/${encodeURIComponent(invoice)}`;

    try {
      const resp = await callSteadfastProxy<{
        status?: number;
        delivery_status?: string;
      }>(token, 'GET', path);

      const nextStatus = String(
        resp.delivery_status || resp.status || target.Courier_Status
      ).trim();

      await updateSheetRow(
        token,
        financeSpreadsheetId,
        'Courier_Bookings',
        sheetRow.rowNumber,
        BOOKING_HEADERS,
        {
          ...sheetRow.values,
          Courier_Status: nextStatus,
          Last_Synced_At: now,
        }
      );

      await appendSheetRow(
        token,
        financeSpreadsheetId,
        'Courier_Tracking_History',
        TRACKING_HEADERS,
        {
          Tracking_Log_ID: generateBmsId('TRK'),
          Booking_ID: target.Booking_ID,
          Order_ID: target.Order_ID,
          Courier_Status: nextStatus,
          Raw_Payload_JSON: JSON.stringify(resp),
          Checked_At: now,
        }
      );

      syncedCount += 1;
    } catch (err) {
      if (err instanceof AuthExpiredError) throw err;
      errors.push({
        Order_ID: target.Order_ID,
        Error_Message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    syncedCount,
    errorCount: errors.length,
    errors,
  };
}
