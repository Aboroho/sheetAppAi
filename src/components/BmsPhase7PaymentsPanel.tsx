import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  FileJson,
  Link2,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {getAccessToken} from '../lib/googleAuth';
import type {BmsOrder, BmsPhase4Dataset} from '../lib/bmsPhase4Sheets';
import {
  COURIER_ADJUSTMENT_TYPES,
  fetchSteadfastPaymentsList,
  type BmsCourierPayment,
  type BmsCourierPaymentOrder,
  type BmsPhase7Dataset,
  type SteadfastRemotePaymentSummary,
} from '../lib/bmsPhase7Sheets';

export interface PaymentSyncReport {
  timestamp: string;
  steadfastPaymentId: string;
  paymentRecordId: string;
  isRefetch: boolean;
  hasChanges: boolean;
  diffSummary: string;
  matchedCount: number;
  unmatchedCount: number;
  netPayableAmount: number;
}

interface BmsPhase7PaymentsPanelProps {
  ordersDataset: BmsPhase4Dataset;
  paymentsDataset: BmsPhase7Dataset;
  isLoading: boolean;
  lastSyncReport: PaymentSyncReport | null;
  onClearSyncReport: () => void;
  onRefresh: () => void;
  onRequestSyncPayment: (steadfastPaymentId: string, isRefetch: boolean) => void;
  onRequestAddAdjustment: (payload: {
    paymentRecordId: string;
    steadfastPaymentId: string;
    orderId: string;
    amount: number;
    adjustmentType: string;
    reason: string;
  }) => void;
  onRequestResolveUnmatched: (payload: {
    paymentOrderId: string;
    paymentRecordId: string;
    consignmentId: string;
    externalInvoice: string;
    targetOrderId: string;
    netAmount: number;
    reason: string;
  }) => void;
  onApiError: (err: unknown, fallback: string) => void;
}

