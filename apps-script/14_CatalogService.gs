/**
 * 14_CatalogService.gs
 * Phase 2: Product, Category, and Variant management for Women's Shoes & Bags.
 * Enforces Shoes (Color + Size) vs Bags (Color-only) rules, global SKU uniqueness,
 * soft deactivation instead of deleting historical records, and store-wise stock inspection.
 */

function saveCategory(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Category_ID);
  assertPermission(actorEmail, 'Products', isEdit ? 'edit' : 'create');

  const name = String((payload && payload.Category_Name) || '').trim();
  const productType = String((payload && payload.Product_Type) || '').trim();
  if (!name) throw new Error('Category_Name is required.');
  if (BMS_CONFIG.PRODUCT_TYPES.indexOf(productType) === -1) {
    throw new Error('Product_Type must be "Shoes" or "Bags".');
  }

  const requiresSize =
    payload && payload.Requires_Size !== undefined
      ? isTruthy_(payload.Requires_Size)
      : productType === 'Shoes';
  const isActive =
    payload && payload.Is_Active !== undefined ? isTruthy_(payload.Is_Active) : true;

  return executeIdempotent(idempotencyKey, 'catalog.saveCategory', actorEmail, function () {
    if (isEdit) {
      const existing = findRowByKey_('Categories', 'Category_ID', payload.Category_ID);
      if (!existing) throw new Error('Category not found: ' + payload.Category_ID);

      const patch = {
        Category_Name: name,
        Product_Type: productType,
        Requires_Size: requiresSize,
        Is_Active: isActive,
      };
      updateRowByIndex_('Categories', existing.rowIndex, patch);
      const after = Object.assign({}, existing.record, patch);
      logAudit(actorEmail, 'Category', existing.record.Category_ID, 'UPDATE', existing.record, after, 'Category updated');
      return after;
    }

    const categoryId = generateId(BMS_CONFIG.ID_PREFIXES.CATEGORY);
    const record = {
      Category_ID: categoryId,
      Category_Name: name,
      Product_Type: productType,
      Requires_Size: requiresSize,
      Is_Active: isActive,
    };
    appendRowObject_('Categories', record);
    logAudit(actorEmail, 'Category', categoryId, 'CREATE', null, record, 'Category created');
    return record;
  });
}

function saveProduct(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Product_ID);
  assertPermission(actorEmail, 'Products', isEdit ? 'edit' : 'create');

  const categoryId = String((payload && payload.Category_ID) || '').trim();
  const productName = String((payload && payload.Product_Name) || '').trim();
  const brandLine = String((payload && payload.Brand_Line) || '').trim();
  const price = Number(payload && payload.Default_Selling_Price);
  const imageUrl = String((payload && payload.Image_URL) || '').trim();
  const description = String((payload && payload.Description) || '').trim();
  const isActive =
    payload && payload.Is_Active !== undefined ? isTruthy_(payload.Is_Active) : true;

  if (!categoryId) throw new Error('Category_ID is required.');
  if (!productName) throw new Error('Product_Name is required.');
  if (Number.isNaN(price) || price < 0) {
    throw new Error('Default_Selling_Price must be a non-negative number.');
  }

  const categoryRow = findRowByKey_('Categories', 'Category_ID', categoryId);
  if (!categoryRow) throw new Error('Category not found: ' + categoryId);
  if (!isTruthy_(categoryRow.record.Is_Active)) {
    throw new Error('Cannot assign product to an inactive category.');
  }

  return executeIdempotent(idempotencyKey, 'catalog.saveProduct', actorEmail, function () {
    if (isEdit) {
      const existing = findRowByKey_('Products', 'Product_ID', payload.Product_ID);
      if (!existing) throw new Error('Product not found: ' + payload.Product_ID);

      const patch = {
        Category_ID: categoryId,
        Product_Name: productName,
        Brand_Line: brandLine,
        Default_Selling_Price: price,
        Image_URL: imageUrl,
        Description: description,
        Is_Active: isActive,
      };
      updateRowByIndex_('Products', existing.rowIndex, patch);
      const after = Object.assign({}, existing.record, patch);
      logAudit(actorEmail, 'Product', existing.record.Product_ID, 'UPDATE', existing.record, after, 'Product updated');
      return after;
    }

    const productId = generateId(BMS_CONFIG.ID_PREFIXES.PRODUCT);
    const record = {
      Product_ID: productId,
      Category_ID: categoryId,
      Product_Name: productName,
      Brand_Line: brandLine,
      Default_Selling_Price: price,
      Image_URL: imageUrl,
      Description: description,
      Is_Active: isActive,
      Has_Transactions: false,
      Created_At: nowIsoString(),
    };
    appendRowObject_('Products', record);
    logAudit(actorEmail, 'Product', productId, 'CREATE', null, record, 'Product created');
    return record;
  });
}

