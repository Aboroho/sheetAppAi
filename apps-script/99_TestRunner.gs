/**
 * 99_TestRunner.gs
 * Phase 1 automated verification tests.
 * Run runPhase1Tests() from the Apps Script Editor after running setupDatabaseWorkbooks().
 */

function runPhase1Tests() {
  const results = [];

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true});
    } catch (err) {
      results.push({
        name: name,
        passed: false,
        error: err && err.message ? err.message : String(err),
      });
    }
  }

  runTest('Schema: All 41 tables exist with exact headers', function () {
    Object.keys(BMS_SCHEMA).forEach(function (tableName) {
      const def = BMS_SCHEMA[tableName];
      const sheet = getTableSheet_(tableName);
      const headers = getTableHeaders_(sheet, def.headers);
      if (headers.length < def.headers.length) {
        throw new Error('Header count mismatch on ' + tableName);
      }
      for (let i = 0; i < def.headers.length; i++) {
        if (headers[i] !== def.headers[i]) {
          throw new Error(
            'Expected header "' + def.headers[i] + '" at index ' + i + ' on ' + tableName + ', got "' + headers[i] + '"'
          );
        }
      }
    });
  });

  runTest('Seeds: Stores, Roles, Permissions, Categories, Accounts populated', function () {
    if (getTableRecords_('Stores').length < 2) throw new Error('Expected at least 2 stores');
    if (getTableRecords_('Roles').length < 7) throw new Error('Expected 7 roles');
    if (getTableRecords_('Permissions').length < 70) throw new Error('Expected full role-module permission matrix');
    if (getTableRecords_('Accounts').length < 15) throw new Error('Expected Chart of Accounts seed');
  });

  runTest('ID Generator: Produces unique prefixed immutable IDs', function () {
    const id1 = generateId(BMS_CONFIG.ID_PREFIXES.ORDER);
    const id2 = generateId(BMS_CONFIG.ID_PREFIXES.ORDER);
    if (id1 === id2) throw new Error('Duplicate IDs generated');
    if (id1.indexOf('ORD-') !== 0) throw new Error('Invalid prefix: ' + id1);
  });

  runTest('IdempotencyService: Replays cached result without re-executing', function () {
    const key = 'TEST-IDEM-' + Utilities.getUuid();
    let counter = 0;
    const first = executeIdempotent(key, 'test.noop', 'test@local', function () {
      counter++;
      return {executedCount: counter};
    });
    const second = executeIdempotent(key, 'test.noop', 'test@local', function () {
      counter++;
      return {executedCount: counter};
    });
    if (first.replayed !== false || second.replayed !== true) {
      throw new Error('Expected first replayed=false and second replayed=true');
    }
    if (counter !== 1 || second.data.executedCount !== 1) {
      throw new Error('Idempotent callback executed more than once: ' + counter);
    }
  });

  runTest('AuthGuard: Owner passes Admin permission & unknown user rejected', function () {
    const ownerEmail = Session.getEffectiveUser().getEmail();
    if (ownerEmail) {
      const ctx = assertPermission(ownerEmail, 'Settings', 'approve', 'STR-01');
      if (!ctx.userId) throw new Error('Missing resolved userId');
    }
    let blocked = false;
    try {
      assertPermission('intruder@example.com', 'Settings', 'approve');
    } catch (e) {
      blocked = true;
    }
    if (!blocked) throw new Error('Expected unregistered user to be rejected');
  });

  runTest('AuditLogger: Writes immutable audit entry', function () {
    const auditId = logAudit('test@local', 'SystemTest', 'TEST-1', 'VERIFY', {v: 1}, {v: 2}, 'Phase 1 test');
    const row = findRowByKey_('Audit_Logs', 'Audit_ID', auditId);
    if (!row) throw new Error('Audit log row not found after append');
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 1 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 1 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase2Tests() {
  const results = [];
  const ownerEmail = Session.getEffectiveUser().getEmail() || 'admin@tasnimshoes.com';

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true});
    } catch (err) {
      results.push({
        name: name,
        passed: false,
        error: err && err.message ? err.message : String(err),
      });
    }
  }

  let shoeProductId = '';
  let bagProductId = '';
  const suffix = Utilities.getUuid().slice(0, 6).toUpperCase();

  runTest('Catalog: Shoes require Size + Color; Bags allow Color-only', function () {
    const shoeRes = saveProduct(ownerEmail, 'T2-PRD-SHOE-' + suffix, {
      Category_ID: 'CAT-HEELS',
      Product_Name: 'Test Block Heel ' + suffix,
      Default_Selling_Price: 2450,
    });
    shoeProductId = shoeRes.data.Product_ID;

    let rejectedNoSize = false;
    try {
      saveVariant(ownerEmail, 'T2-VAR-SHOE-NOSIZE-' + suffix, {
        Product_ID: shoeProductId,
        SKU: 'SH-NOSIZE-' + suffix,
        Color: 'Black',
        Size: '',
        Selling_Price: 2450,
      });
    } catch (e) {
      rejectedNoSize = true;
    }
    if (!rejectedNoSize) throw new Error('Expected Shoes variant without Size to be rejected');

    const bagRes = saveProduct(ownerEmail, 'T2-PRD-BAG-' + suffix, {
      Category_ID: 'CAT-TOTE',
      Product_Name: 'Test Structured Tote ' + suffix,
      Default_Selling_Price: 3200,
    });
    bagProductId = bagRes.data.Product_ID;

    const bagVar = saveVariant(ownerEmail, 'T2-VAR-BAG-' + suffix, {
      Product_ID: bagProductId,
      SKU: 'BG-TAN-' + suffix,
      Color: 'Tan',
      Size: '',
      Selling_Price: 3200,
    });
    if (bagVar.data.Size !== 'One Size') {
      throw new Error('Expected bag default size "One Size", got ' + bagVar.data.Size);
    }
  });

  runTest('Catalog: Unique SKU enforced across variants', function () {
    saveVariant(ownerEmail, 'T2-VAR-SHOE-1-' + suffix, {
      Product_ID: shoeProductId,
      SKU: 'SH-BLK-38-' + suffix,
      Color: 'Black',
      Size: '38',
      Selling_Price: 2450,
    });

    let blockedDup = false;
    try {
      saveVariant(ownerEmail, 'T2-VAR-SHOE-DUP-' + suffix, {
        Product_ID: shoeProductId,
        SKU: 'sh-blk-38-' + suffix,
        Color: 'Nude',
        Size: '39',
        Selling_Price: 2450,
      });
    } catch (e) {
      blockedDup = true;
    }
    if (!blockedDup) throw new Error('Expected duplicate SKU to fail');
  });

  runTest('Catalog: Soft deactivation cascades & direct delete blocked', function () {
    const res = deactivateProduct(ownerEmail, 'T2-DEACT-' + suffix, {
      Product_ID: shoeProductId,
      Cascade_Variants: true,
      Reason: 'Phase 2 automated test',
    });
    if (res.data.Is_Active !== false) throw new Error('Expected product Is_Active=false');

    let deleteBlocked = false;
    try {
      deleteProductOrVariant(ownerEmail, 'T2-DEL-' + suffix, {
        Entity_Type: 'Product',
        Entity_ID: shoeProductId,
      });
    } catch (e) {
      deleteBlocked = true;
    }
    if (!deleteBlocked) throw new Error('Expected direct deletion to be blocked');
  });

  runTest('Customer: Phone normalization, duplicate guard & history lookup', function () {
    const rawNum = '017' + String(Math.floor(10000000 + Math.random() * 89999999));
    const cust = saveCustomer(ownerEmail, 'T2-CUS-1-' + suffix, {
      Customer_Name: 'Tasnim Test Customer',
      Phone: '+88' + rawNum,
      Address: 'House 10, Road 4, Dhanmondi',
      District: 'Dhaka',
      Area: 'Dhanmondi',
    });
    if (cust.data.Phone !== rawNum) {
      throw new Error('Expected normalized phone ' + rawNum + ', got ' + cust.data.Phone);
    }

    let dupBlocked = false;
    try {
      saveCustomer(ownerEmail, 'T2-CUS-DUP-' + suffix, {
        Customer_Name: 'Duplicate Customer',
        Phone: rawNum,
        Address: 'Somewhere',
        District: 'Dhaka',
        Area: 'Banani',
      });
    } catch (e) {
      dupBlocked = true;
    }
    if (!dupBlocked) throw new Error('Expected duplicate customer phone to be rejected');

    const lookup = lookupCustomerByPhone(ownerEmail, rawNum);
    if (!lookup.found || lookup.customer.Customer_ID !== cust.data.Customer_ID) {
      throw new Error('Expected phone lookup to find created customer');
    }
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 2 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 2 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase3Tests() {
  const results = [];
  const ownerEmail = Session.getEffectiveUser().getEmail() || 'admin@tasnimshoes.com';

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true});
    } catch (err) {
      results.push({
        name: name,
        passed: false,
        error: err && err.message ? err.message : String(err),
      });
    }
  }

  const suffix = Utilities.getUuid().slice(0, 6).toUpperCase();
  let variantId = '';
  let supplierId = '';
  let purchaseId = '';
  let transferId = '';

  runTest('Purchase & Partial/Full Receipt: Business-wide WAC & historical unit cost preserved', function () {
    const prod = saveProduct(ownerEmail, 'T3-PRD-' + suffix, {
      Category_ID: 'CAT-HEELS',
      Product_Name: 'Test Stiletto ' + suffix,
      Default_Selling_Price: 3500,
    });
    const varRes = saveVariant(ownerEmail, 'T3-VAR-' + suffix, {
      Product_ID: prod.data.Product_ID,
      SKU: 'SH-STIL-' + suffix,
      Color: 'Rose Gold',
      Size: '37',
      Selling_Price: 3500,
    });
    variantId = varRes.data.Variant_ID;

    const sup = saveSupplier(ownerEmail, 'T3-SUP-' + suffix, {
      Supplier_Name: 'Dhaka Footwear Factory ' + suffix,
      Phone: '01811223344',
    });
    supplierId = sup.data.Supplier_ID;

    // Create PO 1: 10 units @ 1000 + 200 additional expense => landed 1020/unit
    const po1 = createPurchase(ownerEmail, 'T3-PO1-' + suffix, {
      Supplier_ID: supplierId,
      Receiving_Store_ID: 'STR-01',
      Additional_Expense: 200,
      Paid_Amount: 5000,
      items: [{Variant_ID: variantId, Ordered_Qty: 10, Unit_Cost: 1000}],
    });
    purchaseId = po1.data.purchase.Purchase_ID;
    const poItemId = po1.data.items[0].Purchase_Item_ID;

    // Partial receipt of 4 units
    const rcp1 = receivePurchase(ownerEmail, 'T3-RCP1-' + suffix, {
      Purchase_ID: purchaseId,
      items: [{Purchase_Item_ID: poItemId, Quantity_Received: 4}],
    });
    if (rcp1.data.Receipt_Status !== 'Partially Received') {
      throw new Error('Expected Partially Received, got ' + rcp1.data.Receipt_Status);
    }
    if (rcp1.data.wacUpdates[0].New_WAC !== 1020) {
      throw new Error('Expected WAC 1020, got ' + rcp1.data.wacUpdates[0].New_WAC);
    }

    // Second receipt of remaining 6 units
    const rcp2 = receivePurchase(ownerEmail, 'T3-RCP2-' + suffix, {
      Purchase_ID: purchaseId,
      items: [{Purchase_Item_ID: poItemId, Quantity_Received: 6}],
    });
    if (rcp2.data.Receipt_Status !== 'Received') {
      throw new Error('Expected Received status on completion');
    }

    // PO 2 at STR-02: 10 units @ 1500 (no extra expense) => business-wide WAC = (10*1020 + 10*1500)/20 = 1260
    const po2 = createPurchase(ownerEmail, 'T3-PO2-' + suffix, {
      Supplier_ID: supplierId,
      Receiving_Store_ID: 'STR-02',
      Additional_Expense: 0,
      items: [{Variant_ID: variantId, Ordered_Qty: 10, Unit_Cost: 1500}],
    });
    const rcp3 = receivePurchase(ownerEmail, 'T3-RCP3-' + suffix, {
      Purchase_ID: po2.data.purchase.Purchase_ID,
      items: [{Purchase_Item_ID: po2.data.items[0].Purchase_Item_ID, Quantity_Received: 10}],
    });
    if (rcp3.data.wacUpdates[0].New_WAC !== 1260) {
      throw new Error('Expected business-wide WAC 1260, got ' + rcp3.data.wacUpdates[0].New_WAC);
    }
  });

  runTest('Transfers: In-transit isolation until destination receiving confirmation', function () {
    const trfRes = createAndDispatchTransfer(ownerEmail, 'T3-TRF-OUT-' + suffix, {
      Source_Store_ID: 'STR-01',
      Destination_Store_ID: 'STR-02',
      Notes: 'Rebalance stock to branch',
      items: [{Variant_ID: variantId, Quantity: 3}],
    });
    transferId = trfRes.data.transfer.Transfer_ID;

    const srcBalBefore = findBalanceRow_('STR-01', variantId).record;
    const dstBalBefore = findBalanceRow_('STR-02', variantId).record;
    if (Number(srcBalBefore.Available_Stock) !== 7 || Number(srcBalBefore.In_Transit_Stock) !== 3) {
      throw new Error('Expected STR-01 Available=7 & In_Transit=3 after dispatch');
    }
    if (Number(dstBalBefore.Available_Stock) !== 10) {
      throw new Error('Expected STR-02 stock unchanged (10) before receipt');
    }

    receiveTransfer(ownerEmail, 'T3-TRF-IN-' + suffix, {
      Transfer_ID: transferId,
    });

    const srcBalAfter = findBalanceRow_('STR-01', variantId).record;
    const dstBalAfter = findBalanceRow_('STR-02', variantId).record;
    if (Number(srcBalAfter.In_Transit_Stock) !== 0 || Number(dstBalAfter.Available_Stock) !== 13) {
      throw new Error('Expected STR-01 In_Transit=0 and STR-02 Available=13 after receipt');
    }
  });

  runTest('Inventory Guard: Rejects negative available stock on over-transfer', function () {
    let blocked = false;
    try {
      createAndDispatchTransfer(ownerEmail, 'T3-TRF-FAIL-' + suffix, {
        Source_Store_ID: 'STR-01',
        Destination_Store_ID: 'STR-02',
        items: [{Variant_ID: variantId, Quantity: 999}],
      });
    } catch (e) {
      blocked = true;
    }
    if (!blocked) throw new Error('Expected over-transfer beyond available stock to fail');
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 3 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 3 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase4Tests() {
  const results = [];
  const ownerEmail = Session.getEffectiveUser().getEmail() || 'admin@tasnimshoes.com';

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true});
    } catch (err) {
      results.push({
        name: name,
        passed: false,
        error: err && err.message ? err.message : String(err),
      });
    }
  }

  const suffix = Utilities.getUuid().slice(0, 6).toUpperCase();
  let variantId = '';
  let sku = 'SH-P4-' + suffix;
  let customerId = '';
  let orderId1 = '';
  let orderId2 = '';

  runTest('Order Creation & Stock Reservation: Reserves Available_Stock at Fulfillment Store', function () {
    const prod = saveProduct(ownerEmail, 'T4-PRD-' + suffix, {
      Category_ID: 'CAT-HEELS',
      Product_Name: 'Test Sandal ' + suffix,
      Default_Selling_Price: 1800,
    });
    const varRes = saveVariant(ownerEmail, 'T4-VAR-' + suffix, {
      Product_ID: prod.data.Product_ID,
      SKU: sku,
      Color: 'Beige',
      Size: '38',
      Selling_Price: 1800,
    });
    variantId = varRes.data.Variant_ID;

    recordStockAdjustment(ownerEmail, 'T4-ADJ-' + suffix, {
      Store_ID: 'STR-01',
      Variant_ID: variantId,
      Adjustment_Type: 'Opening',
      Quantity: 10,
      Reason: 'Phase 4 test seed stock',
    });

    const cust = saveCustomer(ownerEmail, 'T4-CUS-' + suffix, {
      Customer_Name: 'Phase 4 Buyer ' + suffix,
      Phone: '019' + String(Math.floor(10000000 + Math.random() * 89999999)),
      Address: 'House 22, Banani',
      District: 'Dhaka',
      Area: 'Banani',
    });
    customerId = cust.data.Customer_ID;

    const ord = createOrder(ownerEmail, 'T4-ORD1-' + suffix, {
      Customer_ID: customerId,
      Order_Source: 'Facebook',
      Fulfillment_Store_ID: 'STR-01',
      Order_Discount: 100,
      Packaging_Charge: 30,
      Shipping_Charge: 70,
      items: [{Variant_ID: variantId, Quantity: 4, Selling_Price: 1800, Line_Discount: 0}],
    });
    orderId1 = ord.data.order.Order_ID;
    if (ord.data.order.Grand_Total !== 7200) {
      throw new Error('Expected Grand_Total 7200, got ' + ord.data.order.Grand_Total);
    }

    const bal = findBalanceRow_('STR-01', variantId).record;
    if (Number(bal.Physical_Stock) !== 10 || Number(bal.Reserved_Stock) !== 4 || Number(bal.Available_Stock) !== 6) {
      throw new Error('Expected Physical=10, Reserved=4, Available=6 after order creation');
    }
  });

  runTest('Order Guard: Rejects order exceeding store Available_Stock', function () {
    let rejected = false;
    try {
      createOrder(ownerEmail, 'T4-ORD-FAIL-' + suffix, {
        Customer_ID: customerId,
        Order_Source: 'Website',
        Fulfillment_Store_ID: 'STR-01',
        items: [{Variant_ID: variantId, Quantity: 7}],
      });
    } catch (e) {
      rejected = true;
    }
    if (!rejected) throw new Error('Expected insufficient stock order creation to fail');
  });

  runTest('Pre-Dispatch Edit & Cancellation: Adjusts & releases Stock_Reservations cleanly', function () {
    const ord2 = createOrder(ownerEmail, 'T4-ORD2-' + suffix, {
      Customer_ID: customerId,
      Order_Source: 'Website',
      Fulfillment_Store_ID: 'STR-01',
      items: [{Variant_ID: variantId, Quantity: 2}],
    });
    orderId2 = ord2.data.order.Order_ID;

    // Edit quantity 2 -> 3
    editOrder(ownerEmail, 'T4-EDIT2-' + suffix, {
      Order_ID: orderId2,
      items: [{Variant_ID: variantId, Quantity: 3}],
      Reason: 'Customer added 1 unit',
    });
    let bal = findBalanceRow_('STR-01', variantId).record;
    if (Number(bal.Reserved_Stock) !== 7 || Number(bal.Available_Stock) !== 3) {
      throw new Error('Expected Reserved=7 & Available=3 after pre-dispatch edit');
    }

    // Cancel order 2 -> releases 3 units back
    updateOrderStatus(ownerEmail, 'T4-CANCEL2-' + suffix, {
      Order_ID: orderId2,
      To_Status: 'Canceled',
      Reason: 'Customer changed mind before dispatch',
    });
    bal = findBalanceRow_('STR-01', variantId).record;
    if (Number(bal.Reserved_Stock) !== 4 || Number(bal.Available_Stock) !== 6) {
      throw new Error('Expected Reserved=4 & Available=6 after cancellation release');
    }
  });

  runTest('Dispatch & Post-Dispatch Audit Guard: Reduces Physical/Reserved into Courier & locks direct edits', function () {
    updateOrderStatus(ownerEmail, 'T4-DISP1-' + suffix, {
      Order_ID: orderId1,
      To_Status: 'Dispatched',
      Reason: 'Handed to Steadfast',
    });

    const bal = findBalanceRow_('STR-01', variantId).record;
    if (Number(bal.Physical_Stock) !== 6 || Number(bal.Reserved_Stock) !== 0 || Number(bal.Courier_Stock) !== 4) {
      throw new Error('Expected Physical=6, Reserved=0, Courier=4 after dispatch');
    }

    let blockedWithoutReason = false;
    try {
      editOrder(ownerEmail, 'T4-LOCK-FAIL-' + suffix, {
        Order_ID: orderId1,
        Notes: 'Silent edit attempt',
      });
    } catch (e) {
      blockedWithoutReason = true;
    }
    if (!blockedWithoutReason) throw new Error('Expected post-dispatch edit without Reason to fail');

    const audited = editOrder(ownerEmail, 'T4-LOCK-OK-' + suffix, {
      Order_ID: orderId1,
      Notes: 'Updated delivery instruction',
      Reason: 'Customer requested call before arrival',
    });
    if (!audited.data.lockedEdit) {
      throw new Error('Expected lockedEdit flag on post-dispatch audited edit');
    }
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 4 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 4 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase5Tests() {
  const results = [];
  const ownerEmail = Session.getActiveUser().getEmail() || 'admin@tasnimshoes.com';
  const suffix = String(Date.now()).slice(-5);

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true, detail: 'OK'});
    } catch (e) {
      results.push({name: name, passed: false, detail: e && e.message ? e.message : String(e)});
    }
  }

  let variantId = '';
  let replacementVariantId = '';
  let customerId = '';
  let orderId = '';
  let orderItemId = '';
  let deliveryId = '';
  let returnId = '';

  runTest('Delivery Confirmation: Partial delivery moves Courier_Stock without restoring Available_Stock', function () {
    const prod = saveProduct(ownerEmail, 'T5-PRD-' + suffix, {
      Category_ID: 'CAT-FLATS',
      Product_Name: 'Test Loafers ' + suffix,
      Default_Selling_Price: 1500,
    });
    const varA = saveVariant(ownerEmail, 'T5-VARA-' + suffix, {
      Product_ID: prod.data.Product_ID,
      SKU: 'T5-LOAF-' + suffix + '-38',
      Color: 'Tan',
      Size: '38',
      Selling_Price: 1500,
    });
    const varB = saveVariant(ownerEmail, 'T5-VARB-' + suffix, {
      Product_ID: prod.data.Product_ID,
      SKU: 'T5-LOAF-' + suffix + '-39',
      Color: 'Tan',
      Size: '39',
      Selling_Price: 1500,
    });
    variantId = varA.data.Variant_ID;
    replacementVariantId = varB.data.Variant_ID;

    recordStockAdjustment(ownerEmail, 'T5-ADJA-' + suffix, {
      Store_ID: 'STR-01',
      Variant_ID: variantId,
      Adjustment_Type: 'Opening',
      Quantity: 6,
      Reason: 'Phase 5 seed stock A',
    });
    recordStockAdjustment(ownerEmail, 'T5-ADJB-' + suffix, {
      Store_ID: 'STR-02',
      Variant_ID: replacementVariantId,
      Adjustment_Type: 'Opening',
      Quantity: 4,
      Reason: 'Phase 5 seed stock B at Store 2',
    });

    const cust = saveCustomer(ownerEmail, 'T5-CUS-' + suffix, {
      Customer_Name: 'Phase 5 Buyer ' + suffix,
      Phone: '016' + String(Math.floor(10000000 + Math.random() * 89999999)),
      Address: 'Road 11, Dhanmondi',
      District: 'Dhaka',
      Area: 'Dhanmondi',
    });
    customerId = cust.data.Customer_ID;

    const ord = createOrder(ownerEmail, 'T5-ORD-' + suffix, {
      Customer_ID: customerId,
      Order_Source: 'Facebook',
      Fulfillment_Store_ID: 'STR-01',
      items: [{Variant_ID: variantId, Quantity: 4, Selling_Price: 1500, Line_Discount: 0}],
    });
    orderId = ord.data.order.Order_ID;
    orderItemId = ord.data.items[0].Order_Item_ID;

    updateOrderStatus(ownerEmail, 'T5-DISP-' + suffix, {
      Order_ID: orderId,
      To_Status: 'Dispatched',
      Reason: 'Dispatched for delivery test',
    });

    const delRes = confirmDelivery(ownerEmail, 'T5-DEL-' + suffix, {
      Order_ID: orderId,
      Notes: 'Customer kept 2 and returned 2',
      items: [{Order_Item_ID: orderItemId, Delivered_Qty: 2, Returned_Qty: 2}],
    });
    deliveryId = delRes.data.delivery.Delivery_ID;

    if (delRes.data.orderStatus !== 'Partially Delivered') {
      throw new Error('Expected Partially Delivered, got ' + delRes.data.orderStatus);
    }

    const bal = findBalanceRow_('STR-01', variantId).record;
    if (
      Number(bal.Physical_Stock) !== 2 ||
      Number(bal.Available_Stock) !== 2 ||
      Number(bal.Courier_Stock) !== 0 ||
      Number(bal.Returned_Awaiting_Inspection) !== 2
    ) {
      throw new Error(
        'Unexpected STR-01 balances after partial delivery: ' + JSON.stringify(bal)
      );
    }
  });

  runTest('Physical Return & Inspection: Separates Sellable -> Available_Stock vs Damaged -> Damaged_Stock', function () {
    const recSell = receivePhysicalReturn(ownerEmail, 'T5-REC1-' + suffix, {
      Order_ID: orderId,
      Delivery_ID: deliveryId,
      Receiving_Store_ID: 'STR-02',
      Notes: 'First returned unit dropped at Store 2',
      items: [{Order_Item_ID: orderItemId, Quantity: 1, Condition: 'Minor Box Damage'}],
    });
    returnId = recSell.data.ret.Return_ID;

    const inspSell = inspectReturn(ownerEmail, 'T5-INSP1-' + suffix, {
      Return_ID: returnId,
      Notes: 'Box scuffed, shoe sellable',
      items: [
        {
          Return_Item_ID: recSell.data.items[0].Return_Item_ID,
          Condition: 'Minor Box Damage',
          Inspection_Result: 'Sellable',
        },
      ],
    });
    if (inspSell.data.ret.Status !== 'Inspected') {
      throw new Error('Expected Return Status Inspected for sellable unit');
    }

    const recDmg = receivePhysicalReturn(ownerEmail, 'T5-REC2-' + suffix, {
      Order_ID: orderId,
      Delivery_ID: deliveryId,
      Receiving_Store_ID: 'STR-02',
      Notes: 'Second returned unit dropped at Store 2',
      items: [{Order_Item_ID: orderItemId, Quantity: 1, Condition: 'Defective'}],
    });

    inspectReturn(ownerEmail, 'T5-INSP2-' + suffix, {
      Return_ID: recDmg.data.ret.Return_ID,
      Notes: 'Heel scuffed — quarantine to Damaged_Stock',
      items: [
        {
          Return_Item_ID: recDmg.data.items[0].Return_Item_ID,
          Condition: 'Defective',
          Inspection_Result: 'Damaged/Unsellable',
        },
      ],
    });

    const bal1 = findBalanceRow_('STR-01', variantId).record;
    const bal2 = findBalanceRow_('STR-02', variantId).record;
    if (Number(bal1.Returned_Awaiting_Inspection) !== 0) {
      throw new Error('Expected STR-01 Returned_Awaiting_Inspection = 0');
    }
    if (
      Number(bal2.Physical_Stock) !== 1 ||
      Number(bal2.Available_Stock) !== 1 ||
      Number(bal2.Damaged_Stock) !== 1
    ) {
      throw new Error(
        'Expected STR-02 Available=1 and Damaged=1 after split inspection, got ' +
          JSON.stringify(bal2)
      );
    }
  });

  runTest('Linked Exchange: Creates independent replacement order with own reservation & dispatch', function () {
    const excRes = createExchange(ownerEmail, 'T5-EXC-' + suffix, {
      Original_Order_ID: orderId,
      Return_ID: returnId,
      Fulfillment_Store_ID: 'STR-02',
      Returned_Credit_Amount: 3000,
      Notes: 'Exchange size 38 -> 39 from Store 2',
      items: [{Variant_ID: replacementVariantId, Quantity: 2, Selling_Price: 1500, Line_Discount: 0}],
    });
    const repOrd = excRes.data.replacementOrder;
    if (!repOrd.Is_Exchange_Order || repOrd.Original_Order_ID !== orderId) {
      throw new Error('Expected Is_Exchange_Order=TRUE and Original_Order_ID=' + orderId);
    }

    let bal2 = findBalanceRow_('STR-02', replacementVariantId).record;
    if (Number(bal2.Reserved_Stock) !== 2 || Number(bal2.Available_Stock) !== 2) {
      throw new Error('Expected independent reservation of 2 units at STR-02');
    }

    updateOrderStatus(ownerEmail, 'T5-EXC-DISP-' + suffix, {
      Order_ID: repOrd.Order_ID,
      To_Status: 'Dispatched',
      Reason: 'Replacement order dispatched',
    });
    bal2 = findBalanceRow_('STR-02', replacementVariantId).record;
    if (Number(bal2.Physical_Stock) !== 2 || Number(bal2.Courier_Stock) !== 2) {
      throw new Error('Expected independent dispatch Courier_Stock=2 at STR-02');
    }
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 5 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 5 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase6Tests() {
  const results = [];
  const ownerEmail = Session.getActiveUser().getEmail() || 'admin@tasnimshoes.com';
  const suffix = String(Date.now()).slice(-5);

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true, detail: 'OK'});
    } catch (e) {
      results.push({name: name, passed: false, detail: e && e.message ? e.message : String(e)});
    }
  }

  let variantId = '';
  let customerId = '';
  let orderId1 = '';
  let orderId2 = '';
  let orderId3 = '';

  const mockTransport = function (method, path, bodyObj) {
    if (method === 'POST' && path === '/create_order') {
      return {
        status: 200,
        message: 'Consignment has been created successfully.',
        consignment: {
          consignment_id: 900001 + Number(suffix),
          invoice: bodyObj.invoice,
          tracking_code: 'SF-TRK-' + suffix,
          status: 'in_review',
          cod_amount: bodyObj.cod_amount,
        },
      };
    }
    if (method === 'POST' && path === '/create_order/bulk-order') {
      const items = (bodyObj && bodyObj.data) || [];
      return items.map(function (it, idx) {
        if (it.invoice === orderId3) {
          return {
            invoice: it.invoice,
            status: 'error',
            message: 'Simulated carrier rejection for test',
          };
        }
        return {
          invoice: it.invoice,
          consignment_id: 910000 + idx + Number(suffix),
          tracking_code: 'SF-BLK-' + idx + '-' + suffix,
          status: 'in_review',
        };
      });
    }
    if (method === 'GET' && path.indexOf('/status_by_cid/') === 0) {
      return {
        status: 200,
        delivery_status: 'cancelled_approval_pending',
      };
    }
    throw new Error('Unexpected transport call: ' + method + ' ' + path);
  };

  runTest('Single Courier Booking & Duplicate Prevention: Stores parcel ID and blocks double booking', function () {
    const prod = saveProduct(ownerEmail, 'T6-PRD-' + suffix, {
      Category_ID: 'CAT-TOTE',
      Product_Name: 'Test Tote ' + suffix,
      Default_Selling_Price: 2200,
    });
    const varRes = saveVariant(ownerEmail, 'T6-VAR-' + suffix, {
      Product_ID: prod.data.Product_ID,
      SKU: 'T6-TOTE-' + suffix,
      Color: 'Black',
      Selling_Price: 2200,
    });
    variantId = varRes.data.Variant_ID;

    recordStockAdjustment(ownerEmail, 'T6-ADJ-' + suffix, {
      Store_ID: 'STR-01',
      Variant_ID: variantId,
      Adjustment_Type: 'Opening',
      Quantity: 10,
      Reason: 'Phase 6 seed stock',
    });

    const cust = saveCustomer(ownerEmail, 'T6-CUS-' + suffix, {
      Customer_Name: 'Phase 6 Buyer ' + suffix,
      Phone: '018' + String(Math.floor(10000000 + Math.random() * 89999999)),
      Address: 'House 8, Uttara Sector 7',
      District: 'Dhaka',
      Area: 'Uttara',
    });
    customerId = cust.data.Customer_ID;

    orderId1 = createOrder(ownerEmail, 'T6-ORD1-' + suffix, {
      Customer_ID: customerId,
      Order_Source: 'Facebook',
      Fulfillment_Store_ID: 'STR-01',
      items: [{Variant_ID: variantId, Quantity: 1}],
    }).data.order.Order_ID;
    orderId2 = createOrder(ownerEmail, 'T6-ORD2-' + suffix, {
      Customer_ID: customerId,
      Order_Source: 'Website',
      Fulfillment_Store_ID: 'STR-01',
      items: [{Variant_ID: variantId, Quantity: 1}],
    }).data.order.Order_ID;
    orderId3 = createOrder(ownerEmail, 'T6-ORD3-' + suffix, {
      Customer_ID: customerId,
      Order_Source: 'Website',
      Fulfillment_Store_ID: 'STR-01',
      items: [{Variant_ID: variantId, Quantity: 1}],
    }).data.order.Order_ID;

    const singleRes = bookSingleOrder(ownerEmail, 'T6-BKS1-' + suffix, {
      Order_ID: orderId1,
      _transportOverride: mockTransport,
    });
    if (!singleRes.data.booking.Steadfast_Consignment_ID) {
      throw new Error('Expected Steadfast_Consignment_ID after booking');
    }

    let dupBlocked = false;
    try {
      bookSingleOrder(ownerEmail, 'T6-BKS1-DUP-' + suffix, {
        Order_ID: orderId1,
        _transportOverride: mockTransport,
      });
    } catch (e) {
      dupBlocked = true;
    }
    if (!dupBlocked) throw new Error('Expected duplicate booking to be blocked');
  });

  runTest('Bulk Booking Isolation: Independently separates succeeded & failed orders', function () {
    // Pass orderId1 (duplicate), orderId2 (valid), and orderId3 (carrier rejection)
    const bulkRes = bookBulkOrders(ownerEmail, 'T6-BULK-' + suffix, {
      Order_IDs: [orderId1, orderId2, orderId3],
      _transportOverride: mockTransport,
    });
    if (bulkRes.data.succeeded.length !== 1 || bulkRes.data.succeeded[0].Order_ID !== orderId2) {
      throw new Error('Expected only ' + orderId2 + ' in succeeded: ' + JSON.stringify(bulkRes.data));
    }
    if (bulkRes.data.failed.length !== 2) {
      throw new Error('Expected 2 isolated failures (duplicate + rejected): ' + JSON.stringify(bulkRes.data.failed));
    }
  });

  runTest('Tracking Sync & Status Isolation: Logs return tracking without mutating internal Order_Status or stock', function () {
    const syncRes = syncTrackingStatuses(ownerEmail, 'T6-SYNC-' + suffix, {
      Order_IDs: [orderId1],
      _transportOverride: mockTransport,
    });
    if (syncRes.data.syncedCount !== 1 || syncRes.data.updated[0].Courier_Status !== 'cancelled_approval_pending') {
      throw new Error('Unexpected tracking sync result: ' + JSON.stringify(syncRes.data));
    }

    const ord = findRowByKey_('Orders', 'Order_ID', orderId1).record;
    if (ord.Order_Status !== 'Confirmed') {
      throw new Error('Courier status sync must NOT overwrite internal Order_Status (got ' + ord.Order_Status + ')');
    }
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 6 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 6 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase7Tests() {
  const ownerEmail = Session.getActiveUser().getEmail() || 'admin@tasnimshoes.com';
  const results = [];
  const suffix = String(Date.now()).slice(-5);

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true});
    } catch (err) {
      results.push({name: name, passed: false, error: err && err.message ? err.message : String(err)});
    }
  }

  let orderId1 = '';
  let orderId2 = '';
  let paymentRecordId = '';
  const steadfastPaymentId = 'SFC-TEST-' + suffix;
  let mockMode = 'initial';

  const mockTransport = function (method, path) {
    if (method === 'GET' && path === '/payments/' + encodeURIComponent(steadfastPaymentId)) {
      const isUpdated = mockMode === 'updated';
      return {
        status: 1,
        message: 'Fetched successfully!',
        payment: {
          payment_id: steadfastPaymentId,
          status_label: isUpdated ? 'paid' : 'ready',
          created_at: '2026-12-06 10:00:00',
          paid_at: isUpdated ? '2026-12-06 12:00:00' : null,
          consignments: [
            {
              consignment_id: 95001 + Number(suffix),
              invoice: orderId1,
              cod_amount: 2200,
              delivery_charge: 80,
              return_charge: 0,
              other_charge: isUpdated ? 20 : 0,
            },
            {
              consignment_id: 95002 + Number(suffix),
              invoice: 'EXT-UNKNOWN-' + suffix,
              cod_amount: 1500,
              delivery_charge: 60,
              return_charge: 40,
              other_charge: 0,
            },
          ],
        },
      };
    }
    throw new Error('Unexpected transport call: ' + method + ' ' + path);
  };

  runTest('Payment Sync & Order Matching: Matches Order_ID, separates Unmatched, updates Order financials', function () {
    const prod = saveProduct(ownerEmail, 'T7-PRD-' + suffix, {
      Category_ID: 'CAT-TOTE',
      Product_Name: 'Test Bag ' + suffix,
      Default_Selling_Price: 2200,
    });
    const varRes = saveVariant(ownerEmail, 'T7-VAR-' + suffix, {
      Product_ID: prod.data.Product_ID,
      SKU: 'T7-BAG-' + suffix,
      Color: 'Tan',
      Selling_Price: 2200,
    });
    recordStockAdjustment(ownerEmail, 'T7-ADJ-' + suffix, {
      Store_ID: 'STR-01',
      Variant_ID: varRes.data.Variant_ID,
      Adjustment_Type: 'Opening',
      Quantity: 10,
      Reason: 'Phase 7 seed',
    });
    const cust = saveCustomer(ownerEmail, 'T7-CUS-' + suffix, {
      Customer_Name: 'Phase 7 Buyer ' + suffix,
      Phone: '019' + String(Math.floor(10000000 + Math.random() * 89999999)),
      Address: 'Road 11, Banani',
      District: 'Dhaka',
      Area: 'Banani',
    });
    orderId1 = createOrder(ownerEmail, 'T7-ORD1-' + suffix, {
      Customer_ID: cust.data.Customer_ID,
      Order_Source: 'Website',
      Fulfillment_Store_ID: 'STR-01',
      items: [{Variant_ID: varRes.data.Variant_ID, Quantity: 1}],
    }).data.order.Order_ID;
    orderId2 = createOrder(ownerEmail, 'T7-ORD2-' + suffix, {
      Customer_ID: cust.data.Customer_ID,
      Order_Source: 'Website',
      Fulfillment_Store_ID: 'STR-01',
      items: [{Variant_ID: varRes.data.Variant_ID, Quantity: 1}],
    }).data.order.Order_ID;

    const sync1 = syncCourierPaymentById(ownerEmail, 'T7-SYN1-' + suffix, {
      Steadfast_Payment_ID: steadfastPaymentId,
      _transportOverride: mockTransport,
    }).data;

    paymentRecordId = sync1.payment.Payment_Record_ID;
    if (sync1.matchedOrders.length !== 1 || sync1.unmatchedOrders.length !== 1) {
      throw new Error('Expected 1 matched and 1 unmatched order: ' + JSON.stringify(sync1));
    }
    const ord1 = findRowByKey_('Orders', 'Order_ID', orderId1).record;
    if (Number(ord1.Courier_Net_Payable) !== 2120 || String(ord1.Steadfast_Payment_ID) !== steadfastPaymentId) {
      throw new Error('Orders payment fields not updated properly: ' + JSON.stringify(ord1));
    }
  });

  runTest('Re-fetch Change Detection & Duplicate Prevention: No duplicate rows on same Payment_ID', function () {
    const refetchSame = syncCourierPaymentById(ownerEmail, 'T7-SYN2-' + suffix, {
      Steadfast_Payment_ID: steadfastPaymentId,
      _transportOverride: mockTransport,
    }).data;
    if (refetchSame.hasChanges !== false) {
      throw new Error('Expected hasChanges=false when payload unchanged');
    }

    mockMode = 'updated';
    const refetchChanged = syncCourierPaymentById(ownerEmail, 'T7-SYN3-' + suffix, {
      Steadfast_Payment_ID: steadfastPaymentId,
      _transportOverride: mockTransport,
    }).data;
    if (refetchChanged.hasChanges !== true) {
      throw new Error('Expected hasChanges=true when status/deductions changed');
    }

    const payHeaders = getTableRecords_('Courier_Payments').filter(function (r) {
      return String(r.record.Steadfast_Payment_ID) === steadfastPaymentId;
    });
    const payOrders = getTableRecords_('Courier_Payment_Orders').filter(function (r) {
      return String(r.record.Steadfast_Payment_ID) === steadfastPaymentId;
    });
    if (payHeaders.length !== 1 || payOrders.length !== 2) {
      throw new Error('Duplicate rows created on re-fetch: headers=' + payHeaders.length + ', lines=' + payOrders.length);
    }
  });

  runTest('Manual Adjustments & Unmatched Resolution: Requires reason & updates reconciled totals', function () {
    let blockedEmptyReason = false;
    try {
      addCourierPaymentAdjustment(ownerEmail, 'T7-ADJ-ERR-' + suffix, {
        Payment_Record_ID: paymentRecordId,
        Order_ID: orderId1,
        Amount: -50,
        Reason: '',
      });
    } catch (e) {
      blockedEmptyReason = true;
    }
    if (!blockedEmptyReason) throw new Error('Expected mandatory Reason guard on adjustment');

    addCourierPaymentAdjustment(ownerEmail, 'T7-ADJ-OK-' + suffix, {
      Payment_Record_ID: paymentRecordId,
      Order_ID: orderId1,
      Amount: -20,
      Adjustment_Type: 'Short_Payout',
      Reason: 'Steadfast COD fee difference verified',
    });

    const detail = getCourierPaymentDetail(ownerEmail, paymentRecordId);
    const unmatchedLine = detail.orders.filter(function (o) {
      return String(o.Match_Status) === 'Unmatched';
    })[0];
    resolveUnmatchedPaymentOrder(ownerEmail, 'T7-RES-' + suffix, {
      Payment_Order_ID: unmatchedLine.Payment_Order_ID,
      Order_ID: orderId2,
      Reason: 'Matched external invoice typo to ' + orderId2,
    });

    const updatedPay = findRowByKey_('Courier_Payments', 'Payment_Record_ID', paymentRecordId).record;
    if (Number(updatedPay.Matched_Count) !== 2 || Number(updatedPay.Unmatched_Count) !== 0) {
      throw new Error('Expected Matched_Count=2, Unmatched_Count=0 after resolution');
    }
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 7 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 7 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase8Tests() {
  const ownerEmail = Session.getActiveUser().getEmail() || 'admin@tasnimshoes.com';
  const results = [];
  const suffix = String(Date.now()).slice(-5);

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true});
    } catch (err) {
      results.push({name: name, passed: false, error: err && err.message ? err.message : String(err)});
    }
  }

  let orderId = '';
  let purchaseId = '';

  runTest('Double-Entry Balance Guard: Rejects unbalanced manual journal entry', function () {
    let blocked = false;
    try {
      createManualJournalEntry(ownerEmail, 'T8-UNBAL-' + suffix, {
        Description: 'Should fail unbalanced check',
        lines: [
          {Account_Code: '1020', Debit: 500, Credit: 0},
          {Account_Code: '3010', Debit: 0, Credit: 400},
        ],
      });
    } catch (e) {
      blocked = true;
    }
    if (!blocked) throw new Error('Expected unbalanced manual journal to be rejected');
  });

  runTest('Delivered-Only COGS, Courier De-duplication & Exact Order Profit Formula', function () {
    const prod = saveProduct(ownerEmail, 'T8-PRD-' + suffix, {
      Category_ID: 'CAT-HEELS',
      Product_Name: 'Test Heel ' + suffix,
      Default_Selling_Price: 1800,
    });
    const varRes = saveVariant(ownerEmail, 'T8-VAR-' + suffix, {
      Product_ID: prod.data.Product_ID,
      SKU: 'T8-HEEL-' + suffix,
      Color: 'Rose',
      Size: '38',
      Selling_Price: 1800,
    });
    const sup = saveSupplier(ownerEmail, 'T8-SUP-' + suffix, {
      Supplier_Name: 'Phase 8 Vendor ' + suffix,
    });
    const po = createPurchase(ownerEmail, 'T8-PO-' + suffix, {
      Supplier_ID: sup.data.Supplier_ID,
      Receiving_Store_ID: 'STR-01',
      items: [{Variant_ID: varRes.data.Variant_ID, Ordered_Qty: 4, Unit_Cost: 1000}],
    });
    purchaseId = po.data.purchase.Purchase_ID;
    receivePurchase(ownerEmail, 'T8-RCP-' + suffix, {
      Purchase_ID: purchaseId,
      items: [{Purchase_Item_ID: po.data.items[0].Purchase_Item_ID, Quantity_Received: 4}],
    });

    const cust = saveCustomer(ownerEmail, 'T8-CUS-' + suffix, {
      Customer_Name: 'Phase 8 Buyer ' + suffix,
      Phone: '015' + String(Math.floor(10000000 + Math.random() * 89999999)),
      Address: 'Gulshan 2',
      District: 'Dhaka',
      Area: 'Gulshan',
    });
    const ord = createOrder(ownerEmail, 'T8-ORD-' + suffix, {
      Customer_ID: cust.data.Customer_ID,
      Order_Source: 'Website',
      Fulfillment_Store_ID: 'STR-01',
      Packaging_Charge: 50,
      items: [{Variant_ID: varRes.data.Variant_ID, Quantity: 2, Selling_Price: 1800}],
    });
    orderId = ord.data.order.Order_ID;
    const oiId = ord.data.items[0].Order_Item_ID;

    updateOrderStatus(ownerEmail, 'T8-DISP-' + suffix, {
      Order_ID: orderId,
      To_Status: 'Dispatched',
      Reason: 'Dispatch for accounting test',
    });

    const del = confirmDelivery(ownerEmail, 'T8-DEL-' + suffix, {
      Order_ID: orderId,
      Notes: '1 delivered, 1 returned',
      items: [{Order_Item_ID: oiId, Delivered_Qty: 1, Returned_Qty: 1}],
    });

    // Verify COGS journal reflects ONLY Delivered_Qty = 1 (cost = 1000, not 2000)
    const delJrn = findActiveJournalByRef_('Delivery', del.data.delivery.Delivery_ID);
    if (!delJrn) throw new Error('Expected automated Delivery journal to be posted');
    const cogsLines = getTableRecords_('Journal_Lines').filter(function (l) {
      return (
        String(l.record.Journal_ID) === String(delJrn.record.Journal_ID) &&
        String(l.record.Account_ID) === 'ACC-5010'
      );
    });
    if (cogsLines.length !== 1 || Number(cogsLines[0].record.Debit) !== 1000) {
      throw new Error('Expected Delivered-only COGS of 1000, got ' + JSON.stringify(cogsLines));
    }

    // Sync paid courier settlement and verify profit = 1720 - 1000 - 50 = 670
    const sfPayId = 'SFC-T8-' + suffix;
    syncCourierPaymentById(ownerEmail, 'T8-PAY-' + suffix, {
      Steadfast_Payment_ID: sfPayId,
      _transportOverride: function () {
        return {
          status: 1,
          payment: {
            payment_id: sfPayId,
            status_label: 'paid',
            paid_at: '2026-12-06 14:00:00',
            consignments: [
              {
                consignment_id: 98001 + Number(suffix),
                invoice: orderId,
                cod_amount: 1800,
                delivery_charge: 80,
                return_charge: 0,
                other_charge: 0,
              },
            ],
          },
        };
      },
    });

    // Running syncOperationalJournals again must NOT duplicate existing automated journals
    const dupSync = syncOperationalJournals(ownerEmail, 'T8-DUP-' + suffix).data;
    if (
      dupSync.postedReceipts !== 0 ||
      dupSync.postedDeliveries !== 0 ||
      dupSync.postedCourierSettlements !== 0
    ) {
      throw new Error('Expected zero duplicate operational postings: ' + JSON.stringify(dupSync));
    }

    const rep = getAccountingReports(ownerEmail, {});
    const ordProfit = rep.orderProfitability.find(function (o) {
      return String(o.Order_ID) === orderId;
    });
    if (!ordProfit || Number(ordProfit.Profit) !== 670) {
      throw new Error('Expected exact Profit 670 (1720 - 1000 - 50), got ' + JSON.stringify(ordProfit));
    }
  });

  runTest('Expenses, Supplier Payment, Equity, Journal Reversal & Balance Sheet Equilibrium', function () {
    const exp = recordExpense(ownerEmail, 'T8-EXP-' + suffix, {
      Store_ID: 'STR-01',
      Category: 'Marketing',
      Amount: 300,
      Payment_Account_ID: 'ACC-1020',
      Description: 'Facebook boost campaign ' + suffix,
    }).data;
    if (!exp.expense.Journal_ID) throw new Error('Expected Expense to link Journal_ID');

    recordSupplierPayment(ownerEmail, 'T8-SPP-' + suffix, {
      Purchase_ID: purchaseId,
      Amount: 1500,
      Payment_Account_ID: 'ACC-1020',
      Notes: 'Partial vendor settlement',
    });

    recordOwnerEquityTransaction(ownerEmail, 'T8-INV-' + suffix, {
      Transaction_Type: 'Investment',
      Amount: 5000,
      Cash_Bank_Account_ID: 'ACC-1020',
      Description: 'Owner capital top-up',
    });

    reverseJournalEntry(ownerEmail, 'T8-REV-' + suffix, {
      Journal_ID: exp.journal.Journal_ID,
      Reason: 'Duplicate ad charge reversed',
    });

    const reports = getAccountingReports(ownerEmail, {});
    if (!reports.trialBalanced) {
      throw new Error('Trial Balance out of balance: Dr=' + reports.totalTrialDebit + ', Cr=' + reports.totalTrialCredit);
    }
    if (!reports.balanceSheet.isBalanced) {
      throw new Error(
        'Balance Sheet out of balance: Assets=' +
          reports.balanceSheet.totalAssets +
          ', L+E=' +
          reports.balanceSheet.totalLiabilitiesAndEquity
      );
    }
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 8 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 8 test failures: ' + JSON.stringify(failed));
  }
  return results;
}

