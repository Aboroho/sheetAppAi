/**
 * 10_SteadfastCourierService.gs
 * Phase 6: Steadfast Courier API v1 Integration.
 *
 * Official Base URL: https://portal.packzy.com/api/v1
 * Credentials loaded strictly from PropertiesService.getScriptProperties():
 *   - STEADFAST_API_KEY
 *   - STEADFAST_SECRET_KEY
 *
 * Rules enforced:
 * - Individual booking (POST /create_order) & bulk booking (POST /create_order/bulk-order)
 * - Duplicate booking prevention (one active 'Booked' record per Order_ID)
 * - Bulk booking isolates and reports successful and failed orders independently
 * - Parcel tracking (GET /status_by_cid/{cid} & /status_by_invoice/{invoice})
 * - Immutable Courier_Tracking_History logging including courier return states
 * - Courier statuses remain strictly separate from internal Orders.Order_Status
 */

function steadfastRequest_(method, path, bodyObj, transportOverride) {
  if (typeof transportOverride === 'function') {
    return transportOverride(method, path, bodyObj || null);
  }

  const apiKey = getScriptProperty(BMS_CONFIG.PROP_KEYS.STEADFAST_API_KEY, true);
  const secretKey = getScriptProperty(BMS_CONFIG.PROP_KEYS.STEADFAST_SECRET_KEY, true);
  const url = BMS_CONFIG.STEADFAST_BASE_URL + path;

  const options = {
    method: method,
    muteHttpExceptions: true,
    headers: {
      'Api-Key': apiKey,
      'Secret-Key': secretKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  };
  if (bodyObj !== undefined && bodyObj !== null && method !== 'GET') {
    options.payload = JSON.stringify(bodyObj);
  }

  const response = UrlFetchApp.fetch(url, options);
  const statusCode = response.getResponseCode();
  const rawText = response.getContentText() || '{}';

  let parsed = null;
  try {
    parsed = JSON.parse(rawText);
  } catch (e) {
    throw new Error('Steadfast API returned non-JSON (' + statusCode + '): ' + rawText.slice(0, 300));
  }

  if (statusCode < 200 || statusCode >= 300) {
    const errMsg =
      (parsed && (parsed.message || parsed.error)) ||
      'Steadfast HTTP ' + statusCode;
    throw new Error('Steadfast API error (' + statusCode + '): ' + errMsg);
  }

  return parsed;
}

function findActiveBookingForOrder_(orderId) {
  const bookings = getTableRecords_('Courier_Bookings');
  for (let i = 0; i < bookings.length; i++) {
    const b = bookings[i].record;
    if (
      String(b.Order_ID) === String(orderId) &&
      String(b.Booking_Status) === 'Booked' &&
      String(b.Steadfast_Consignment_ID || '').trim() !== ''
    ) {
      return bookings[i];
    }
  }
  return null;
}

function validateOrderForCourierBooking_(orderRow, codOverride) {
  const order = orderRow.record;
  const status = String(order.Order_Status || '');
  if (['Canceled', 'Delivered', 'Returned'].indexOf(status) !== -1) {
    throw new Error('Order "' + order.Order_ID + '" is in terminal status "' + status + '" and cannot be booked.');
  }

  const existing = findActiveBookingForOrder_(order.Order_ID);
  if (existing) {
    throw new Error(
      'Duplicate booking blocked: Order "' +
        order.Order_ID +
        '" is already booked with Consignment ID ' +
        existing.record.Steadfast_Consignment_ID +
        '.'
    );
  }

  const custRow = findRowByKey_('Customers', 'Customer_ID', order.Customer_ID);
  if (!custRow) {
    throw new Error('Customer profile not found for Order ' + order.Order_ID);
  }
  const customer = custRow.record;
  const phone = normalizePhone_(customer.Phone);
  if (!phone || phone.length !== 11 || phone.indexOf('01') !== 0) {
    throw new Error(
      'Recipient phone must be an 11-digit BD mobile number (01XXXXXXXXX) for Order ' +
        order.Order_ID +
        '.'
    );
  }

  const addressParts = [customer.Address, customer.Area, customer.District].filter(function (x) {
    return String(x || '').trim() !== '';
  });
  const fullAddress = addressParts.join(', ').slice(0, 250);
  if (!fullAddress) {
    throw new Error('Recipient address is required for Order ' + order.Order_ID);
  }

  const codAmount =
    codOverride !== undefined && codOverride !== null && codOverride !== ''
      ? Math.max(0, roundCurrency_(toIntOrNum_(codOverride, 0)))
      : Math.max(0, roundCurrency_(toIntOrNum_(order.Grand_Total, 0)));

  return {
    order: order,
    customer: customer,
    requestItem: {
      invoice: String(order.Order_ID),
      recipient_name: String(customer.Customer_Name || '').trim().slice(0, 100),
      recipient_phone: phone,
      recipient_address: fullAddress,
      cod_amount: codAmount,
      note: String(order.Notes || '').trim().slice(0, 250),
    },
  };
}

function bookSingleOrder(actorEmail, idempotencyKey, payload) {
  const orderId = String((payload && payload.Order_ID) || '').trim();
  const codOverride = payload && payload.COD_Amount;
  const transportOverride = payload && payload._transportOverride;

  if (!orderId) throw new Error('Order_ID is required.');
  const orderRow = findRowByKey_('Orders', 'Order_ID', orderId);
  if (!orderRow) throw new Error('Order not found: ' + orderId);

  assertPermission(actorEmail, 'Courier', 'create', orderRow.record.Fulfillment_Store_ID);

  return executeIdempotent(idempotencyKey, 'courier.bookSingle', actorEmail, function () {
    const validated = validateOrderForCourierBooking_(orderRow, codOverride);
    const now = nowIsoString();
    const bookingId = generateId(BMS_CONFIG.ID_PREFIXES.BOOKING);

    const apiResp = steadfastRequest_(
      'POST',
      '/create_order',
      validated.requestItem,
      transportOverride
    );

    const consignment = (apiResp && apiResp.consignment) || {};
    const consignmentId = String(consignment.consignment_id || '').trim();
    const trackingCode = String(consignment.tracking_code || '').trim();
    const courierStatus = String(consignment.status || 'in_review').trim();

    if (!consignmentId) {
      const failMsg = (apiResp && apiResp.message) || 'Steadfast did not return a consignment_id.';
      const failedBooking = {
        Booking_ID: bookingId,
        Order_ID: orderId,
        Steadfast_Consignment_ID: '',
        Tracking_Code: '',
        Invoice: orderId,
        COD_Amount: validated.requestItem.cod_amount,
        Courier_Status: 'error',
        Booking_Status: 'Failed',
        Error_Message: failMsg,
        Booked_By: actorEmail,
        Booked_At: now,
        Last_Synced_At: now,
      };
      appendRowObject_('Courier_Bookings', failedBooking);
      throw new Error('Steadfast booking failed: ' + failMsg);
    }

    const bookingRecord = {
      Booking_ID: bookingId,
      Order_ID: orderId,
      Steadfast_Consignment_ID: consignmentId,
      Tracking_Code: trackingCode,
      Invoice: String(consignment.invoice || orderId),
      COD_Amount: validated.requestItem.cod_amount,
      Courier_Status: courierStatus,
      Booking_Status: 'Booked',
      Error_Message: '',
      Booked_By: actorEmail,
      Booked_At: now,
      Last_Synced_At: now,
    };
    appendRowObject_('Courier_Bookings', bookingRecord);

    const trackingLog = {
      Tracking_Log_ID: generateId(BMS_CONFIG.ID_PREFIXES.TRACKING),
      Booking_ID: bookingId,
      Order_ID: orderId,
      Courier_Status: courierStatus,
      Raw_Payload_JSON: JSON.stringify(apiResp),
      Checked_At: now,
    };
    appendRowObject_('Courier_Tracking_History', trackingLog);

    logAudit(
      actorEmail,
      'CourierBooking',
      bookingId,
      'BOOK_SINGLE',
      null,
      bookingRecord,
      'Steadfast single consignment booked (CID: ' + consignmentId + ')'
    );

    return {
      booking: bookingRecord,
      trackingLog: trackingLog,
    };
  });
}

function bookBulkOrders(actorEmail, idempotencyKey, payload) {
  const orderIds = payload && payload.Order_IDs;
  const codOverrides = (payload && payload.codOverrides) || {};
  const transportOverride = payload && payload._transportOverride;

  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    throw new Error('Order_IDs array is required for bulk booking.');
  }

  assertPermission(actorEmail, 'Courier', 'create');

  return executeIdempotent(idempotencyKey, 'courier.bookBulk', actorEmail, function () {
    const now = nowIsoString();
    const seen = {};
    const validEntries = [];
    const failedResults = [];
    const succeededResults = [];
    const newBookings = [];
    const newTrackingLogs = [];

    for (let i = 0; i < orderIds.length; i++) {
      const oid = String(orderIds[i] || '').trim();
      if (!oid || seen[oid]) continue;
      seen[oid] = true;

      try {
        const orderRow = findRowByKey_('Orders', 'Order_ID', oid);
        if (!orderRow) throw new Error('Order not found: ' + oid);
        assertPermission(actorEmail, 'Courier', 'create', orderRow.record.Fulfillment_Store_ID);

        const validated = validateOrderForCourierBooking_(orderRow, codOverrides[oid]);
        validEntries.push(validated);
      } catch (err) {
        const errMsg = err && err.message ? err.message : String(err);
        failedResults.push({
          Order_ID: oid,
          Booking_Status: 'Failed',
          Error_Message: errMsg,
        });
        newBookings.push({
          Booking_ID: generateId(BMS_CONFIG.ID_PREFIXES.BOOKING),
          Order_ID: oid,
          Steadfast_Consignment_ID: '',
          Tracking_Code: '',
          Invoice: oid,
          COD_Amount: 0,
          Courier_Status: 'validation_failed',
          Booking_Status: 'Failed',
          Error_Message: errMsg,
          Booked_By: actorEmail,
          Booked_At: now,
          Last_Synced_At: now,
        });
      }
    }

    if (validEntries.length > 0) {
      const bulkPayload = {
        data: validEntries.map(function (v) {
          return v.requestItem;
        }),
      };

      const apiResp = steadfastRequest_(
        'POST',
        '/create_order/bulk-order',
        bulkPayload,
        transportOverride
      );

      const respList = Array.isArray(apiResp)
        ? apiResp
        : Array.isArray(apiResp && apiResp.data)
        ? apiResp.data
        : [];

      const respByInvoice = {};
      respList.forEach(function (entry) {
        if (entry && entry.invoice) {
          respByInvoice[String(entry.invoice)] = entry;
        }
      });

      for (let i = 0; i < validEntries.length; i++) {
        const entry = validEntries[i];
        const oid = entry.requestItem.invoice;
        const itemResp = respByInvoice[oid] || respList[i] || null;
        const cid = itemResp && itemResp.consignment_id ? String(itemResp.consignment_id).trim() : '';
        const trackingCode =
          itemResp && itemResp.tracking_code ? String(itemResp.tracking_code).trim() : '';
        const courierStatus =
          itemResp && itemResp.status ? String(itemResp.status).trim() : 'error';
        const bookingId = generateId(BMS_CONFIG.ID_PREFIXES.BOOKING);

        if (cid && courierStatus !== 'error') {
          const bookingRecord = {
            Booking_ID: bookingId,
            Order_ID: oid,
            Steadfast_Consignment_ID: cid,
            Tracking_Code: trackingCode,
            Invoice: oid,
            COD_Amount: entry.requestItem.cod_amount,
            Courier_Status: courierStatus,
            Booking_Status: 'Booked',
            Error_Message: '',
            Booked_By: actorEmail,
            Booked_At: now,
            Last_Synced_At: now,
          };
          newBookings.push(bookingRecord);
          succeededResults.push(bookingRecord);
          newTrackingLogs.push({
            Tracking_Log_ID: generateId(BMS_CONFIG.ID_PREFIXES.TRACKING),
            Booking_ID: bookingId,
            Order_ID: oid,
            Courier_Status: courierStatus,
            Raw_Payload_JSON: JSON.stringify(itemResp),
            Checked_At: now,
          });
        } else {
          const errMsg =
            (itemResp && (itemResp.message || itemResp.error)) ||
            'Steadfast bulk item returned status "' + courierStatus + '".';
          const failedRec = {
            Booking_ID: bookingId,
            Order_ID: oid,
            Steadfast_Consignment_ID: '',
            Tracking_Code: '',
            Invoice: oid,
            COD_Amount: entry.requestItem.cod_amount,
            Courier_Status: courierStatus,
            Booking_Status: 'Failed',
            Error_Message: errMsg,
            Booked_By: actorEmail,
            Booked_At: now,
            Last_Synced_At: now,
          };
          newBookings.push(failedRec);
          failedResults.push({
            Order_ID: oid,
            Booking_ID: bookingId,
            Booking_Status: 'Failed',
            Error_Message: errMsg,
          });
        }
      }
    }

    appendRowObjects_('Courier_Bookings', newBookings);
    appendRowObjects_('Courier_Tracking_History', newTrackingLogs);

    logAudit(
      actorEmail,
      'CourierBooking',
      'BULK',
      'BOOK_BULK',
      null,
      {
        requestedCount: Object.keys(seen).length,
        succeededCount: succeededResults.length,
        failedCount: failedResults.length,
      },
      'Steadfast bulk courier booking batch'
    );

    return {
      succeeded: succeededResults,
      failed: failedResults,
    };
  });
}

