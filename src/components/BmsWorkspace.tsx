import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Banknote,
  BookOpen,
  Boxes,
  Database,
  Layers,
  Package,
  PackageCheck,
  ShoppingBag,
  ShoppingCart,
  Truck,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import {getAccessToken} from '../lib/googleAuth';
import {type BmsWorkbookKey} from '../lib/bmsPhase1Provisioner';
import {
  loadBmsPhase2Dataset,
  type BmsPhase2Dataset,
  type BmsProduct,
} from '../lib/bmsPhase2Sheets';
import {
  loadBmsPhase3Dataset,
  type BmsPhase3Dataset,
} from '../lib/bmsPhase3Sheets';
import {
  loadBmsPhase4Dataset,
  type BmsPhase4Dataset,
} from '../lib/bmsPhase4Sheets';
import {
  loadBmsPhase5Dataset,
  type BmsPhase5Dataset,
} from '../lib/bmsPhase5Sheets';
import {
  loadBmsPhase6Dataset,
  type BmsPhase6Dataset,
  type CourierBookOrderInput,
} from '../lib/bmsPhase6Sheets';
import {
  loadBmsPhase7Dataset,
  type BmsPhase7Dataset,
} from '../lib/bmsPhase7Sheets';
import {
  loadBmsPhase8Dataset,
  type BmsPhase8Dataset,
} from '../lib/bmsPhase8Sheets';
import {
  loadBmsPhase9Dataset,
  type BmsPhase9Dataset,
} from '../lib/bmsPhase9Sheets';
import type {SpreadsheetSummary} from '../types/appsheet';
import {BmsPhase1Panel} from './BmsPhase1Panel';
import {BmsPhase2CatalogPanel} from './BmsPhase2CatalogPanel';
import {BmsPhase2CustomersPanel} from './BmsPhase2CustomersPanel';
import {BmsPhase3InventoryPanel} from './BmsPhase3InventoryPanel';
import {BmsPhase3PurchasesPanel} from './BmsPhase3PurchasesPanel';
import {BmsPhase4OrdersPanel} from './BmsPhase4OrdersPanel';
import {BmsPhase5FulfillmentPanel} from './BmsPhase5FulfillmentPanel';
import {
  BmsPhase6CourierPanel,
  type CourierBatchReport,
} from './BmsPhase6CourierPanel';
import {
  BmsPhase7PaymentsPanel,
  type PaymentSyncReport,
} from './BmsPhase7PaymentsPanel';
import {
  BmsPhase8AccountingPanel,
  type OperationalSyncReport,
} from './BmsPhase8AccountingPanel';
import {BmsPhase9EmployeesPanel} from './BmsPhase9EmployeesPanel';

type BmsTab =
  | 'catalog'
  | 'inventory'
  | 'purchases'
  | 'orders'
  | 'fulfillment'
  | 'courier'
  | 'payments'
  | 'accounting'
  | 'employees'
  | 'customers'
  | 'setup';

