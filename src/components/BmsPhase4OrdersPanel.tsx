import React, {useMemo, useState} from 'react';
import {
  Ban,
  History,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShoppingBag,
  X,
} from 'lucide-react';
import type {
  BmsCustomer,
  BmsProduct,
  BmsStore,
  BmsVariant,
} from '../lib/bmsPhase2Sheets';
import type {BmsPhase3Dataset} from '../lib/bmsPhase3Sheets';
import {
  BMS_POST_DISPATCH_STATUSES,
  BMS_PRE_DISPATCH_STATUSES,
  type BmsOrder,
  type BmsPhase4Dataset,
} from '../lib/bmsPhase4Sheets';

interface BmsPhase4OrdersPanelProps {
  stores: BmsStore[];
  products: BmsProduct[];
  variants: BmsVariant[];
  customers: BmsCustomer[];
  inventoryDataset: BmsPhase3Dataset;
  ordersDataset: BmsPhase4Dataset;
  userEmail: string;
  isLoading: boolean;
  onRefresh: () => void;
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
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const ORDER_SOURCES = ['Facebook', 'Website', 'Physical Store', 'Other'] as const;

export const BmsPhase4OrdersPanel: React.FC<BmsPhase4OrdersPanelProps> = ({
  stores,
  products,
  variants,
  customers,
  inventoryDataset,
  ordersDataset,
  userEmail,
  isLoading,
  onRefresh,
  onRequestCreateOrder,
  onRequestEditOrder,
  onRequestUpdateOrderStatus,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'items' | 'history'>('items');

  // Create / Edit Order Modal
  const [orderModal, setOrderModal] = useState<{
    isOpen: boolean;
    editing: BmsOrder | null;
    isLockedEdit: boolean;
    Customer_ID: string;
    Order_Source: string;
    Fulfillment_Store_ID: string;
    Salesperson_ID: string;
    Order_Date: string;
    Order_Status: string;
    Order_Discount: string;
    Packaging_Charge: string;
    Shipping_Charge: string;
    Notes: string;
    Reason: string;
    lines: Array<{
      Variant_ID: string;
      Quantity: string;
      Selling_Price: string;
      Line_Discount: string;
    }>;
    error: string | null;
  }>({
    isOpen: false,
    editing: null,
    isLockedEdit: false,
    Customer_ID: customers[0]?.Customer_ID ?? '',
    Order_Source: 'Facebook',
    Fulfillment_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
    Salesperson_ID: userEmail,
    Order_Date: new Date().toISOString().slice(0, 10),
    Order_Status: 'Confirmed',
    Order_Discount: '0',
    Packaging_Charge: '0',
    Shipping_Charge: '80',
    Notes: '',
    Reason: '',
    lines: [
      {
        Variant_ID: variants[0]?.Variant_ID ?? '',
        Quantity: '1',
        Selling_Price: String(variants[0]?.Selling_Price ?? 0),
        Line_Discount: '0',
      },
    ],
    error: null,
  });

  const customerMap = useMemo(() => {
    const m = new Map<string, BmsCustomer>();
    for (const c of customers) m.set(c.Customer_ID, c);
    return m;
  }, [customers]);

  const variantMap = useMemo(() => {
    const m = new Map<string, BmsVariant>();
    for (const v of variants) m.set(v.Variant_ID, v);
    return m;
  }, [variants]);

  const productMap = useMemo(() => {
    const m = new Map<string, BmsProduct>();
    for (const p of products) m.set(p.Product_ID, p);
    return m;
  }, [products]);

  const storeMap = useMemo(() => {
    const m = new Map<string, BmsStore>();
    for (const s of stores) m.set(s.Store_ID, s);
    return m;
  }, [stores]);

  const activeVariants = useMemo(
    () => variants.filter((v) => v.Is_Active),
    [variants]
  );

  const getStoreAvailableStock = (
    storeId: string,
    variantId: string,
    editingOrder?: BmsOrder | null
  ): number => {
    const bal = inventoryDataset.balances.find(
      (b) => b.Store_ID === storeId && b.Variant_ID === variantId
    );
    let avail = bal ? bal.Available_Stock : 0;
    // If editing a pre-dispatch order at its same store, include its currently held reservation
    if (
      editingOrder &&
      editingOrder.Fulfillment_Store_ID === storeId &&
      (BMS_PRE_DISPATCH_STATUSES as readonly string[]).includes(
        editingOrder.Order_Status
      )
    ) {
      const held = ordersDataset.reservations
        .filter(
          (r) =>
            r.Order_ID === editingOrder.Order_ID &&
            r.Status === 'Active' &&
            r.Variant_ID === variantId
        )
        .reduce((s, r) => s + r.Quantity, 0);
      avail += held;
    }
    return avail;
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ordersDataset.orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.Order_Status !== statusFilter) return false;
      if (storeFilter !== 'ALL' && o.Fulfillment_Store_ID !== storeFilter)
        return false;
      if (!q) return true;
      const cust = customerMap.get(o.Customer_ID);
      return (
        o.Order_ID.toLowerCase().includes(q) ||
        (cust?.Customer_Name ?? '').toLowerCase().includes(q) ||
        (cust?.Phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [ordersDataset.orders, statusFilter, storeFilter, searchQuery, customerMap]);

  const selectedOrder = useMemo(
    () =>
      ordersDataset.orders.find((o) => o.Order_ID === selectedOrderId) ?? null,
    [ordersDataset.orders, selectedOrderId]
  );

  const selectedOrderItems = useMemo(
    () =>
      selectedOrder
        ? ordersDataset.orderItems.filter(
            (i) => i.Order_ID === selectedOrder.Order_ID
          )
        : [],
    [ordersDataset.orderItems, selectedOrder]
  );

  const selectedOrderHistory = useMemo(
    () =>
      selectedOrder
        ? ordersDataset.statusHistory.filter(
            (h) => h.Order_ID === selectedOrder.Order_ID
          )
        : [],
    [ordersDataset.statusHistory, selectedOrder]
  );

  const selectedOrderReservations = useMemo(
    () =>
      selectedOrder
        ? ordersDataset.reservations.filter(
            (r) => r.Order_ID === selectedOrder.Order_ID
          )
        : [],
    [ordersDataset.reservations, selectedOrder]
  );

  const modalTotals = useMemo(() => {
    const itemsSubtotal = orderModal.isLockedEdit
      ? orderModal.editing?.Items_Subtotal ?? 0
      : round2(
          orderModal.lines.reduce((sum, l) => {
            const q = Math.max(0, Math.floor(Number(l.Quantity || 0)));
            const p = Math.max(0, Number(l.Selling_Price || 0));
            const d = Math.max(0, Number(l.Line_Discount || 0));
            return sum + Math.max(0, q * p - d);
          }, 0)
        );
    const ordDisc = Math.max(0, Number(orderModal.Order_Discount || 0));
    const pkg = Math.max(0, Number(orderModal.Packaging_Charge || 0));
    const ship = Math.max(0, Number(orderModal.Shipping_Charge || 0));
    const grandTotal = round2(itemsSubtotal - ordDisc + pkg + ship);
    return {itemsSubtotal, grandTotal};
  }, [orderModal]);

  const openCreateOrder = () => {
    const firstVar = activeVariants[0] ?? variants[0];
    setOrderModal({
      isOpen: true,
      editing: null,
      isLockedEdit: false,
      Customer_ID: customers[0]?.Customer_ID ?? '',
      Order_Source: 'Facebook',
      Fulfillment_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
      Salesperson_ID: userEmail,
      Order_Date: new Date().toISOString().slice(0, 10),
      Order_Status: 'Confirmed',
      Order_Discount: '0',
      Packaging_Charge: '0',
      Shipping_Charge: '80',
      Notes: '',
      Reason: '',
      lines: [
        {
          Variant_ID: firstVar?.Variant_ID ?? '',
          Quantity: '1',
          Selling_Price: String(firstVar?.Selling_Price ?? 0),
          Line_Discount: '0',
        },
      ],
      error: null,
    });
  };

  const openEditOrder = (ord: BmsOrder) => {
    const isLocked = (BMS_POST_DISPATCH_STATUSES as readonly string[]).includes(
      ord.Order_Status
    );
    const items = ordersDataset.orderItems.filter(
      (i) => i.Order_ID === ord.Order_ID
    );
    setOrderModal({
      isOpen: true,
      editing: ord,
      isLockedEdit: isLocked,
      Customer_ID: ord.Customer_ID,
      Order_Source: ord.Order_Source,
      Fulfillment_Store_ID: ord.Fulfillment_Store_ID,
      Salesperson_ID: ord.Salesperson_ID,
      Order_Date: ord.Order_Date,
      Order_Status: ord.Order_Status,
      Order_Discount: String(ord.Order_Discount),
      Packaging_Charge: String(ord.Packaging_Charge),
      Shipping_Charge: String(ord.Shipping_Charge),
      Notes: ord.Notes,
      Reason: '',
      lines: items.map((it) => ({
        Variant_ID: it.Variant_ID,
        Quantity: String(it.Quantity),
        Selling_Price: String(it.Selling_Price),
        Line_Discount: String(it.Line_Discount),
      })),
      error: null,
    });
  };

  const handleSubmitOrderModal = (e: React.FormEvent) => {
    e.preventDefault();
    const editing = orderModal.editing;

    if (orderModal.isLockedEdit && editing) {
      if (!orderModal.Reason.trim()) {
        setOrderModal((p) => ({
          ...p,
          error: 'Audit Reason is required for post-dispatch edits.',
        }));
        return;
      }
      setOrderModal((p) => ({...p, isOpen: false, error: null}));
      onRequestEditOrder({
        orderId: editing.Order_ID,
        isLockedEdit: true,
        orderSource: editing.Order_Source,
        storeId: editing.Fulfillment_Store_ID,
        orderDiscount: Number(orderModal.Order_Discount || 0),
        packagingCharge: Number(orderModal.Packaging_Charge || 0),
        shippingCharge: Number(orderModal.Shipping_Charge || 0),
        notes: orderModal.Notes.trim(),
        reason: orderModal.Reason.trim(),
        grandTotal: modalTotals.grandTotal,
      });
      return;
    }

    const customer = customerMap.get(orderModal.Customer_ID);
    if (!customer) {
      setOrderModal((p) => ({
        ...p,
        error: 'Select a customer profile first.',
      }));
      return;
    }

    const parsedItems: Array<{
      Product_ID: string;
      Variant_ID: string;
      SKU: string;
      Quantity: number;
      Selling_Price: number;
      Line_Discount: number;
      WAC: number;
    }> = [];

    const requestedByVar = new Map<string, number>();
    for (const l of orderModal.lines) {
      const v = variantMap.get(l.Variant_ID);
      const qty = Math.floor(Number(l.Quantity));
      const price = Number(l.Selling_Price);
      const disc = Number(l.Line_Discount || 0);
      if (
        !v ||
        Number.isNaN(qty) ||
        qty <= 0 ||
        Number.isNaN(price) ||
        price < 0 ||
        Number.isNaN(disc) ||
        disc < 0
      ) {
        setOrderModal((p) => ({
          ...p,
          error: 'Every order line needs a variant, qty > 0, and valid price.',
        }));
        return;
      }
      if (qty * price - disc < 0) {
        setOrderModal((p) => ({
          ...p,
          error: `Line discount exceeds line subtotal for ${v.SKU}.`,
        }));
        return;
      }
      requestedByVar.set(
        v.Variant_ID,
        (requestedByVar.get(v.Variant_ID) ?? 0) + qty
      );
      parsedItems.push({
        Product_ID: v.Product_ID,
        Variant_ID: v.Variant_ID,
        SKU: v.SKU,
        Quantity: qty,
        Selling_Price: round2(price),
        Line_Discount: round2(disc),
        WAC: v.Weighted_Avg_Cost,
      });
    }

    for (const [vid, totalQty] of requestedByVar.entries()) {
      const avail = getStoreAvailableStock(
        orderModal.Fulfillment_Store_ID,
        vid,
        editing
      );
      if (totalQty > avail) {
        const sku = variantMap.get(vid)?.SKU ?? vid;
        setOrderModal((p) => ({
          ...p,
          error: `Insufficient stock for ${sku} at ${orderModal.Fulfillment_Store_ID} (Available: ${avail}, Requested: ${totalQty}).`,
        }));
        return;
      }
    }

    if (modalTotals.grandTotal < 0) {
      setOrderModal((p) => ({
        ...p,
        error: 'Grand Total cannot be negative.',
      }));
      return;
    }

    setOrderModal((p) => ({...p, isOpen: false, error: null}));

    if (editing) {
      onRequestEditOrder({
        orderId: editing.Order_ID,
        isLockedEdit: false,
        orderSource: orderModal.Order_Source,
        storeId: orderModal.Fulfillment_Store_ID,
        orderDiscount: Number(orderModal.Order_Discount || 0),
        packagingCharge: Number(orderModal.Packaging_Charge || 0),
        shippingCharge: Number(orderModal.Shipping_Charge || 0),
        notes: orderModal.Notes.trim(),
        reason: orderModal.Reason.trim() || 'Pre-dispatch order update',
        grandTotal: modalTotals.grandTotal,
        items: parsedItems,
      });
    } else {
      onRequestCreateOrder({
        customerName: customer.Customer_Name,
        customerId: customer.Customer_ID,
        orderSource: orderModal.Order_Source,
        storeId: orderModal.Fulfillment_Store_ID,
        salespersonId: orderModal.Salesperson_ID.trim() || userEmail,
        orderDate: orderModal.Order_Date,
        orderStatus: orderModal.Order_Status,
        orderDiscount: Number(orderModal.Order_Discount || 0),
        packagingCharge: Number(orderModal.Packaging_Charge || 0),
        shippingCharge: Number(orderModal.Shipping_Charge || 0),
        notes: orderModal.Notes.trim(),
        grandTotal: modalTotals.grandTotal,
        items: parsedItems,
      });
    }
  };

  const isSelectedPreDispatch = selectedOrder
    ? (BMS_PRE_DISPATCH_STATUSES as readonly string[]).includes(
        selectedOrder.Order_Status
      )
    : false;
  const isSelectedPostDispatch = selectedOrder
    ? (BMS_POST_DISPATCH_STATUSES as readonly string[]).includes(
        selectedOrder.Order_Status
      )
    : false;

  return (
    <div className="space-y-6">
      {/* Search, Filters & Create Order Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Order ID, customer name, or phone..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            {BMS_PRE_DISPATCH_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            {BMS_POST_DISPATCH_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
            <option value="Canceled">Canceled</option>
          </select>

          <select
            aria-label="Filter by store"
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">All Stores</option>
            {stores.map((s) => (
              <option key={s.Store_ID} value={s.Store_ID}>
                {s.Store_Code || s.Store_ID}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            aria-label="Refresh orders"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreateOrder}
            disabled={customers.length === 0 || activeVariants.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Order
          </button>
        </div>
      </div>

      {/* Orders List + Detail Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div
          className={
            selectedOrder
              ? 'xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden'
              : 'xl:col-span-12 bg-white border border-slate-200 rounded-xl overflow-hidden'
          }
        >
          {filteredOrders.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-sm font-medium text-slate-900">
                No orders match your filters
              </div>
              <p className="text-xs text-slate-500">
                Create a multi-line order for an existing customer. Stock is
                checked and reserved atomically at the single fulfillment store.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-2.5 px-4">Order</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Store · Source</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((o) => {
                    const cust = customerMap.get(o.Customer_ID);
                    const store = storeMap.get(o.Fulfillment_Store_ID);
                    const active = o.Order_ID === selectedOrderId;
                    return (
                      <tr
                        key={o.Order_ID}
                        onClick={() => setSelectedOrderId(o.Order_ID)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-900">
                            {o.Order_ID}
                          </div>
                          <div className="text-slate-400">{o.Order_Date}</div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">
                            {cust?.Customer_Name || o.Customer_ID}
                          </div>
                          <div className="font-mono text-slate-500">
                            {cust?.Phone || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                          <span className="font-mono">
                            {store?.Store_Code || o.Fulfillment_Store_ID}
                          </span>{' '}
                          <span aria-hidden="true">·</span> {o.Order_Source}
                        </td>
                        <td
                          className={`py-3 px-3 font-medium whitespace-nowrap ${
                            o.Order_Status === 'Canceled'
                              ? 'text-red-700'
                              : o.Order_Status === 'Dispatched' ||
                                o.Order_Status === 'Delivered'
                              ? 'text-emerald-700'
                              : 'text-slate-800'
                          }`}
                        >
                          {o.Order_Status}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                          {o.Grand_Total.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Selected Order Detail Panel */}
        {selectedOrder && (
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-mono text-slate-500 flex flex-wrap items-center gap-2">
                  <span>{selectedOrder.Order_ID}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedOrder.Fulfillment_Store_ID}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedOrder.Order_Source}</span>
                  {selectedOrder.Is_Exchange_Order && selectedOrder.Original_Order_ID && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 font-sans font-medium">
                        Exchange for {selectedOrder.Original_Order_ID}
                      </span>
                    </>
                  )}
                  {isSelectedPostDispatch && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-amber-700 font-sans font-medium">
                        <Lock className="w-3 h-3" />
                        Post-Dispatch Locked
                      </span>
                    </>
                  )}
                </div>
                <h3 className="text-base font-semibold text-slate-900 mt-1">
                  {customerMap.get(selectedOrder.Customer_ID)?.Customer_Name ||
                    selectedOrder.Customer_ID}{' '}
                  — {selectedOrder.Order_Status}
                </h3>
                <div className="text-xs text-slate-600 mt-0.5">
                  {customerMap.get(selectedOrder.Customer_ID)?.Phone} ·{' '}
                  {customerMap.get(selectedOrder.Customer_ID)?.Address}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
                aria-label="Close order detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Workflow Status & Edit Toolbar */}
            <div className="px-6 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDetailTab('items')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${
                    detailTab === 'items'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Items &amp; Reservations ({selectedOrderItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('history')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md ${
                    detailTab === 'history'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  History ({selectedOrderHistory.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedOrder.Order_Status !== 'Canceled' && (
                  <button
                    type="button"
                    onClick={() => openEditOrder(selectedOrder)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    {isSelectedPostDispatch ? 'Audited Edit' : 'Edit Order'}
                  </button>
                )}

                {isSelectedPreDispatch && (
                  <>
                    <select
                      aria-label="Update pre-dispatch status"
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        onRequestUpdateOrderStatus({
                          orderId: selectedOrder.Order_ID,
                          fromStatus: selectedOrder.Order_Status,
                          toStatus: e.target.value,
                          storeId: selectedOrder.Fulfillment_Store_ID,
                          reason: `Status updated from ${selectedOrder.Order_Status}`,
                        });
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
                    >
                      <option value="">Move Status...</option>
                      {BMS_PRE_DISPATCH_STATUSES.filter(
                        (s) => s !== selectedOrder.Order_Status
                      ).map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() =>
                        onRequestUpdateOrderStatus({
                          orderId: selectedOrder.Order_ID,
                          fromStatus: selectedOrder.Order_Status,
                          toStatus: 'Dispatched',
                          storeId: selectedOrder.Fulfillment_Store_ID,
                          reason: 'Order dispatched from fulfillment store',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Dispatch
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onRequestUpdateOrderStatus({
                          orderId: selectedOrder.Order_ID,
                          fromStatus: selectedOrder.Order_Status,
                          toStatus: 'Canceled',
                          storeId: selectedOrder.Fulfillment_Store_ID,
                          reason: 'Canceled prior to dispatch',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 whitespace-nowrap"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>

            {detailTab === 'items' ? (
              <div className="p-6 space-y-5">
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="py-2 px-3">SKU</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Price</th>
                        <th className="py-2 px-3 text-right">Disc.</th>
                        <th className="py-2 px-3 text-right">Subtotal</th>
                        <th className="py-2 px-3 text-right">Deliv / Ret</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedOrderItems.map((it) => {
                        const prod = productMap.get(it.Product_ID);
                        return (
                          <tr key={it.Order_Item_ID}>
                            <td className="py-2.5 px-3">
                              <div className="font-mono font-medium text-slate-900">
                                {it.SKU}
                              </div>
                              <div className="text-slate-500">
                                {prod?.Product_Name || it.Product_ID}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {it.Quantity}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {it.Selling_Price.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {it.Line_Discount.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                              {it.Subtotal.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {it.Delivered_Qty} / {it.Returned_Qty}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                    <div className="font-semibold text-slate-700">
                      Stock Reservations ({selectedOrderReservations.length})
                    </div>
                    {selectedOrderReservations.length === 0 ? (
                      <div className="text-slate-500">
                        No reservation records linked.
                      </div>
                    ) : (
                      selectedOrderReservations.map((r) => (
                        <div
                          key={r.Reservation_ID}
                          className="flex justify-between font-mono text-slate-600"
                        >
                          <span>
                            {variantMap.get(r.Variant_ID)?.SKU || r.Variant_ID} ×{' '}
                            {r.Quantity}
                          </span>
                          <span
                            className={
                              r.Status === 'Active'
                                ? 'text-emerald-700 font-semibold'
                                : r.Status === 'Released'
                                ? 'text-slate-400'
                                : 'text-slate-700'
                            }
                          >
                            {r.Status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="border border-slate-200 rounded-lg p-3.5 space-y-1 tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <span>Items Subtotal</span>
                      <span className="font-mono">
                        {selectedOrder.Items_Subtotal.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Order Discount</span>
                      <span className="font-mono">
                        -{selectedOrder.Order_Discount.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Packaging + Shipping</span>
                      <span className="font-mono">
                        {(
                          selectedOrder.Packaging_Charge +
                          selectedOrder.Shipping_Charge
                        ).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between font-semibold text-slate-900 pt-1.5 border-t border-slate-100">
                      <span>Grand Total</span>
                      <span className="font-mono">
                        {selectedOrder.Grand_Total.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-6">
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
                  {selectedOrderHistory.map((h) => (
                    <div
                      key={h.History_ID}
                      className="px-4 py-3 flex items-start justify-between gap-4"
                    >
                      <div>
                        <div className="font-medium text-slate-900">
                          {h.From_Status ? `${h.From_Status} → ` : ''}
                          {h.To_Status}
                        </div>
                        <div className="text-slate-600 mt-0.5">{h.Reason}</div>
                      </div>
                      <div className="text-right text-slate-400 shrink-0">
                        <div>{h.Changed_At.slice(0, 16).replace('T', ' ')}</div>
                        <div>{h.Changed_By}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Order Modal */}
      {orderModal.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {orderModal.editing
                    ? orderModal.isLockedEdit
                      ? `Audited Post-Dispatch Edit — ${orderModal.editing.Order_ID}`
                      : `Edit Order — ${orderModal.editing.Order_ID}`
                    : 'Create New Order'}
                </h3>
                <p className="text-xs text-slate-500">
                  {orderModal.isLockedEdit
                    ? 'Line items and store are locked post-dispatch. Audit reason is mandatory.'
                    : 'Live available stock at the selected fulfillment store is checked before reservation.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOrderModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitOrderModal}
              className="p-6 space-y-4 overflow-y-auto"
            >
              {!orderModal.isLockedEdit && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-medium text-slate-700">
                        Customer
                      </label>
                      <select
                        disabled={Boolean(orderModal.editing)}
                        value={orderModal.Customer_ID}
                        onChange={(e) =>
                          setOrderModal((p) => ({
                            ...p,
                            Customer_ID: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                      >
                        {customers.map((c) => (
                          <option key={c.Customer_ID} value={c.Customer_ID}>
                            {c.Customer_Name} ({c.Phone}) — {c.Area}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        Fulfillment Store
                      </label>
                      <select
                        value={orderModal.Fulfillment_Store_ID}
                        onChange={(e) =>
                          setOrderModal((p) => ({
                            ...p,
                            Fulfillment_Store_ID: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        {stores.map((s) => (
                          <option key={s.Store_ID} value={s.Store_ID}>
                            {s.Store_Name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        Order Source
                      </label>
                      <select
                        value={orderModal.Order_Source}
                        onChange={(e) =>
                          setOrderModal((p) => ({
                            ...p,
                            Order_Source: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        {ORDER_SOURCES.map((src) => (
                          <option key={src} value={src}>
                            {src}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        Order Date
                      </label>
                      <input
                        type="date"
                        value={orderModal.Order_Date}
                        onChange={(e) =>
                          setOrderModal((p) => ({
                            ...p,
                            Order_Date: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        Salesperson
                      </label>
                      <input
                        type="text"
                        value={orderModal.Salesperson_ID}
                        onChange={(e) =>
                          setOrderModal((p) => ({
                            ...p,
                            Salesperson_ID: e.target.value,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    {!orderModal.editing && (
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-slate-700">
                          Initial Status
                        </label>
                        <select
                          value={orderModal.Order_Status}
                          onChange={(e) =>
                            setOrderModal((p) => ({
                              ...p,
                              Order_Status: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        >
                          <option value="Confirmed">Confirmed</option>
                          <option value="Pending">Pending</option>
                          <option value="Processing">Processing</option>
                          <option value="On Hold">On Hold</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Line Items */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-700">
                        Products &amp; Store Availability ({orderModal.Fulfillment_Store_ID})
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const v = activeVariants[0] ?? variants[0];
                          setOrderModal((p) => ({
                            ...p,
                            lines: [
                              ...p.lines,
                              {
                                Variant_ID: v?.Variant_ID ?? '',
                                Quantity: '1',
                                Selling_Price: String(v?.Selling_Price ?? 0),
                                Line_Discount: '0',
                              },
                            ],
                          }));
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Product Line
                      </button>
                    </div>

                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {orderModal.lines.map((l, idx) => {
                        const avail = getStoreAvailableStock(
                          orderModal.Fulfillment_Store_ID,
                          l.Variant_ID,
                          orderModal.editing
                        );
                        return (
                          <div
                            key={idx}
                            className="grid grid-cols-[1fr_72px_92px_84px_26px] gap-2 items-center"
                          >
                            <select
                              value={l.Variant_ID}
                              onChange={(e) => {
                                const v = variantMap.get(e.target.value);
                                setOrderModal((p) => ({
                                  ...p,
                                  lines: p.lines.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          Variant_ID: e.target.value,
                                          Selling_Price: String(
                                            v?.Selling_Price ?? 0
                                          ),
                                        }
                                      : row
                                  ),
                                }));
                              }}
                              className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                            >
                              {activeVariants.map((v) => {
                                const vAvail = getStoreAvailableStock(
                                  orderModal.Fulfillment_Store_ID,
                                  v.Variant_ID,
                                  orderModal.editing
                                );
                                return (
                                  <option key={v.Variant_ID} value={v.Variant_ID}>
                                    {v.SKU} — Avail: {vAvail}
                                  </option>
                                );
                              })}
                            </select>
                            <input
                              type="number"
                              min="1"
                              max={Math.max(1, avail)}
                              title={`Available: ${avail}`}
                              value={l.Quantity}
                              onChange={(e) =>
                                setOrderModal((p) => ({
                                  ...p,
                                  lines: p.lines.map((row, i) =>
                                    i === idx
                                      ? {...row, Quantity: e.target.value}
                                      : row
                                  ),
                                }))
                              }
                              className="px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                              placeholder="Qty"
                            />
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={l.Selling_Price}
                              onChange={(e) =>
                                setOrderModal((p) => ({
                                  ...p,
                                  lines: p.lines.map((row, i) =>
                                    i === idx
                                      ? {...row, Selling_Price: e.target.value}
                                      : row
                                  ),
                                }))
                              }
                              className="px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                              placeholder="Price"
                            />
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={l.Line_Discount}
                              onChange={(e) =>
                                setOrderModal((p) => ({
                                  ...p,
                                  lines: p.lines.map((row, i) =>
                                    i === idx
                                      ? {...row, Line_Discount: e.target.value}
                                      : row
                                  ),
                                }))
                              }
                              className="px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                              placeholder="Disc."
                            />
                            {orderModal.lines.length > 1 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setOrderModal((p) => ({
                                    ...p,
                                    lines: p.lines.filter((_, i) => i !== idx),
                                  }))
                                }
                                className="p-1 text-slate-400 hover:text-red-600"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            ) : (
                              <span />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Order Discount
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={orderModal.Order_Discount}
                    onChange={(e) =>
                      setOrderModal((p) => ({
                        ...p,
                        Order_Discount: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Packaging Charge
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={orderModal.Packaging_Charge}
                    onChange={(e) =>
                      setOrderModal((p) => ({
                        ...p,
                        Packaging_Charge: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Shipping Charge
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={orderModal.Shipping_Charge}
                    onChange={(e) =>
                      setOrderModal((p) => ({
                        ...p,
                        Shipping_Charge: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Order Notes
                </label>
                <input
                  type="text"
                  value={orderModal.Notes}
                  onChange={(e) =>
                    setOrderModal((p) => ({...p, Notes: e.target.value}))
                  }
                  placeholder="Optional delivery or packaging notes"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {orderModal.isLockedEdit && (
                <div className="space-y-1">
                  <label className="text-xs font-medium text-red-700">
                    Audit Reason (Required for Post-Dispatch Edits)
                  </label>
                  <input
                    type="text"
                    value={orderModal.Reason}
                    onChange={(e) =>
                      setOrderModal((p) => ({...p, Reason: e.target.value}))
                    }
                    placeholder="Explain why this dispatched order is being modified"
                    className="w-full px-3 py-2 text-sm border border-red-300 rounded-lg"
                    required
                  />
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-700 flex items-center justify-between tabular-nums">
                <span>
                  Items Subtotal:{' '}
                  <strong>{modalTotals.itemsSubtotal.toLocaleString()}</strong>
                </span>
                <span>
                  Grand Total:{' '}
                  <strong className="text-slate-900">
                    {modalTotals.grandTotal.toLocaleString()}
                  </strong>
                </span>
              </div>

              {orderModal.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {orderModal.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOrderModal((p) => ({...p, isOpen: false}))}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Save Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
