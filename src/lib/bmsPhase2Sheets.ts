import {
  appendSheetRow,
  getSheetRows,
  updateSheetRow,
} from './googleSheetsApi';

export interface BmsStore {
  rowNumber: number;
  Store_ID: string;
  Store_Name: string;
  Store_Code: string;
}

export interface BmsCategory {
  rowNumber: number;
  Category_ID: string;
  Category_Name: string;
  Product_Type: 'Shoes' | 'Bags' | string;
  Requires_Size: boolean;
  Is_Active: boolean;
}

export interface BmsProduct {
  rowNumber: number;
  Product_ID: string;
  Category_ID: string;
  Product_Name: string;
  Brand_Line: string;
  Default_Selling_Price: number;
  Image_URL: string;
  Description: string;
  Is_Active: boolean;
  Has_Transactions: boolean;
  Created_At: string;
}

export interface BmsVariant {
  rowNumber: number;
  Variant_ID: string;
  Product_ID: string;
  SKU: string;
  Color: string;
  Size: string;
  Selling_Price: number;
  Weighted_Avg_Cost: number;
  Reorder_Level: number;
  Image_URL: string;
  Is_Active: boolean;
}

export interface BmsCustomer {
  rowNumber: number;
  Customer_ID: string;
  Customer_Name: string;
  Phone: string;
  Alt_Phone: string;
  Address: string;
  District: string;
  Area: string;
  Notes: string;
  Created_At: string;
}

export interface BmsInventoryBalance {
  Balance_ID: string;
  Store_ID: string;
  Variant_ID: string;
  Physical_Stock: number;
  Reserved_Stock: number;
  Available_Stock: number;
  Courier_Stock: number;
}

export interface BmsPurchaseHistoryRow {
  Purchase_Item_ID: string;
  Purchase_ID: string;
  Variant_ID: string;
  Ordered_Qty: number;
  Received_Qty: number;
  Unit_Cost: number;
  Landed_Unit_Cost: number;
}

export interface BmsOrderHistoryRow {
  Order_ID: string;
  Customer_ID: string;
  Order_Source: string;
  Fulfillment_Store_ID: string;
  Order_Date: string;
  Order_Status: string;
  Grand_Total: number;
}

export interface BmsOrderItemHistoryRow {
  Order_Item_ID: string;
  Order_ID: string;
  Product_ID: string;
  Variant_ID: string;
  SKU: string;
  Quantity: number;
  Selling_Price: number;
  Subtotal: number;
  Delivered_Qty: number;
  Returned_Qty: number;
}

export interface BmsPhase2Dataset {
  stores: BmsStore[];
  categories: BmsCategory[];
  products: BmsProduct[];
  variants: BmsVariant[];
  customers: BmsCustomer[];
  balances: BmsInventoryBalance[];
  purchaseItems: BmsPurchaseHistoryRow[];
  orders: BmsOrderHistoryRow[];
  orderItems: BmsOrderItemHistoryRow[];
}

function asBool(val: string | undefined): boolean {
  return String(val ?? '').trim().toUpperCase() === 'TRUE';
}

function asNum(val: string | undefined): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

export function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 13 && digits.startsWith('8801')) return digits.slice(2);
  if (digits.length === 14 && digits.startsWith('008801')) return digits.slice(4);
  if (digits.length === 10 && digits.startsWith('1')) return `0${digits}`;
  return digits;
}

export function generateBmsId(prefix: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}