interface BmsWorkspaceProps {
  spreadsheets: SpreadsheetSummary[];
  refreshTrigger: number;
  userEmail: string;
  onRequestProvisionWorkbook: (key: BmsWorkbookKey, title: string) => void;
  onOpenSpreadsheet: (spreadsheetId: string) => void;
  onRequestSaveProduct: (
    isEdit: boolean,
    productName: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
  onRequestSaveVariant: (
    isEdit: boolean,
    sku: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
  onRequestToggleProductActive: (
    product: BmsProduct,
    nextActive: boolean
  ) => void;
  onRequestSaveCustomer: (
    isEdit: boolean,
    customerName: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
  onRequestSaveSupplier: (
    isEdit: boolean,
    supplierName: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
  onRequestAdjustInventory: (payload: {
    sku: string;
    storeId: string;
    adjustmentType: 'Opening' | 'Increase' | 'Decrease' | 'Damaged_WriteOff';
    quantity: number;
    reason: string;
    variantId: string;
    unitCost: number;
  }) => void;
  onRequestDispatchTransfer: (payload: {
    sourceStoreId: string;
    destStoreId: string;
    notes: string;
    items: Array<{Variant_ID: string; SKU: string; Quantity: number; WAC: number}>;
  }) => void;
  onRequestReceiveTransfer: (payload: {
    transferId: string;
    sourceStoreId: string;
    destStoreId: string;
    notes: string;
  }) => void;
  onRequestCreatePurchase: (payload: {
    supplierName: string;
    storeId: string;
    supplierId: string;
    purchaseDate: string;
    additionalExpense: number;
    paidAmount: number;
    notes: string;
    totalCost: number;
    items: Array<{
      Variant_ID: string;
      SKU: string;
      Ordered_Qty: number;
      Unit_Cost: number;
    }>;
  }) => void;
  onRequestReceivePurchase: (payload: {
    purchaseId: string;
    storeId: string;
    receiptDate: string;
    notes: string;
    items: Array<{
      Purchase_Item_ID: string;
      SKU: string;
      Quantity_Received: number;
    }>;
  }) => void;
  onRequestCreateOrder: (payload: {
    customerName: string;
    customerId: string;
    orderSource: string;
    storeId: string;
    salespersonId: string;
    orderDate: string;
    orderStatus: string;
    orderDiscount: number;
    packagingCharge: number;
    shippingCharge: number;
    notes: string;
    grandTotal: number;
    items: Array<{
      Product_ID: string;
      Variant_ID: string;
      SKU: string;
      Quantity: number;
      Selling_Price: number;
      Line_Discount: number;
      WAC: number;
    }>;
  }) => void;
  onRequestEditOrder: (payload: {
    orderId: string;
    isLockedEdit: boolean;
    orderSource: string;
    storeId: string;
    orderDiscount: number;
    packagingCharge: number;
    shippingCharge: number;
    notes: string;
    reason: string;
    grandTotal: number;
    items?: Array<{
      Product_ID: string;
      Variant_ID: string;
      SKU: string;
      Quantity: number;
      Selling_Price: number;
      Line_Discount: number;
      WAC: number;
    }>;
  }) => void;
  onRequestUpdateOrderStatus: (payload: {
    orderId: string;
    fromStatus: string;
    toStatus: string;
    storeId: string;
    reason: string;
  }) => void;
  onRequestConfirmDelivery: (payload: {
    orderId: string;
    storeId: string;
    notes: string;
    items: Array<{
      Order_Item_ID: string;
      SKU: string;
      Delivered_Qty: number;
      Returned_Qty: number;
    }>;
  }) => void;
  onRequestReceiveReturn: (payload: {
    orderId: string;
    deliveryId: string;
    receivingStoreId: string;
    originStoreId: string;
    notes: string;
    items: Array<{
      Order_Item_ID: string;
      SKU: string;
      Quantity: number;
      Condition: string;
    }>;
  }) => void;
  onRequestInspectReturn: (payload: {
    returnId: string;
    orderId: string;
    receivingStoreId: string;
    notes: string;
    items: Array<{
      Return_Item_ID: string;
      SKU: string;
      Quantity: number;
      Condition: string;
      Inspection_Result: 'Sellable' | 'Damaged/Unsellable';
    }>;
  }) => void;
  onRequestCreateExchange: (payload: {
    originalOrderId: string;
    returnId: string;
    customerId: string;
    customerName: string;
    orderSource: string;
    storeId: string;
    salespersonId: string;
    orderDiscount: number;
    packagingCharge: number;
    shippingCharge: number;
    returnedCreditAmount: number;
    priceDifference: number;
    notes: string;
    items: Array<{
      Product_ID: string;
      Variant_ID: string;
      SKU: string;
      Quantity: number;
      Selling_Price: number;
      Line_Discount: number;
      WAC: number;
    }>;
  }) => void;
  lastCourierBatchReport: CourierBatchReport | null;
  onClearCourierBatchReport: () => void;
  onRequestCourierBookSingle: (input: CourierBookOrderInput) => void;
  onRequestCourierBookBulk: (items: CourierBookOrderInput[]) => void;
  onRequestCourierSyncTracking: (
    bookings: Array<{
      Booking_ID: string;
      Order_ID: string;
      Steadfast_Consignment_ID: string;
      Invoice: string;
      Courier_Status: string;
      rowNumber: number;
    }>
  ) => void;
  lastPaymentSyncReport: PaymentSyncReport | null;
  onClearPaymentSyncReport: () => void;
  onRequestSyncPayment: (steadfastPaymentId: string, isRefetch: boolean) => void;
  onRequestAddPaymentAdjustment: (payload: {
    paymentRecordId: string;
    steadfastPaymentId: string;
    orderId: string;
    amount: number;
    adjustmentType: string;
    reason: string;
  }) => void;
  onRequestResolveUnmatchedPaymentOrder: (payload: {
    paymentOrderId: string;
    paymentRecordId: string;
    consignmentId: string;
    externalInvoice: string;
    targetOrderId: string;
    netAmount: number;
    reason: string;
  }) => void;
  lastOperationalSyncReport: OperationalSyncReport | null;
  onClearOperationalSyncReport: () => void;
  onRequestSyncOperationalJournals: (pendingSummary: string) => void;
  onRequestRecordExpense: (payload: {
    storeId: string;
    expenseDate: string;
    category: string;
    amount: number;
    paymentAccountId: string;
    description: string;
  }) => void;
  onRequestSupplierPayment: (payload: {
    purchaseId: string;
    amount: number;
    paymentAccountId: string;
    paymentDate: string;
    notes: string;
  }) => void;
  onRequestOwnerEquity: (payload: {
    transactionType: 'Investment' | 'Withdrawal';
    amount: number;
    cashBankAccountId: string;
    entryDate: string;
    description: string;
  }) => void;
  onRequestCashBankTransfer: (payload: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    entryDate: string;
    description: string;
  }) => void;
  onRequestCreateManualJournal: (payload: {
    entryDate: string;
    description: string;
    totalDebit: number;
    lines: Array<{
      Account_ID: string;
      Store_ID: string;
      Debit: number;
      Credit: number;
      Memo: string;
    }>;
  }) => void;
  onRequestReverseJournal: (payload: {
    journalId: string;
    journalDescription: string;
    amount: number;
    reason: string;
  }) => void;
  onRequestSaveEmployee: (payload: {
    isEdit: boolean;
    employeeId?: string;
    rowNumber?: number;
    fullName: string;
    phone: string;
    email: string;
    primaryStoreId: string;
    roleId: string;
    baseSalary: number;
    joinDate: string;
    status: string;
  }) => void;
  onRequestSetEmployeeStatus: (payload: {
    employeeId: string;
    fullName: string;
    nextStatus: 'Active' | 'On Leave' | 'Inactive';
    reason: string;
  }) => void;
  onRequestAssignUserRole: (payload: {
    employeeId: string;
    fullName: string;
    roleId: string;
    roleName: string;
    storeId: string;
    isActive: boolean;
    setAsActiveStore: boolean;
  }) => void;
  onRequestSavePermission: (payload: {
    permissionId?: string;
    rowNumber?: number;
    roleId: string;
    roleName: string;
    module: string;
    canView: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canEditLocked: boolean;
    canApprove: boolean;
    scopeAllStores: boolean;
    reason: string;
  }) => void;
  onRequestRecordAttendance: (payload: {
    isEdit: boolean;
    attendanceId?: string;
    rowNumber?: number;
    employeeId: string;
    employeeName: string;
    storeId: string;
    date: string;
    status: string;
    checkIn: string;
    checkOut: string;
    notes: string;
  }) => void;
  onRequestRecordSalaryAdvance: (payload: {
    employeeId: string;
    employeeName: string;
    amount: number;
    paymentAccountId: string;
    monthKey: string;
    entryDate: string;
    notes: string;
  }) => void;
  onRequestProcessMonthlySalary: (payload: {
    employeeId: string;
    employeeName: string;
    monthKey: string;
    baseAmount: number;
    bonus: number;
    advanceDeducted: number;
    netPaid: number;
    paymentStatus: 'Pending' | 'Paid';
    paymentAccountId: string;
    entryDate: string;
  }) => void;
  onRequestPayPendingSalary: (payload: {
    salaryId: string;
    employeeName: string;
    monthKey: string;
    netPaid: number;
    paymentAccountId: string;
    entryDate: string;
  }) => void;
  onApiError: (err: unknown, fallback: string) => void;
}

const EMPTY_PHASE2_DATASET: BmsPhase2Dataset = {
  stores: [],
  categories: [],
  products: [],
  variants: [],
  customers: [],
  balances: [],
  purchaseItems: [],
  orders: [],
  orderItems: [],
};

const EMPTY_PHASE3_DATASET: BmsPhase3Dataset = {
  balances: [],
  movements: [],
  transfers: [],
  transferItems: [],
  suppliers: [],
  purchases: [],
  purchaseItems: [],
  receipts: [],
  receiptItems: [],
};

const EMPTY_PHASE4_DATASET: BmsPhase4Dataset = {
  orders: [],
  orderItems: [],
  statusHistory: [],
  reservations: [],
};

const EMPTY_PHASE5_DATASET: BmsPhase5Dataset = {
  deliveries: [],
  deliveryItems: [],
  returns: [],
  returnItems: [],
  exchanges: [],
};

const EMPTY_PHASE6_DATASET: BmsPhase6Dataset = {
  bookings: [],
  trackingHistory: [],
};

const EMPTY_PHASE7_DATASET: BmsPhase7Dataset = {
  payments: [],
  paymentOrders: [],
  snapshots: [],
  adjustments: [],
};

const EMPTY_PHASE8_DATASET: BmsPhase8Dataset = {
  accounts: [],
  journals: [],
  journalLines: [],
  expenses: [],
};

const EMPTY_PHASE9_DATASET: BmsPhase9Dataset = {
  roles: [],
  permissions: [],
  employees: [],
  users: [],
  userRoles: [],
  attendance: [],
  salaries: [],
  auditLogs: [],
};

export const BmsWorkspace: React.FC<BmsWorkspaceProps> = ({
  spreadsheets,
  refreshTrigger,
  userEmail,
  onRequestProvisionWorkbook,
  onOpenSpreadsheet,
  onRequestSaveProduct,
  onRequestSaveVariant,
  onRequestToggleProductActive,
  onRequestSaveCustomer,
  onRequestSaveSupplier,
  onRequestAdjustInventory,
  onRequestDispatchTransfer,
  onRequestReceiveTransfer,
  onRequestCreatePurchase,
  onRequestReceivePurchase,
  onRequestCreateOrder,
  onRequestEditOrder,
  onRequestUpdateOrderStatus,
  onRequestConfirmDelivery,
  onRequestReceiveReturn,
  onRequestInspectReturn,
  onRequestCreateExchange,
  lastCourierBatchReport,
  onClearCourierBatchReport,
  onRequestCourierBookSingle,
  onRequestCourierBookBulk,
  onRequestCourierSyncTracking,
  lastPaymentSyncReport,
  onClearPaymentSyncReport,
  onRequestSyncPayment,
  onRequestAddPaymentAdjustment,
  onRequestResolveUnmatchedPaymentOrder,
  lastOperationalSyncReport,
  onClearOperationalSyncReport,
  onRequestSyncOperationalJournals,
  onRequestRecordExpense,
  onRequestSupplierPayment,
  onRequestOwnerEquity,
  onRequestCashBankTransfer,
  onRequestCreateManualJournal,
  onRequestReverseJournal,
  onRequestSaveEmployee,
  onRequestSetEmployeeStatus,
  onRequestAssignUserRole,
  onRequestSavePermission,
  onRequestRecordAttendance,
  onRequestRecordSalaryAdvance,
  onRequestProcessMonthlySalary,
  onRequestPayPendingSalary,
  onApiError,
}) => {
  const masterSheet = useMemo(
    () => spreadsheets.find((s) => s.name === 'BMS_Master_HR') ?? null,
    [spreadsheets]
  );
  const inventorySheet = useMemo(
    () =>
      spreadsheets.find((s) => s.name === 'BMS_Inventory_Purchasing') ?? null,
    [spreadsheets]
  );
  const ordersSheet = useMemo(
    () => spreadsheets.find((s) => s.name === 'BMS_Orders_Fulfillment') ?? null,
    [spreadsheets]
  );
  const financeSheet = useMemo(
    () => spreadsheets.find((s) => s.name === 'BMS_Finance_Courier') ?? null,
    [spreadsheets]
  );

  const [activeTab, setActiveTab] = useState<BmsTab>(() =>
    masterSheet ? 'catalog' : 'setup'
  );
  const [dataset, setDataset] = useState<BmsPhase2Dataset>(EMPTY_PHASE2_DATASET);
  const [phase3Dataset, setPhase3Dataset] =
    useState<BmsPhase3Dataset>(EMPTY_PHASE3_DATASET);
  const [phase4Dataset, setPhase4Dataset] =
    useState<BmsPhase4Dataset>(EMPTY_PHASE4_DATASET);
  const [phase5Dataset, setPhase5Dataset] =
    useState<BmsPhase5Dataset>(EMPTY_PHASE5_DATASET);
  const [phase6Dataset, setPhase6Dataset] =
    useState<BmsPhase6Dataset>(EMPTY_PHASE6_DATASET);
  const [phase7Dataset, setPhase7Dataset] =
    useState<BmsPhase7Dataset>(EMPTY_PHASE7_DATASET);
  const [phase8Dataset, setPhase8Dataset] =
    useState<BmsPhase8Dataset>(EMPTY_PHASE8_DATASET);
  const [phase9Dataset, setPhase9Dataset] =
    useState<BmsPhase9Dataset>(EMPTY_PHASE9_DATASET);
  const [isLoading, setIsLoading] = useState(false);

  const loadData = useCallback(async () => {
    if (!masterSheet) {
      setDataset(EMPTY_PHASE2_DATASET);
      setPhase3Dataset(EMPTY_PHASE3_DATASET);
      setPhase4Dataset(EMPTY_PHASE4_DATASET);
      setPhase5Dataset(EMPTY_PHASE5_DATASET);
      setPhase6Dataset(EMPTY_PHASE6_DATASET);
      setPhase7Dataset(EMPTY_PHASE7_DATASET);
      setPhase8Dataset(EMPTY_PHASE8_DATASET);
      setPhase9Dataset(EMPTY_PHASE9_DATASET);
      return;
    }
    const token = await getAccessToken();
    if (!token) return;

    setIsLoading(true);
    try {
      const [p2, p3, p4, p5, p6, p7, p8, p9] = await Promise.all([
        loadBmsPhase2Dataset(
          token,
          masterSheet.id,
          inventorySheet?.id,
          ordersSheet?.id
        ),
        inventorySheet
          ? loadBmsPhase3Dataset(token, inventorySheet.id)
          : Promise.resolve(EMPTY_PHASE3_DATASET),
        ordersSheet
          ? loadBmsPhase4Dataset(token, ordersSheet.id, inventorySheet?.id)
          : Promise.resolve(EMPTY_PHASE4_DATASET),
        ordersSheet
          ? loadBmsPhase5Dataset(token, ordersSheet.id)
          : Promise.resolve(EMPTY_PHASE5_DATASET),
        financeSheet
          ? loadBmsPhase6Dataset(token, financeSheet.id)
          : Promise.resolve(EMPTY_PHASE6_DATASET),
        financeSheet
          ? loadBmsPhase7Dataset(token, financeSheet.id)
          : Promise.resolve(EMPTY_PHASE7_DATASET),
        financeSheet
          ? loadBmsPhase8Dataset(token, financeSheet.id)
          : Promise.resolve(EMPTY_PHASE8_DATASET),
        loadBmsPhase9Dataset(token, masterSheet.id, financeSheet?.id),
      ]);
      setDataset(p2);
      setPhase3Dataset(p3);
      setPhase4Dataset(p4);
      setPhase5Dataset(p5);
      setPhase6Dataset(p6);
      setPhase7Dataset(p7);
      setPhase8Dataset(p8);
      setPhase9Dataset(p9);
    } catch (err) {
      onApiError(err, 'Failed to load BMS data from Google Sheets.');
    } finally {
      setIsLoading(false);
    }
  }, [masterSheet, inventorySheet, ordersSheet, financeSheet, onApiError]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTrigger]);

  return (
    <div className="space-y-6">
      {/* BMS Workspace Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-slate-900 truncate">
              Business Management System
            </h1>
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
              <span>
                {masterSheet
                  ? 'Connected: BMS_Master_HR'
                  : 'BMS_Master_HR not provisioned yet'}
              </span>
              {masterSheet && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {dataset.products.length} products
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {dataset.variants.length} variants
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {phase3Dataset.purchases.length} purchases
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {phase4Dataset.orders.length} orders
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('catalog')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'catalog'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Products
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'inventory'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            Inventory
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('purchases')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'purchases'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Purchases
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'orders'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Orders
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('fulfillment')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'fulfillment'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            Deliveries &amp; Returns
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('courier')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'courier'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            Courier
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('payments')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'payments'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            Courier Payments
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('accounting')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'accounting'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Expenses &amp; Accounting
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('employees')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'employees'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Employees
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('customers')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'customers'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Customers
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('setup')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'setup'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            Setup &amp; Scripts
          </button>
        </div>
      </div>

      {activeTab === 'setup' ? (
        <BmsPhase1Panel
          spreadsheets={spreadsheets}
          onRequestProvisionWorkbook={onRequestProvisionWorkbook}
          onOpenSpreadsheet={onOpenSpreadsheet}
        />
      ) : !masterSheet ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
          <div className="w-11 h-11 mx-auto rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <Database className="w-5 h-5 text-emerald-700" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Provision BMS_Master_HR first
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Products, variants, categories, and customer profiles live in
              BMS_Master_HR. Provision it to enable catalog and operations.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                onRequestProvisionWorkbook('BMS_Master_HR', 'BMS_Master_HR')
              }
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              Provision BMS_Master_HR
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Open Setup &amp; Scripts
            </button>
          </div>
        </div>
      ) : (activeTab === 'inventory' ||
          activeTab === 'purchases' ||
          activeTab === 'orders' ||
          activeTab === 'fulfillment' ||
          activeTab === 'courier' ||
          activeTab === 'accounting') &&
        !inventorySheet ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
          <div className="w-11 h-11 mx-auto rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <Database className="w-5 h-5 text-emerald-700" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Provision BMS_Inventory_Purchasing first
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              7-bucket store balances, stock reservations, stock movements,
              inter-store transfers, suppliers, and purchase receipts are stored
              in BMS_Inventory_Purchasing.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                onRequestProvisionWorkbook(
                  'BMS_Inventory_Purchasing',
                  'BMS_Inventory_Purchasing'
                )
              }
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              Provision BMS_Inventory_Purchasing
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Open Setup &amp; Scripts
            </button>
          </div>
        </div>
      ) : (activeTab === 'orders' ||
          activeTab === 'fulfillment' ||
          activeTab === 'courier' ||
          activeTab === 'payments' ||
          activeTab === 'accounting') &&
        !ordersSheet ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
          <div className="w-11 h-11 mx-auto rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <Database className="w-5 h-5 text-emerald-700" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Provision BMS_Orders_Fulfillment first
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Orders, order line items, status history, deliveries, returns, and
              exchanges are stored in BMS_Orders_Fulfillment.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                onRequestProvisionWorkbook(
                  'BMS_Orders_Fulfillment',
                  'BMS_Orders_Fulfillment'
                )
              }
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              Provision BMS_Orders_Fulfillment
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Open Setup &amp; Scripts
            </button>
          </div>
        </div>
      ) : (activeTab === 'courier' ||
          activeTab === 'payments' ||
          activeTab === 'accounting' ||
          activeTab === 'employees') &&
        !financeSheet ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
          <div className="w-11 h-11 mx-auto rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
            <Database className="w-5 h-5 text-emerald-700" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Provision BMS_Finance_Courier first
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Steadfast courier bookings, tracking history snapshots, courier
              payments, accounting ledgers, payroll journals, and audit logs are
              stored in BMS_Finance_Courier.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                onRequestProvisionWorkbook(
                  'BMS_Finance_Courier',
                  'BMS_Finance_Courier'
                )
              }
              className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              Provision BMS_Finance_Courier
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('setup')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Open Setup &amp; Scripts
            </button>
          </div>
        </div>
      ) : activeTab === 'catalog' ? (
        <BmsPhase2CatalogPanel
          dataset={dataset}
          isLoading={isLoading}
          onRefresh={() => void loadData()}
          onRequestSaveProduct={onRequestSaveProduct}
          onRequestSaveVariant={onRequestSaveVariant}
          onRequestToggleProductActive={onRequestToggleProductActive}
        />
      ) : activeTab === 'customers' ? (
        <BmsPhase2CustomersPanel
          dataset={dataset}
          isLoading={isLoading}
          onRefresh={() => void loadData()}
          onRequestSaveCustomer={onRequestSaveCustomer}
        />
      ) : activeTab === 'inventory' ? (
        <BmsPhase3InventoryPanel
          stores={dataset.stores}
          products={dataset.products}
          variants={dataset.variants}
          dataset={phase3Dataset}
          isLoading={isLoading}
          onRefresh={() => void loadData()}
          onRequestAdjustInventory={onRequestAdjustInventory}
          onRequestDispatchTransfer={onRequestDispatchTransfer}
          onRequestReceiveTransfer={onRequestReceiveTransfer}
        />
      ) : activeTab === 'orders' ? (
        <BmsPhase4OrdersPanel
          stores={dataset.stores}
          products={dataset.products}
          variants={dataset.variants}
          customers={dataset.customers}
          inventoryDataset={phase3Dataset}
          ordersDataset={phase4Dataset}
          userEmail={userEmail}
          isLoading={isLoading}
          onRefresh={() => void loadData()}
          onRequestCreateOrder={onRequestCreateOrder}
          onRequestEditOrder={onRequestEditOrder}
          onRequestUpdateOrderStatus={onRequestUpdateOrderStatus}
        />
      ) : activeTab === 'fulfillment' ? (
        <BmsPhase5FulfillmentPanel
          stores={dataset.stores}
          products={dataset.products}
          variants={dataset.variants}
          customers={dataset.customers}
          inventoryDataset={phase3Dataset}
          ordersDataset={phase4Dataset}
          fulfillmentDataset={phase5Dataset}
          userEmail={userEmail}
          isLoading={isLoading}
          onRefresh={() => void loadData()}
          onRequestConfirmDelivery={onRequestConfirmDelivery}
          onRequestReceiveReturn={onRequestReceiveReturn}
          onRequestInspectReturn={onRequestInspectReturn}
          onRequestCreateExchange={onRequestCreateExchange}
        />
      ) : activeTab === 'courier' ? (
        <BmsPhase6CourierPanel
          stores={dataset.stores}
          customers={dataset.customers}
          ordersDataset={phase4Dataset}
          courierDataset={phase6Dataset}
          isLoading={isLoading}
          lastBatchReport={lastCourierBatchReport}
          onClearBatchReport={onClearCourierBatchReport}
          onRefresh={() => void loadData()}
          onRequestBookSingle={onRequestCourierBookSingle}
          onRequestBookBulk={onRequestCourierBookBulk}
          onRequestSyncTracking={onRequestCourierSyncTracking}
          onApiError={onApiError}
        />
      ) : activeTab === 'payments' ? (
        <BmsPhase7PaymentsPanel
          ordersDataset={phase4Dataset}
          paymentsDataset={phase7Dataset}
          isLoading={isLoading}
          lastSyncReport={lastPaymentSyncReport}
          onClearSyncReport={onClearPaymentSyncReport}
          onRefresh={() => void loadData()}
          onRequestSyncPayment={onRequestSyncPayment}
          onRequestAddAdjustment={onRequestAddPaymentAdjustment}
          onRequestResolveUnmatched={onRequestResolveUnmatchedPaymentOrder}
          onApiError={onApiError}
        />
      ) : activeTab === 'accounting' ? (
        <BmsPhase8AccountingPanel
          stores={dataset.stores}
          phase3Dataset={phase3Dataset}
          phase4Dataset={phase4Dataset}
          phase5Dataset={phase5Dataset}
          phase7Dataset={phase7Dataset}
          phase8Dataset={phase8Dataset}
          isLoading={isLoading}
          lastSyncReport={lastOperationalSyncReport}
          onClearSyncReport={onClearOperationalSyncReport}
          onRefresh={() => void loadData()}
          onRequestSyncOperational={onRequestSyncOperationalJournals}
          onRequestRecordExpense={onRequestRecordExpense}
          onRequestSupplierPayment={onRequestSupplierPayment}
          onRequestOwnerEquity={onRequestOwnerEquity}
          onRequestCashBankTransfer={onRequestCashBankTransfer}
          onRequestCreateManualJournal={onRequestCreateManualJournal}
          onRequestReverseJournal={onRequestReverseJournal}
        />
      ) : activeTab === 'employees' ? (
        <BmsPhase9EmployeesPanel
          stores={dataset.stores}
          userEmail={userEmail}
          phase3Dataset={phase3Dataset}
          phase4Dataset={phase4Dataset}
          phase8Dataset={phase8Dataset}
          phase9Dataset={phase9Dataset}
          isLoading={isLoading}
          onRefresh={() => void loadData()}
          onRequestSaveEmployee={onRequestSaveEmployee}
          onRequestSetEmployeeStatus={onRequestSetEmployeeStatus}
          onRequestAssignUserRole={onRequestAssignUserRole}
          onRequestSavePermission={onRequestSavePermission}
          onRequestRecordAttendance={onRequestRecordAttendance}
          onRequestRecordSalaryAdvance={onRequestRecordSalaryAdvance}
          onRequestProcessMonthlySalary={onRequestProcessMonthlySalary}
          onRequestPayPendingSalary={onRequestPayPendingSalary}
        />
      ) : (
        <BmsPhase3PurchasesPanel
          stores={dataset.stores}
          variants={dataset.variants}
          dataset={phase3Dataset}
          isLoading={isLoading}
          onRefresh={() => void loadData()}
          onRequestSaveSupplier={onRequestSaveSupplier}
          onRequestCreatePurchase={onRequestCreatePurchase}
          onRequestReceivePurchase={onRequestReceivePurchase}
        />
      )}
    </div>
  );
};
