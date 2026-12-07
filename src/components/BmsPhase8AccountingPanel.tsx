import React, {useMemo, useState} from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Landmark,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {BmsStore} from '../lib/bmsPhase2Sheets';
import type {BmsPhase3Dataset} from '../lib/bmsPhase3Sheets';
import type {BmsPhase4Dataset} from '../lib/bmsPhase4Sheets';
import type {BmsPhase5Dataset} from '../lib/bmsPhase5Sheets';
import type {BmsPhase7Dataset} from '../lib/bmsPhase7Sheets';
import {
  computeAccountingReports,
  EXPENSE_CATEGORIES,
  type BmsPhase8Dataset,
} from '../lib/bmsPhase8Sheets';

export interface OperationalSyncReport {
  timestamp: string;
  postedReceipts: number;
  postedDeliveries: number;
  postedDamagedReturns: number;
  postedCourierSettlements: number;
}

interface BmsPhase8AccountingPanelProps {
  stores: BmsStore[];
  phase3Dataset: BmsPhase3Dataset;
  phase4Dataset: BmsPhase4Dataset;
  phase5Dataset: BmsPhase5Dataset;
  phase7Dataset: BmsPhase7Dataset;
  phase8Dataset: BmsPhase8Dataset;
  isLoading: boolean;
  lastSyncReport: OperationalSyncReport | null;
  onClearSyncReport: () => void;
  onRefresh: () => void;
  onRequestSyncOperational: (pendingSummary: string) => void;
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
}