function runPhase9Tests() {
  const ownerEmail = Session.getActiveUser().getEmail() || 'admin@tasnimshoes.com';
  const results = [];
  const suffix = String(Date.now()).slice(-5);

  function runTest(name, fn) {
    try {
      fn();
      results.push({name: name, passed: true});
    } catch (err) {
      results.push({name: name, passed: false, error: err && err.message ? err.message : String(err)});
    }
  }

  let empId = '';
  const salesEmail = 'sales.' + suffix + '@tasnimshoes.com';

  runTest('Employee Creation, Login Provisioning & Store-Scope Authorization', function () {
    const created = saveEmployee(ownerEmail, 'T9-EMP-' + suffix, {
      Full_Name: 'Nusrat Jahan ' + suffix,
      Phone: '014' + String(Math.floor(10000000 + Math.random() * 89999999)),
      Email: salesEmail,
      Primary_Store_ID: 'STR-02',
      Role_ID: 'ROL-SALES',
      Base_Salary: 18000,
      Join_Date: '2026-12-01',
      Status: 'Active',
    }).data;

    empId = created.employee.Employee_ID;
    if (!created.user || created.user.Login_Email !== salesEmail || created.user.Active_Store_ID !== 'STR-02') {
      throw new Error('Expected linked Users record scoped to STR-02');
    }

    // Store-2 Salesperson must be blocked from mutating Store-1 Orders
    let blockedCrossStore = false;
    try {
      assertPermission(salesEmail, 'Orders', 'create', 'STR-01');
    } catch (e) {
      blockedCrossStore = true;
    }
    if (!blockedCrossStore) {
      throw new Error('Expected Store-2 scoped Salesperson to be blocked from STR-01');
    }

    // Store-2 Salesperson must succeed on STR-02
    assertPermission(salesEmail, 'Orders', 'create', 'STR-02');
  });

  runTest('Configurable Role Permissions & Attendance Duplicate Prevention', function () {
    saveRolePermission(ownerEmail, 'T9-PERM-' + suffix, {
      Role_ID: 'ROL-SALES',
      Module: 'Employees',
      Can_View: true,
      Can_Create: false,
      Can_Edit: false,
      Can_Edit_Locked: false,
      Can_Approve: false,
      Scope_All_Stores: false,
      Reason: 'Allow sales staff to view their directory entry',
    });
    assertPermission(salesEmail, 'Employees', 'view');

    const att = recordAttendance(ownerEmail, 'T9-ATT1-' + suffix, {
      Employee_ID: empId,
      Store_ID: 'STR-02',
      Date: '2026-12-06',
      Status: 'Present',
      Check_In: '10:02',
      Check_Out: '20:15',
      Notes: 'Morning shift',
    }).data;
    if (att.Status !== 'Present') throw new Error('Expected Present attendance row');

    let blockedDup = false;
    try {
      recordAttendance(ownerEmail, 'T9-ATT-DUP-' + suffix, {
        Employee_ID: empId,
        Store_ID: 'STR-02',
        Date: '2026-12-06',
        Status: 'Late',
      });
    } catch (e) {
      blockedDup = true;
    }
    if (!blockedDup) throw new Error('Expected duplicate (Employee_ID, Date) attendance to fail');
  });

  runTest('Salary Advances, Payroll Deduction, Pending Settlement & Accounting Balance', function () {
    const adv = recordSalaryAdvance(ownerEmail, 'T9-ADV-' + suffix, {
      Employee_ID: empId,
      Amount: 4000,
      Payment_Account_ID: 'ACC-1020',
      Month_Key: '2026-12',
      Notes: 'Mid-month advance',
    }).data;
    if (Number(adv.outstandingAdvance) !== 4000) {
      throw new Error('Expected outstanding advance 4000, got ' + adv.outstandingAdvance);
    }

    // Verify excessive advance deduction is blocked
    let blockedOverDeduct = false;
    try {
      processMonthlySalary(ownerEmail, 'T9-SAL-ERR-' + suffix, {
        Employee_ID: empId,
        Month_Key: '2026-12',
        Base_Amount: 18000,
        Bonus: 1000,
        Advance_Deducted: 6000,
        Payment_Status: 'Paid',
        Payment_Account_ID: 'ACC-1020',
      });
    } catch (e) {
      blockedOverDeduct = true;
    }
    if (!blockedOverDeduct) throw new Error('Expected over-deduction of advance to be rejected');

    // Valid payroll with 4000 advance recovery and Net_Paid = 15000
    const sal = processMonthlySalary(ownerEmail, 'T9-SAL-OK-' + suffix, {
      Employee_ID: empId,
      Month_Key: '2026-12',
      Base_Amount: 18000,
      Bonus: 1000,
      Advance_Deducted: 4000,
      Payment_Status: 'Paid',
      Payment_Account_ID: 'ACC-1020',
    }).data;
    if (Number(sal.salary.Net_Paid) !== 15000 || Number(sal.outstandingAdvance) !== 0) {
      throw new Error('Unexpected net pay / remaining advance: ' + JSON.stringify(sal));
    }

    // Pending payroll followed by settlement
    const pend = processMonthlySalary(ownerEmail, 'T9-SAL-PND-' + suffix, {
      Employee_ID: empId,
      Month_Key: '2027-01',
      Base_Amount: 18000,
      Bonus: 0,
      Advance_Deducted: 0,
      Payment_Status: 'Pending',
    }).data;
    const paidPend = payPendingSalary(ownerEmail, 'T9-SAL-SET-' + suffix, {
      Salary_ID: pend.salary.Salary_ID,
      Payment_Account_ID: 'ACC-1020',
    }).data;
    if (paidPend.Payment_Status !== 'Paid') {
      throw new Error('Expected Pending salary to transition to Paid');
    }

    const reports = getAccountingReports(ownerEmail, {});
    if (!reports.trialBalanced || !reports.balanceSheet.isBalanced) {
      throw new Error('Accounting out of balance after payroll postings');
    }

    const summary = getEmployeeActivityAndSecuritySummary(ownerEmail, {Employee_ID: empId});
    if (!summary.activityHistory || summary.activityHistory.length < 3) {
      throw new Error('Expected unified Audit_Logs activity history for employee');
    }
  });

  const failed = results.filter(function (r) {
    return !r.passed;
  });
  Logger.log('Phase 9 Test Results (%s/%s passed): %s', results.length - failed.length, results.length, JSON.stringify(results));
  if (failed.length > 0) {
    throw new Error('Phase 9 test failures: ' + JSON.stringify(failed));
  }
  return results;
}