function syncTrackingStatuses(actorEmail, idempotencyKey, payload) {
  const filterOrderIds = payload && Array.isArray(payload.Order_IDs) ? payload.Order_IDs : null;
  const transportOverride = payload && payload._transportOverride;

  assertPermission(actorEmail, 'Courier', 'edit');

  return executeIdempotent(idempotencyKey, 'courier.syncTracking', actorEmail, function () {
    const now = nowIsoString();
    const allBookings = getTableRecords_('Courier_Bookings');
    const targets = allBookings.filter(function (row) {
      const b = row.record;
      if (String(b.Booking_Status) !== 'Booked') return false;
      if (!String(b.Steadfast_Consignment_ID || '').trim() && !String(b.Invoice || '').trim()) {
        return false;
      }
      if (filterOrderIds && filterOrderIds.length > 0) {
        return filterOrderIds.indexOf(String(b.Order_ID)) !== -1;
      }
      // Sync non-finalized consignments (courier return or in-flight states remain syncable)
      const cs = String(b.Courier_Status || '').toLowerCase();
      return cs !== 'delivered';
    });

    const updated = [];
    const errors = [];
    const logs = [];

    for (let i = 0; i < targets.length; i++) {
      const row = targets[i];
      const b = row.record;
      const cid = String(b.Steadfast_Consignment_ID || '').trim();
      const path = cid
        ? '/status_by_cid/' + encodeURIComponent(cid)
        : '/status_by_invoice/' + encodeURIComponent(String(b.Invoice));

      try {
        const resp = steadfastRequest_('GET', path, null, transportOverride);
        const deliveryStatus = String(
          (resp && (resp.delivery_status || resp.status)) || b.Courier_Status
        ).trim();

        updateRowByIndex_('Courier_Bookings', row.rowIndex, {
          Courier_Status: deliveryStatus,
          Last_Synced_At: now,
        });

        const logRec = {
          Tracking_Log_ID: generateId(BMS_CONFIG.ID_PREFIXES.TRACKING),
          Booking_ID: b.Booking_ID,
          Order_ID: b.Order_ID,
          Courier_Status: deliveryStatus,
          Raw_Payload_JSON: JSON.stringify(resp),
          Checked_At: now,
        };
        logs.push(logRec);
        updated.push({
          Booking_ID: b.Booking_ID,
          Order_ID: b.Order_ID,
          Steadfast_Consignment_ID: cid,
          Previous_Courier_Status: b.Courier_Status,
          Courier_Status: deliveryStatus,
        });
      } catch (err) {
        errors.push({
          Booking_ID: b.Booking_ID,
          Order_ID: b.Order_ID,
          Error_Message: err && err.message ? err.message : String(err),
        });
      }
    }

    appendRowObjects_('Courier_Tracking_History', logs);

    return {
      syncedCount: updated.length,
      errorCount: errors.length,
      updated: updated,
      errors: errors,
    };
  });
}

function getSteadfastBalance(actorEmail, payload) {
  assertPermission(actorEmail, 'Courier', 'view');
  const transportOverride = payload && payload._transportOverride;
  return steadfastRequest_('GET', '/get_balance', null, transportOverride);
}
