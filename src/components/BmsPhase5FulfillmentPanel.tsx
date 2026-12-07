import React, {useMemo, useState} from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  ClipboardCheck,
  PackageCheck,
  Plus,
  RefreshCw,
  RotateCcw,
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
  type BmsOrder,
  type BmsPhase4Dataset,
} from '../lib/bmsPhase4Sheets';
import {
  BMS_INSPECTION_RESULTS,
  BMS_RETURN_CONDITIONS,
  type BmsPhase5Dataset,
  type BmsReturn,
} from '../lib/bmsPhase5Sheets';

interface BmsPhase5FulfillmentPanelProps {
  stores: BmsStore[];
  products: BmsProduct[];
  variants: BmsVariant[];
  customers: BmsCustomer[];
  inventoryDataset: BmsPhase3Dataset;
  ordersDataset: BmsPhase4Dataset;
  fulfillmentDataset: BmsPhase5Dataset;
  userEmail: string;
  isLoading: boolean;
  onRefresh: () => void;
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
}

type SubView = 'deliveries' | 'returns' | 'exchanges';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const BmsPhase5FulfillmentPanel: React.FC<
  BmsPhase5FulfillmentPanelProps
> = ({
  stores,
  products,
  variants,
  customers,
  inventoryDataset,
  ordersDataset,
  fulfillmentDataset,
  userEmail,
  isLoading,
  onRefresh,
  onRequestConfirmDelivery,
  onRequestReceiveReturn,
  onRequestInspectReturn,
  onRequestCreateExchange,
}) => {
  const [subView, setSubView] = useState<SubView>('deliveries');

  // 1. Confirm Delivery Modal
  const [deliveryModal, setDeliveryModal] = useState<{
    isOpen: boolean;
    order: BmsOrder | null;
    notes: string;
    lines: Array<{
      Order_Item_ID: string;
      SKU: string;
      Product_Name: string;
      Remaining: number;
      Delivered_Qty: string;
      Returned_Qty: string;
    }>;
    error: string | null;
  }>({
    isOpen: false,
    order: null,
    notes: '',
    lines: [],
    error: null,
  });

  // 2. Physical Return Receiving Modal
  const [receiveModal, setReceiveModal] = useState<{
    isOpen: boolean;
    order: BmsOrder | null;
    deliveryId: string;
    receivingStoreId: string;
    notes: string;
    lines: Array<{
      Order_Item_ID: string;
      SKU: string;
      Unreceived: number;
      Quantity: string;
      Condition: string;
    }>;
    error: string | null;
  }>({
    isOpen: false,
    order: null,
    deliveryId: '',
    receivingStoreId: stores[0]?.Store_ID ?? 'STR-01',
    notes: '',
    lines: [],
    error: null,
  });

  // 3. Return Inspection Modal
  const [inspectModal, setInspectModal] = useState<{
    isOpen: boolean;
    ret: BmsReturn | null;
    notes: string;
    lines: Array<{
      Return_Item_ID: string;
      SKU: string;
      Quantity: number;
      Condition: string;
      Inspection_Result: 'Sellable' | 'Damaged/Unsellable';
    }>;
    error: string | null;
  }>({
    isOpen: false,
    ret: null,
    notes: '',
    lines: [],
    error: null,
  });

  // 4. Exchange Modal
  const [exchangeModal, setExchangeModal] = useState<{
    isOpen: boolean;
    originalOrderId: string;
    returnId: string;
    storeId: string;
    orderSource: string;
    orderDiscount: string;
    packagingCharge: string;
    shippingCharge: string;
    returnedCreditAmount: string;
    notes: string;
    lines: Array<{
      Variant_ID: string;
      Quantity: string;
      Selling_Price: string;
      Line_Discount: string;
    }>;
    error: string | null;
  }>({
    isOpen: false,
    originalOrderId: '',
    returnId: '',
    storeId: stores[0]?.Store_ID ?? 'STR-01',
    orderSource: 'Other',
    orderDiscount: '0',
    packagingCharge: '0',
    shippingCharge: '80',
    returnedCreditAmount: '0',
    notes: '',
    lines: [],
    error: null,
  });

  const customerMap = useMemo(() => {
    const m = new Map<string, BmsCustomer>();
    for (const c of customers) m.set(c.Customer_ID, c);
    return m;
  }, [customers]);

  const productMap = useMemo(() => {
    const m = new Map<string, BmsProduct>();
    for (const p of products) m.set(p.Product_ID, p);
    return m;
  }, [products]);

  const variantMap = useMemo(() => {
    const m = new Map<string, BmsVariant>();
    for (const v of variants) m.set(v.Variant_ID, v);
    return m;
  }, [variants]);

  const activeVariants = useMemo(
    () => variants.filter((v) => v.Is_Active),
    [variants]
  );

  const getStoreAvailableStock = (storeId: string, variantId: string) => {
    const bal = inventoryDataset.balances.find(
      (b) => b.Store_ID === storeId && b.Variant_ID === variantId
    );
    return bal ? bal.Available_Stock : 0;
  };

  // Orders eligible for manual delivery confirmation
  const deliveryQueue = useMemo(
    () =>
      ordersDataset.orders.filter(
        (o) =>
          o.Order_Status === 'Dispatched' ||
          o.Order_Status === 'Partially Delivered'
      ),
    [ordersDataset.orders]
  );

  // Map received return quantities per Order_Item_ID
  const receivedReturnQtyByOrderItem = useMemo(() => {
    const m = new Map<string, number>();
    for (const ri of fulfillmentDataset.returnItems) {
      m.set(
        ri.Order_Item_ID,
        (m.get(ri.Order_Item_ID) ?? 0) + ri.Quantity
      );
    }
    return m;
  }, [fulfillmentDataset.returnItems]);

  // Orders that have confirmed returned quantities awaiting physical receiving
  const pendingPhysicalReturnOrders = useMemo(() => {
    return ordersDataset.orders.filter((ord) => {
      const items = ordersDataset.orderItems.filter(
        (i) => i.Order_ID === ord.Order_ID
      );
      return items.some(
        (i) =>
          i.Returned_Qty > (receivedReturnQtyByOrderItem.get(i.Order_Item_ID) ?? 0)
      );
    });
  }, [ordersDataset.orders, ordersDataset.orderItems, receivedReturnQtyByOrderItem]);

  const postDispatchOrders = useMemo(
    () =>
      ordersDataset.orders.filter((o) =>
        (BMS_POST_DISPATCH_STATUSES as readonly string[]).includes(
          o.Order_Status
        )
      ),
    [ordersDataset.orders]
  );

  const awaitingInspectionCount = useMemo(
    () =>
      fulfillmentDataset.returns.filter(
        (r) => r.Status === 'Awaiting Inspection'
      ).length,
    [fulfillmentDataset.returns]
  );

  const openConfirmDelivery = (ord: BmsOrder) => {
    const lines = ordersDataset.orderItems
      .filter((i) => i.Order_ID === ord.Order_ID)
      .map((i) => {
        const remaining = Math.max(
          0,
          i.Quantity - i.Delivered_Qty - i.Returned_Qty
        );
        return {
          Order_Item_ID: i.Order_Item_ID,
          SKU: i.SKU,
          Product_Name: productMap.get(i.Product_ID)?.Product_Name || i.Product_ID,
          Remaining: remaining,
          Delivered_Qty: String(remaining),
          Returned_Qty: '0',
        };
      })
      .filter((l) => l.Remaining > 0);

    setDeliveryModal({
      isOpen: true,
      order: ord,
      notes: '',
      lines,
      error: null,
    });
  };

  const openReceiveReturn = (ord: BmsOrder) => {
    const latestDel = fulfillmentDataset.deliveries.find(
      (d) => d.Order_ID === ord.Order_ID
    );
    const lines = ordersDataset.orderItems
      .filter((i) => i.Order_ID === ord.Order_ID)
      .map((i) => {
        const unreceived = Math.max(
          0,
          i.Returned_Qty -
            (receivedReturnQtyByOrderItem.get(i.Order_Item_ID) ?? 0)
        );
        return {
          Order_Item_ID: i.Order_Item_ID,
          SKU: i.SKU,
          Unreceived: unreceived,
          Quantity: String(unreceived),
          Condition: BMS_RETURN_CONDITIONS[0],
        };
      })
      .filter((l) => l.Unreceived > 0);

    setReceiveModal({
      isOpen: true,
      order: ord,
      deliveryId: latestDel?.Delivery_ID ?? '',
      receivingStoreId: ord.Fulfillment_Store_ID,
      notes: '',
      lines,
      error: null,
    });
  };

  const openInspectReturn = (ret: BmsReturn) => {
    const items = fulfillmentDataset.returnItems
      .filter((ri) => ri.Return_ID === ret.Return_ID)
      .map((ri) => ({
        Return_Item_ID: ri.Return_Item_ID,
        SKU: variantMap.get(ri.Variant_ID)?.SKU || ri.Variant_ID,
        Quantity: ri.Quantity,
        Condition: ri.Condition || BMS_RETURN_CONDITIONS[0],
        Inspection_Result: 'Sellable' as const,
      }));

    setInspectModal({
      isOpen: true,
      ret,
      notes: '',
      lines: items,
      error: null,
    });
  };

  const openCreateExchange = () => {
    const defaultOrd = postDispatchOrders[0];
    const firstVar = activeVariants[0] ?? variants[0];
    setExchangeModal({
      isOpen: true,
      originalOrderId: defaultOrd?.Order_ID ?? '',
      returnId: '',
      storeId: defaultOrd?.Fulfillment_Store_ID ?? stores[0]?.Store_ID ?? 'STR-01',
      orderSource: defaultOrd?.Order_Source ?? 'Facebook',
      orderDiscount: '0',
      packagingCharge: '0',
      shippingCharge: '80',
      returnedCreditAmount: '0',
      notes: '',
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

  const exchangeTotals = useMemo(() => {
    const itemsSubtotal = round2(
      exchangeModal.lines.reduce((sum, l) => {
        const q = Math.max(0, Math.floor(Number(l.Quantity || 0)));
        const p = Math.max(0, Number(l.Selling_Price || 0));
        const d = Math.max(0, Number(l.Line_Discount || 0));
        return sum + Math.max(0, q * p - d);
      }, 0)
    );
    const replacementTotal = round2(
      itemsSubtotal -
        Math.max(0, Number(exchangeModal.orderDiscount || 0)) +
        Math.max(0, Number(exchangeModal.packagingCharge || 0)) +
        Math.max(0, Number(exchangeModal.shippingCharge || 0))
    );
    const credit = Math.max(0, Number(exchangeModal.returnedCreditAmount || 0));
    const priceDifference = round2(replacementTotal - credit);
    return {itemsSubtotal, replacementTotal, priceDifference};
  }, [exchangeModal]);

  const handleSubmitDelivery = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryModal.order) return;

    const parsed: Array<{
      Order_Item_ID: string;
      SKU: string;
      Delivered_Qty: number;
      Returned_Qty: number;
    }> = [];
    for (const l of deliveryModal.lines) {
      const delQty = Math.floor(Number(l.Delivered_Qty || 0));
      const retQty = Math.floor(Number(l.Returned_Qty || 0));
      if (
        Number.isNaN(delQty) ||
        Number.isNaN(retQty) ||
        delQty < 0 ||
        retQty < 0
      ) {
        setDeliveryModal((p) => ({
          ...p,
          error: 'Delivered and returned quantities must be >= 0.',
        }));
        return;
      }
      if (delQty + retQty > l.Remaining) {
        setDeliveryModal((p) => ({
          ...p,
          error: `${l.SKU}: Delivered (${delQty}) + Returned (${retQty}) exceeds Remaining (${l.Remaining}).`,
        }));
        return;
      }
      if (delQty > 0 || retQty > 0) {
        parsed.push({
          Order_Item_ID: l.Order_Item_ID,
          SKU: l.SKU,
          Delivered_Qty: delQty,
          Returned_Qty: retQty,
        });
      }
    }

    if (parsed.length === 0) {
      setDeliveryModal((p) => ({
        ...p,
        error: 'Enter at least one delivered or returned quantity > 0.',
      }));
      return;
    }

    const ord = deliveryModal.order;
    setDeliveryModal((p) => ({...p, isOpen: false, error: null}));
    onRequestConfirmDelivery({
      orderId: ord.Order_ID,
      storeId: ord.Fulfillment_Store_ID,
      notes: deliveryModal.notes.trim(),
      items: parsed,
    });
  };

  const handleSubmitReceiveReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveModal.order) return;

    const parsed: Array<{
      Order_Item_ID: string;
      SKU: string;
      Quantity: number;
      Condition: string;
    }> = [];
    for (const l of receiveModal.lines) {
      const qty = Math.floor(Number(l.Quantity || 0));
      if (Number.isNaN(qty) || qty < 0) {
        setReceiveModal((p) => ({
          ...p,
          error: 'Received quantity must be >= 0.',
        }));
        return;
      }
      if (qty > l.Unreceived) {
        setReceiveModal((p) => ({
          ...p,
          error: `${l.SKU}: Entered ${qty} exceeds unreceived returned qty (${l.Unreceived}).`,
        }));
        return;
      }
      if (qty > 0) {
        parsed.push({
          Order_Item_ID: l.Order_Item_ID,
          SKU: l.SKU,
          Quantity: qty,
          Condition: l.Condition,
        });
      }
    }

    if (parsed.length === 0) {
      setReceiveModal((p) => ({
        ...p,
        error: 'Enter Quantity > 0 for at least one returned item.',
      }));
      return;
    }

    const ord = receiveModal.order;
    setReceiveModal((p) => ({...p, isOpen: false, error: null}));
    onRequestReceiveReturn({
      orderId: ord.Order_ID,
      deliveryId: receiveModal.deliveryId,
      receivingStoreId: receiveModal.receivingStoreId,
      originStoreId: ord.Fulfillment_Store_ID,
      notes: receiveModal.notes.trim(),
      items: parsed,
    });
  };

  const handleSubmitInspectReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectModal.ret) return;
    const ret = inspectModal.ret;
    setInspectModal((p) => ({...p, isOpen: false, error: null}));
    onRequestInspectReturn({
      returnId: ret.Return_ID,
      orderId: ret.Order_ID,
      receivingStoreId: ret.Receiving_Store_ID,
      notes: inspectModal.notes.trim(),
      items: inspectModal.lines,
    });
  };

  const handleSubmitExchange = (e: React.FormEvent) => {
    e.preventDefault();
    const orig = ordersDataset.orders.find(
      (o) => o.Order_ID === exchangeModal.originalOrderId
    );
    if (!orig) {
      setExchangeModal((p) => ({
        ...p,
        error: 'Select a valid post-dispatch original order.',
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
    const reqByVar = new Map<string, number>();

    for (const l of exchangeModal.lines) {
      const v = variantMap.get(l.Variant_ID);
      const qty = Math.floor(Number(l.Quantity || 0));
      const price = Number(l.Selling_Price || 0);
      const disc = Number(l.Line_Discount || 0);
      if (!v || qty <= 0 || price < 0 || disc < 0 || qty * price - disc < 0) {
        setExchangeModal((p) => ({
          ...p,
          error: 'Every replacement line requires a valid variant, qty > 0, and non-negative subtotal.',
        }));
        return;
      }
      reqByVar.set(v.Variant_ID, (reqByVar.get(v.Variant_ID) ?? 0) + qty);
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

    for (const [vid, need] of reqByVar.entries()) {
      const avail = getStoreAvailableStock(exchangeModal.storeId, vid);
      if (need > avail) {
        const sku = variantMap.get(vid)?.SKU ?? vid;
        setExchangeModal((p) => ({
          ...p,
          error: `Insufficient stock for ${sku} at ${exchangeModal.storeId} (Avail: ${avail}, Need: ${need}).`,
        }));
        return;
      }
    }

    const cust = customerMap.get(orig.Customer_ID);
    setExchangeModal((p) => ({...p, isOpen: false, error: null}));
    onRequestCreateExchange({
      originalOrderId: orig.Order_ID,
      returnId: exchangeModal.returnId,
      customerId: orig.Customer_ID,
      customerName: cust?.Customer_Name || orig.Customer_ID,
      orderSource: exchangeModal.orderSource,
      storeId: exchangeModal.storeId,
      salespersonId: userEmail,
      orderDiscount: Number(exchangeModal.orderDiscount || 0),
      packagingCharge: Number(exchangeModal.packagingCharge || 0),
      shippingCharge: Number(exchangeModal.shippingCharge || 0),
      returnedCreditAmount: Number(exchangeModal.returnedCreditAmount || 0),
      priceDifference: exchangeTotals.priceDifference,
      notes: exchangeModal.notes.trim(),
      items: parsedItems,
    });
  };

  return (
    <div className="space-y-6">
      {/* Sub-view Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubView('deliveries')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subView === 'deliveries'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            Deliveries ({deliveryQueue.length} pending)
          </button>
          <button
            type="button"
            onClick={() => setSubView('returns')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subView === 'returns'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Returns &amp; Inspection ({pendingPhysicalReturnOrders.length} to receive ·{' '}
            {awaitingInspectionCount} to inspect)
          </button>
          <button
            type="button"
            onClick={() => setSubView('exchanges')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subView === 'exchanges'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Exchanges ({fulfillmentDataset.exchanges.length})
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            aria-label="Refresh fulfillment data"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          {subView === 'exchanges' && (
            <button
              type="button"
              onClick={openCreateExchange}
              disabled={postDispatchOrders.length === 0 || activeVariants.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Exchange
            </button>
          )}
        </div>
      </div>

      {/* DELIVERIES TAB */}
      {subView === 'deliveries' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Dispatched Orders Awaiting Item-Level Confirmation
                </h2>
                <p className="text-xs text-slate-500">
                  Confirm full delivery, partial delivery, or full return per item.
                  Courier returns move to Returned_Awaiting_Inspection—never straight
                  to Available_Stock.
                </p>
              </div>
            </div>
            {deliveryQueue.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No dispatched or partially delivered orders are pending delivery
                confirmation.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Order</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Store · Status</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deliveryQueue.map((ord) => {
                      const cust = customerMap.get(ord.Customer_ID);
                      return (
                        <tr key={ord.Order_ID} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                            {ord.Order_ID}
                            <div className="text-slate-400 font-sans font-normal">
                              {ord.Order_Date}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900">
                              {cust?.Customer_Name || ord.Customer_ID}
                            </div>
                            <div className="font-mono text-slate-500">
                              {cust?.Phone || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            <span className="font-mono">
                              {ord.Fulfillment_Store_ID}
                            </span>{' '}
                            <span aria-hidden="true">·</span> {ord.Order_Status}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            {ord.Grand_Total.toLocaleString()}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => openConfirmDelivery(ord)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirm Delivery
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Confirmed Delivery Log ({fulfillmentDataset.deliveries.length})
              </h2>
            </div>
            {fulfillmentDataset.deliveries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No manual deliveries confirmed yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Delivery ID</th>
                      <th className="py-2.5 px-3">Order ID</th>
                      <th className="py-2.5 px-3">Outcome</th>
                      <th className="py-2.5 px-3">Confirmed By</th>
                      <th className="py-2.5 px-4">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fulfillmentDataset.deliveries.map((d) => (
                      <tr key={d.Delivery_ID}>
                        <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                          {d.Delivery_ID}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700">
                          {d.Order_ID}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          {d.Delivery_Outcome}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {d.Confirmed_By} · {d.Confirmed_At.slice(0, 10)}
                        </td>
                        <td className="py-2.5 px-4 text-slate-500">
                          {d.Notes || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* RETURNS & INSPECTION TAB */}
      {subView === 'returns' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Courier Returns Awaiting Physical Store Receipt
              </h2>
              <p className="text-xs text-slate-500">
                Receive returned parcels physically at either store before
                inspecting sellability.
              </p>
            </div>
            {pendingPhysicalReturnOrders.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                All returned quantities have been physically received at a store.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Order</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Origin Store</th>
                      <th className="py-2.5 px-3 text-right">Unreceived Units</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingPhysicalReturnOrders.map((ord) => {
                      const cust = customerMap.get(ord.Customer_ID);
                      const unreceived = ordersDataset.orderItems
                        .filter((i) => i.Order_ID === ord.Order_ID)
                        .reduce(
                          (s, i) =>
                            s +
                            Math.max(
                              0,
                              i.Returned_Qty -
                                (receivedReturnQtyByOrderItem.get(
                                  i.Order_Item_ID
                                ) ?? 0)
                            ),
                          0
                        );
                      return (
                        <tr key={ord.Order_ID} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                            {ord.Order_ID}
                          </td>
                          <td className="py-3 px-3">
                            {cust?.Customer_Name || ord.Customer_ID}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-600">
                            {ord.Fulfillment_Store_ID}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                            {unreceived}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => openReceiveReturn(ord)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Receive Physical Return
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">
                Physical Returns &amp; Inspection Queue (
                {fulfillmentDataset.returns.length})
              </h2>
            </div>
            {fulfillmentDataset.returns.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No physical return receipts recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Return ID</th>
                      <th className="py-2.5 px-3">Order · Delivery</th>
                      <th className="py-2.5 px-3">Receiving Store</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Action / Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {fulfillmentDataset.returns.map((ret) => {
                      const items = fulfillmentDataset.returnItems.filter(
                        (ri) => ri.Return_ID === ret.Return_ID
                      );
                      return (
                        <tr key={ret.Return_ID}>
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                            {ret.Return_ID}
                            <div className="text-slate-400 font-sans font-normal">
                              {ret.Received_At.slice(0, 10)}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700">
                            {ret.Order_ID}
                            {ret.Delivery_ID ? ` · ${ret.Delivery_ID}` : ''}
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700">
                            {ret.Receiving_Store_ID}
                          </td>
                          <td
                            className={`py-3 px-3 font-medium ${
                              ret.Status === 'Inspected'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {ret.Status}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {ret.Status === 'Awaiting Inspection' ? (
                              <button
                                type="button"
                                onClick={() => openInspectReturn(ret)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                                Inspect Items
                              </button>
                            ) : (
                              <span className="text-slate-600">
                                {items
                                  .map(
                                    (i) =>
                                      `${
                                        variantMap.get(i.Variant_ID)?.SKU ||
                                        i.Variant_ID
                                      }: ${i.Inspection_Result}`
                                  )
                                  .join(' · ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EXCHANGES TAB */}
      {subView === 'exchanges' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Linked Order Exchanges ({fulfillmentDataset.exchanges.length})
            </h2>
            <p className="text-xs text-slate-500">
              Every exchange links Original_Order_ID to an independent
              Replacement_Order_ID with its own Stock_Reservations and dispatch
              records.
            </p>
          </div>
          {fulfillmentDataset.exchanges.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No exchanges recorded yet. Create an exchange from any
              post-dispatch order.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-2.5 px-4">Exchange ID</th>
                    <th className="py-2.5 px-3">Original → Replacement</th>
                    <th className="py-2.5 px-3">Store · Return ID</th>
                    <th className="py-2.5 px-3 text-right">Price Diff.</th>
                    <th className="py-2.5 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {fulfillmentDataset.exchanges.map((ex) => (
                    <tr key={ex.Exchange_ID}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {ex.Exchange_ID}
                        <div className="text-slate-400 font-sans font-normal">
                          {ex.Created_At.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-800">
                        {ex.Original_Order_ID} →{' '}
                        <span className="font-semibold text-emerald-700">
                          {ex.Replacement_Order_ID}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600">
                        {ex.Fulfillment_Store_ID}
                        {ex.Return_ID ? ` · ${ex.Return_ID}` : ''}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                        {ex.Price_Difference.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {ex.Notes || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: CONFIRM DELIVERY */}
      {deliveryModal.isOpen && deliveryModal.order && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Manual Delivery Confirmation — {deliveryModal.order.Order_ID}
                </h3>
                <p className="text-xs text-slate-500">
                  Record Delivered and Returned quantities separately per line item.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeliveryModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSubmitDelivery}
              className="p-6 space-y-4 overflow-y-auto"
            >
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3">SKU / Product</th>
                      <th className="py-2 px-3 text-right">Remaining</th>
                      <th className="py-2 px-3 text-right">Delivered Qty</th>
                      <th className="py-2 px-3 text-right">Returned Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deliveryModal.lines.map((l, idx) => (
                      <tr key={l.Order_Item_ID}>
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-medium text-slate-900">
                            {l.SKU}
                          </div>
                          <div className="text-slate-500">{l.Product_Name}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {l.Remaining}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            max={l.Remaining}
                            value={l.Delivered_Qty}
                            onChange={(e) =>
                              setDeliveryModal((p) => ({
                                ...p,
                                lines: p.lines.map((row, i) =>
                                  i === idx
                                    ? {...row, Delivered_Qty: e.target.value}
                                    : row
                                ),
                              }))
                            }
                            className="w-20 px-2 py-1 text-xs font-mono text-right border border-slate-300 rounded-lg"
                          />
                        </td>
                        <td className="py-2 px-3 text-right">
                          <input
                            type="number"
                            min="0"
                            max={l.Remaining}
                            value={l.Returned_Qty}
                            onChange={(e) =>
                              setDeliveryModal((p) => ({
                                ...p,
                                lines: p.lines.map((row, i) =>
                                  i === idx
                                    ? {...row, Returned_Qty: e.target.value}
                                    : row
                                ),
                              }))
                            }
                            className="w-20 px-2 py-1 text-xs font-mono text-right border border-slate-300 rounded-lg"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Delivery Notes
                </label>
                <input
                  type="text"
                  value={deliveryModal.notes}
                  onChange={(e) =>
                    setDeliveryModal((p) => ({...p, notes: e.target.value}))
                  }
                  placeholder="Optional courier rider / partial delivery notes"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {deliveryModal.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {deliveryModal.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setDeliveryModal((p) => ({...p, isOpen: false}))
                  }
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Confirm Delivery
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: RECEIVE PHYSICAL RETURN */}
      {receiveModal.isOpen && receiveModal.order && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Physical Return Receipt — {receiveModal.order.Order_ID}
                </h3>
                <p className="text-xs text-slate-500">
                  Items stay off-shelf in Awaiting Inspection until inspected.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReceiveModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSubmitReceiveReturn}
              className="p-6 space-y-4 overflow-y-auto"
            >
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Physical Receiving Store
                </label>
                <select
                  value={receiveModal.receivingStoreId}
                  onChange={(e) =>
                    setReceiveModal((p) => ({
                      ...p,
                      receivingStoreId: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {stores.map((s) => (
                    <option key={s.Store_ID} value={s.Store_ID}>
                      {s.Store_Name} ({s.Store_ID})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                {receiveModal.lines.map((l, idx) => (
                  <div
                    key={l.Order_Item_ID}
                    className="grid grid-cols-[1fr_84px_150px] gap-2 items-center border border-slate-200 rounded-lg p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-mono font-medium text-slate-900">
                        {l.SKU}
                      </div>
                      <div className="text-slate-500">
                        Unreceived: {l.Unreceived}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={l.Unreceived}
                      value={l.Quantity}
                      onChange={(e) =>
                        setReceiveModal((p) => ({
                          ...p,
                          lines: p.lines.map((row, i) =>
                            i === idx ? {...row, Quantity: e.target.value} : row
                          ),
                        }))
                      }
                      className="px-2 py-1.5 font-mono text-right border border-slate-300 rounded-lg"
                    />
                    <select
                      value={l.Condition}
                      onChange={(e) =>
                        setReceiveModal((p) => ({
                          ...p,
                          lines: p.lines.map((row, i) =>
                            i === idx ? {...row, Condition: e.target.value} : row
                          ),
                        }))
                      }
                      className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg"
                    >
                      {BMS_RETURN_CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Receiving Notes
                </label>
                <input
                  type="text"
                  value={receiveModal.notes}
                  onChange={(e) =>
                    setReceiveModal((p) => ({...p, notes: e.target.value}))
                  }
                  placeholder="Optional parcel condition on arrival"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {receiveModal.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {receiveModal.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setReceiveModal((p) => ({...p, isOpen: false}))
                  }
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Record Physical Receipt
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: INSPECT RETURN */}
      {inspectModal.isOpen && inspectModal.ret && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Inspect Return — {inspectModal.ret.Return_ID}
                </h3>
                <p className="text-xs text-slate-500">
                  Store: {inspectModal.ret.Receiving_Store_ID}. Only Sellable
                  items return to Available_Stock.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSubmitInspectReturn}
              className="p-6 space-y-4 overflow-y-auto"
            >
              <div className="space-y-2">
                {inspectModal.lines.map((l, idx) => (
                  <div
                    key={l.Return_Item_ID}
                    className="grid grid-cols-[1fr_140px_150px] gap-2 items-center border border-slate-200 rounded-lg p-2.5 text-xs"
                  >
                    <div>
                      <div className="font-mono font-medium text-slate-900">
                        {l.SKU} × {l.Quantity}
                      </div>
                    </div>
                    <select
                      value={l.Condition}
                      onChange={(e) =>
                        setInspectModal((p) => ({
                          ...p,
                          lines: p.lines.map((row, i) =>
                            i === idx ? {...row, Condition: e.target.value} : row
                          ),
                        }))
                      }
                      className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg"
                    >
                      {BMS_RETURN_CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={l.Inspection_Result}
                      onChange={(e) =>
                        setInspectModal((p) => ({
                          ...p,
                          lines: p.lines.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  Inspection_Result: e.target.value as
                                    | 'Sellable'
                                    | 'Damaged/Unsellable',
                                }
                              : row
                          ),
                        }))
                      }
                      className="px-2 py-1.5 bg-white border border-slate-300 rounded-lg font-medium"
                    >
                      {BMS_INSPECTION_RESULTS.map((res) => (
                        <option key={res} value={res}>
                          {res}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Inspection Notes
                </label>
                <input
                  type="text"
                  value={inspectModal.notes}
                  onChange={(e) =>
                    setInspectModal((p) => ({...p, notes: e.target.value}))
                  }
                  placeholder="Inspection remarks (box condition, scuffing, etc.)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setInspectModal((p) => ({...p, isOpen: false}))
                  }
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Complete Inspection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: CREATE LINKED EXCHANGE */}
      {exchangeModal.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Create Linked Exchange Replacement Order
                </h3>
                <p className="text-xs text-slate-500">
                  Creates an independent replacement order linked via
                  Original_Order_ID with separate stock reservations &amp; dispatch.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExchangeModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={handleSubmitExchange}
              className="p-6 space-y-4 overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Original Order
                  </label>
                  <select
                    value={exchangeModal.originalOrderId}
                    onChange={(e) => {
                      const ord = ordersDataset.orders.find(
                        (o) => o.Order_ID === e.target.value
                      );
                      setExchangeModal((p) => ({
                        ...p,
                        originalOrderId: e.target.value,
                        returnId: '',
                        storeId: ord?.Fulfillment_Store_ID ?? p.storeId,
                        orderSource: ord?.Order_Source ?? p.orderSource,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                  >
                    {postDispatchOrders.map((o) => (
                      <option key={o.Order_ID} value={o.Order_ID}>
                        {o.Order_ID} —{' '}
                        {customerMap.get(o.Customer_ID)?.Customer_Name ||
                          o.Customer_ID}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Linked Return (Optional)
                  </label>
                  <select
                    value={exchangeModal.returnId}
                    onChange={(e) =>
                      setExchangeModal((p) => ({
                        ...p,
                        returnId: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                  >
                    <option value="">None / Direct Exchange</option>
                    {fulfillmentDataset.returns
                      .filter(
                        (r) => r.Order_ID === exchangeModal.originalOrderId
                      )
                      .map((r) => (
                        <option key={r.Return_ID} value={r.Return_ID}>
                          {r.Return_ID} ({r.Status})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Fulfillment Store
                  </label>
                  <select
                    value={exchangeModal.storeId}
                    onChange={(e) =>
                      setExchangeModal((p) => ({...p, storeId: e.target.value}))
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

              {/* Replacement Lines */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Replacement SKUs ({exchangeModal.storeId} Availability)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const v = activeVariants[0] ?? variants[0];
                      setExchangeModal((p) => ({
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
                    Add Replacement SKU
                  </button>
                </div>

                <div className="space-y-2">
                  {exchangeModal.lines.map((l, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[1fr_72px_92px_84px_26px] gap-2 items-center"
                    >
                      <select
                        value={l.Variant_ID}
                        onChange={(e) => {
                          const v = variantMap.get(e.target.value);
                          setExchangeModal((p) => ({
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
                        {activeVariants.map((v) => (
                          <option key={v.Variant_ID} value={v.Variant_ID}>
                            {v.SKU} — Avail:{' '}
                            {getStoreAvailableStock(
                              exchangeModal.storeId,
                              v.Variant_ID
                            )}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        value={l.Quantity}
                        onChange={(e) =>
                          setExchangeModal((p) => ({
                            ...p,
                            lines: p.lines.map((row, i) =>
                              i === idx
                                ? {...row, Quantity: e.target.value}
                                : row
                            ),
                          }))
                        }
                        className="px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={l.Selling_Price}
                        onChange={(e) =>
                          setExchangeModal((p) => ({
                            ...p,
                            lines: p.lines.map((row, i) =>
                              i === idx
                                ? {...row, Selling_Price: e.target.value}
                                : row
                            ),
                          }))
                        }
                        className="px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={l.Line_Discount}
                        onChange={(e) =>
                          setExchangeModal((p) => ({
                            ...p,
                            lines: p.lines.map((row, i) =>
                              i === idx
                                ? {...row, Line_Discount: e.target.value}
                                : row
                            ),
                          }))
                        }
                        className="px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                      {exchangeModal.lines.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setExchangeModal((p) => ({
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
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Returned Credit
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={exchangeModal.returnedCreditAmount}
                    onChange={(e) =>
                      setExchangeModal((p) => ({
                        ...p,
                        returnedCreditAmount: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Order Discount
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={exchangeModal.orderDiscount}
                    onChange={(e) =>
                      setExchangeModal((p) => ({
                        ...p,
                        orderDiscount: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Packaging
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={exchangeModal.packagingCharge}
                    onChange={(e) =>
                      setExchangeModal((p) => ({
                        ...p,
                        packagingCharge: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Shipping
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={exchangeModal.shippingCharge}
                    onChange={(e) =>
                      setExchangeModal((p) => ({
                        ...p,
                        shippingCharge: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Exchange Notes
                </label>
                <input
                  type="text"
                  value={exchangeModal.notes}
                  onChange={(e) =>
                    setExchangeModal((p) => ({...p, notes: e.target.value}))
                  }
                  placeholder="Reason for exchange (e.g. Size 38 -> 39)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-700 flex items-center justify-between tabular-nums">
                <span>
                  Replacement Total:{' '}
                  <strong>{exchangeTotals.replacementTotal.toLocaleString()}</strong>
                </span>
                <span>
                  Net Price Difference:{' '}
                  <strong className="text-slate-900">
                    {exchangeTotals.priceDifference.toLocaleString()}
                  </strong>
                </span>
              </div>

              {exchangeModal.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {exchangeModal.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setExchangeModal((p) => ({...p, isOpen: false}))
                  }
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Create Exchange
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