function saveVariant(actorEmail, idempotencyKey, payload) {
  const isEdit = Boolean(payload && payload.Variant_ID);
  assertPermission(actorEmail, 'Products', isEdit ? 'edit' : 'create');

  const productId = String((payload && payload.Product_ID) || '').trim();
  const sku = String((payload && payload.SKU) || '').trim().toUpperCase();
  const color = String((payload && payload.Color) || '').trim();
  let size = String((payload && payload.Size) || '').trim();
  const sellingPrice = Number(payload && payload.Selling_Price);
  const reorderLevel =
    payload && payload.Reorder_Level !== undefined && payload.Reorder_Level !== ''
      ? Number(payload.Reorder_Level)
      : 5;
  const imageUrl = String((payload && payload.Image_URL) || '').trim();
  const isActive =
    payload && payload.Is_Active !== undefined ? isTruthy_(payload.Is_Active) : true;

  if (!productId) throw new Error('Product_ID is required.');
  if (!sku) throw new Error('SKU is required and must be unique.');
  if (!color) throw new Error('Color is required for every variant.');
  if (Number.isNaN(sellingPrice) || sellingPrice < 0) {
    throw new Error('Selling_Price must be a non-negative number.');
  }
  if (Number.isNaN(reorderLevel) || reorderLevel < 0) {
    throw new Error('Reorder_Level must be >= 0.');
  }

  const productRow = findRowByKey_('Products', 'Product_ID', productId);
  if (!productRow) throw new Error('Parent product not found: ' + productId);

  const categoryRow = findRowByKey_('Categories', 'Category_ID', productRow.record.Category_ID);
  const requiresSize = categoryRow ? isTruthy_(categoryRow.record.Requires_Size) : true;
  if (requiresSize && !size) {
    throw new Error(
      'Size is required for category "' +
        (categoryRow ? categoryRow.record.Category_Name : 'Shoes') +
        '".'
    );
  }
  if (!requiresSize && !size) {
    size = 'One Size';
  }

  return executeIdempotent(idempotencyKey, 'catalog.saveVariant', actorEmail, function () {
    const allVariants = getTableRecords_('Variants');
    const duplicateSku = allVariants.find(function (v) {
      const sameSku = String(v.record.SKU || '').trim().toUpperCase() === sku;
      const isDifferentRow = !isEdit || v.record.Variant_ID !== payload.Variant_ID;
      return sameSku && isDifferentRow;
    });
    if (duplicateSku) {
      throw new Error('Duplicate SKU "' + sku + '" is already assigned to variant ' + duplicateSku.record.Variant_ID + '.');
    }

    if (isEdit) {
      const existing = allVariants.find(function (v) {
        return v.record.Variant_ID === payload.Variant_ID;
      });
      if (!existing) throw new Error('Variant not found: ' + payload.Variant_ID);

      // Weighted_Avg_Cost is system-managed via Purchase Receipts only
      const patch = {
        Product_ID: productId,
        SKU: sku,
        Color: color,
        Size: size,
        Selling_Price: sellingPrice,
        Reorder_Level: reorderLevel,
        Image_URL: imageUrl,
        Is_Active: isActive,
      };
      updateRowByIndex_('Variants', existing.rowIndex, patch);
      const after = Object.assign({}, existing.record, patch);
      logAudit(actorEmail, 'Variant', existing.record.Variant_ID, 'UPDATE', existing.record, after, 'Variant updated');
      return after;
    }

    const variantId = generateId(BMS_CONFIG.ID_PREFIXES.VARIANT);
    const record = {
      Variant_ID: variantId,
      Product_ID: productId,
      SKU: sku,
      Color: color,
      Size: size,
      Selling_Price: sellingPrice,
      Weighted_Avg_Cost: 0,
      Reorder_Level: reorderLevel,
      Image_URL: imageUrl,
      Is_Active: isActive,
    };
    appendRowObject_('Variants', record);
    logAudit(actorEmail, 'Variant', variantId, 'CREATE', null, record, 'Variant created');
    return record;
  });
}

function deactivateProduct(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Products', 'edit');
  const productId = String((payload && payload.Product_ID) || '').trim();
  const reason = String((payload && payload.Reason) || 'Deactivated by user').trim();
  const cascadeVariants =
    payload && payload.Cascade_Variants !== undefined
      ? isTruthy_(payload.Cascade_Variants)
      : true;

  if (!productId) throw new Error('Product_ID is required.');

  return executeIdempotent(idempotencyKey, 'catalog.deactivateProduct', actorEmail, function () {
    const existing = findRowByKey_('Products', 'Product_ID', productId);
    if (!existing) throw new Error('Product not found: ' + productId);

    updateRowByIndex_('Products', existing.rowIndex, {Is_Active: false});
    const deactivatedVariants = [];

    if (cascadeVariants) {
      const variants = getTableRecords_('Variants');
      variants.forEach(function (v) {
        if (v.record.Product_ID === productId && isTruthy_(v.record.Is_Active)) {
          updateRowByIndex_('Variants', v.rowIndex, {Is_Active: false});
          deactivatedVariants.push(v.record.Variant_ID);
        }
      });
    }

    logAudit(
      actorEmail,
      'Product',
      productId,
      'DEACTIVATE',
      existing.record,
      {Is_Active: false, deactivatedVariants: deactivatedVariants},
      reason
    );

    return {
      Product_ID: productId,
      Is_Active: false,
      deactivatedVariants: deactivatedVariants,
    };
  });
}