export async function loadBmsPhase2Dataset(
  token: string,
  masterSpreadsheetId: string,
  inventorySpreadsheetId?: string,
  ordersSpreadsheetId?: string
): Promise<BmsPhase2Dataset> {
  const [storesRes, catRes, prodRes, varRes, custRes] = await Promise.all([
    getSheetRows(token, masterSpreadsheetId, 'Stores'),
    getSheetRows(token, masterSpreadsheetId, 'Categories'),
    getSheetRows(token, masterSpreadsheetId, 'Products'),
    getSheetRows(token, masterSpreadsheetId, 'Variants'),
    getSheetRows(token, masterSpreadsheetId, 'Customers'),
  ]);

  let balances: BmsInventoryBalance[] = [];
  let purchaseItems: BmsPurchaseHistoryRow[] = [];
  if (inventorySpreadsheetId) {
    const [balRes, piRes] = await Promise.all([
      getSheetRows(token, inventorySpreadsheetId, 'Inventory_Balances').catch(() => ({rows: []})),
      getSheetRows(token, inventorySpreadsheetId, 'Purchase_Items').catch(() => ({rows: []})),
    ]);
    balances = balRes.rows.map((r) => ({
      Balance_ID: r.values.Balance_ID ?? '',
      Store_ID: r.values.Store_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Physical_Stock: asNum(r.values.Physical_Stock),
      Reserved_Stock: asNum(r.values.Reserved_Stock),
      Available_Stock: asNum(r.values.Available_Stock),
      Courier_Stock: asNum(r.values.Courier_Stock),
    }));
    purchaseItems = piRes.rows.map((r) => ({
      Purchase_Item_ID: r.values.Purchase_Item_ID ?? '',
      Purchase_ID: r.values.Purchase_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      Ordered_Qty: asNum(r.values.Ordered_Qty),
      Received_Qty: asNum(r.values.Received_Qty),
      Unit_Cost: asNum(r.values.Unit_Cost),
      Landed_Unit_Cost: asNum(r.values.Landed_Unit_Cost),
    }));
  }

  let orders: BmsOrderHistoryRow[] = [];
  let orderItems: BmsOrderItemHistoryRow[] = [];
  if (ordersSpreadsheetId) {
    const [ordRes, oiRes] = await Promise.all([
      getSheetRows(token, ordersSpreadsheetId, 'Orders').catch(() => ({rows: []})),
      getSheetRows(token, ordersSpreadsheetId, 'Order_Items').catch(() => ({rows: []})),
    ]);
    orders = ordRes.rows.map((r) => ({
      Order_ID: r.values.Order_ID ?? '',
      Customer_ID: r.values.Customer_ID ?? '',
      Order_Source: r.values.Order_Source ?? '',
      Fulfillment_Store_ID: r.values.Fulfillment_Store_ID ?? '',
      Order_Date: r.values.Order_Date ?? '',
      Order_Status: r.values.Order_Status ?? '',
      Grand_Total: asNum(r.values.Grand_Total),
    }));
    orderItems = oiRes.rows.map((r) => ({
      Order_Item_ID: r.values.Order_Item_ID ?? '',
      Order_ID: r.values.Order_ID ?? '',
      Product_ID: r.values.Product_ID ?? '',
      Variant_ID: r.values.Variant_ID ?? '',
      SKU: r.values.SKU ?? '',
      Quantity: asNum(r.values.Quantity),
      Selling_Price: asNum(r.values.Selling_Price),
      Subtotal: asNum(r.values.Subtotal),
      Delivered_Qty: asNum(r.values.Delivered_Qty),
      Returned_Qty: asNum(r.values.Returned_Qty),
    }));
  }

  return {
    stores: storesRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Store_ID: r.values.Store_ID ?? '',
      Store_Name: r.values.Store_Name ?? '',
      Store_Code: r.values.Store_Code ?? '',
    })),
    categories: catRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Category_ID: r.values.Category_ID ?? '',
      Category_Name: r.values.Category_Name ?? '',
      Product_Type: r.values.Product_Type ?? 'Shoes',
      Requires_Size: asBool(r.values.Requires_Size),
      Is_Active: asBool(r.values.Is_Active),
    })),
    products: prodRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Product_ID: r.values.Product_ID ?? '',
      Category_ID: r.values.Category_ID ?? '',
      Product_Name: r.values.Product_Name ?? '',
      Brand_Line: r.values.Brand_Line ?? '',
      Default_Selling_Price: asNum(r.values.Default_Selling_Price),
      Image_URL: r.values.Image_URL ?? '',
      Description: r.values.Description ?? '',
      Is_Active: asBool(r.values.Is_Active),
      Has_Transactions: asBool(r.values.Has_Transactions),
      Created_At: r.values.Created_At ?? '',
    })),
    variants: varRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Variant_ID: r.values.Variant_ID ?? '',
      Product_ID: r.values.Product_ID ?? '',
      SKU: r.values.SKU ?? '',
      Color: r.values.Color ?? '',
      Size: r.values.Size ?? '',
      Selling_Price: asNum(r.values.Selling_Price),
      Weighted_Avg_Cost: asNum(r.values.Weighted_Avg_Cost),
      Reorder_Level: asNum(r.values.Reorder_Level),
      Image_URL: r.values.Image_URL ?? '',
      Is_Active: asBool(r.values.Is_Active),
    })),
    customers: custRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Customer_ID: r.values.Customer_ID ?? '',
      Customer_Name: r.values.Customer_Name ?? '',
      Phone: r.values.Phone ?? '',
      Alt_Phone: r.values.Alt_Phone ?? '',
      Address: r.values.Address ?? '',
      District: r.values.District ?? '',
      Area: r.values.Area ?? '',
      Notes: r.values.Notes ?? '',
      Created_At: r.values.Created_At ?? '',
    })),
    balances,
    purchaseItems,
    orders,
    orderItems,
  };
}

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

const CUSTOMER_HEADERS = [
  'Customer_ID',
  'Customer_Name',
  'Phone',
  'Alt_Phone',
  'Address',
  'District',
  'Area',
  'Notes',
  'Created_At',
];

export async function saveBmsProductToSheet(
  token: string,
  masterSpreadsheetId: string,
  values: Record<string, string>,
  existingRowNumber?: number
) {
  if (existingRowNumber) {
    return updateSheetRow(
      token,
      masterSpreadsheetId,
      'Products',
      existingRowNumber,
      PRODUCT_HEADERS,
      values
    );
  }
  return appendSheetRow(
    token,
    masterSpreadsheetId,
    'Products',
    PRODUCT_HEADERS,
    values
  );
}

export async function saveBmsVariantToSheet(
  token: string,
  masterSpreadsheetId: string,
  values: Record<string, string>,
  existingRowNumber?: number
) {
  if (existingRowNumber) {
    return updateSheetRow(
      token,
      masterSpreadsheetId,
      'Variants',
      existingRowNumber,
      VARIANT_HEADERS,
      values
    );
  }
  return appendSheetRow(
    token,
    masterSpreadsheetId,
    'Variants',
    VARIANT_HEADERS,
    values
  );
}

export async function saveBmsCustomerToSheet(
  token: string,
  masterSpreadsheetId: string,
  values: Record<string, string>,
  existingRowNumber?: number
) {
  if (existingRowNumber) {
    return updateSheetRow(
      token,
      masterSpreadsheetId,
      'Customers',
      existingRowNumber,
      CUSTOMER_HEADERS,
      values
    );
  }
  return appendSheetRow(
    token,
    masterSpreadsheetId,
    'Customers',
    CUSTOMER_HEADERS,
    values
  );
}
