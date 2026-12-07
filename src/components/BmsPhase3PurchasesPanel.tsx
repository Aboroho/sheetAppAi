import React, {useMemo, useState} from 'react';
import {
  Building2,
  PackagePlus,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Truck,
  X,
} from 'lucide-react';
import {
  generateBmsId,
  type BmsStore,
  type BmsVariant,
} from '../lib/bmsPhase2Sheets';
import type {
  BmsPhase3Dataset,
  BmsPurchase,
  BmsSupplier,
} from '../lib/bmsPhase3Sheets';

interface BmsPhase3PurchasesPanelProps {
  stores: BmsStore[];
  variants: BmsVariant[];
  dataset: BmsPhase3Dataset;
  isLoading: boolean;
  onRefresh: () => void;
  onRequestSaveSupplier: (
    isEdit: boolean,
    supplierName: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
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
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const BmsPhase3PurchasesPanel: React.FC<BmsPhase3PurchasesPanelProps> = ({
  stores,
  variants,
  dataset,
  isLoading,
  onRefresh,
  onRequestSaveSupplier,
  onRequestCreatePurchase,
  onRequestReceivePurchase,
}) => {
  const [subTab, setSubTab] = useState<'purchases' | 'suppliers'>('purchases');
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(
    null
  );

  // Supplier Modal
  const [supplierForm, setSupplierForm] = useState<{
    isOpen: boolean;
    editing: BmsSupplier | null;
    Supplier_Name: string;
    Phone: string;
    Address: string;
    Notes: string;
    Is_Active: boolean;
    error: string | null;
  }>({
    isOpen: false,
    editing: null,
    Supplier_Name: '',
    Phone: '',
    Address: '',
    Notes: '',
    Is_Active: true,
    error: null,
  });

  // Create Purchase Order Modal
  const [poModal, setPoModal] = useState<{
    isOpen: boolean;
    Supplier_ID: string;
    Receiving_Store_ID: string;
    Purchase_Date: string;
    Additional_Expense: string;
    Paid_Amount: string;
    Notes: string;
    lines: Array<{Variant_ID: string; Ordered_Qty: string; Unit_Cost: string}>;
    error: string | null;
  }>({
    isOpen: false,
    Supplier_ID: dataset.suppliers[0]?.Supplier_ID ?? '',
    Receiving_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
    Purchase_Date: new Date().toISOString().slice(0, 10),
    Additional_Expense: '0',
    Paid_Amount: '0',
    Notes: '',
    lines: [
      {
        Variant_ID: variants[0]?.Variant_ID ?? '',
        Ordered_Qty: '10',
        Unit_Cost: '0',
      },
    ],
    error: null,
  });

  // Receive Purchase Modal
  const [receiveModal, setReceiveModal] = useState<{
    isOpen: boolean;
    purchase: BmsPurchase | null;
    Receipt_Date: string;
    Notes: string;
    quantities: Record<string, string>;
    error: string | null;
  }>({
    isOpen: false,
    purchase: null,
    Receipt_Date: new Date().toISOString().slice(0, 10),
    Notes: '',
    quantities: {},
    error: null,
  });

  const supplierMap = useMemo(() => {
    const m = new Map<string, BmsSupplier>();
    for (const s of dataset.suppliers) m.set(s.Supplier_ID, s);
    return m;
  }, [dataset.suppliers]);

  const variantMap = useMemo(() => {
    const m = new Map<string, BmsVariant>();
    for (const v of variants) m.set(v.Variant_ID, v);
    return m;
  }, [variants]);

  const storeMap = useMemo(() => {
    const m = new Map<string, BmsStore>();
    for (const s of stores) m.set(s.Store_ID, s);
    return m;
  }, [stores]);

  const selectedPurchase = useMemo(
    () =>
      dataset.purchases.find((p) => p.Purchase_ID === selectedPurchaseId) ??
      null,
    [dataset.purchases, selectedPurchaseId]
  );

  const selectedPoItems = useMemo(
    () =>
      selectedPurchase
        ? dataset.purchaseItems.filter(
            (i) => i.Purchase_ID === selectedPurchase.Purchase_ID
          )
        : [],
    [dataset.purchaseItems, selectedPurchase]
  );

  const selectedPoReceipts = useMemo(
    () =>
      selectedPurchase
        ? dataset.receipts.filter(
            (r) => r.Purchase_ID === selectedPurchase.Purchase_ID
          )
        : [],
    [dataset.receipts, selectedPurchase]
  );

  // Live PO calculations
  const poPreview = useMemo(() => {
    const addExp = Math.max(0, Number(poModal.Additional_Expense || 0));
    let totalUnits = 0;
    let subtotal = 0;
    for (const l of poModal.lines) {
      const q = Math.max(0, Math.floor(Number(l.Ordered_Qty || 0)));
      const c = Math.max(0, Number(l.Unit_Cost || 0));
      totalUnits += q;
      subtotal += q * c;
    }
    const perUnit = totalUnits > 0 ? round2(addExp / totalUnits) : 0;
    return {
      totalUnits,
      subtotal: round2(subtotal),
      perUnit,
      totalCost: round2(subtotal + addExp),
    };
  }, [poModal.lines, poModal.Additional_Expense]);

  const openCreateSupplier = () => {
    setSupplierForm({
      isOpen: true,
      editing: null,
      Supplier_Name: '',
      Phone: '',
      Address: '',
      Notes: '',
      Is_Active: true,
      error: null,
    });
  };

  const openEditSupplier = (s: BmsSupplier) => {
    setSupplierForm({
      isOpen: true,
      editing: s,
      Supplier_Name: s.Supplier_Name,
      Phone: s.Phone,
      Address: s.Address,
      Notes: s.Notes,
      Is_Active: s.Is_Active,
      error: null,
    });
  };

  const handleSubmitSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    const name = supplierForm.Supplier_Name.trim();
    if (!name) {
      setSupplierForm((p) => ({...p, error: 'Supplier Name is required.'}));
      return;
    }
    const editing = supplierForm.editing;
    const values: Record<string, string> = {
      Supplier_ID: editing ? editing.Supplier_ID : generateBmsId('SUP'),
      Supplier_Name: name,
      Phone: supplierForm.Phone.trim(),
      Address: supplierForm.Address.trim(),
      Notes: supplierForm.Notes.trim(),
      Is_Active: supplierForm.Is_Active ? 'TRUE' : 'FALSE',
    };
    setSupplierForm((p) => ({...p, isOpen: false, error: null}));
    onRequestSaveSupplier(Boolean(editing), name, values, editing?.rowNumber);
  };

  const openCreatePoModal = () => {
    setPoModal({
      isOpen: true,
      Supplier_ID: dataset.suppliers[0]?.Supplier_ID ?? '',
      Receiving_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
      Purchase_Date: new Date().toISOString().slice(0, 10),
      Additional_Expense: '0',
      Paid_Amount: '0',
      Notes: '',
      lines: [
        {
          Variant_ID: variants[0]?.Variant_ID ?? '',
          Ordered_Qty: '10',
          Unit_Cost: '0',
        },
      ],
      error: null,
    });
  };

  const handleSubmitPo = (e: React.FormEvent) => {
    e.preventDefault();
    const supplier = supplierMap.get(poModal.Supplier_ID);
    if (!supplier) {
      setPoModal((p) => ({...p, error: 'Select or create a supplier first.'}));
      return;
    }
    const addExp = Number(poModal.Additional_Expense || 0);
    const paid = Number(poModal.Paid_Amount || 0);
    if (Number.isNaN(addExp) || addExp < 0 || Number.isNaN(paid) || paid < 0) {
      setPoModal((p) => ({
        ...p,
        error: 'Expenses and paid amounts must be non-negative.',
      }));
      return;
    }

    const parsedItems: Array<{
      Variant_ID: string;
      SKU: string;
      Ordered_Qty: number;
      Unit_Cost: number;
    }> = [];
    for (const l of poModal.lines) {
      const v = variantMap.get(l.Variant_ID);
      const qty = Math.floor(Number(l.Ordered_Qty));
      const cost = Number(l.Unit_Cost);
      if (!v || Number.isNaN(qty) || qty <= 0 || Number.isNaN(cost) || cost < 0) {
        setPoModal((p) => ({
          ...p,
          error: 'Every PO line requires a variant, qty > 0, and unit cost >= 0.',
        }));
        return;
      }
      parsedItems.push({
        Variant_ID: v.Variant_ID,
        SKU: v.SKU,
        Ordered_Qty: qty,
        Unit_Cost: round2(cost),
      });
    }

    setPoModal((p) => ({...p, isOpen: false, error: null}));
    onRequestCreatePurchase({
      supplierName: supplier.Supplier_Name,
      supplierId: supplier.Supplier_ID,
      storeId: poModal.Receiving_Store_ID,
      purchaseDate: poModal.Purchase_Date,
      additionalExpense: round2(addExp),
      paidAmount: round2(paid),
      notes: poModal.Notes.trim(),
      totalCost: poPreview.totalCost,
      items: parsedItems,
    });
  };

  const openReceiveModal = (po: BmsPurchase) => {
    const items = dataset.purchaseItems.filter(
      (i) => i.Purchase_ID === po.Purchase_ID
    );
    const initialQty: Record<string, string> = {};
    for (const it of items) {
      const rem = Math.max(0, it.Ordered_Qty - it.Received_Qty);
      initialQty[it.Purchase_Item_ID] = String(rem);
    }
    setReceiveModal({
      isOpen: true,
      purchase: po,
      Receipt_Date: new Date().toISOString().slice(0, 10),
      Notes: '',
      quantities: initialQty,
      error: null,
    });
  };

  const getExistingBusinessWideQty = (variantId: string): number => {
    return dataset.balances
      .filter((b) => b.Variant_ID === variantId)
      .reduce(
        (sum, b) =>
          sum + b.Physical_Stock + b.Courier_Stock + b.In_Transit_Stock,
        0
      );
  };

  const handleSubmitReceive = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveModal.purchase) return;
    const items = dataset.purchaseItems.filter(
      (i) => i.Purchase_ID === receiveModal.purchase?.Purchase_ID
    );
    const parsedLines: Array<{
      Purchase_Item_ID: string;
      SKU: string;
      Quantity_Received: number;
    }> = [];

