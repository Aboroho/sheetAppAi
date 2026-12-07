/**
 * 15_CustomerService.gs
 * Phase 2: Customer profile creation, editing, phone normalization,
 * duplicate phone prevention, and customer order history lookup.
 */

function normalizePhone_(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 13 && digits.indexOf('8801') === 0) {
    return digits.slice(2);
  }
  if (digits.length === 14 && digits.indexOf('008801') === 0) {
    return digits.slice(4);
  }
  if (digits.length === 10 && digits.indexOf('1') === 0) {
    return '0' + digits;
  }
  return digits;
}

function saveCustomer(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Customer_ID);
  assertPermission(actorEmail, 'Orders', isEdit ? 'edit' : 'create');

  const name = String((payload && payload.Customer_Name) || '').trim();
  const phone = normalizePhone_(payload && payload.Phone);
  const altPhone = normalizePhone_(payload && payload.Alt_Phone);
  const address = String((payload && payload.Address) || '').trim();
  const district = String((payload && payload.District) || '').trim();
  const area = String((payload && payload.Area) || '').trim();
  const notes = String((payload && payload.Notes) || '').trim();

  if (!name) throw new Error('Customer_Name is required.');
  if (!phone || phone.length < 10) {
    throw new Error('A valid Phone number is required (e.g. 017XXXXXXXX).');
  }
  if (!address) throw new Error('Address is required.');
  if (!district) throw new Error('District is required.');
  if (!area) throw new Error('Area is required.');

  return executeIdempotent(idempotencyKey, 'customer.save', actorEmail, function () {
    const allCustomers = getTableRecords_('Customers');
    const duplicate = allCustomers.find(function (c) {
      const existingPhone = normalizePhone_(c.record.Phone);
      const isDifferent = !isEdit || c.record.Customer_ID !== payload.Customer_ID;
      return existingPhone === phone && isDifferent;
    });

    if (duplicate) {
      throw new Error(
        'Phone "' +
          phone +
          '" is already registered to customer ' +
          duplicate.record.Customer_Name +
          ' (' +
          duplicate.record.Customer_ID +
          ').'
      );
    }

    if (isEdit) {
      const existing = allCustomers.find(function (c) {
        return c.record.Customer_ID === payload.Customer_ID;
      });
      if (!existing) throw new Error('Customer not found: ' + payload.Customer_ID);

      const patch = {
        Customer_Name: name,
        Phone: phone,
        Alt_Phone: altPhone,
        Address: address,
        District: district,
        Area: area,
        Notes: notes,
      };
      updateRowByIndex_('Customers', existing.rowIndex, patch);
      const after = Object.assign({}, existing.record, patch);
      logAudit(actorEmail, 'Customer', existing.record.Customer_ID, 'UPDATE', existing.record, after, 'Customer updated');
      return after;
    }

    const customerId = generateId(BMS_CONFIG.ID_PREFIXES.CUSTOMER);
    const record = {
      Customer_ID: customerId,
      Customer_Name: name,
      Phone: phone,
      Alt_Phone: altPhone,
      Address: address,
      District: district,
      Area: area,
      Notes: notes,
      Created_At: nowIsoString(),
    };
    appendRowObject_('Customers', record);
    logAudit(actorEmail, 'Customer', customerId, 'CREATE', null, record, 'Customer created');
    return record;
  });
}

function lookupCustomerByPhone(actorEmail, phoneQuery) {
  assertPermission(actorEmail, 'Orders', 'view');
  const normalized = normalizePhone_(phoneQuery);
  if (!normalized) {
    throw new Error('Phone number is required for customer lookup.');
  }

  const allCustomers = getTableRecords_('Customers');
  const match = allCustomers.find(function (c) {
    return (
      normalizePhone_(c.record.Phone) === normalized ||
      (c.record.Alt_Phone && normalizePhone_(c.record.Alt_Phone) === normalized)
    );
  });

  if (!match) {
    return {
      found: false,
      normalizedPhone: normalized,
      customer: null,
      orders: [],
      summary: {
        totalOrders: 0,
        deliveredOrders: 0,
        returnedOrders: 0,
        totalSpend: 0,
      },
    };
  }

  const customer = match.record;
  const orders = getTableRecords_('Orders')
    .filter(function (o) {
      return o.record.Customer_ID === customer.Customer_ID;
    })
    .map(function (o) {
      return o.record;
    })
    .sort(function (a, b) {
      return String(b.Order_Date || '').localeCompare(String(a.Order_Date || ''));
    });

  let deliveredOrders = 0;
  let returnedOrders = 0;
  let totalSpend = 0;
  orders.forEach(function (o) {
    if (o.Order_Status === 'Delivered' || o.Order_Status === 'Partially Delivered') {
      deliveredOrders++;
      totalSpend += Number(o.Grand_Total || 0);
    }
    if (o.Order_Status === 'Returned') {
      returnedOrders++;
    }
  });

  return {
    found: true,
    normalizedPhone: normalized,
    customer: customer,
    orders: orders,
    summary: {
      totalOrders: orders.length,
      deliveredOrders: deliveredOrders,
      returnedOrders: returnedOrders,
      totalSpend: Math.round(totalSpend * 100) / 100,
    },
  };
}