type AccountingSubView =
  | 'statements'
  | 'profitability'
  | 'expenses'
  | 'journals'
  | 'trial';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const BmsPhase8AccountingPanel: React.FC<BmsPhase8AccountingPanelProps> = ({
  stores,
  phase3Dataset,
  phase4Dataset,
  phase5Dataset,
  phase7Dataset,
  phase8Dataset,
  isLoading,
  lastSyncReport,
  onClearSyncReport,
  onRefresh,
  onRequestSyncOperational,
  onRequestRecordExpense,
  onRequestSupplierPayment,
  onRequestOwnerEquity,
  onRequestCashBankTransfer,
  onRequestCreateManualJournal,
  onRequestReverseJournal,
}) => {
  const [subView, setSubView] = useState<AccountingSubView>('statements');
  const [storeFilter, setStoreFilter] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [expandedJournalId, setExpandedJournalId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  // Modals
  const [expenseModal, setExpenseModal] = useState({
    isOpen: false,
    storeId: 'SHARED',
    expenseDate: today,
    category: 'Marketing',
    amount: '',
    paymentAccountId: 'ACC-1020',
    description: '',
    error: null as string | null,
  });

  const [supplierPayModal, setSupplierPayModal] = useState({
    isOpen: false,
    purchaseId: '',
    amount: '',
    paymentAccountId: 'ACC-1020',
    paymentDate: today,
    notes: '',
    error: null as string | null,
  });

  const [treasuryModal, setTreasuryModal] = useState({
    isOpen: false,
    mode: 'Investment' as 'Investment' | 'Withdrawal' | 'Transfer',
    amount: '',
    primaryAccountId: 'ACC-1020',
    toAccountId: 'ACC-1010',
    entryDate: today,
    description: '',
    error: null as string | null,
  });

  const [manualModal, setManualModal] = useState({
    isOpen: false,
    entryDate: today,
    description: '',
    lines: [
      {Account_ID: 'ACC-1020', Store_ID: '', Debit: '', Credit: '', Memo: ''},
      {Account_ID: 'ACC-3010', Store_ID: '', Debit: '', Credit: '', Memo: ''},
    ],
    error: null as string | null,
  });

  const [reverseModal, setReverseModal] = useState({
    isOpen: false,
    journalId: '',
    journalDescription: '',
    amount: 0,
    reason: '',
    error: null as string | null,
  });

  const accountMap = useMemo(
    () => new Map(phase8Dataset.accounts.map((a) => [a.Account_ID, a])),
    [phase8Dataset.accounts]
  );

  const cashBankAccounts = useMemo(
    () =>
      phase8Dataset.accounts.filter(
        (a) =>
          a.Is_Active &&
          (a.Account_Code === '1010' ||
            a.Account_Code === '1011' ||
            a.Account_Code === '1020')
      ),
    [phase8Dataset.accounts]
  );

  const unpaidPurchases = useMemo(
    () =>
      phase3Dataset.purchases.filter(
        (p) => round2(p.Total_Cost - p.Paid_Amount) > 0.01
      ),
    [phase3Dataset.purchases]
  );

  const supplierNameById = useMemo(
    () =>
      new Map(
        phase3Dataset.suppliers.map((s) => [s.Supplier_ID, s.Supplier_Name])
      ),
    [phase3Dataset.suppliers]
  );

  const reports = useMemo(
    () =>
      computeAccountingReports(phase8Dataset, phase4Dataset, {
        dateFrom,
        dateTo,
        storeId: storeFilter,
      }),
    [phase8Dataset, phase4Dataset, dateFrom, dateTo, storeFilter]
  );

  const pendingSyncCounts = useMemo(() => {
    const postedRefs = new Set(
      phase8Dataset.journals
        .filter((j) => j.Status === 'Posted')
        .map((j) => `${j.Reference_Type}::${j.Reference_ID}`)
    );
    const receipts = phase3Dataset.receipts.filter(
      (r) => !postedRefs.has(`Purchase_Receipt::${r.Receipt_ID}`)
    ).length;
    const deliveries = phase5Dataset.deliveries.filter((d) => {
      if (postedRefs.has(`Delivery::${d.Delivery_ID}`)) return false;
      const items = phase5Dataset.deliveryItems.filter(
        (di) => di.Delivery_ID === d.Delivery_ID
      );
      return items.some((di) => di.Delivered_Qty > 0);
    }).length;
    const damagedReturns = phase5Dataset.returns.filter((r) => {
      if (r.Status !== 'Inspected') return false;
      if (postedRefs.has(`Return_WriteOff::${r.Return_ID}`)) return false;
      return phase5Dataset.returnItems.some(
        (ri) =>
          ri.Return_ID === r.Return_ID &&
          ri.Inspection_Result === 'Damaged/Unsellable'
      );
    }).length;
    const paidSettlements = phase7Dataset.payments.filter(
      (p) =>
        p.Status.toLowerCase() === 'paid' &&
        !postedRefs.has(`Courier_Payment::${p.Payment_Record_ID}`)
    ).length;
    return {
      receipts,
      deliveries,
      damagedReturns,
      paidSettlements,
      total: receipts + deliveries + damagedReturns + paidSettlements,
    };
  }, [
    phase8Dataset.journals,
    phase3Dataset.receipts,
    phase5Dataset,
    phase7Dataset.payments,
  ]);

  const filteredExpenses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return phase8Dataset.expenses.filter((e) => {
      if (storeFilter && e.Store_ID !== storeFilter) return false;
      if (dateFrom && e.Expense_Date < dateFrom) return false;
      if (dateTo && e.Expense_Date > dateTo) return false;
      if (
        q &&
        !`${e.Expense_ID} ${e.Category} ${e.Description} ${e.Journal_ID}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [phase8Dataset.expenses, storeFilter, dateFrom, dateTo, searchTerm]);

  const filteredJournals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return phase8Dataset.journals.filter((j) => {
      const d = (j.Entry_Date || '').slice(0, 10);
      if (dateFrom && d < dateFrom) return false;
      if (dateTo && d > dateTo) return false;
      if (
        q &&
        !`${j.Journal_ID} ${j.Reference_Type} ${j.Reference_ID} ${j.Description}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [phase8Dataset.journals, dateFrom, dateTo, searchTerm]);

  const filteredOrderProfitability = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reports.orderProfitability.filter((o) => {
      if (
        q &&
        !`${o.Order_ID} ${o.Order_Status} ${o.Payment_Status}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [reports.orderProfitability, searchTerm]);

  const manualTotals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const l of manualModal.lines) {
      debit = round2(debit + (Number(l.Debit) || 0));
      credit = round2(credit + (Number(l.Credit) || 0));
    }
    return {
      debit,
      credit,
      diff: round2(debit - credit),
      balanced: debit > 0 && Math.abs(debit - credit) <= 0.001,
    };
  }, [manualModal.lines]);

  const handleSubmitExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(expenseModal.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setExpenseModal((p) => ({
        ...p,
        error: 'Enter a valid expense amount > 0.',
      }));
      return;
    }
    if (!expenseModal.description.trim()) {
      setExpenseModal((p) => ({...p, error: 'Description is required.'}));
      return;
    }
    setExpenseModal((p) => ({...p, isOpen: false, error: null}));
    onRequestRecordExpense({
      storeId: expenseModal.storeId,
      expenseDate: expenseModal.expenseDate,
      category: expenseModal.category,
      amount: round2(amount),
      paymentAccountId: expenseModal.paymentAccountId,
      description: expenseModal.description.trim(),
    });
  };

  const handleSubmitSupplierPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(supplierPayModal.amount);
    if (!supplierPayModal.purchaseId) {
      setSupplierPayModal((p) => ({
        ...p,
        error: 'Select a Purchase Order to pay.',
      }));
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setSupplierPayModal((p) => ({
        ...p,
        error: 'Enter a valid payment amount > 0.',
      }));
      return;
    }
    setSupplierPayModal((p) => ({...p, isOpen: false, error: null}));
    onRequestSupplierPayment({
      purchaseId: supplierPayModal.purchaseId,
      amount: round2(amount),
      paymentAccountId: supplierPayModal.paymentAccountId,
      paymentDate: supplierPayModal.paymentDate,
      notes: supplierPayModal.notes.trim(),
    });
  };

  const handleSubmitTreasury = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(treasuryModal.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setTreasuryModal((p) => ({...p, error: 'Amount must be > 0.'}));
      return;
    }
    if (!treasuryModal.description.trim()) {
      setTreasuryModal((p) => ({...p, error: 'Description is required.'}));
      return;
    }
    if (
      treasuryModal.mode === 'Transfer' &&
      treasuryModal.primaryAccountId === treasuryModal.toAccountId
    ) {
      setTreasuryModal((p) => ({
        ...p,
        error: 'Source and destination accounts cannot be identical.',
      }));
      return;
    }

    const snapshot = {...treasuryModal};
    setTreasuryModal((p) => ({...p, isOpen: false, error: null}));

    if (snapshot.mode === 'Transfer') {
      onRequestCashBankTransfer({
        fromAccountId: snapshot.primaryAccountId,
        toAccountId: snapshot.toAccountId,
        amount: round2(amount),
        entryDate: snapshot.entryDate,
        description: snapshot.description.trim(),
      });
    } else {
      onRequestOwnerEquity({
        transactionType: snapshot.mode,
        amount: round2(amount),
        cashBankAccountId: snapshot.primaryAccountId,
        entryDate: snapshot.entryDate,
        description: snapshot.description.trim(),
      });
    }
  };

  const handleSubmitManualJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualModal.description.trim()) {
      setManualModal((p) => ({...p, error: 'Description is required.'}));
      return;
    }
    if (manualModal.lines.length < 2) {
      setManualModal((p) => ({
        ...p,
        error: 'At least 2 lines are required.',
      }));
      return;
    }
    const builtLines: Array<{
      Account_ID: string;
      Store_ID: string;
      Debit: number;
      Credit: number;
      Memo: string;
    }> = [];
    for (const l of manualModal.lines) {
      const dr = round2(Number(l.Debit) || 0);
      const cr = round2(Number(l.Credit) || 0);
      if (dr < 0 || cr < 0) {
        setManualModal((p) => ({
          ...p,
          error: 'Debit and Credit cannot be negative.',
        }));
        return;
      }
      if (dr > 0 && cr > 0) {
        setManualModal((p) => ({
          ...p,
          error: 'A line cannot have both Debit and Credit.',
        }));
        return;
      }
      if (dr === 0 && cr === 0) {
        setManualModal((p) => ({
          ...p,
          error: 'Every line must have Debit > 0 or Credit > 0.',
        }));
        return;
      }
      builtLines.push({
        Account_ID: l.Account_ID,
        Store_ID: l.Store_ID,
        Debit: dr,
        Credit: cr,
        Memo: l.Memo.trim(),
      });
    }
    if (!manualTotals.balanced) {
      setManualModal((p) => ({
        ...p,
        error: `Journal must balance: Debit (${manualTotals.debit}) !== Credit (${manualTotals.credit}).`,
      }));
      return;
    }

    const desc = manualModal.description.trim();
    const date = manualModal.entryDate;
    setManualModal((p) => ({...p, isOpen: false, error: null}));
    onRequestCreateManualJournal({
      entryDate: date,
      description: desc,
      totalDebit: manualTotals.debit,
      lines: builtLines,
    });
  };

  const handleSubmitReverse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseModal.reason.trim()) {
      setReverseModal((p) => ({
        ...p,
        error: 'A mandatory audit reason is required to reverse a posted journal.',
      }));
      return;
    }
    const snap = {...reverseModal};
    setReverseModal((p) => ({...p, isOpen: false, error: null}));
    onRequestReverseJournal({
      journalId: snap.journalId,
      journalDescription: snap.journalDescription,
      amount: snap.amount,
      reason: snap.reason.trim(),
    });
  };

  return (
    <div className="space-y-6">
      {/* Header & Primary Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Double-Entry Accounting &amp; Expenses
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable balanced journals, delivered-only COGS, single-recognition courier fees, expenses, and live statements
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
            <button
              type="button"
              onClick={() =>
                onRequestSyncOperational(
                  `${pendingSyncCounts.receipts} receipt(s), ${pendingSyncCounts.deliveries} delivery(s), ${pendingSyncCounts.damagedReturns} damaged write-off(s), ${pendingSyncCounts.paidSettlements} paid courier settlement(s)`
                )
              }
              disabled={pendingSyncCounts.total === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Sync Operational Journals ({pendingSyncCounts.total})
            </button>
            <button
              type="button"
              onClick={() =>
                setSupplierPayModal({
                  isOpen: true,
                  purchaseId: unpaidPurchases[0]?.Purchase_ID ?? '',
                  amount: unpaidPurchases[0]
                    ? String(
                        round2(
                          unpaidPurchases[0].Total_Cost -
                            unpaidPurchases[0].Paid_Amount
                        )
                      )
                    : '',
                  paymentAccountId: 'ACC-1020',
                  paymentDate: today,
                  notes: '',
                  error: null,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Landmark className="w-3.5 h-3.5" />
              Pay Supplier
            </button>
            <button
              type="button"
              onClick={() =>
                setTreasuryModal({
                  isOpen: true,
                  mode: 'Investment',
                  amount: '',
                  primaryAccountId: 'ACC-1020',
                  toAccountId: 'ACC-1010',
                  entryDate: today,
                  description: '',
                  error: null,
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Equity / Transfer
            </button>
            <button
              type="button"
              onClick={() =>
                setManualModal((p) => ({...p, isOpen: true, error: null}))
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Manual Journal
            </button>
            <button
              type="button"
              onClick={() =>
                setExpenseModal({
                  isOpen: true,
                  storeId: storeFilter || 'SHARED',
                  expenseDate: today,
                  category: 'Marketing',
                  amount: '',
                  paymentAccountId: 'ACC-1020',
                  description: '',
                  error: null,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              <Receipt className="w-3.5 h-3.5" />
              Record Expense
            </button>
          </div>
        </div>

        {/* Last Operational Sync Banner */}
        {lastSyncReport && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900">
            <div>
              <span className="font-semibold">Operational journals synced:</span>{' '}
              <span className="tabular-nums">
                {lastSyncReport.postedReceipts} receipt(s) ·{' '}
                {lastSyncReport.postedDeliveries} delivery(s) ·{' '}
                {lastSyncReport.postedDamagedReturns} write-off(s) ·{' '}
                {lastSyncReport.postedCourierSettlements} courier settlement(s)
              </span>
            </div>
            <button
              type="button"
              onClick={onClearSyncReport}
              className="text-emerald-800 underline font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Consolidated KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-2 border-t border-slate-100">
          <div>
            <div className="text-xs text-slate-500">Revenue (Net)</div>
            <div className="mt-1 text-base font-semibold text-slate-900 font-mono tabular-nums">
              {reports.totalRevenue.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Delivered COGS</div>
            <div className="mt-1 text-base font-semibold text-slate-900 font-mono tabular-nums">
              {reports.totalCogs.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Gross Profit</div>
            <div className="mt-1 text-base font-semibold text-slate-900 font-mono tabular-nums">
              {reports.grossProfit.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Operating Expenses</div>
            <div className="mt-1 text-base font-semibold text-slate-900 font-mono tabular-nums">
              {reports.totalExpenses.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Net Profit / (Loss)</div>
            <div
              className={`mt-1 text-base font-semibold font-mono tabular-nums ${
                reports.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {reports.netProfit.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Trial &amp; Balance Check</div>
            <div
              className={`mt-1 text-sm font-semibold tabular-nums ${
                reports.trialBalanced && reports.balanceSheetBalanced
                  ? 'text-emerald-700'
                  : 'text-red-700'
              }`}
            >
              {reports.trialBalanced && reports.balanceSheetBalanced
                ? 'Balanced'
                : 'Imbalance Detected'}
            </div>
          </div>
        </div>

        {/* Subviews & Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['statements', 'P&L & Balance Sheet'],
                ['profitability', 'Order Profitability'],
                ['expenses', `Expenses (${filteredExpenses.length})`],
                ['journals', `Journal Ledger (${filteredJournals.length})`],
                ['trial', 'Chart & Trial Balance'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubView(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subView === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={storeFilter}
              onChange={(e) => setStoreFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
              aria-label="Filter by Store"
            >
              <option value="">All Stores</option>
              {stores.map((s) => (
                <option key={s.Store_ID} value={s.Store_ID}>
                  {s.Store_Name}
                </option>
              ))}
              <option value="SHARED">Shared</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
              aria-label="Date From"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
              aria-label="Date To"
            />
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search ID, category, memo..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg w-48 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Subview 1: P&L & Balance Sheet */}
      {subView === 'statements' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Profit & Loss */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Profit &amp; Loss Statement
              </h3>
              <span className="text-xs text-slate-500">
                {dateFrom || 'Start'} — {dateTo || 'Current'}
              </span>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="px-5 py-2 bg-slate-50 font-semibold text-slate-700">
                Revenue
              </div>
              {reports.revenueLines.map((l) => (
                <div
                  key={l.Account_ID}
                  className="px-5 py-2 flex items-center justify-between"
                >
                  <span className="text-slate-700">
                    {l.Account_Code} · {l.Account_Name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {l.Balance.toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="px-5 py-2 flex items-center justify-between font-semibold text-slate-900 bg-slate-50/50">
                <span>Total Revenue</span>
                <span className="font-mono tabular-nums">
                  {reports.totalRevenue.toLocaleString()}
                </span>
              </div>

              <div className="px-5 py-2 bg-slate-50 font-semibold text-slate-700">
                Cost of Goods Sold (Delivered Only)
              </div>
              {reports.cogsLines.map((l) => (
                <div
                  key={l.Account_ID}
                  className="px-5 py-2 flex items-center justify-between"
                >
                  <span className="text-slate-700">
                    {l.Account_Code} · {l.Account_Name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {l.Balance.toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="px-5 py-2.5 flex items-center justify-between font-semibold text-slate-900 bg-slate-50/60">
                <span>Gross Profit</span>
                <span className="font-mono tabular-nums">
                  {reports.grossProfit.toLocaleString()}
                </span>
              </div>

              <div className="px-5 py-2 bg-slate-50 font-semibold text-slate-700">
                Operating &amp; Shrinkage Expenses
              </div>
              {reports.expenseLines.map((l) => (
                <div
                  key={l.Account_ID}
                  className="px-5 py-2 flex items-center justify-between"
                >
                  <span className="text-slate-700">
                    {l.Account_Code} · {l.Account_Name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {l.Balance.toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="px-5 py-3 flex items-center justify-between font-semibold text-sm bg-slate-50">
                <span className="text-slate-900">Net Profit / (Loss)</span>
                <span
                  className={`font-mono tabular-nums ${
                    reports.netProfit >= 0
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}
                >
                  {reports.netProfit.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Balance Sheet */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Balance Sheet
              </h3>
              <span
                className={`text-xs font-medium ${
                  reports.balanceSheetBalanced
                    ? 'text-emerald-700'
                    : 'text-red-700'
                }`}
              >
                {reports.balanceSheetBalanced
                  ? 'Assets = Liabilities + Equity'
                  : 'Out of Balance'}
              </span>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="px-5 py-2 bg-slate-50 font-semibold text-slate-700">
                Assets
              </div>
              {reports.assetLines.map((l) => (
                <div
                  key={l.Account_ID}
                  className="px-5 py-2 flex items-center justify-between"
                >
                  <span className="text-slate-700">
                    {l.Account_Code} · {l.Account_Name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {l.Balance.toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="px-5 py-2.5 flex items-center justify-between font-semibold text-slate-900 bg-slate-50/60">
                <span>Total Assets</span>
                <span className="font-mono tabular-nums">
                  {reports.totalAssets.toLocaleString()}
                </span>
              </div>

              <div className="px-5 py-2 bg-slate-50 font-semibold text-slate-700">
                Liabilities
              </div>
              {reports.liabilityLines.map((l) => (
                <div
                  key={l.Account_ID}
                  className="px-5 py-2 flex items-center justify-between"
                >
                  <span className="text-slate-700">
                    {l.Account_Code} · {l.Account_Name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {l.Balance.toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="px-5 py-2 flex items-center justify-between font-semibold text-slate-900 bg-slate-50/50">
                <span>Total Liabilities</span>
                <span className="font-mono tabular-nums">
                  {reports.totalLiabilities.toLocaleString()}
                </span>
              </div>

              <div className="px-5 py-2 bg-slate-50 font-semibold text-slate-700">
                Owner Equity &amp; Retained Earnings
              </div>
              {reports.equityLines.map((l) => (
                <div
                  key={l.Account_ID}
                  className="px-5 py-2 flex items-center justify-between"
                >
                  <span className="text-slate-700">
                    {l.Account_Code} · {l.Account_Name}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {l.Balance.toLocaleString()}
                  </span>
                </div>
              ))}
              <div className="px-5 py-2 flex items-center justify-between">
                <span className="text-slate-700">Current Period Net Profit</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {reports.netProfit.toLocaleString()}
                </span>
              </div>
              <div className="px-5 py-3 flex items-center justify-between font-semibold text-sm bg-slate-50">
                <span className="text-slate-900">
                  Total Liabilities &amp; Equity
                </span>
                <span className="font-mono tabular-nums text-slate-900">
                  {reports.totalLiabilitiesAndEquity.toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subview 2: Order Profitability */}
      {subView === 'profitability' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Order-Level Profitability
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Formula: Profit = Amount Received from Courier − Delivered Product Cost − Packaging Charge (returned items excluded from product cost)
              </p>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">
              {filteredOrderProfitability.length} order(s)
            </span>
          </div>
          {filteredOrderProfitability.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No orders match your current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Order</th>
                    <th className="py-2.5 px-3">Date · Store</th>
                    <th className="py-2.5 px-3">Status · Payment</th>
                    <th className="py-2.5 px-3 text-right">Del / Ret Qty</th>
                    <th className="py-2.5 px-3 text-right">Received from Courier</th>
                    <th className="py-2.5 px-3 text-right">Delivered Cost</th>
                    <th className="py-2.5 px-3 text-right">Packaging</th>
                    <th className="py-2.5 px-4 text-right">Order Profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrderProfitability.map((row) => (
                    <tr key={row.Order_ID} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                        {row.Order_ID}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                        {row.Order_Date} · {row.Fulfillment_Store_ID}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">
                        {row.Order_Status} · {row.Payment_Status}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.Delivered_Qty} / {row.Returned_Qty}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                        {row.Amount_Received_From_Courier.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.Delivered_Product_Cost.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                        {row.Packaging_Charge.toLocaleString()}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums ${
                          row.Profit >= 0 ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {row.Profit.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Subview 3: Expenses */}
      {subView === 'expenses' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Recorded Expenses
            </h3>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              Total:{' '}
              {round2(
                filteredExpenses.reduce((acc, x) => acc + x.Amount, 0)
              ).toLocaleString()}
            </span>
          </div>
          {filteredExpenses.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-xs text-slate-500">
                No operating expenses recorded yet for this filter.
              </p>
              <button
                type="button"
                onClick={() =>
                  setExpenseModal((p) => ({...p, isOpen: true, error: null}))
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Record First Expense
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Expense ID</th>
                    <th className="py-2.5 px-3">Date · Store</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3">Payment Account</th>
                    <th className="py-2.5 px-3">Journal</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExpenses.map((exp) => {
                    const payAcc = accountMap.get(exp.Payment_Account_ID);
                    return (
                      <tr key={exp.Expense_ID} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                          {exp.Expense_ID}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                          {exp.Expense_Date} · {exp.Store_ID}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {exp.Category}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">
                          {exp.Description}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {payAcc
                            ? `${payAcc.Account_Code} · ${payAcc.Account_Name}`
                            : exp.Payment_Account_ID}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">
                          {exp.Journal_ID}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {exp.Amount.toLocaleString()}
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

      {/* Subview 4: Journal Ledger */}
      {subView === 'journals' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Double-Entry Journal Ledger
            </h3>
            <span className="text-xs text-slate-500">
              Click any entry to inspect Debit/Credit lines
            </span>
          </div>
          {filteredJournals.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No journal entries recorded yet. Sync operational journals or record an expense to begin.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Journal ID</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Reference</th>
                    <th className="py-2.5 px-3">Description</th>
                    <th className="py-2.5 px-3 text-right">Debit</th>
                    <th className="py-2.5 px-3 text-right">Credit</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredJournals.map((j) => {
                    const isExpanded = expandedJournalId === j.Journal_ID;
                    const lines = phase8Dataset.journalLines.filter(
                      (l) => l.Journal_ID === j.Journal_ID
                    );
                    return (
                      <React.Fragment key={j.Journal_ID}>
                        <tr className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4 font-mono font-medium text-slate-900">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedJournalId(
                                  isExpanded ? null : j.Journal_ID
                                )
                              }
                              className="inline-flex items-center gap-1 hover:text-emerald-700"
                            >
                              {isExpanded ? (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5" />
                              )}
                              {j.Journal_ID}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                            {(j.Entry_Date || '').slice(0, 10)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">
                            {j.Reference_Type} · {j.Reference_ID}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            {j.Description}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                            {j.Total_Debit.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                            {j.Total_Credit.toLocaleString()}
                          </td>
                          <td
                            className={`py-2.5 px-3 font-medium ${
                              j.Status === 'Posted'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {j.Status}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {j.Status === 'Posted' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReverseModal({
                                    isOpen: true,
                                    journalId: j.Journal_ID,
                                    journalDescription: j.Description,
                                    amount: j.Total_Debit,
                                    reason: '',
                                    error: null,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Reverse
                              </button>
                            )}
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50/70">
                            <td colSpan={8} className="px-8 py-3">
                              <table className="w-full text-left border-collapse text-xs bg-white border border-slate-200 rounded-lg overflow-hidden">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                    <th className="py-1.5 px-3">Account</th>
                                    <th className="py-1.5 px-3">Store</th>
                                    <th className="py-1.5 px-3">Memo</th>
                                    <th className="py-1.5 px-3 text-right">Debit</th>
                                    <th className="py-1.5 px-3 text-right">Credit</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {lines.map((l) => {
                                    const acc = accountMap.get(l.Account_ID);
                                    return (
                                      <tr key={l.Line_ID}>
                                        <td className="py-1.5 px-3 font-medium text-slate-800">
                                          {acc
                                            ? `${acc.Account_Code} · ${acc.Account_Name}`
                                            : l.Account_ID}
                                        </td>
                                        <td className="py-1.5 px-3 text-slate-500">
                                          {l.Store_ID || '—'}
                                        </td>
                                        <td className="py-1.5 px-3 text-slate-600">
                                          {l.Memo || '—'}
                                        </td>
                                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-900">
                                          {l.Debit > 0
                                            ? l.Debit.toLocaleString()
                                            : '—'}
                                        </td>
                                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-900">
                                          {l.Credit > 0
                                            ? l.Credit.toLocaleString()
                                            : '—'}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Subview 5: Chart of Accounts & Trial Balance */}
      {subView === 'trial' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Chart of Accounts &amp; Trial Balance
            </h3>
            <span
              className={`text-xs font-semibold tabular-nums ${
                reports.trialBalanced ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              Dr {reports.totalTrialDebit.toLocaleString()} · Cr{' '}
              {reports.totalTrialCredit.toLocaleString()}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-3">Account Name</th>
                  <th className="py-2.5 px-3">Type · Normal</th>
                  <th className="py-2.5 px-3 text-right">Total Debit</th>
                  <th className="py-2.5 px-3 text-right">Total Credit</th>
                  <th className="py-2.5 px-4 text-right">Net Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.trialBalance.map((row) => (
                  <tr key={row.Account_ID} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">
                      {row.Account_Code}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">
                      {row.Account_Name}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {row.Account_Type} · {row.Normal_Balance}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.Debit.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.Credit.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {row.Balance.toLocaleString()}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold text-slate-900 border-t border-slate-200">
                  <td colSpan={3} className="py-2.5 px-4">
                    Trial Balance Totals
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {reports.totalTrialDebit.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {reports.totalTrialCredit.toLocaleString()}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                      reports.trialBalanced
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {reports.trialBalanced ? '0.00 Diff' : 'Unbalanced'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Record Expense */}
      {expenseModal.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitExpense}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Record Operating Expense
              </h3>
              <button
                type="button"
                onClick={() =>
                  setExpenseModal((p) => ({...p, isOpen: false}))
                }
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {expenseModal.error && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700">
                  {expenseModal.error}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Store</span>
                  <select
                    value={expenseModal.storeId}
                    onChange={(e) =>
                      setExpenseModal((p) => ({...p, storeId: e.target.value}))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    <option value="SHARED">Shared</option>
                    {stores.map((s) => (
                      <option key={s.Store_ID} value={s.Store_ID}>
                        {s.Store_Name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Date</span>
                  <input
                    type="date"
                    value={expenseModal.expenseDate}
                    onChange={(e) =>
                      setExpenseModal((p) => ({
                        ...p,
                        expenseDate: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Category</span>
                  <select
                    value={expenseModal.category}
                    onChange={(e) =>
                      setExpenseModal((p) => ({...p, category: e.target.value}))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Amount</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={expenseModal.amount}
                    onChange={(e) =>
                      setExpenseModal((p) => ({...p, amount: e.target.value}))
                    }
                    placeholder="0.00"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                    required
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Paid From</span>
                <select
                  value={expenseModal.paymentAccountId}
                  onChange={(e) =>
                    setExpenseModal((p) => ({
                      ...p,
                      paymentAccountId: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                >
                  {cashBankAccounts.map((a) => (
                    <option key={a.Account_ID} value={a.Account_ID}>
                      {a.Account_Code} · {a.Account_Name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Description</span>
                <input
                  type="text"
                  value={expenseModal.description}
                  onChange={(e) =>
                    setExpenseModal((p) => ({
                      ...p,
                      description: e.target.value,
                    }))
                  }
                  placeholder="e.g. Facebook Ads Boost / Store Rent"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  required
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() =>
                  setExpenseModal((p) => ({...p, isOpen: false}))
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                Review &amp; Post
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Supplier Payment */}
      {supplierPayModal.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitSupplierPayment}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Record Supplier Payment
              </h3>
              <button
                type="button"
                onClick={() =>
                  setSupplierPayModal((p) => ({...p, isOpen: false}))
                }
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {supplierPayModal.error && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700">
                  {supplierPayModal.error}
                </div>
              )}
              {unpaidPurchases.length === 0 ? (
                <p className="text-slate-600">
                  All recorded Purchase Orders are currently paid in full.
                </p>
              ) : (
                <>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">
                      Purchase Order (Unpaid / Partial)
                    </span>
                    <select
                      value={supplierPayModal.purchaseId}
                      onChange={(e) => {
                        const po = unpaidPurchases.find(
                          (x) => x.Purchase_ID === e.target.value
                        );
                        setSupplierPayModal((p) => ({
                          ...p,
                          purchaseId: e.target.value,
                          amount: po
                            ? String(round2(po.Total_Cost - po.Paid_Amount))
                            : '',
                        }));
                      }}
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    >
                      {unpaidPurchases.map((po) => {
                        const rem = round2(po.Total_Cost - po.Paid_Amount);
                        return (
                          <option key={po.Purchase_ID} value={po.Purchase_ID}>
                            {po.Purchase_ID} ·{' '}
                            {supplierNameById.get(po.Supplier_ID) ??
                              po.Supplier_ID}{' '}
                            (Due: {rem.toLocaleString()})
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Amount</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={supplierPayModal.amount}
                        onChange={(e) =>
                          setSupplierPayModal((p) => ({
                            ...p,
                            amount: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                        required
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-slate-700">Date</span>
                      <input
                        type="date"
                        value={supplierPayModal.paymentDate}
                        onChange={(e) =>
                          setSupplierPayModal((p) => ({
                            ...p,
                            paymentDate: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                        required
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Paid From</span>
                    <select
                      value={supplierPayModal.paymentAccountId}
                      onChange={(e) =>
                        setSupplierPayModal((p) => ({
                          ...p,
                          paymentAccountId: e.target.value,
                        }))
                      }
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    >
                      {cashBankAccounts.map((a) => (
                        <option key={a.Account_ID} value={a.Account_ID}>
                          {a.Account_Code} · {a.Account_Name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="font-medium text-slate-700">Notes</span>
                    <input
                      type="text"
                      value={supplierPayModal.notes}
                      onChange={(e) =>
                        setSupplierPayModal((p) => ({
                          ...p,
                          notes: e.target.value,
                        }))
                      }
                      placeholder="Bank transfer / cash receipt reference"
                      className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    />
                  </label>
                </>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() =>
                  setSupplierPayModal((p) => ({...p, isOpen: false}))
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              {unpaidPurchases.length > 0 && (
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Pay
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Modal: Owner Equity / Cash & Bank Transfer */}
      {treasuryModal.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitTreasury}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Owner Equity &amp; Cash/Bank Transfer
              </h3>
              <button
                type="button"
                onClick={() =>
                  setTreasuryModal((p) => ({...p, isOpen: false}))
                }
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {treasuryModal.error && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700">
                  {treasuryModal.error}
                </div>
              )}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['Investment', 'Withdrawal', 'Transfer'] as const).map(
                  (m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setTreasuryModal((p) => ({...p, mode: m, error: null}))
                      }
                      className={`py-1.5 text-xs font-medium rounded-md ${
                        treasuryModal.mode === m
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {m}
                    </button>
                  )
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Amount</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={treasuryModal.amount}
                    onChange={(e) =>
                      setTreasuryModal((p) => ({...p, amount: e.target.value}))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                    required
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Date</span>
                  <input
                    type="date"
                    value={treasuryModal.entryDate}
                    onChange={(e) =>
                      setTreasuryModal((p) => ({
                        ...p,
                        entryDate: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">
                  {treasuryModal.mode === 'Transfer'
                    ? 'From Account'
                    : treasuryModal.mode === 'Investment'
                    ? 'Deposit Into Account'
                    : 'Withdraw From Account'}
                </span>
                <select
                  value={treasuryModal.primaryAccountId}
                  onChange={(e) =>
                    setTreasuryModal((p) => ({
                      ...p,
                      primaryAccountId: e.target.value,
                    }))
                  }
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                >
                  {cashBankAccounts.map((a) => (
                    <option key={a.Account_ID} value={a.Account_ID}>
                      {a.Account_Code} · {a.Account_Name}
                    </option>
                  ))}
                </select>
              </label>
              {treasuryModal.mode === 'Transfer' && (
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">To Account</span>
                  <select
                    value={treasuryModal.toAccountId}
                    onChange={(e) =>
                      setTreasuryModal((p) => ({
                        ...p,
                        toAccountId: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  >
                    {cashBankAccounts.map((a) => (
                      <option key={a.Account_ID} value={a.Account_ID}>
                        {a.Account_Code} · {a.Account_Name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">Description</span>
                <input
                  type="text"
                  value={treasuryModal.description}
                  onChange={(e) =>
                    setTreasuryModal((p) => ({
                      ...p,
                      description: e.target.value,
                    }))
                  }
                  placeholder="Reason / reference"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  required
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() =>
                  setTreasuryModal((p) => ({...p, isOpen: false}))
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                Review &amp; Post
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Manual Double-Entry Journal */}
      {manualModal.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitManualJournal}
            className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Create Balanced Manual Journal Entry
              </h3>
              <button
                type="button"
                onClick={() =>
                  setManualModal((p) => ({...p, isOpen: false}))
                }
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs max-h-[70vh] overflow-y-auto">
              {manualModal.error && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700">
                  {manualModal.error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700">Entry Date</span>
                  <input
                    type="date"
                    value={manualModal.entryDate}
                    onChange={(e) =>
                      setManualModal((p) => ({
                        ...p,
                        entryDate: e.target.value,
                      }))
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </label>
                <label className="block space-y-1 sm:col-span-2">
                  <span className="font-medium text-slate-700">
                    Journal Description
                  </span>
                  <input
                    type="text"
                    value={manualModal.description}
                    onChange={(e) =>
                      setManualModal((p) => ({
                        ...p,
                        description: e.target.value,
                      }))
                    }
                    placeholder="Adjusting entry / opening balance / bank fee"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </label>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-700">
                    Journal Lines (Dr = Cr enforced)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setManualModal((p) => ({
                        ...p,
                        lines: [
                          ...p.lines,
                          {
                            Account_ID:
                              phase8Dataset.accounts[0]?.Account_ID ??
                              'ACC-1020',
                            Store_ID: '',
                            Debit: '',
                            Credit: '',
                            Memo: '',
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md"
                  >
                    <Plus className="w-3 h-3" />
                    Add Line
                  </button>
                </div>

                {manualModal.lines.map((line, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <select
                      value={line.Account_ID}
                      onChange={(e) =>
                        setManualModal((p) => ({
                          ...p,
                          lines: p.lines.map((x, i) =>
                            i === idx ? {...x, Account_ID: e.target.value} : x
                          ),
                        }))
                      }
                      className="col-span-4 px-2 py-1.5 border border-slate-300 rounded-lg"
                    >
                      {phase8Dataset.accounts
                        .filter((a) => a.Is_Active)
                        .map((a) => (
                          <option key={a.Account_ID} value={a.Account_ID}>
                            {a.Account_Code} · {a.Account_Name}
                          </option>
                        ))}
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Debit"
                      value={line.Debit}
                      onChange={(e) =>
                        setManualModal((p) => ({
                          ...p,
                          lines: p.lines.map((x, i) =>
                            i === idx
                              ? {...x, Debit: e.target.value, Credit: ''}
                              : x
                          ),
                        }))
                      }
                      className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg font-mono text-right"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Credit"
                      value={line.Credit}
                      onChange={(e) =>
                        setManualModal((p) => ({
                          ...p,
                          lines: p.lines.map((x, i) =>
                            i === idx
                              ? {...x, Credit: e.target.value, Debit: ''}
                              : x
                          ),
                        }))
                      }
                      className="col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg font-mono text-right"
                    />
                    <input
                      type="text"
                      placeholder="Line memo"
                      value={line.Memo}
                      onChange={(e) =>
                        setManualModal((p) => ({
                          ...p,
                          lines: p.lines.map((x, i) =>
                            i === idx ? {...x, Memo: e.target.value} : x
                          ),
                        }))
                      }
                      className="col-span-3 px-2 py-1.5 border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={manualModal.lines.length <= 2}
                      onClick={() =>
                        setManualModal((p) => ({
                          ...p,
                          lines: p.lines.filter((_, i) => i !== idx),
                        }))
                      }
                      className="col-span-1 p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs font-mono tabular-nums">
                <span>
                  Debit: {manualTotals.debit.toLocaleString()} · Credit:{' '}
                  {manualTotals.credit.toLocaleString()}
                </span>
                <span
                  className={
                    manualTotals.balanced
                      ? 'text-emerald-700 font-semibold'
                      : 'text-red-700 font-semibold'
                  }
                >
                  {manualTotals.balanced
                    ? 'Balanced'
                    : `Diff: ${manualTotals.diff.toLocaleString()}`}
                </span>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() =>
                  setManualModal((p) => ({...p, isOpen: false}))
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                Review &amp; Post Journal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Reverse Posted Journal */}
      {reverseModal.isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitReverse}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Reverse Posted Journal {reverseModal.journalId}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setReverseModal((p) => ({...p, isOpen: false}))
                }
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {reverseModal.error && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700">
                  {reverseModal.error}
                </div>
              )}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-medium text-slate-800">
                  {reverseModal.journalDescription}
                </div>
                <div className="font-mono tabular-nums text-slate-600">
                  Amount: {reverseModal.amount.toLocaleString()}
                </div>
              </div>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700">
                  Mandatory Reversal Reason
                </span>
                <input
                  type="text"
                  value={reverseModal.reason}
                  onChange={(e) =>
                    setReverseModal((p) => ({...p, reason: e.target.value}))
                  }
                  placeholder="Why is this posted journal being reversed?"
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg"
                  required
                />
              </label>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() =>
                  setReverseModal((p) => ({...p, isOpen: false}))
                }
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700"
              >
                Review Reversal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
