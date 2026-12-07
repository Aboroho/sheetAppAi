import React, {useMemo, useState} from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  History,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  BmsProduct,
  BmsStore,
  BmsVariant,
} from '../lib/bmsPhase2Sheets';
import type {BmsPhase3Dataset} from '../lib/bmsPhase3Sheets';

interface BmsPhase3InventoryPanelProps {
  stores: BmsStore[];
  products: BmsProduct[];
  variants: BmsVariant[];
  dataset: BmsPhase3Dataset;
  isLoading: boolean;
  onRefresh: () => void;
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
}

export const BmsPhase3InventoryPanel: React.FC<BmsPhase3InventoryPanelProps> = ({
  stores,
  products,
  variants,
  dataset,
  isLoading,
  onRefresh,
  onRequestAdjustInventory,
  onRequestDispatchTransfer,
  onRequestReceiveTransfer,
}) => {
  const [subTab, setSubTab] = useState<'balances' | 'transfers' | 'movements'>(
    'balances'
  );
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Stock Adjustment Modal
  const [adjustModal, setAdjustModal] = useState<{
    isOpen: boolean;
    Store_ID: string;
    Variant_ID: string;
    Adjustment_Type: 'Opening' | 'Increase' | 'Decrease' | 'Damaged_WriteOff';
    Quantity: string;
    Reason: string;
    error: string | null;
  }>({
    isOpen: false,
    Store_ID: stores[0]?.Store_ID ?? 'STR-01',
    Variant_ID: variants[0]?.Variant_ID ?? '',
    Adjustment_Type: 'Opening',
    Quantity: '1',
    Reason: '',
    error: null,
  });

  // Transfer Dispatch Modal
  const [transferModal, setTransferModal] = useState<{
    isOpen: boolean;
    Source_Store_ID: string;
    Destination_Store_ID: string;
    Notes: string;
    lines: Array<{Variant_ID: string; Quantity: string}>;
    error: string | null;
  }>({
    isOpen: false,
    Source_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
    Destination_Store_ID: stores[1]?.Store_ID ?? 'STR-02',
    Notes: '',
    lines: [{Variant_ID: variants[0]?.Variant_ID ?? '', Quantity: '1'}],
    error: null,
  });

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

  const getAvailableStock = (storeId: string, variantId: string): number => {
    const row = dataset.balances.find(
      (b) => b.Store_ID === storeId && b.Variant_ID === variantId
    );
    return row ? row.Available_Stock : 0;
  };

  // Build full matrix across active stores and variants merged with persisted balances
  const balanceRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const targetStores =
      storeFilter === 'ALL'
        ? stores
        : stores.filter((s) => s.Store_ID === storeFilter);

    const rows: Array<{
      key: string;
      store: BmsStore;
      variant: BmsVariant;
      product: BmsProduct | undefined;
      Physical_Stock: number;
      Reserved_Stock: number;
      Available_Stock: number;
      Courier_Stock: number;
      In_Transit_Stock: number;
      Returned_Awaiting_Inspection: number;
      Damaged_Stock: number;
    }> = [];

    for (const st of targetStores) {
      for (const v of variants) {
        const p = productMap.get(v.Product_ID);
        if (q) {
          const match =
            v.SKU.toLowerCase().includes(q) ||
            v.Color.toLowerCase().includes(q) ||
            (p?.Product_Name ?? '').toLowerCase().includes(q);
          if (!match) continue;
        }
        const bal = dataset.balances.find(
          (b) => b.Store_ID === st.Store_ID && b.Variant_ID === v.Variant_ID
        );
        const avail = bal?.Available_Stock ?? 0;
        if (lowStockOnly && avail > v.Reorder_Level) continue;

        rows.push({
          key: `${st.Store_ID}-${v.Variant_ID}`,
          store: st,
          variant: v,
          product: p,
          Physical_Stock: bal?.Physical_Stock ?? 0,
          Reserved_Stock: bal?.Reserved_Stock ?? 0,
          Available_Stock: avail,
          Courier_Stock: bal?.Courier_Stock ?? 0,
          In_Transit_Stock: bal?.In_Transit_Stock ?? 0,
          Returned_Awaiting_Inspection: bal?.Returned_Awaiting_Inspection ?? 0,
          Damaged_Stock: bal?.Damaged_Stock ?? 0,
        });
      }
    }
    return rows;
  }, [
    stores,
    variants,
    productMap,
    dataset.balances,
    storeFilter,
    searchQuery,
    lowStockOnly,
  ]);

  const inTransitTransfersCount = useMemo(
    () =>
      dataset.transfers.filter(
        (t) => t.Status === 'In Transit' || t.Status === 'Partially Received'
      ).length,
    [dataset.transfers]
  );

  const openAdjustModal = (presetStoreId?: string, presetVariantId?: string) => {
    setAdjustModal({
      isOpen: true,
      Store_ID: presetStoreId || stores[0]?.Store_ID || 'STR-01',
      Variant_ID: presetVariantId || variants[0]?.Variant_ID || '',
      Adjustment_Type: 'Opening',
      Quantity: '1',
      Reason: '',
      error: null,
    });
  };

  const handleSubmitAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Math.floor(Number(adjustModal.Quantity));
    const variant = variantMap.get(adjustModal.Variant_ID);
    if (!variant) {
      setAdjustModal((p) => ({...p, error: 'Select a valid variant.'}));
      return;
    }
    if (Number.isNaN(qty) || qty <= 0) {
      setAdjustModal((p) => ({...p, error: 'Quantity must be greater than 0.'}));
      return;
    }
    if (!adjustModal.Reason.trim()) {
      setAdjustModal((p) => ({...p, error: 'Reason is required.'}));
      return;
    }
    if (
      adjustModal.Adjustment_Type === 'Decrease' ||
      adjustModal.Adjustment_Type === 'Damaged_WriteOff'
    ) {
      const avail = getAvailableStock(adjustModal.Store_ID, variant.Variant_ID);
      if (qty > avail) {
        setAdjustModal((p) => ({
          ...p,
          error: `Only ${avail} available units at ${adjustModal.Store_ID} for ${variant.SKU}.`,
        }));
        return;
      }
    }

    setAdjustModal((p) => ({...p, isOpen: false, error: null}));
    onRequestAdjustInventory({
      sku: variant.SKU,
      storeId: adjustModal.Store_ID,
      adjustmentType: adjustModal.Adjustment_Type,
      quantity: qty,
      reason: adjustModal.Reason.trim(),
      variantId: variant.Variant_ID,
      unitCost: variant.Weighted_Avg_Cost,
    });
  };

  const openTransferModal = () => {
    setTransferModal({
      isOpen: true,
      Source_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
      Destination_Store_ID: stores[1]?.Store_ID ?? stores[0]?.Store_ID ?? 'STR-02',
      Notes: '',
      lines: [{Variant_ID: variants[0]?.Variant_ID ?? '', Quantity: '1'}],
      error: null,
    });
  };

  const handleSubmitTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (transferModal.Source_Store_ID === transferModal.Destination_Store_ID) {
      setTransferModal((p) => ({
        ...p,
        error: 'Source and destination stores must be different.',
      }));
      return;
    }

    const parsedItems: Array<{
      Variant_ID: string;
      SKU: string;
      Quantity: number;
      WAC: number;
    }> = [];
    const seen = new Set<string>();

    for (const line of transferModal.lines) {
      const variant = variantMap.get(line.Variant_ID);
      const qty = Math.floor(Number(line.Quantity));
      if (!variant || Number.isNaN(qty) || qty <= 0) {
        setTransferModal((p) => ({
          ...p,
          error: 'Each transfer line needs a valid variant and quantity > 0.',
        }));
        return;
      }
      if (seen.has(variant.Variant_ID)) {
        setTransferModal((p) => ({
          ...p,
          error: `Duplicate variant ${variant.SKU} in transfer lines.`,
        }));
        return;
      }
      seen.add(variant.Variant_ID);

      const avail = getAvailableStock(
        transferModal.Source_Store_ID,
        variant.Variant_ID
      );
      if (qty > avail) {
        setTransferModal((p) => ({
          ...p,
          error: `Insufficient available stock for ${variant.SKU} at ${transferModal.Source_Store_ID} (Available: ${avail}).`,
        }));
        return;
      }
      parsedItems.push({
        Variant_ID: variant.Variant_ID,
        SKU: variant.SKU,
        Quantity: qty,
        WAC: variant.Weighted_Avg_Cost,
      });
    }

    if (parsedItems.length === 0) {
      setTransferModal((p) => ({...p, error: 'Add at least one item to transfer.'}));
      return;
    }

    setTransferModal((p) => ({...p, isOpen: false, error: null}));
    onRequestDispatchTransfer({
      sourceStoreId: transferModal.Source_Store_ID,
      destStoreId: transferModal.Destination_Store_ID,
      notes: transferModal.Notes.trim(),
      items: parsedItems,
    });
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation & Primary Actions */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('balances')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'balances'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            Store Balances ({balanceRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('transfers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'transfers'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Transfers ({inTransitTransfersCount} in transit)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('movements')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
              subTab === 'movements'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Stock Ledger ({dataset.movements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            aria-label="Refresh inventory"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => openAdjustModal()}
            disabled={variants.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Adjust / Opening Stock
          </button>
          <button
            type="button"
            onClick={openTransferModal}
            disabled={variants.length === 0 || stores.length < 2}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Transfer Stock
          </button>
        </div>
      </div>

      {/* Store Balances View */}
      {subTab === 'balances' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, product, or color..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <select
                aria-label="Filter by store"
                value={storeFilter}
                onChange={(e) => setStoreFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Stores</option>
                {stores.map((s) => (
                  <option key={s.Store_ID} value={s.Store_ID}>
                    {s.Store_Name} ({s.Store_Code || s.Store_ID})
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(e) => setLowStockOnly(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Low stock only</span>
              </label>
            </div>
          </div>

          {variants.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Create products and variants first to track store-wise 7-bucket inventory.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4">Store</th>
                    <th className="py-2.5 px-3">SKU &amp; Variant</th>
                    <th className="py-2.5 px-3 text-right">Physical</th>
                    <th className="py-2.5 px-3 text-right">Reserved</th>
                    <th className="py-2.5 px-3 text-right">Available</th>
                    <th className="py-2.5 px-3 text-right">Courier</th>
                    <th className="py-2.5 px-3 text-right">In-Transit</th>
                    <th className="py-2.5 px-3 text-right">Awaiting Insp.</th>
                    <th className="py-2.5 px-3 text-right">Damaged</th>
                    <th className="py-2.5 px-4 text-right">WAC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {balanceRows.map((row) => {
                    const isLow = row.Available_Stock <= row.variant.Reorder_Level;
                    return (
                      <tr key={row.key} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                          {row.store.Store_Code || row.store.Store_ID}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono font-semibold text-slate-900">
                            {row.variant.SKU}
                          </div>
                          <div className="text-slate-500">
                            {row.product?.Product_Name || row.variant.Product_ID}{' '}
                            <span aria-hidden="true">·</span> {row.variant.Color}{' '}
                            <span aria-hidden="true">·</span>{' '}
                            {row.variant.Size || 'One Size'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                          {row.Physical_Stock}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.Reserved_Stock}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                            isLow ? 'text-amber-700' : 'text-emerald-800'
                          }`}
                        >
                          {row.Available_Stock}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.Courier_Stock}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.In_Transit_Stock}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                          {row.Returned_Awaiting_Inspection}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-red-700">
                          {row.Damaged_Stock}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                          {row.variant.Weighted_Avg_Cost.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Inter-Store Transfers View */}
      {subTab === 'transfers' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {dataset.transfers.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <div className="text-sm font-medium text-slate-900">
                No inter-store transfers yet
              </div>
              <p className="text-xs text-slate-500">
                Dispatch stock between stores without affecting sales or accounting. Destination inventory updates only on receiving confirmation.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {dataset.transfers.map((trf) => {
                const trfLines = dataset.transferItems.filter(
                  (ti) => ti.Transfer_ID === trf.Transfer_ID
                );
                const src = storeMap.get(trf.Source_Store_ID);
                const dst = storeMap.get(trf.Destination_Store_ID);
                const isPendingReceive =
                  trf.Status === 'In Transit' ||
                  trf.Status === 'Partially Received';

                return (
                  <div
                    key={trf.Transfer_ID}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-900">
                          {trf.Transfer_ID}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-800">
                          {src?.Store_Name || trf.Source_Store_ID} →{' '}
                          {dst?.Store_Name || trf.Destination_Store_ID}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-medium ${
                            trf.Status === 'Received'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {trf.Status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 flex flex-wrap gap-3 font-mono">
                        {trfLines.map((line) => {
                          const v = variantMap.get(line.Variant_ID);
                          return (
                            <span key={line.Transfer_Item_ID}>
                              {v?.SKU || line.Variant_ID}: {line.Quantity_Received}/
                              {line.Quantity_Sent}
                            </span>
                          );
                        })}
                      </div>
                      <div className="text-xs text-slate-400">
                        Dispatched {trf.Dispatched_At.slice(0, 16).replace('T', ' ')} by{' '}
                        {trf.Dispatched_By}
                        {trf.Received_At
                          ? ` · Received ${trf.Received_At.slice(0, 16).replace('T', ' ')} by ${trf.Received_By}`
                          : ''}
                      </div>
                    </div>

                    {isPendingReceive && (
                      <button
                        type="button"
                        onClick={() =>
                          onRequestReceiveTransfer({
                            transferId: trf.Transfer_ID,
                            sourceStoreId: trf.Source_Store_ID,
                            destStoreId: trf.Destination_Store_ID,
                            notes: '',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Confirm Destination Receipt
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Stock Movements Ledger View */}
      {subTab === 'movements' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {dataset.movements.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No stock movements logged yet. Purchase receipts, transfers, and adjustments appear here automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                    <th className="py-2.5 px-4">Movement ID</th>
                    <th className="py-2.5 px-3">Store</th>
                    <th className="py-2.5 px-3">SKU</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3 text-right">Qty</th>
                    <th className="py-2.5 px-3">From → To</th>
                    <th className="py-2.5 px-3">Reference</th>
                    <th className="py-2.5 px-4">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dataset.movements.slice(0, 150).map((m) => {
                    const v = variantMap.get(m.Variant_ID);
                    return (
                      <tr key={m.Movement_ID} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                          {m.Movement_ID}
                          <div className="text-[11px] text-slate-400">
                            {m.Timestamp.slice(0, 16).replace('T', ' ')}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{m.Store_ID}</td>
                        <td className="py-2.5 px-3 font-mono font-medium text-slate-900">
                          {v?.SKU || m.Variant_ID}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700">
                          {m.Movement_Type}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                          {m.Quantity}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {m.Bucket_From} → {m.Bucket_To}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {m.Reference_ID}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-[220px] truncate">
                          {m.Notes || m.Actor_Email}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustModal.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Stock Adjustment / Opening Balance
              </h3>
              <button
                type="button"
                onClick={() => setAdjustModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitAdjust} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Store
                  </label>
                  <select
                    value={adjustModal.Store_ID}
                    onChange={(e) =>
                      setAdjustModal((p) => ({...p, Store_ID: e.target.value}))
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
                    Type
                  </label>
                  <select
                    value={adjustModal.Adjustment_Type}
                    onChange={(e) =>
                      setAdjustModal((p) => ({
                        ...p,
                        Adjustment_Type: e.target.value as typeof p.Adjustment_Type,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="Opening">Opening Stock (+)</option>
                    <option value="Increase">Count Increase (+)</option>
                    <option value="Decrease">Count Decrease (-)</option>
                    <option value="Damaged_WriteOff">Mark Damaged</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Variant SKU
                </label>
                <select
                  value={adjustModal.Variant_ID}
                  onChange={(e) =>
                    setAdjustModal((p) => ({...p, Variant_ID: e.target.value}))
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono"
                >
                  {variants.map((v) => {
                    const avail = getAvailableStock(
                      adjustModal.Store_ID,
                      v.Variant_ID
                    );
                    return (
                      <option key={v.Variant_ID} value={v.Variant_ID}>
                        {v.SKU} ({v.Color} · {v.Size}) — Avail: {avail}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Quantity
                </label>
                <input
                  type="number"
                  min="1"
                  value={adjustModal.Quantity}
                  onChange={(e) =>
                    setAdjustModal((p) => ({...p, Quantity: e.target.value}))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Reason
                </label>
                <input
                  type="text"
                  value={adjustModal.Reason}
                  onChange={(e) =>
                    setAdjustModal((p) => ({...p, Reason: e.target.value}))
                  }
                  placeholder="e.g. Initial store shelf count"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              {adjustModal.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {adjustModal.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustModal((p) => ({...p, isOpen: false}))}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Apply
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inter-Store Transfer Dispatch Modal */}
      {transferModal.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  New Inter-Store Stock Transfer
                </h3>
                <p className="text-xs text-slate-500">
                  Inventory only — zero sales or accounting impact.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTransferModal((p) => ({...p, isOpen: false}))}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitTransfer} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Source Store
                  </label>
                  <select
                    value={transferModal.Source_Store_ID}
                    onChange={(e) =>
                      setTransferModal((p) => ({
                        ...p,
                        Source_Store_ID: e.target.value,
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
                    Destination Store
                  </label>
                  <select
                    value={transferModal.Destination_Store_ID}
                    onChange={(e) =>
                      setTransferModal((p) => ({
                        ...p,
                        Destination_Store_ID: e.target.value,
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

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">
                    Transfer Line Items
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setTransferModal((p) => ({
                        ...p,
                        lines: [
                          ...p.lines,
                          {
                            Variant_ID: variants[0]?.Variant_ID ?? '',
                            Quantity: '1',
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
                <div className="space-y-2 max-h-52 overflow-y-auto">
                  {transferModal.lines.map((line, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={line.Variant_ID}
                        onChange={(e) =>
                          setTransferModal((p) => ({
                            ...p,
                            lines: p.lines.map((l, i) =>
                              i === idx ? {...l, Variant_ID: e.target.value} : l
                            ),
                          }))
                        }
                        className="flex-1 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                      >
                        {variants.map((v) => {
                          const avail = getAvailableStock(
                            transferModal.Source_Store_ID,
                            v.Variant_ID
                          );
                          return (
                            <option key={v.Variant_ID} value={v.Variant_ID}>
                              {v.SKU} (Avail: {avail})
                            </option>
                          );
                        })}
                      </select>
                      <input
                        type="number"
                        min="1"
                        value={line.Quantity}
                        onChange={(e) =>
                          setTransferModal((p) => ({
                            ...p,
                            lines: p.lines.map((l, i) =>
                              i === idx ? {...l, Quantity: e.target.value} : l
                            ),
                          }))
                        }
                        className="w-20 px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                      />
                      {transferModal.lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTransferModal((p) => ({
                              ...p,
                              lines: p.lines.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 text-slate-400 hover:text-red-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Notes
                </label>
                <input
                  type="text"
                  value={transferModal.Notes}
                  onChange={(e) =>
                    setTransferModal((p) => ({...p, Notes: e.target.value}))
                  }
                  placeholder="Optional courier or rider note"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {transferModal.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {transferModal.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setTransferModal((p) => ({...p, isOpen: false}))
                  }
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
