import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  RefreshCw,
  Send,
  Truck,
  Wallet,
} from 'lucide-react';
import {getAccessToken} from '../lib/googleAuth';
import type {BmsCustomer, BmsStore} from '../lib/bmsPhase2Sheets';
import type {BmsOrder, BmsPhase4Dataset} from '../lib/bmsPhase4Sheets';
import {
  fetchSteadfastBalance,
  isCourierReturnStatus,
  normalizeBdPhoneForCourier,
  type BmsCourierBooking,
  type BmsPhase6Dataset,
  type CourierBookOrderInput,
} from '../lib/bmsPhase6Sheets';

export interface CourierBatchReport {
  timestamp: string;
  mode: 'bulk' | 'sync';
  succeededCount: number;
  failedCount: number;
  succeededIds: string[];
  failures: Array<{Order_ID: string; Error_Message: string}>;
}

interface BmsPhase6CourierPanelProps {
  stores: BmsStore[];
  customers: BmsCustomer[];
  ordersDataset: BmsPhase4Dataset;
  courierDataset: BmsPhase6Dataset;
  isLoading: boolean;
  lastBatchReport: CourierBatchReport | null;
  onClearBatchReport: () => void;
  onRefresh: () => void;
  onRequestBookSingle: (input: CourierBookOrderInput) => void;
  onRequestBookBulk: (items: CourierBookOrderInput[]) => void;
  onRequestSyncTracking: (
    bookings: Array<{
      Booking_ID: string;
      Order_ID: string;
      Steadfast_Consignment_ID: string;
      Invoice: string;
      Courier_Status: string;
      rowNumber: number;
    }>
  ) => void;
  onApiError: (err: unknown, fallback: string) => void;
}

type CourierSubView = 'queue' | 'bookings' | 'history';
type BookingFilter = 'all' | 'booked' | 'returns' | 'failed';

const ELIGIBLE_BOOKING_STATUSES = new Set([
  'Confirmed',
  'Processing',
  'Ready for Dispatch',
  'Dispatched',
  'Partially Delivered',
]);