type PaymentsSubView = 'payments' | 'orders' | 'snapshots' | 'adjustments';
type MatchFilter = 'all' | 'matched' | 'unmatched';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const BmsPhase7PaymentsPanel: React.FC<BmsPhase7PaymentsPanelProps> = ({
  ordersDataset,
  paymentsDataset,
  isLoading,
  lastSyncReport,
  onClearSyncReport,
  onRefresh,
  onRequestSyncPayment,
  onRequestAddAdjustment,
  onRequestResolveUnmatched,
  onApiError,
}) => {
  const [subView, setSubView] = useState<PaymentsSubView>('payments');
  const [paymentIdInput, setPaymentIdInput] = useState('');
  const [selectedPaymentFilter, setSelectedPaymentFilter] = useState<string>('ALL');
  const [matchFilter, setMatchFilter] = useState<MatchFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedSnapshotId, setExpandedSnapshotId] = useState<string | null>(null);

  const [remoteBrowser, setRemoteBrowser] = useState<{
    isOpen: boolean;
    loading: boolean;
    items: SteadfastRemotePaymentSummary[];
  }>({isOpen: false, loading: false, items: []});

  const [adjModal, setAdjModal] = useState<{
    isOpen: boolean;
    paymentRecordId: string;
    orderId: string;
    amount: string;
    adjustmentType: string;
    reason: string;
    error: string | null;
  }>({
    isOpen: false,
    paymentRecordId: '',
    orderId: '',
    amount: '',
    adjustmentType: COURIER_ADJUSTMENT_TYPES[0],
    reason: '',
    error: null,
  });

  const [resolveModal, setResolveModal] = useState<{
    isOpen: boolean;
    line: BmsCourierPaymentOrder | null;
    targetOrderId: string;
    reason: string;
    error: string | null;
  }>({
    isOpen: false,
    line: null,
    targetOrderId: '',
    reason: '',
    error: null,
  });

  const existingBySteadfastId = useMemo(() => {
    const map = new Map<string, BmsCourierPayment>();
    for (const p of paymentsDataset.payments) {
      map.set(p.Steadfast_Payment_ID, p);
    }
    return map;
  }, [paymentsDataset.payments]);

  const paymentByRecordId = useMemo(() => {
    const map = new Map<string, BmsCourierPayment>();
    for (const p of paymentsDataset.payments) {
      map.set(p.Payment_Record_ID, p);
    }
    return map;
  }, [paymentsDataset.payments]);

  const orderMap = useMemo(() => {
    const map = new Map<string, BmsOrder>();
    for (const o of ordersDataset.orders) {
      map.set(o.Order_ID, o);
    }
    return map;
  }, [ordersDataset.orders]);

  const consolidated = useMemo(() => {
    let gross = 0;
    let delivery = 0;
    let ret = 0;
    let other = 0;
    let net = 0;
    let matched = 0;
    let unmatched = 0;
    for (const p of paymentsDataset.payments) {
      gross = round2(gross + p.Gross_Collected);
      delivery = round2(delivery + p.Total_Delivery_Charges);
      ret = round2(ret + p.Total_Return_Charges);
      other = round2(other + p.Total_Other_Deductions);
      net = round2(net + p.Net_Payable_Amount);
      matched += p.Matched_Count;
      unmatched += p.Unmatched_Count;
    }
    let adjustmentsTotal = 0;
    for (const a of paymentsDataset.adjustments) {
      adjustmentsTotal = round2(adjustmentsTotal + a.Amount);
    }
    return {
      gross,
      delivery,
      ret,
      other,
      net,
      adjustmentsTotal,
      reconciledNet: round2(net + adjustmentsTotal),
      matched,
      unmatched,
    };
  }, [paymentsDataset.payments, paymentsDataset.adjustments]);

  const filteredPaymentOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return paymentsDataset.paymentOrders.filter((po) => {
      if (
        selectedPaymentFilter !== 'ALL' &&
        po.Payment_Record_ID !== selectedPaymentFilter
      ) {
        return false;
      }
      if (matchFilter === 'matched' && po.Match_Status !== 'Matched') {
        return false;
      }
      if (matchFilter === 'unmatched' && po.Match_Status !== 'Unmatched') {
        return false;
      }
      if (!q) return true;
      return (
        po.Steadfast_Payment_ID.toLowerCase().includes(q) ||
        po.Consignment_ID.toLowerCase().includes(q) ||
        po.External_Invoice.toLowerCase().includes(q) ||
        po.Matched_Order_ID.toLowerCase().includes(q)
      );
    });
  }, [
    paymentsDataset.paymentOrders,
    selectedPaymentFilter,
    matchFilter,
    searchTerm,
  ]);

  const filteredSnapshots = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return paymentsDataset.snapshots.filter((s) => {
      if (
        selectedPaymentFilter !== 'ALL' &&
        s.Payment_Record_ID !== selectedPaymentFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.Steadfast_Payment_ID.toLowerCase().includes(q) ||
        s.Diff_Summary.toLowerCase().includes(q) ||
        s.Snapshot_ID.toLowerCase().includes(q)
      );
    });
  }, [paymentsDataset.snapshots, selectedPaymentFilter, searchTerm]);

  const filteredAdjustments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return paymentsDataset.adjustments.filter((a) => {
      if (
        selectedPaymentFilter !== 'ALL' &&
        a.Payment_Record_ID !== selectedPaymentFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        a.Order_ID.toLowerCase().includes(q) ||
        a.Reason.toLowerCase().includes(q) ||
        a.Adjustment_Type.toLowerCase().includes(q)
      );
    });
  }, [paymentsDataset.adjustments, selectedPaymentFilter, searchTerm]);

  const handleTriggerSync = (e: React.FormEvent) => {
    e.preventDefault();
    const id = paymentIdInput.trim();
    if (!id) return;
    onRequestSyncPayment(id, existingBySteadfastId.has(id));
  };

  const handleBrowseRemotePayments = async () => {
    const token = await getAccessToken();
    if (!token) return;
    setRemoteBrowser({isOpen: true, loading: true, items: []});
    try {
      const items = await fetchSteadfastPaymentsList(token);
      setRemoteBrowser({isOpen: true, loading: false, items});
    } catch (err) {
      setRemoteBrowser({isOpen: false, loading: false, items: []});
      onApiError(err, 'Failed to load payouts list from Steadfast.');
    }
  };

  const openAddAdjustmentModal = (defaultPaymentRecordId = '') => {
    const firstPayId =
      defaultPaymentRecordId ||
      (selectedPaymentFilter !== 'ALL'
        ? selectedPaymentFilter
        : paymentsDataset.payments[0]?.Payment_Record_ID || '');
    setAdjModal({
      isOpen: true,
      paymentRecordId: firstPayId,
      orderId: '',
      amount: '',
      adjustmentType: COURIER_ADJUSTMENT_TYPES[0],
      reason: '',
      error: null,
    });
  };

  const submitAdjustmentModal = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(adjModal.amount);
    if (!adjModal.paymentRecordId) {
      setAdjModal((m) => ({...m, error: 'Select a synced payment record.'}));
      return;
    }
    if (Number.isNaN(amt) || amt === 0) {
      setAdjModal((m) => ({...m, error: 'Enter a non-zero adjustment amount.'}));
      return;
    }
    if (!adjModal.reason.trim()) {
      setAdjModal((m) => ({...m, error: 'Reason is mandatory for audit.'}));
      return;
    }
    const pay = paymentByRecordId.get(adjModal.paymentRecordId);
    setAdjModal((m) => ({...m, isOpen: false, error: null}));
    onRequestAddAdjustment({
      paymentRecordId: adjModal.paymentRecordId,
      steadfastPaymentId: pay?.Steadfast_Payment_ID || adjModal.paymentRecordId,
      orderId: adjModal.orderId.trim(),
      amount: round2(amt),
      adjustmentType: adjModal.adjustmentType,
      reason: adjModal.reason.trim(),
    });
  };

  const submitResolveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveModal.line) return;
    if (!resolveModal.targetOrderId.trim()) {
      setResolveModal((m) => ({...m, error: 'Select a valid internal Order ID.'}));
      return;
    }
    if (!resolveModal.reason.trim()) {
      setResolveModal((m) => ({...m, error: 'Reason is mandatory for matching.'}));
      return;
    }
    const line = resolveModal.line;
    setResolveModal((m) => ({...m, isOpen: false, line: null, error: null}));
    onRequestResolveUnmatched({
      paymentOrderId: line.Payment_Order_ID,
      paymentRecordId: line.Payment_Record_ID,
      consignmentId: line.Consignment_ID,
      externalInvoice: line.External_Invoice,
      targetOrderId: resolveModal.targetOrderId.trim(),
      netAmount: line.Net_Amount,
      reason: resolveModal.reason.trim(),
    });
  };

  const trimmedInput = paymentIdInput.trim();
  const isExistingInput = Boolean(
    trimmedInput && existingBySteadfastId.has(trimmedInput)
  );

  return (
    <div className="space-y-5">
      {/* Header & Payment ID Sync Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Banknote className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Courier Payment Synchronization (Steadfast)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Enter only a Steadfast Payment ID to fetch payout metadata, match
                internal Order IDs, record immutable API snapshots, and detect
                changes without duplicate entries.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleBrowseRemotePayments()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Search className="w-3.5 h-3.5 text-slate-500" />
              Browse Steadfast Payouts
            </button>
            <button
              type="button"
              onClick={() => openAddAdjustmentModal()}
              disabled={paymentsDataset.payments.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Adjustment
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        <form
          onSubmit={handleTriggerSync}
          className="flex flex-wrap items-center gap-2.5 pt-1"
        >
          <input
            type="text"
            value={paymentIdInput}
            onChange={(e) => setPaymentIdInput(e.target.value)}
            placeholder="Enter Steadfast Payment ID (e.g. SFC-23618228)"
            className="flex-1 min-w-[260px] px-3.5 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
          <button
            type="submit"
            disabled={!trimmedInput || isLoading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {isExistingInput ? 'Re-fetch Payment ID' : 'Sync Payment ID'}
          </button>
        </form>

        {/* Consolidated Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-100">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Gross Collected</div>
            <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {consolidated.gross.toLocaleString()}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Delivery Charges</div>
            <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {consolidated.delivery.toLocaleString()}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Return Charges</div>
            <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {consolidated.ret.toLocaleString()}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            <div className="text-[11px] text-slate-500">Other Deductions</div>
            <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
              {consolidated.other.toLocaleString()}
            </div>
          </div>
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2.5">
            <div className="text-[11px] text-emerald-800">
              Net Payable (Incl. Adj.)
            </div>
            <div className="text-sm font-bold text-emerald-900 font-mono tabular-nums mt-0.5">
              {consolidated.reconciledNet.toLocaleString()}
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            <div className="text-[11px] text-slate-500">
              Matched · Unmatched
            </div>
            <div className="text-sm font-semibold font-mono tabular-nums mt-0.5">
              <span className="text-emerald-800">{consolidated.matched}</span>
              <span className="text-slate-400"> · </span>
              <span
                className={
                  consolidated.unmatched > 0 ? 'text-amber-700' : 'text-slate-600'
                }
              >
                {consolidated.unmatched}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Latest Sync Result Banner */}
      {lastSyncReport && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-start gap-2.5">
            {lastSyncReport.unmatchedCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                <span className="font-mono">
                  {lastSyncReport.steadfastPaymentId}
                </span>
                <span aria-hidden="true">·</span>
                <span>{lastSyncReport.diffSummary}</span>
              </div>
              <div className="text-slate-600 tabular-nums">
                Matched: {lastSyncReport.matchedCount} · Unmatched:{' '}
                {lastSyncReport.unmatchedCount} · Net Payable:{' '}
                {lastSyncReport.netPayableAmount.toLocaleString()} · Change
                Detected: {lastSyncReport.hasChanges ? 'Yes' : 'No'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearSyncReport}
            className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubView('payments')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subView === 'payments'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Payment Summaries ({paymentsDataset.payments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('orders')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subView === 'orders'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Matched &amp; Unmatched ({paymentsDataset.paymentOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('snapshots')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subView === 'snapshots'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileJson className="w-3.5 h-3.5" />
            Snapshots ({paymentsDataset.snapshots.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('adjustments')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subView === 'adjustments'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Adjustments ({paymentsDataset.adjustments.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subView !== 'payments' && (
            <select
              value={selectedPaymentFilter}
              onChange={(e) => setSelectedPaymentFilter(e.target.value)}
              aria-label="Filter by payment batch"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Payment Batches</option>
              {paymentsDataset.payments.map((p) => (
                <option key={p.Payment_Record_ID} value={p.Payment_Record_ID}>
                  {p.Steadfast_Payment_ID} ({p.Payment_Record_ID})
                </option>
              ))}
            </select>
          )}
          {subView === 'orders' && (
            <select
              value={matchFilter}
              onChange={(e) => setMatchFilter(e.target.value as MatchFilter)}
              aria-label="Filter match status"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Match States</option>
              <option value="matched">Matched Only</option>
              <option value="unmatched">Unmatched Only</option>
            </select>
          )}
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Payment ID, Order, CID..."
            className="w-52 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
      </div>

      {/* Subview 1: Payment Summaries */}
      {subView === 'payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {paymentsDataset.payments.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No Steadfast courier payments synchronized yet. Enter a Steadfast
              Payment ID above to fetch and reconcile.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider bg-slate-50">
                    <th className="py-2.5 px-4">Steadfast Payment ID</th>
                    <th className="py-2.5 px-3">Date · Status</th>
                    <th className="py-2.5 px-3 text-right">Gross COD</th>
                    <th className="py-2.5 px-3 text-right">Delivery</th>
                    <th className="py-2.5 px-3 text-right">Return</th>
                    <th className="py-2.5 px-3 text-right">Other</th>
                    <th className="py-2.5 px-3 text-right">Net Payable</th>
                    <th className="py-2.5 px-3">Matched / Unmatched</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paymentsDataset.payments.map((p) => (
                    <tr
                      key={p.Payment_Record_ID}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono font-semibold text-slate-900">
                          {p.Steadfast_Payment_ID}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 font-mono">
                          {p.Payment_Record_ID}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="text-slate-900">
                          {p.Payment_Date
                            ? p.Payment_Date.slice(0, 16).replace('T', ' ')
                            : '—'}
                        </div>
                        <div className="text-[11px] font-mono text-emerald-800 mt-0.5">
                          {p.Status || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums">
                        {p.Gross_Collected.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600">
                        {p.Total_Delivery_Charges.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600">
                        {p.Total_Return_Charges.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600">
                        {p.Total_Other_Deductions.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono font-semibold tabular-nums text-slate-900">
                        {p.Net_Payable_Amount.toLocaleString()}
                      </td>
                      <td className="py-3 px-3 align-top font-mono tabular-nums">
                        <span className="text-emerald-800">
                          {p.Matched_Count} matched
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span
                          className={
                            p.Unmatched_Count > 0
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-500'
                          }
                        >
                          {p.Unmatched_Count} unmatched
                        </span>
                      </td>
                      <td className="py-3 px-4 align-top text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            onRequestSyncPayment(p.Steadfast_Payment_ID, true)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Re-fetch
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPaymentFilter(p.Payment_Record_ID);
                            setSubView('orders');
                          }}
                          className="text-xs font-medium text-emerald-800 underline"
                        >
                          Orders
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openAddAdjustmentModal(p.Payment_Record_ID)
                          }
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                        >
                          Adjust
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

      {/* Subview 2: Matched & Unmatched Payment Orders */}
      {subView === 'orders' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredPaymentOrders.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No payment consignment lines match your current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider bg-slate-50">
                    <th className="py-2.5 px-4">Payment · Consignment</th>
                    <th className="py-2.5 px-3">External Invoice</th>
                    <th className="py-2.5 px-3">Match Status · Internal Order</th>
                    <th className="py-2.5 px-3 text-right">Collected</th>
                    <th className="py-2.5 px-3 text-right">Delivery</th>
                    <th className="py-2.5 px-3 text-right">Return</th>
                    <th className="py-2.5 px-3 text-right">Other</th>
                    <th className="py-2.5 px-3 text-right">Net</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPaymentOrders.map((po) => {
                    const matchedOrd = po.Matched_Order_ID
                      ? orderMap.get(po.Matched_Order_ID)
                      : undefined;
                    const isUnmatched = po.Match_Status !== 'Matched';
                    return (
                      <tr
                        key={po.Payment_Order_ID}
                        className="hover:bg-slate-50/70"
                      >
                        <td className="py-3 px-4 align-top">
                          <div className="font-mono font-semibold text-slate-900">
                            {po.Steadfast_Payment_ID}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                            CID: {po.Consignment_ID || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top font-mono text-slate-700">
                          {po.External_Invoice || '—'}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div
                            className={`font-medium ${
                              isUnmatched ? 'text-amber-700' : 'text-emerald-800'
                            }`}
                          >
                            {po.Match_Status}
                          </div>
                          {po.Matched_Order_ID ? (
                            <div className="text-[11px] font-mono text-slate-700 mt-0.5">
                              {po.Matched_Order_ID}
                              {matchedOrd
                                ? ` · ${matchedOrd.Order_Status}`
                                : ''}
                            </div>
                          ) : (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              Requires manual matching
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums">
                          {po.Collected_Amount.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600">
                          {po.Delivery_Charge.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600">
                          {po.Return_Charge.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-600">
                          {po.Other_Deduction.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono font-semibold tabular-nums">
                          {po.Net_Amount.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                          {isUnmatched ? (
                            <button
                              type="button"
                              onClick={() =>
                                setResolveModal({
                                  isOpen: true,
                                  line: po,
                                  targetOrderId: '',
                                  reason: '',
                                  error: null,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100"
                            >
                              <Link2 className="w-3 h-3" />
                              Resolve Match
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setAdjModal({
                                  isOpen: true,
                                  paymentRecordId: po.Payment_Record_ID,
                                  orderId: po.Matched_Order_ID,
                                  amount: '',
                                  adjustmentType: 'Fee_Correction',
                                  reason: '',
                                  error: null,
                                })
                              }
                              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                            >
                              Adjust
                            </button>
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
      )}

      {/* Subview 3: Historical API Snapshots */}
      {subView === 'snapshots' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredSnapshots.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No Steadfast payment snapshots recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredSnapshots.map((s) => {
                const isExpanded = expandedSnapshotId === s.Snapshot_ID;
                let prettyJson = s.Raw_API_JSON;
                try {
                  prettyJson = JSON.stringify(
                    JSON.parse(s.Raw_API_JSON),
                    null,
                    2
                  );
                } catch {
                  // Keep raw string
                }
                return (
                  <div key={s.Snapshot_ID} className="px-5 py-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {s.Steadfast_Payment_ID}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-medium ${
                            s.Has_Changes ? 'text-amber-800' : 'text-slate-600'
                          }`}
                        >
                          {s.Has_Changes ? 'Changed' : 'Unchanged'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-700">{s.Diff_Summary}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500">
                        <span className="font-mono">
                          Hash: {s.Payload_Hash.slice(0, 12)}…
                        </span>
                        <span className="tabular-nums">
                          {s.Fetched_At
                            ? s.Fetched_At.slice(0, 19).replace('T', ' ')
                            : '—'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedSnapshotId(
                              isExpanded ? null : s.Snapshot_ID
                            )
                          }
                          className="font-medium text-emerald-800 underline"
                        >
                          {isExpanded ? 'Hide Raw JSON' : 'Raw API JSON'}
                        </button>
                      </div>
                    </div>
                    {isExpanded && (
                      <pre className="mt-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] text-slate-700 overflow-x-auto">
                        {prettyJson}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Subview 4: Manual Adjustments */}
      {subView === 'adjustments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredAdjustments.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No manual courier payment adjustments recorded.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider bg-slate-50">
                    <th className="py-2.5 px-4">Adjustment ID</th>
                    <th className="py-2.5 px-3">Payment · Order</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Reason</th>
                    <th className="py-2.5 px-4">By · Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAdjustments.map((a) => {
                    const pay = paymentByRecordId.get(a.Payment_Record_ID);
                    return (
                      <tr key={a.Adjustment_ID} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {a.Adjustment_ID}
                        </td>
                        <td className="py-3 px-3 font-mono">
                          <div className="text-slate-900">
                            {pay?.Steadfast_Payment_ID || a.Payment_Record_ID}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {a.Order_ID || 'Batch-level'}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-700">
                          {a.Adjustment_Type}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${
                            a.Amount < 0 ? 'text-red-700' : 'text-emerald-800'
                          }`}
                        >
                          {a.Amount > 0 ? `+${a.Amount.toLocaleString()}` : a.Amount.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 text-slate-700 max-w-xs">
                          {a.Reason}
                        </td>
                        <td className="py-3 px-4 text-[11px] text-slate-500">
                          <div>{a.Created_By}</div>
                          <div>
                            {a.Created_At
                              ? a.Created_At.slice(0, 16).replace('T', ' ')
                              : '—'}
                          </div>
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

      {/* Remote Steadfast Payouts Browser Modal */}
      {remoteBrowser.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Steadfast Payouts
              </h3>
              <button
                type="button"
                onClick={() =>
                  setRemoteBrowser({isOpen: false, loading: false, items: []})
                }
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 max-h-80 overflow-y-auto">
              {remoteBrowser.loading ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  Loading Steadfast payouts...
                </div>
              ) : remoteBrowser.items.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500">
                  No payouts returned by Steadfast.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                  {remoteBrowser.items.map((item) => {
                    const alreadySynced = existingBySteadfastId.has(
                      item.payment_id
                    );
                    return (
                      <div
                        key={item.payment_id}
                        className="px-4 py-3 flex items-center justify-between gap-4"
                      >
                        <div>
                          <div className="font-mono font-semibold text-slate-900">
                            {item.payment_id}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            {item.status_label} · Total:{' '}
                            {item.total.toLocaleString()} ·{' '}
                            {item.paid_at || item.created_at || '—'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRemoteBrowser({
                              isOpen: false,
                              loading: false,
                              items: [],
                            });
                            setPaymentIdInput(item.payment_id);
                            onRequestSyncPayment(
                              item.payment_id,
                              alreadySynced
                            );
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 shrink-0"
                        >
                          {alreadySynced ? 'Re-fetch' : 'Sync'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manual Adjustment Modal */}
      {adjModal.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitAdjustmentModal}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Add Courier Payment Adjustment
              </h3>
              <button
                type="button"
                onClick={() => setAdjModal((m) => ({...m, isOpen: false}))}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {adjModal.error && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-lg">
                  {adjModal.error}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Payment Record
                </label>
                <select
                  value={adjModal.paymentRecordId}
                  onChange={(e) =>
                    setAdjModal((m) => ({...m, paymentRecordId: e.target.value}))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {paymentsDataset.payments.map((p) => (
                    <option
                      key={p.Payment_Record_ID}
                      value={p.Payment_Record_ID}
                    >
                      {p.Steadfast_Payment_ID} ({p.Payment_Record_ID})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Linked Order ID (Optional)
                </label>
                <select
                  value={adjModal.orderId}
                  onChange={(e) =>
                    setAdjModal((m) => ({...m, orderId: e.target.value}))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                >
                  <option value="">Batch-level adjustment (no single order)</option>
                  {ordersDataset.orders.map((o) => (
                    <option key={o.Order_ID} value={o.Order_ID}>
                      {o.Order_ID} · {o.Order_Status}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Type
                  </label>
                  <select
                    value={adjModal.adjustmentType}
                    onChange={(e) =>
                      setAdjModal((m) => ({
                        ...m,
                        adjustmentType: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {COURIER_ADJUSTMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Signed Amount (+/-)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={adjModal.amount}
                    onChange={(e) =>
                      setAdjModal((m) => ({...m, amount: e.target.value}))
                    }
                    placeholder="-50"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Mandatory Audit Reason
                </label>
                <textarea
                  rows={2}
                  value={adjModal.reason}
                  onChange={(e) =>
                    setAdjModal((m) => ({...m, reason: e.target.value}))
                  }
                  placeholder="Explain fee discrepancy or payout variance..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjModal((m) => ({...m, isOpen: false}))}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                Review &amp; Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Resolve Unmatched Order Modal */}
      {resolveModal.isOpen && resolveModal.line && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitResolveModal}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Match Unmatched Steadfast Consignment
              </h3>
              <button
                type="button"
                onClick={() =>
                  setResolveModal((m) => ({...m, isOpen: false, line: null}))
                }
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {resolveModal.error && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-800 rounded-lg">
                  {resolveModal.error}
                </div>
              )}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <div>
                  External Invoice:{' '}
                  <span className="font-mono font-semibold">
                    {resolveModal.line.External_Invoice || '—'}
                  </span>
                </div>
                <div>
                  Consignment ID:{' '}
                  <span className="font-mono">
                    {resolveModal.line.Consignment_ID || '—'}
                  </span>{' '}
                  · Net:{' '}
                  <span className="font-mono tabular-nums font-semibold">
                    {resolveModal.line.Net_Amount.toLocaleString()}
                  </span>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Target Internal Order ID
                </label>
                <select
                  value={resolveModal.targetOrderId}
                  onChange={(e) =>
                    setResolveModal((m) => ({
                      ...m,
                      targetOrderId: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono"
                >
                  <option value="">Select Order ID...</option>
                  {ordersDataset.orders.map((o) => (
                    <option key={o.Order_ID} value={o.Order_ID}>
                      {o.Order_ID} · {o.Order_Status} · {o.Grand_Total.toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Mandatory Match Reason
                </label>
                <textarea
                  rows={2}
                  value={resolveModal.reason}
                  onChange={(e) =>
                    setResolveModal((m) => ({...m, reason: e.target.value}))
                  }
                  placeholder="Why does this consignment map to the selected Order ID?"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  setResolveModal((m) => ({...m, isOpen: false, line: null}))
                }
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                Link Order
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