    let totalNow = 0;
    for (const it of items) {
      const rem = it.Ordered_Qty - it.Received_Qty;
      if (rem <= 0) continue;
      const qty = Math.floor(
        Number(receiveModal.quantities[it.Purchase_Item_ID] || 0)
      );
      if (Number.isNaN(qty) || qty < 0 || qty > rem) {
        setReceiveModal((p) => ({
          ...p,
          error: `Receive quantity for ${variantMap.get(it.Variant_ID)?.SKU || it.Variant_ID} must be between 0 and ${rem}.`,
        }));
        return;
      }
      if (qty > 0) {
        totalNow += qty;
        parsedLines.push({
          Purchase_Item_ID: it.Purchase_Item_ID,
          SKU: variantMap.get(it.Variant_ID)?.SKU || it.Variant_ID,
          Quantity_Received: qty,
        });
      }
    }

    if (totalNow <= 0) {
      setReceiveModal((p) => ({
        ...p,
        error: 'Enter at least 1 unit to receive.',
      }));
      return;
    }

    const po = receiveModal.purchase;
    setReceiveModal((p) => ({...p, isOpen: false, error: null}));
    onRequestReceivePurchase({
      purchaseId: po.Purchase_ID,
      storeId: po.Receiving_Store_ID,
      receiptDate: receiveModal.Receipt_Date,
      notes: receiveModal.Notes.trim(),
      items: parsedLines,
    });
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('purchases')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'purchases'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            Purchase Orders ({dataset.purchases.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('suppliers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'suppliers'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            Suppliers ({dataset.suppliers.length})
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            aria-label="Refresh purchases"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreateSupplier}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Supplier
          </button>
          <button
            type="button"
            onClick={openCreatePoModal}
            disabled={dataset.suppliers.length === 0 || variants.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            New Purchase
          </button>
        </div>
      </div>

      {/* Purchase Orders Split */}
      {subTab === 'purchases' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div
            className={
              selectedPurchase
                ? 'xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden'
                : 'xl:col-span-12 bg-white border border-slate-200 rounded-xl overflow-hidden'
            }
          >
            {dataset.purchases.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <div className="text-sm font-medium text-slate-900">
                  No purchase orders recorded yet
                </div>
                <p className="text-xs text-slate-500">
                  Add a supplier and create a purchase order to receive stock partially or fully and compute business-wide Weighted Average Cost.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                      <th className="py-2.5 px-4">Purchase</th>
                      <th className="py-2.5 px-3">Store</th>
                      <th className="py-2.5 px-3 text-right">Total Cost</th>
                      <th className="py-2.5 px-4 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dataset.purchases.map((po) => {
                      const sup = supplierMap.get(po.Supplier_ID);
                      const store = storeMap.get(po.Receiving_Store_ID);
                      const active = po.Purchase_ID === selectedPurchaseId;
                      return (
                        <tr
                          key={po.Purchase_ID}
                          onClick={() => setSelectedPurchaseId(po.Purchase_ID)}
                          className={`cursor-pointer transition-colors ${
                            active ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 px-4">
                            <div className="font-mono font-semibold text-slate-900">
                              {po.Purchase_ID}
                            </div>
                            <div className="text-slate-500">
                              {sup?.Supplier_Name || po.Supplier_ID}{' '}
                              <span aria-hidden="true">·</span> {po.Purchase_Date}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-slate-700">
                            {store?.Store_Code || po.Receiving_Store_ID}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">
                            {po.Total_Cost.toLocaleString()}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-medium whitespace-nowrap ${
                              po.Receipt_Status === 'Received'
                                ? 'text-emerald-700'
                                : po.Receipt_Status === 'Partially Received'
                                ? 'text-amber-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {po.Receipt_Status}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {selectedPurchase && (
            <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {selectedPurchase.Purchase_ID} · {selectedPurchase.Purchase_Date} ·{' '}
                    {storeMap.get(selectedPurchase.Receiving_Store_ID)?.Store_Name ||
                      selectedPurchase.Receiving_Store_ID}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                    {supplierMap.get(selectedPurchase.Supplier_ID)?.Supplier_Name ||
                      selectedPurchase.Supplier_ID}
                  </h3>
                  <div className="mt-1 text-xs text-slate-600 tabular-nums">
                    Subtotal {selectedPurchase.Subtotal_Cost.toLocaleString()} · Extra Expense{' '}
                    {selectedPurchase.Additional_Expense.toLocaleString()} · Total{' '}
                    <span className="font-semibold text-slate-900">
                      {selectedPurchase.Total_Cost.toLocaleString()}
                    </span>{' '}
                    · Paid {selectedPurchase.Paid_Amount.toLocaleString()} (
                    {selectedPurchase.Payment_Status})
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedPurchase.Receipt_Status !== 'Received' && (
                    <button
                      type="button"
                      onClick={() => openReceiveModal(selectedPurchase)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Receive Goods
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedPurchaseId(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-6">
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 mb-2">
                    Ordered Variants &amp; Landed Cost
                  </h4>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                          <th className="py-2 px-3">SKU</th>
                          <th className="py-2 px-3 text-right">Ordered</th>
                          <th className="py-2 px-3 text-right">Received</th>
                          <th className="py-2 px-3 text-right">Unit Cost</th>
                          <th className="py-2 px-3 text-right">Landed Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedPoItems.map((it) => {
                          const v = variantMap.get(it.Variant_ID);
                          return (
                            <tr key={it.Purchase_Item_ID}>
                              <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                                {v?.SKU || it.Variant_ID}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                {it.Ordered_Qty}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-800">
                                {it.Received_Qty}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                {it.Unit_Cost.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                                {it.Landed_Unit_Cost.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-700 mb-2">
                    Receiving History ({selectedPoReceipts.length} records)
                  </h4>
                  {selectedPoReceipts.length === 0 ? (
                    <div className="border border-dashed border-slate-200 rounded-lg p-4 text-center text-xs text-slate-500">
                      No goods received yet for this purchase order.
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                      {selectedPoReceipts.map((rcp) => {
                        const rcpItems = dataset.receiptItems.filter(
                          (ri) => ri.Receipt_ID === rcp.Receipt_ID
                        );
                        return (
                          <div key={rcp.Receipt_ID} className="p-3 text-xs space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-mono font-semibold text-slate-900">
                                {rcp.Receipt_ID}
                              </span>
                              <span className="text-slate-500">
                                {rcp.Receipt_Date} · {rcp.Received_By}
                              </span>
                            </div>
                            <div className="text-slate-600 font-mono flex flex-wrap gap-3">
                              {rcpItems.map((ri) => (
                                <span key={ri.Receipt_Item_ID}>
                                  {variantMap.get(ri.Variant_ID)?.SKU || ri.Variant_ID}:{' '}
                                  +{ri.Quantity_Received} @{' '}
                                  {ri.Unit_Cost_Snapshot.toLocaleString()}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Suppliers Directory */}
      {subTab === 'suppliers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {dataset.suppliers.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No suppliers added yet. Click &ldquo;New Supplier&rdquo; to register your factories or wholesalers.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-2.5 px-4">Supplier</th>
                    <th className="py-2.5 px-3">Phone</th>
                    <th className="py-2.5 px-3">Address</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dataset.suppliers.map((s) => (
                    <tr key={s.Supplier_ID} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {s.Supplier_Name}
                        </div>
                        <div className="font-mono text-slate-400">
                          {s.Supplier_ID}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {s.Phone || '—'}
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        {s.Address || '—'}
                      </td>
                      <td
                        className={`py-3 px-3 font-medium ${
                          s.Is_Active ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {s.Is_Active ? 'Active' : 'Inactive'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openEditSupplier(s)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Supplier Modal */}
      {supplierForm.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {supplierForm.editing ? 'Edit Supplier' : 'New Supplier'}
              </h3>
              <button
                type="button"
                onClick={() => setSupplierForm((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitSupplier} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Supplier Name
                </label>
                <input
                  type="text"
                  value={supplierForm.Supplier_Name}
                  onChange={(e) =>
                    setSupplierForm((p) => ({
                      ...p,
                      Supplier_Name: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Phone
                </label>
                <input
                  type="text"
                  value={supplierForm.Phone}
                  onChange={(e) =>
                    setSupplierForm((p) => ({...p, Phone: e.target.value}))
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Address
                </label>
                <input
                  type="text"
                  value={supplierForm.Address}
                  onChange={(e) =>
                    setSupplierForm((p) => ({...p, Address: e.target.value}))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Notes
                </label>
                <input
                  type="text"
                  value={supplierForm.Notes}
                  onChange={(e) =>
                    setSupplierForm((p) => ({...p, Notes: e.target.value}))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              {supplierForm.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {supplierForm.error}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSupplierForm((p) => ({...p, isOpen: false}))}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Purchase Order Modal */}
      {poModal.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Create Purchase Order
              </h3>
              <button
                type="button"
                onClick={() => setPoModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitPo} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Supplier
                  </label>
                  <select
                    value={poModal.Supplier_ID}
                    onChange={(e) =>
                      setPoModal((p) => ({...p, Supplier_ID: e.target.value}))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {dataset.suppliers.map((s) => (
                      <option key={s.Supplier_ID} value={s.Supplier_ID}>
                        {s.Supplier_Name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Receiving Store
                  </label>
                  <select
                    value={poModal.Receiving_Store_ID}
                    onChange={(e) =>
                      setPoModal((p) => ({
                        ...p,
                        Receiving_Store_ID: e.target.value,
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
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Purchase Date
                  </label>
                  <input
                    type="date"
                    value={poModal.Purchase_Date}
                    onChange={(e) =>
                      setPoModal((p) => ({...p, Purchase_Date: e.target.value}))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Purchase Line Items
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPoModal((p) => ({
                        ...p,
                        lines: [
                          ...p.lines,
                          {
                            Variant_ID: variants[0]?.Variant_ID ?? '',
                            Ordered_Qty: '1',
                            Unit_Cost: '0',
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Line
                  </button>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {poModal.lines.map((l, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_90px_110px_28px] gap-2 items-center">
                      <select
                        value={l.Variant_ID}
                        onChange={(e) =>
                          setPoModal((p) => ({
                            ...p,
                            lines: p.lines.map((row, i) =>
                              i === idx
                                ? {...row, Variant_ID: e.target.value}
                                : row
                            ),
                          }))
                        }
                        className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                      >
                        {variants.map((v) => (
                          <option key={v.Variant_ID} value={v.Variant_ID}>
                            {v.SKU} ({v.Color} · {v.Size})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        placeholder="Qty"
                        value={l.Ordered_Qty}
                        onChange={(e) =>
                          setPoModal((p) => ({
                            ...p,
                            lines: p.lines.map((row, i) =>
                              i === idx
                                ? {...row, Ordered_Qty: e.target.value}
                                : row
                            ),
                          }))
                        }
                        className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Unit Cost"
                        value={l.Unit_Cost}
                        onChange={(e) =>
                          setPoModal((p) => ({
                            ...p,
                            lines: p.lines.map((row, i) =>
                              i === idx
                                ? {...row, Unit_Cost: e.target.value}
                                : row
                            ),
                          }))
                        }
                        className="px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                      {poModal.lines.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPoModal((p) => ({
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Additional Expense
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={poModal.Additional_Expense}
                    onChange={(e) =>
                      setPoModal((p) => ({
                        ...p,
                        Additional_Expense: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Paid Amount
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={poModal.Paid_Amount}
                    onChange={(e) =>
                      setPoModal((p) => ({...p, Paid_Amount: e.target.value}))
                    }
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Notes
                  </label>
                  <input
                    type="text"
                    value={poModal.Notes}
                    onChange={(e) =>
                      setPoModal((p) => ({...p, Notes: e.target.value}))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span>
                  Total Units: <strong>{poPreview.totalUnits}</strong> · Extra/Unit:{' '}
                  <strong>{poPreview.perUnit.toLocaleString()}</strong>
                </span>
                <span>
                  Subtotal: <strong>{poPreview.subtotal.toLocaleString()}</strong> ·{' '}
                  Total PO Cost: <strong>{poPreview.totalCost.toLocaleString()}</strong>
                </span>
              </div>

              {poModal.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {poModal.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPoModal((p) => ({...p, isOpen: false}))}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Create PO
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receive Purchase Goods (Partial or Full) Modal */}
      {receiveModal.isOpen && receiveModal.purchase && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Receive Goods — {receiveModal.purchase.Purchase_ID}
                </h3>
                <p className="text-xs text-slate-500">
                  Receive partial or full quantities into {receiveModal.purchase.Receiving_Store_ID}. Updates business-wide Weighted Average Cost.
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
            <form onSubmit={handleSubmitReceive} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Receipt Date
                  </label>
                  <input
                    type="date"
                    value={receiveModal.Receipt_Date}
                    onChange={(e) =>
                      setReceiveModal((p) => ({
                        ...p,
                        Receipt_Date: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Receipt Notes
                  </label>
                  <input
                    type="text"
                    value={receiveModal.Notes}
                    onChange={(e) =>
                      setReceiveModal((p) => ({...p, Notes: e.target.value}))
                    }
                    placeholder="Optional carton or challan reference"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="py-2 px-3">SKU</th>
                      <th className="py-2 px-3 text-right">Remaining</th>
                      <th className="py-2 px-3 text-right">Receive Now</th>
                      <th className="py-2 px-3 text-right">Landed Cost</th>
                      <th className="py-2 px-3 text-right">Projected WAC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dataset.purchaseItems
                      .filter(
                        (i) =>
                          i.Purchase_ID === receiveModal.purchase?.Purchase_ID
                      )
                      .map((it) => {
                        const rem = it.Ordered_Qty - it.Received_Qty;
                        const v = variantMap.get(it.Variant_ID);
                        const qtyNow = Math.max(
                          0,
                          Math.floor(
                            Number(receiveModal.quantities[it.Purchase_Item_ID] || 0)
                          )
                        );
                        const qExisting = getExistingBusinessWideQty(
                          it.Variant_ID
                        );
                        const cExisting = v?.Weighted_Avg_Cost ?? 0;
                        const projectedWac =
                          qExisting + qtyNow > 0
                            ? round2(
                                (qExisting * cExisting +
                                  qtyNow * it.Landed_Unit_Cost) /
                                  (qExisting + qtyNow)
                              )
                            : it.Landed_Unit_Cost;

                        return (
                          <tr key={it.Purchase_Item_ID}>
                            <td className="py-2.5 px-3 font-mono font-medium">
                              {v?.SKU || it.Variant_ID}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {rem}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <input
                                type="number"
                                min="0"
                                max={rem}
                                disabled={rem <= 0}
                                value={
                                  receiveModal.quantities[
                                    it.Purchase_Item_ID
                                  ] ?? '0'
                                }
                                onChange={(e) =>
                                  setReceiveModal((p) => ({
                                    ...p,
                                    quantities: {
                                      ...p.quantities,
                                      [it.Purchase_Item_ID]: e.target.value,
                                    },
                                  }))
                                }
                                className="w-20 px-2 py-1 text-right font-mono border border-slate-300 rounded-md"
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {it.Landed_Unit_Cost.toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-800">
                              {projectedWac.toLocaleString()}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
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
                  Review &amp; Receive
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