export const BmsPhase6CourierPanel: React.FC<BmsPhase6CourierPanelProps> = ({
  stores,
  customers,
  ordersDataset,
  courierDataset,
  isLoading,
  lastBatchReport,
  onClearBatchReport,
  onRefresh,
  onRequestBookSingle,
  onRequestBookBulk,
  onRequestSyncTracking,
  onApiError,
}) => {
  const [subView, setSubView] = useState<CourierSubView>('queue');
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [bookingFilter, setBookingFilter] = useState<BookingFilter>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(
    () => new Set()
  );
  const [codOverrides, setCodOverrides] = useState<Record<string, string>>({});
  const [balanceState, setBalanceState] = useState<{
    loading: boolean;
    value: number | null;
    checkedAt: string | null;
  }>({loading: false, value: null, checkedAt: null});
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const customerMap = useMemo(() => {
    const map = new Map<string, BmsCustomer>();
    for (const c of customers) map.set(c.Customer_ID, c);
    return map;
  }, [customers]);

  const orderMap = useMemo(() => {
    const map = new Map<string, BmsOrder>();
    for (const o of ordersDataset.orders) map.set(o.Order_ID, o);
    return map;
  }, [ordersDataset.orders]);

  const activeBookedOrderIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of courierDataset.bookings) {
      if (
        b.Booking_Status === 'Booked' &&
        b.Steadfast_Consignment_ID.trim() !== ''
      ) {
        set.add(b.Order_ID);
      }
    }
    return set;
  }, [courierDataset.bookings]);

  const eligibleOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return ordersDataset.orders.filter((o) => {
      if (!ELIGIBLE_BOOKING_STATUSES.has(o.Order_Status)) return false;
      if (activeBookedOrderIds.has(o.Order_ID)) return false;
      if (storeFilter !== 'ALL' && o.Fulfillment_Store_ID !== storeFilter) {
        return false;
      }
      if (!q) return true;
      const cust = customerMap.get(o.Customer_ID);
      return (
        o.Order_ID.toLowerCase().includes(q) ||
        (cust?.Customer_Name ?? '').toLowerCase().includes(q) ||
        (cust?.Phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [
    ordersDataset.orders,
    activeBookedOrderIds,
    storeFilter,
    searchTerm,
    customerMap,
  ]);

  const filteredBookings = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return courierDataset.bookings.filter((b) => {
      if (bookingFilter === 'booked' && b.Booking_Status !== 'Booked') {
        return false;
      }
      if (bookingFilter === 'failed' && b.Booking_Status !== 'Failed') {
        return false;
      }
      if (
        bookingFilter === 'returns' &&
        !isCourierReturnStatus(b.Courier_Status)
      ) {
        return false;
      }
      if (storeFilter !== 'ALL') {
        const ord = orderMap.get(b.Order_ID);
        if (ord && ord.Fulfillment_Store_ID !== storeFilter) return false;
      }
      if (!q) return true;
      return (
        b.Order_ID.toLowerCase().includes(q) ||
        b.Booking_ID.toLowerCase().includes(q) ||
        b.Steadfast_Consignment_ID.toLowerCase().includes(q) ||
        b.Tracking_Code.toLowerCase().includes(q)
      );
    });
  }, [
    courierDataset.bookings,
    bookingFilter,
    storeFilter,
    orderMap,
    searchTerm,
  ]);

  const filteredHistory = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return courierDataset.trackingHistory;
    return courierDataset.trackingHistory.filter(
      (h) =>
        h.Order_ID.toLowerCase().includes(q) ||
        h.Booking_ID.toLowerCase().includes(q) ||
        h.Courier_Status.toLowerCase().includes(q)
    );
  }, [courierDataset.trackingHistory, searchTerm]);

  const syncableBookings = useMemo(
    () =>
      courierDataset.bookings.filter(
        (b) =>
          b.Booking_Status === 'Booked' &&
          b.Steadfast_Consignment_ID.trim() !== '' &&
          b.Courier_Status.trim().toLowerCase() !== 'delivered'
      ),
    [courierDataset.bookings]
  );

  const returnStateCount = useMemo(
    () =>
      courierDataset.bookings.filter(
        (b) =>
          b.Booking_Status === 'Booked' &&
          isCourierReturnStatus(b.Courier_Status)
      ).length,
    [courierDataset.bookings]
  );

  const buildBookingInput = (order: BmsOrder): CourierBookOrderInput => {
    const cust = customerMap.get(order.Customer_ID);
    const addressParts = [cust?.Address, cust?.Area, cust?.District].filter(
      (x) => Boolean(x && x.trim())
    );
    const overrideRaw = codOverrides[order.Order_ID];
    const parsedCod =
      overrideRaw !== undefined && overrideRaw.trim() !== ''
        ? Number(overrideRaw)
        : order.Grand_Total;
    return {
      orderId: order.Order_ID,
      customerName: cust?.Customer_Name || 'Customer',
      recipientPhone: cust?.Phone || '',
      recipientAddress: addressParts.join(', '),
      codAmount: Number.isNaN(parsedCod) ? order.Grand_Total : Math.max(0, parsedCod),
      note: order.Notes || '',
    };
  };

  const toggleSelectOrder = (orderId: string) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const toggleSelectAllEligible = () => {
    const visibleIds = eligibleOrders.map((o) => o.Order_ID);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedOrderIds.has(id));
    if (allSelected) {
      setSelectedOrderIds(new Set());
    } else {
      setSelectedOrderIds(new Set(visibleIds));
    }
  };

  const handleBulkBook = () => {
    const selected = eligibleOrders
      .filter((o) => selectedOrderIds.has(o.Order_ID))
      .map(buildBookingInput);
    if (selected.length === 0) return;
    onRequestBookBulk(selected);
  };

  const handleCheckBalance = async () => {
    const token = await getAccessToken();
    if (!token) return;
    setBalanceState((s) => ({...s, loading: true}));
    try {
      const res = await fetchSteadfastBalance(token);
      setBalanceState({
        loading: false,
        value: res.current_balance,
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (err) {
      setBalanceState((s) => ({...s, loading: false}));
      onApiError(err, 'Failed to retrieve Steadfast account balance.');
    }
  };

  const toSyncPayload = (b: BmsCourierBooking) => ({
    Booking_ID: b.Booking_ID,
    Order_ID: b.Order_ID,
    Steadfast_Consignment_ID: b.Steadfast_Consignment_ID,
    Invoice: b.Invoice,
    Courier_Status: b.Courier_Status,
    rowNumber: b.rowNumber,
  });

  const activeBookedCount = activeBookedOrderIds.size;
  const failedBookingCount = courierDataset.bookings.filter(
    (b) => b.Booking_Status === 'Failed'
  ).length;

  return (
    <div className="space-y-5">
      {/* Header & Metrics */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5 text-emerald-700" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Steadfast Courier Bookings &amp; Tracking
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
              <span>{eligibleOrders.length} ready to book</span>
              <span aria-hidden="true">·</span>
              <span>{activeBookedCount} active booked</span>
              <span aria-hidden="true">·</span>
              <span>{returnStateCount} courier return state(s)</span>
              <span aria-hidden="true">·</span>
              <span>{failedBookingCount} failed</span>
              {balanceState.value !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-emerald-800">
                    Steadfast Balance: BDT {balanceState.value.toLocaleString()}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCheckBalance()}
            disabled={balanceState.loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60"
          >
            <Wallet className="w-3.5 h-3.5 text-slate-500" />
            {balanceState.loading ? 'Checking...' : 'Check Balance'}
          </button>
          <button
            type="button"
            onClick={() =>
              onRequestSyncTracking(syncableBookings.map(toSyncPayload))
            }
            disabled={syncableBookings.length === 0 || isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sync Active Tracking ({syncableBookings.length})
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

      {/* Independent Bulk / Sync Result Report */}
      {lastBatchReport && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              {lastBatchReport.failedCount > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              )}
              <span>
                {lastBatchReport.mode === 'bulk'
                  ? 'Bulk Booking Result'
                  : 'Tracking Sync Result'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-800 tabular-nums">
                {lastBatchReport.succeededCount} succeeded
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  lastBatchReport.failedCount > 0
                    ? 'text-red-700 tabular-nums'
                    : 'text-slate-500 tabular-nums'
                }
              >
                {lastBatchReport.failedCount} failed
              </span>
            </div>
            <button
              type="button"
              onClick={onClearBatchReport}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 underline"
            >
              Dismiss
            </button>
          </div>

          {lastBatchReport.succeededIds.length > 0 && (
            <div className="text-xs text-slate-600">
              Succeeded Orders:{' '}
              <span className="font-mono text-slate-900">
                {lastBatchReport.succeededIds.join(', ')}
              </span>
            </div>
          )}

          {lastBatchReport.failures.length > 0 && (
            <div className="border border-red-200 bg-red-50/70 rounded-lg divide-y divide-red-100 text-xs">
              {lastBatchReport.failures.map((f) => (
                <div
                  key={f.Order_ID}
                  className="px-3 py-2 flex items-start justify-between gap-4"
                >
                  <span className="font-mono font-semibold text-red-900 shrink-0">
                    {f.Order_ID}
                  </span>
                  <span className="text-red-800">{f.Error_Message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-navigation & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubView('queue')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subView === 'queue'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Ready to Book ({eligibleOrders.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('bookings')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subView === 'bookings'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Courier Bookings ({courierDataset.bookings.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
              subView === 'history'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Tracking History ({courierDataset.trackingHistory.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subView !== 'history' && (
            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
              aria-label="Filter by store"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Stores</option>
              {stores.map((s) => (
                <option key={s.Store_ID} value={s.Store_ID}>
                  {s.Store_ID} · {s.Store_Name}
                </option>
              ))}
            </select>
          )}
          {subView === 'bookings' && (
            <select
              value={bookingFilter}
              onChange={(e) => setBookingFilter(e.target.value as BookingFilter)}
              aria-label="Filter bookings"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Bookings</option>
              <option value="booked">Booked Only</option>
              <option value="returns">Courier Return States</option>
              <option value="failed">Failed Attempts</option>
            </select>
          )}
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Order, CID, Tracking, Phone..."
            className="w-56 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>
      </div>

      {/* Subview 1: Ready to Book */}
      {subView === 'queue' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              Showing eligible unbooked orders (Confirmed through Partially
              Delivered). Already booked orders are excluded to block duplicate
              consignments.
            </div>
            <button
              type="button"
              onClick={handleBulkBook}
              disabled={selectedOrderIds.size === 0 || isLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              Bulk Book Selected ({selectedOrderIds.size})
            </button>
          </div>

          {eligibleOrders.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No eligible unbooked orders match your filter. Create or confirm an
              order first, or review existing consignments in Courier Bookings.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider bg-slate-50">
                    <th className="py-2.5 px-4 w-9">
                      <input
                        type="checkbox"
                        checked={
                          eligibleOrders.length > 0 &&
                          eligibleOrders.every((o) =>
                            selectedOrderIds.has(o.Order_ID)
                          )
                        }
                        onChange={toggleSelectAllEligible}
                        aria-label="Select all eligible orders"
                        className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                      />
                    </th>
                    <th className="py-2.5 px-3">Order · Store</th>
                    <th className="py-2.5 px-3">Customer &amp; Delivery Address</th>
                    <th className="py-2.5 px-3">Internal Status</th>
                    <th className="py-2.5 px-3 text-right">COD Amount</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eligibleOrders.map((order) => {
                    const cust = customerMap.get(order.Customer_ID);
                    const normalizedPhone = normalizeBdPhoneForCourier(
                      cust?.Phone || ''
                    );
                    const phoneValid = /^01\d{9}$/.test(normalizedPhone);
                    const fullAddr = [cust?.Address, cust?.Area, cust?.District]
                      .filter(Boolean)
                      .join(', ');
                    const codVal =
                      codOverrides[order.Order_ID] ?? String(order.Grand_Total);

                    return (
                      <tr key={order.Order_ID} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 align-top">
                          <input
                            type="checkbox"
                            checked={selectedOrderIds.has(order.Order_ID)}
                            onChange={() => toggleSelectOrder(order.Order_ID)}
                            aria-label={`Select ${order.Order_ID}`}
                            className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                          />
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="font-mono font-semibold text-slate-900">
                            {order.Order_ID}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {order.Fulfillment_Store_ID} · {order.Order_Date}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top max-w-xs">
                          <div className="font-medium text-slate-900">
                            {cust?.Customer_Name || order.Customer_ID}
                          </div>
                          <div
                            className={`font-mono text-[11px] mt-0.5 ${
                              phoneValid ? 'text-slate-600' : 'text-red-700'
                            }`}
                          >
                            {normalizedPhone || cust?.Phone || 'Missing phone'}
                            {!phoneValid && ' (Need 11-digit 01XXXXXXXXX)'}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                            {fullAddr || 'Missing delivery address'}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <span className="font-medium text-slate-800">
                            {order.Order_Status}
                          </span>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {order.Order_Source}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-right">
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={codVal}
                            onChange={(e) =>
                              setCodOverrides((prev) => ({
                                ...prev,
                                [order.Order_ID]: e.target.value,
                              }))
                            }
                            aria-label={`COD amount for ${order.Order_ID}`}
                            className="w-24 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded-md text-xs"
                          />
                        </td>
                        <td className="py-3 px-4 align-top text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onRequestBookSingle(buildBookingInput(order))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                          >
                            <Send className="w-3 h-3" />
                            Book Single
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
      )}

      {/* Subview 2: Courier Bookings */}
      {subView === 'bookings' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 text-xs text-slate-600">
            Steadfast Courier Statuses remain strictly separated from Internal
            Order Statuses. Courier return statuses do not restore physical
            inventory until received &amp; inspected in Deliveries &amp; Returns.
          </div>

          {filteredBookings.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No courier booking records match the current filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider bg-slate-50">
                    <th className="py-2.5 px-4">Booking</th>
                    <th className="py-2.5 px-3">Order · Internal Status</th>
                    <th className="py-2.5 px-3">Steadfast CID · Tracking</th>
                    <th className="py-2.5 px-3 text-right">COD</th>
                    <th className="py-2.5 px-3">Steadfast Status</th>
                    <th className="py-2.5 px-3">Booking Result</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBookings.map((b) => {
                    const ord = orderMap.get(b.Order_ID);
                    const isRet = isCourierReturnStatus(b.Courier_Status);
                    return (
                      <tr key={b.Booking_ID} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 align-top">
                          <div className="font-mono font-semibold text-slate-900">
                            {b.Booking_ID}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {b.Booked_At ? b.Booked_At.slice(0, 16).replace('T', ' ') : '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="font-mono font-medium text-slate-900">
                            {b.Order_ID}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            Internal: {ord?.Order_Status || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div className="font-mono text-slate-900">
                            CID: {b.Steadfast_Consignment_ID || '—'}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                            Track: {b.Tracking_Code || '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-slate-900">
                          {b.COD_Amount.toLocaleString()}
                        </td>
                        <td className="py-3 px-3 align-top">
                          <div
                            className={`font-mono font-medium ${
                              isRet
                                ? 'text-amber-800'
                                : b.Courier_Status === 'delivered'
                                ? 'text-emerald-800'
                                : 'text-slate-800'
                            }`}
                          >
                            {b.Courier_Status || '—'}
                          </div>
                          {isRet && (
                            <div className="text-[11px] text-amber-700 mt-0.5">
                              Return reported · Receive physically
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Synced:{' '}
                            {b.Last_Synced_At
                              ? b.Last_Synced_At.slice(0, 16).replace('T', ' ')
                              : '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 align-top max-w-xs">
                          <span
                            className={`font-medium ${
                              b.Booking_Status === 'Booked'
                                ? 'text-emerald-800'
                                : 'text-red-700'
                            }`}
                          >
                            {b.Booking_Status}
                          </span>
                          {b.Error_Message && (
                            <div className="text-[11px] text-red-700 mt-0.5">
                              {b.Error_Message}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right space-x-2 whitespace-nowrap">
                          {b.Booking_Status === 'Booked' &&
                            b.Steadfast_Consignment_ID && (
                              <button
                                type="button"
                                onClick={() =>
                                  onRequestSyncTracking([toSyncPayload(b)])
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                              >
                                <RefreshCw className="w-3 h-3" />
                                Sync
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => {
                              setSearchTerm(b.Order_ID);
                              setSubView('history');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 underline"
                          >
                            History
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
      )}

      {/* Subview 3: Tracking History */}
      {subView === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No Steadfast tracking snapshots logged yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredHistory.map((log) => {
                const isExpanded = expandedLogId === log.Tracking_Log_ID;
                let prettyJson = log.Raw_Payload_JSON;
                try {
                  prettyJson = JSON.stringify(
                    JSON.parse(log.Raw_Payload_JSON),
                    null,
                    2
                  );
                } catch {
                  // Keep raw string
                }
                return (
                  <div key={log.Tracking_Log_ID} className="px-5 py-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900">
                          {log.Order_ID}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-600">
                          {log.Booking_ID}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-mono font-medium ${
                            isCourierReturnStatus(log.Courier_Status)
                              ? 'text-amber-800'
                              : 'text-emerald-800'
                          }`}
                        >
                          {log.Courier_Status}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500">
                        <span className="tabular-nums">
                          {log.Checked_At
                            ? log.Checked_At.slice(0, 19).replace('T', ' ')
                            : '—'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedLogId(
                              isExpanded ? null : log.Tracking_Log_ID
                            )
                          }
                          className="font-medium text-emerald-800 underline"
                        >
                          {isExpanded ? 'Hide Payload' : 'Raw Payload'}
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
    </div>
  );
};