function deactivateVariant(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Products', 'edit');
  const variantId = String((payload && payload.Variant_ID) || '').trim();
  const reason = String((payload && payload.Reason) || 'Deactivated by user').trim();
  if (!variantId) throw new Error('Variant_ID is required.');

  return executeIdempotent(idempotencyKey, 'catalog.deactivateVariant', actorEmail, function () {
    const existing = findRowByKey_('Variants', 'Variant_ID', variantId);
    if (!existing) throw new Error('Variant not found: ' + variantId);

    updateRowByIndex_('Variants', existing.rowIndex, {Is_Active: false});
    logAudit(actorEmail, 'Variant', variantId, 'DEACTIVATE', existing.record, {Is_Active: false}, reason);
    return {Variant_ID: variantId, Is_Active: false};
  });
}

function deleteProductOrVariant(actorEmail, idempotencyKey, payload) {
  assertPermission(actorEmail, 'Products', 'edit');
  const entityType = String((payload && payload.Entity_Type) || '').trim();
  const entityId = String((payload && payload.Entity_ID) || '').trim();
  if (!entityId || (entityType !== 'Product' && entityType !== 'Variant')) {
    throw new Error('Entity_Type ("Product" or "Variant") and Entity_ID are required.');
  }

  return executeIdempotent(idempotencyKey, 'catalog.deleteEntity', actorEmail, function () {
    if (entityType === 'Product') {
      const prod = findRowByKey_('Products', 'Product_ID', entityId);
      if (!prod) throw new Error('Product not found: ' + entityId);

      const childVariants = getTableRecords_('Variants').filter(function (v) {
        return v.record.Product_ID === entityId;
      });
      const variantIds = childVariants.map(function (v) {
        return v.record.Variant_ID;
      });

      if (isTruthy_(prod.record.Has_Transactions) || hasAnyHistoricalTransactions_(entityId, variantIds)) {
        throw new Error(
          'Cannot delete Product "' +
            prod.record.Product_Name +
            '" because it has historical transactions. Deactivate it instead.'
        );
      }

      throw new Error(
        'Direct row deletion is disabled for audit safety. Use deactivateProduct() to set Is_Active = FALSE.'
      );
    }

    const variant = findRowByKey_('Variants', 'Variant_ID', entityId);
    if (!variant) throw new Error('Variant not found: ' + entityId);
    if (hasAnyHistoricalTransactions_(variant.record.Product_ID, [entityId])) {
      throw new Error(
        'Cannot delete Variant "' +
          variant.record.SKU +
          '" because it has historical transactions. Deactivate it instead.'
      );
    }

    throw new Error(
      'Direct row deletion is disabled for audit safety. Use deactivateVariant() to set Is_Active = FALSE.'
    );
  });
}

function hasAnyHistoricalTransactions_(productId, variantIds) {
  const purchaseItems = getTableRecords_('Purchase_Items');
  if (
    purchaseItems.some(function (pi) {
      return variantIds.indexOf(pi.record.Variant_ID) !== -1;
    })
  ) {
    return true;
  }

  const orderItems = getTableRecords_('Order_Items');
  if (
    orderItems.some(function (oi) {
      return (
        oi.record.Product_ID === productId ||
        variantIds.indexOf(oi.record.Variant_ID) !== -1
      );
    })
  ) {
    return true;
  }

  const movements = getTableRecords_('Stock_Movements');
  if (
    movements.some(function (m) {
      return variantIds.indexOf(m.record.Variant_ID) !== -1;
    })
  ) {
    return true;
  }

  return false;
}

function getProductDetailsWithStockAndHistory(actorEmail, productId) {
  assertPermission(actorEmail, 'Products', 'view');
  const prod = findRowByKey_('Products', 'Product_ID', productId);
  if (!prod) throw new Error('Product not found: ' + productId);

  const category = findRowByKey_('Categories', 'Category_ID', prod.record.Category_ID);
  const variants = getTableRecords_('Variants')
    .filter(function (v) {
      return v.record.Product_ID === productId;
    })
    .map(function (v) {
      return v.record;
    });

  const variantIds = variants.map(function (v) {
    return v.Variant_ID;
  });

  const balances = getTableRecords_('Inventory_Balances')
    .filter(function (b) {
      return variantIds.indexOf(b.record.Variant_ID) !== -1;
    })
    .map(function (b) {
      return b.record;
    });

  const purchaseHistory = getTableRecords_('Purchase_Items')
    .filter(function (pi) {
      return variantIds.indexOf(pi.record.Variant_ID) !== -1;
    })
    .map(function (pi) {
      return pi.record;
    });

  const salesHistory = getTableRecords_('Order_Items')
    .filter(function (oi) {
      return (
        oi.record.Product_ID === productId ||
        variantIds.indexOf(oi.record.Variant_ID) !== -1
      );
    })
    .map(function (oi) {
      return oi.record;
    });

  return {
    product: prod.record,
    category: category ? category.record : null,
    variants: variants,
    storeBalances: balances,
    purchaseHistory: purchaseHistory,
    salesHistory: salesHistory,
  };
}
