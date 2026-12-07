import {generateBmsId} from './bmsPhase2Sheets';
import type {BmsPhase3Dataset} from './bmsPhase3Sheets';
import type {BmsPhase4Dataset} from './bmsPhase4Sheets';
import type {BmsPhase5Dataset} from './bmsPhase5Sheets';
import type {BmsPhase7Dataset} from './bmsPhase7Sheets';
import {
  appendSheetRow,
  getSheetRows,
  updateSheetRow,
} from './googleSheetsApi';

export const EXPENSE_CATEGORIES = [
  'Rent',
  'Utilities',
  'Marketing',
  'Packaging',
  'Salary',
  'Courier',
  'Transport',
  'Misc',
] as const;

export const EXPENSE_CATEGORY_TO_CODE: Record<string, string> = {
  Rent: '6040',
  Utilities: '6040',
  Marketing: '6050',
  Packaging: '6020',
  Salary: '6030',
  Courier: '6010',
  Transport: '6090',
  Misc: '6090',
};

export interface BmsAccount {
  rowNumber: number;
  Account_ID: string;
  Account_Code: string;
  Account_Name: string;
  Account_Type: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'COGS' | 'Expense';
  Normal_Balance: 'Debit' | 'Credit';
  Is_Active: boolean;
}

export interface BmsJournalEntry {
  rowNumber: number;
  Journal_ID: string;
  Entry_Date: string;
  Reference_Type: string;
  Reference_ID: string;
  Description: string;
  Total_Debit: number;
  Total_Credit: number;
  Status: string;
  Created_By: string;
  Created_At: string;
}

export interface BmsJournalLine {
  rowNumber: number;
  Line_ID: string;
  Journal_ID: string;
  Account_ID: string;
  Store_ID: string;
  Debit: number;
  Credit: number;
  Memo: string;
}

export interface BmsExpense {
  rowNumber: number;
  Expense_ID: string;
  Store_ID: string;
  Expense_Date: string;
  Category: string;
  Amount: number;
  Payment_Account_ID: string;
  Description: string;
  Journal_ID: string;
  Recorded_By: string;
}

export interface BmsPhase8Dataset {
  accounts: BmsAccount[];
  journals: BmsJournalEntry[];
  journalLines: BmsJournalLine[];
  expenses: BmsExpense[];
}

export interface AccountingLineInput {
  Account_ID?: string;
  Account_Code?: string;
  Store_ID?: string;
  Debit: number;
  Credit: number;
  Memo?: string;
}

export interface OrderProfitabilityRow {
  Order_ID: string;
  Order_Date: string;
  Fulfillment_Store_ID: string;
  Order_Status: string;
  Payment_Status: string;
  Delivered_Qty: number;
  Returned_Qty: number;
  Amount_Received_From_Courier: number;
  Delivered_Product_Cost: number;
  Packaging_Charge: number;
  Profit: number;
}

export interface StatementAccountLine {
  Account_ID: string;
  Account_Code: string;
  Account_Name: string;
  Account_Type: string;
  Normal_Balance: string;
  Debit: number;
  Credit: number;
  Balance: number;
}

export interface AccountingReportSummary {
  trialBalance: StatementAccountLine[];
  totalTrialDebit: number;
  totalTrialCredit: number;
  trialBalanced: boolean;
  totalRevenue: number;
  totalCogs: number;
  grossProfit: number;
  totalExpenses: number;
  netProfit: number;
  revenueLines: StatementAccountLine[];
  cogsLines: StatementAccountLine[];
  expenseLines: StatementAccountLine[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquityAccounts: number;
  totalEquityWithEarnings: number;
  totalLiabilitiesAndEquity: number;
  balanceSheetBalanced: boolean;
  assetLines: StatementAccountLine[];
  liabilityLines: StatementAccountLine[];
  equityLines: StatementAccountLine[];
  orderProfitability: OrderProfitabilityRow[];
}

const ACCOUNT_HEADERS = [
  'Account_ID',
  'Account_Code',
  'Account_Name',
  'Account_Type',
  'Normal_Balance',
  'Is_Active',
];

const JOURNAL_HEADERS = [
  'Journal_ID',
  'Entry_Date',
  'Reference_Type',
  'Reference_ID',
  'Description',
  'Total_Debit',
  'Total_Credit',
  'Status',
  'Created_By',
  'Created_At',
];

const JOURNAL_LINE_HEADERS = [
  'Line_ID',
  'Journal_ID',
  'Account_ID',
  'Store_ID',
  'Debit',
  'Credit',
  'Memo',
];

const EXPENSE_HEADERS = [
  'Expense_ID',
  'Store_ID',
  'Expense_Date',
  'Category',
  'Amount',
  'Payment_Account_ID',
  'Description',
  'Journal_ID',
  'Recorded_By',
];

const AUDIT_HEADERS = [
  'Audit_ID',
  'Timestamp',
  'Actor_Email',
  'Entity_Type',
  'Entity_ID',
  'Action',
  'Before_JSON',
  'After_JSON',
  'Reason',
];

const PURCHASE_HEADERS = [
  'Purchase_ID',
  'Supplier_ID',
  'Receiving_Store_ID',
  'Purchase_Date',
  'Additional_Expense',
  'Subtotal_Cost',
  'Total_Cost',
  'Paid_Amount',
  'Payment_Status',
  'Receipt_Status',
  'Created_By',
  'Notes',
];

function asNum(val: unknown): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? 0 : n;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function loadBmsPhase8Dataset(
  token: string,
  financeSpreadsheetId: string
): Promise<BmsPhase8Dataset> {
  const [accRes, jrnRes, lineRes, expRes] = await Promise.all([
    getSheetRows(token, financeSpreadsheetId, 'Accounts').catch(() => ({rows: []})),
    getSheetRows(token, financeSpreadsheetId, 'Journal_Entries').catch(() => ({
      rows: [],
    })),
    getSheetRows(token, financeSpreadsheetId, 'Journal_Lines').catch(() => ({
      rows: [],
    })),
    getSheetRows(token, financeSpreadsheetId, 'Expenses').catch(() => ({rows: []})),
  ]);

  return {
    accounts: accRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Account_ID: r.values.Account_ID ?? '',
      Account_Code: r.values.Account_Code ?? '',
      Account_Name: r.values.Account_Name ?? '',
      Account_Type: (r.values.Account_Type || 'Expense') as BmsAccount['Account_Type'],
      Normal_Balance: (r.values.Normal_Balance || 'Debit') as BmsAccount['Normal_Balance'],
      Is_Active: String(r.values.Is_Active ?? 'TRUE').toUpperCase() === 'TRUE',
    })),
    journals: jrnRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Journal_ID: r.values.Journal_ID ?? '',
        Entry_Date: r.values.Entry_Date ?? '',
        Reference_Type: r.values.Reference_Type ?? '',
        Reference_ID: r.values.Reference_ID ?? '',
        Description: r.values.Description ?? '',
        Total_Debit: asNum(r.values.Total_Debit),
        Total_Credit: asNum(r.values.Total_Credit),
        Status: r.values.Status ?? 'Posted',
        Created_By: r.values.Created_By ?? '',
        Created_At: r.values.Created_At ?? '',
      }))
      .reverse(),
    journalLines: lineRes.rows.map((r) => ({
      rowNumber: r.rowNumber,
      Line_ID: r.values.Line_ID ?? '',
      Journal_ID: r.values.Journal_ID ?? '',
      Account_ID: r.values.Account_ID ?? '',
      Store_ID: r.values.Store_ID ?? '',
      Debit: asNum(r.values.Debit),
      Credit: asNum(r.values.Credit),
      Memo: r.values.Memo ?? '',
    })),
    expenses: expRes.rows
      .map((r) => ({
        rowNumber: r.rowNumber,
        Expense_ID: r.values.Expense_ID ?? '',
        Store_ID: r.values.Store_ID ?? 'SHARED',
        Expense_Date: r.values.Expense_Date ?? '',
        Category: r.values.Category ?? 'Misc',
        Amount: asNum(r.values.Amount),
        Payment_Account_ID: r.values.Payment_Account_ID ?? '',
        Description: r.values.Description ?? '',
        Journal_ID: r.values.Journal_ID ?? '',
        Recorded_By: r.values.Recorded_By ?? '',
      }))
      .reverse(),
  };
}

export async function postBalancedJournalInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  params: {
    entryDate: string;
    referenceType: string;
    referenceId: string;
    description: string;
    lines: AccountingLineInput[];
    preventDuplicateRef?: boolean;
  },
  existingAccounts?: BmsAccount[],
  existingJournals?: BmsJournalEntry[]
): Promise<{journalId: string; reusedExisting: boolean}> {
  if (!params.description.trim()) {
    throw new Error('Journal Description is required.');
  }
  if (params.lines.length < 2) {
    throw new Error('Double-entry journal requires at least 2 lines.');
  }

  const accList =
    existingAccounts ??
    (await loadBmsPhase8Dataset(token, financeSpreadsheetId)).accounts;
  const jrnList =
    existingJournals ??
    (await loadBmsPhase8Dataset(token, financeSpreadsheetId)).journals;

  if (params.preventDuplicateRef !== false && params.referenceId) {
    const dup = jrnList.find(
      (j) =>
        j.Reference_Type === params.referenceType &&
        j.Reference_ID === params.referenceId &&
        j.Status === 'Posted'
    );
    if (dup) {
      return {journalId: dup.Journal_ID, reusedExisting: true};
    }
  }

  const accById = new Map(accList.map((a) => [a.Account_ID, a]));
  const accByCode = new Map(accList.map((a) => [a.Account_Code, a]));

  let totalDebit = 0;
  let totalCredit = 0;
  const journalId = generateBmsId('JRN');
  const validatedLines: Array<{
    Line_ID: string;
    Journal_ID: string;
    Account_ID: string;
    Store_ID: string;
    Debit: string;
    Credit: string;
    Memo: string;
  }> = [];

  for (const line of params.lines) {
    const key = (line.Account_ID || line.Account_Code || '').trim();
    const acc = accById.get(key) ?? accByCode.get(key);
    if (!acc) {
      throw new Error(`Account not found: ${key}`);
    }
    if (!acc.Is_Active) {
      throw new Error(`Account ${acc.Account_Code} (${acc.Account_Name}) is inactive.`);
    }
    const debit = round2(line.Debit);
    const credit = round2(line.Credit);
    if (debit < 0 || credit < 0) {
      throw new Error('Debit and Credit amounts cannot be negative.');
    }
    if (debit > 0 && credit > 0) {
      throw new Error('A single journal line cannot have both Debit and Credit.');
    }
    if (debit === 0 && credit === 0) {
      throw new Error('Each journal line must have either Debit > 0 or Credit > 0.');
    }

    totalDebit = round2(totalDebit + debit);
    totalCredit = round2(totalCredit + credit);

    validatedLines.push({
      Line_ID: generateBmsId('JRL'),
      Journal_ID: journalId,
      Account_ID: acc.Account_ID,
      Store_ID: (line.Store_ID ?? '').trim(),
      Debit: String(debit),
      Credit: String(credit),
      Memo: (line.Memo ?? '').trim(),
    });
  }

  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.001) {
    throw new Error(
      `Double-entry balance error: Total Debit (${totalDebit}) must equal Total Credit (${totalCredit}).`
    );
  }

  const now = new Date().toISOString();
  const journalRow = {
    Journal_ID: journalId,
    Entry_Date: params.entryDate || now.slice(0, 10),
    Reference_Type: params.referenceType,
    Reference_ID: params.referenceId || journalId,
    Description: params.description.trim(),
    Total_Debit: String(totalDebit),
    Total_Credit: String(totalCredit),
    Status: 'Posted',
    Created_By: actorEmail,
    Created_At: now,
  };

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Journal_Entries',
    JOURNAL_HEADERS,
    journalRow
  );

  for (const jl of validatedLines) {
    await appendSheetRow(
      token,
      financeSpreadsheetId,
      'Journal_Lines',
      JOURNAL_LINE_HEADERS,
      jl
    );
  }

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Audit_Logs',
    AUDIT_HEADERS,
    {
      Audit_ID: generateBmsId('AUD'),
      Timestamp: now,
      Actor_Email: actorEmail,
      Entity_Type: 'JournalEntry',
      Entity_ID: journalId,
      Action: 'POST_JOURNAL',
      Before_JSON: '',
      After_JSON: JSON.stringify({journal: journalRow, lines: validatedLines}),
      Reason: params.description.trim(),
    }
  );

  return {journalId, reusedExisting: false};
}

export async function recordBmsExpenseInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Store_ID: string;
    Expense_Date: string;
    Category: string;
    Amount: number;
    Payment_Account_ID: string;
    Expense_Account_ID?: string;
    Description: string;
  }
): Promise<{expenseId: string; journalId: string}> {
  const amount = round2(payload.Amount);
  if (amount <= 0) throw new Error('Expense amount must be greater than zero.');
  if (!payload.Description.trim()) throw new Error('Description is required.');

  const expenseId = generateBmsId('EXP');
  const expCode =
    payload.Expense_Account_ID?.trim() ||
    EXPENSE_CATEGORY_TO_CODE[payload.Category] ||
    '6090';

  const {journalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: payload.Expense_Date,
      referenceType: 'Expense',
      referenceId: expenseId,
      description: `${payload.Category} Expense: ${payload.Description.trim()}`,
      lines: [
        {
          Account_Code: expCode,
          Account_ID: payload.Expense_Account_ID?.trim() || undefined,
          Store_ID: payload.Store_ID,
          Debit: amount,
          Credit: 0,
          Memo: payload.Description.trim(),
        },
        {
          Account_ID: payload.Payment_Account_ID,
          Store_ID: payload.Store_ID,
          Debit: 0,
          Credit: amount,
          Memo: `Paid via ${payload.Payment_Account_ID}`,
        },
      ],
    }
  );

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Expenses',
    EXPENSE_HEADERS,
    {
      Expense_ID: expenseId,
      Store_ID: payload.Store_ID || 'SHARED',
      Expense_Date: payload.Expense_Date,
      Category: payload.Category,
      Amount: String(amount),
      Payment_Account_ID: payload.Payment_Account_ID,
      Description: payload.Description.trim(),
      Journal_ID: journalId,
      Recorded_By: actorEmail,
    }
  );

  return {expenseId, journalId};
}

export async function recordBmsSupplierPaymentInSheet(
  token: string,
  inventorySpreadsheetId: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Purchase_ID: string;
    Amount: number;
    Payment_Account_ID: string;
    Payment_Date: string;
    Notes: string;
  }
): Promise<{journalId: string; nextPaid: number; nextStatus: string}> {
  const amount = round2(payload.Amount);
  if (amount <= 0) throw new Error('Supplier payment amount must be > 0.');

  const poRes = await getSheetRows(token, inventorySpreadsheetId, 'Purchases');
  const poRow = poRes.rows.find(
    (r) => r.values.Purchase_ID === payload.Purchase_ID
  );
  if (!poRow) throw new Error(`Purchase ${payload.Purchase_ID} not found.`);

  const totalCost = round2(asNum(poRow.values.Total_Cost));
  const currentPaid = round2(asNum(poRow.values.Paid_Amount));
  const remaining = round2(totalCost - currentPaid);
  if (amount > remaining + 0.001) {
    throw new Error(
      `Payment (${amount}) exceeds remaining PO balance (${remaining}).`
    );
  }

  const nextPaid = round2(currentPaid + amount);
  const nextStatus = nextPaid >= totalCost - 0.001 ? 'Paid' : 'Partial';
  const refId = generateBmsId('SPP');

  const {journalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: payload.Payment_Date,
      referenceType: 'Supplier_Payment',
      referenceId: refId,
      description: `Supplier payment for ${payload.Purchase_ID}${
        payload.Notes ? ' — ' + payload.Notes : ''
      }`,
      lines: [
        {
          Account_Code: '2010',
          Store_ID: poRow.values.Receiving_Store_ID,
          Debit: amount,
          Credit: 0,
          Memo: `Settle AP for ${payload.Purchase_ID}`,
        },
        {
          Account_ID: payload.Payment_Account_ID,
          Store_ID: poRow.values.Receiving_Store_ID,
          Debit: 0,
          Credit: amount,
          Memo: payload.Notes || `Supplier payment for ${payload.Purchase_ID}`,
        },
      ],
    }
  );

  await updateSheetRow(
    token,
    inventorySpreadsheetId,
    'Purchases',
    poRow.rowNumber,
    PURCHASE_HEADERS,
    {
      ...poRow.values,
      Paid_Amount: String(nextPaid),
      Payment_Status: nextStatus,
    }
  );

  return {journalId, nextPaid, nextStatus};
}

export async function recordBmsOwnerEquityInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Transaction_Type: 'Investment' | 'Withdrawal';
    Amount: number;
    Cash_Bank_Account_ID: string;
    Entry_Date: string;
    Description: string;
  }
): Promise<string> {
  const amount = round2(payload.Amount);
  if (amount <= 0) throw new Error('Amount must be greater than zero.');
  if (!payload.Description.trim()) throw new Error('Description is required.');

  const lines: AccountingLineInput[] =
    payload.Transaction_Type === 'Investment'
      ? [
          {
            Account_ID: payload.Cash_Bank_Account_ID,
            Debit: amount,
            Credit: 0,
            Memo: `Owner capital deposit: ${payload.Description.trim()}`,
          },
          {
            Account_Code: '3010',
            Debit: 0,
            Credit: amount,
            Memo: payload.Description.trim(),
          },
        ]
      : [
          {
            Account_Code: '3020',
            Debit: amount,
            Credit: 0,
            Memo: `Owner withdrawal: ${payload.Description.trim()}`,
          },
          {
            Account_ID: payload.Cash_Bank_Account_ID,
            Debit: 0,
            Credit: amount,
            Memo: payload.Description.trim(),
          },
        ];

  const {journalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: payload.Entry_Date,
      referenceType:
        payload.Transaction_Type === 'Investment'
          ? 'Owner_Investment'
          : 'Owner_Withdrawal',
      referenceId: generateBmsId('EQT'),
      description: `Owner ${payload.Transaction_Type}: ${payload.Description.trim()}`,
      lines,
    }
  );
  return journalId;
}

export async function recordBmsCashBankTransferInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    From_Account_ID: string;
    To_Account_ID: string;
    Amount: number;
    Entry_Date: string;
    Description: string;
  }
): Promise<string> {
  if (payload.From_Account_ID === payload.To_Account_ID) {
    throw new Error('Source and destination accounts must be different.');
  }
  const amount = round2(payload.Amount);
  if (amount <= 0) throw new Error('Transfer amount must be > 0.');
  if (!payload.Description.trim()) throw new Error('Description is required.');

  const {journalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: payload.Entry_Date,
      referenceType: 'Cash_Bank_Transfer',
      referenceId: generateBmsId('CBT'),
      description: `Cash/Bank transfer: ${payload.Description.trim()}`,
      lines: [
        {
          Account_ID: payload.To_Account_ID,
          Debit: amount,
          Credit: 0,
          Memo: `Transfer in: ${payload.Description.trim()}`,
        },
        {
          Account_ID: payload.From_Account_ID,
          Debit: 0,
          Credit: amount,
          Memo: `Transfer out: ${payload.Description.trim()}`,
        },
      ],
    }
  );
  return journalId;
}

export async function createBmsManualJournalInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Entry_Date: string;
    Description: string;
    lines: AccountingLineInput[];
  }
): Promise<string> {
  const {journalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: payload.Entry_Date,
      referenceType: 'Manual',
      referenceId: generateBmsId('MAN'),
      description: payload.Description,
      lines: payload.lines,
    }
  );
  return journalId;
}

export async function reverseBmsJournalInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  payload: {
    Journal_ID: string;
    Reason: string;
  }
): Promise<string> {
  if (!payload.Reason.trim()) {
    throw new Error('A mandatory Reason is required to reverse a journal entry.');
  }

  const ds = await loadBmsPhase8Dataset(token, financeSpreadsheetId);
  const target = ds.journals.find((j) => j.Journal_ID === payload.Journal_ID);
  if (!target) throw new Error(`Journal ${payload.Journal_ID} not found.`);
  if (target.Status !== 'Posted') {
    throw new Error(`Only Posted journals can be reversed (current: ${target.Status}).`);
  }

  const origLines = ds.journalLines.filter(
    (l) => l.Journal_ID === payload.Journal_ID
  );
  const reversedLines: AccountingLineInput[] = origLines.map((l) => ({
    Account_ID: l.Account_ID,
    Store_ID: l.Store_ID,
    Debit: l.Credit,
    Credit: l.Debit,
    Memo: `Reversal of ${payload.Journal_ID}: ${l.Memo || payload.Reason.trim()}`,
  }));

  const {journalId: reversalId} = await postBalancedJournalInSheet(
    token,
    financeSpreadsheetId,
    actorEmail,
    {
      entryDate: new Date().toISOString().slice(0, 10),
      referenceType: 'Journal_Reversal',
      referenceId: payload.Journal_ID,
      description: `Reversal of ${payload.Journal_ID} — ${payload.Reason.trim()}`,
      lines: reversedLines,
      preventDuplicateRef: false,
    },
    ds.accounts,
    ds.journals
  );

  await updateSheetRow(
    token,
    financeSpreadsheetId,
    'Journal_Entries',
    target.rowNumber,
    JOURNAL_HEADERS,
    {
      Journal_ID: target.Journal_ID,
      Entry_Date: target.Entry_Date,
      Reference_Type: target.Reference_Type,
      Reference_ID: target.Reference_ID,
      Description: target.Description,
      Total_Debit: String(target.Total_Debit),
      Total_Credit: String(target.Total_Credit),
      Status: 'Reversed',
      Created_By: target.Created_By,
      Created_At: target.Created_At,
    }
  );

  await appendSheetRow(
    token,
    financeSpreadsheetId,
    'Audit_Logs',
    AUDIT_HEADERS,
    {
      Audit_ID: generateBmsId('AUD'),
      Timestamp: new Date().toISOString(),
      Actor_Email: actorEmail,
      Entity_Type: 'JournalEntry',
      Entity_ID: payload.Journal_ID,
      Action: 'REVERSE_JOURNAL',
      Before_JSON: JSON.stringify(target),
      After_JSON: JSON.stringify({Status: 'Reversed', Reversal_Journal_ID: reversalId}),
      Reason: payload.Reason.trim(),
    }
  );

  return reversalId;
}

export async function syncBmsOperationalJournalsInSheet(
  token: string,
  financeSpreadsheetId: string,
  actorEmail: string,
  datasets: {
    phase3: BmsPhase3Dataset;
    phase4: BmsPhase4Dataset;
    phase5: BmsPhase5Dataset;
    phase7: BmsPhase7Dataset;
    phase8: BmsPhase8Dataset;
  }
): Promise<{
  postedReceipts: number;
  postedDeliveries: number;
  postedDamagedReturns: number;
  postedCourierSettlements: number;
}> {
  let postedReceipts = 0;
  let postedDeliveries = 0;
  let postedDamagedReturns = 0;
  let postedCourierSettlements = 0;

  const accounts = datasets.phase8.accounts;
  const workingJournals = [...datasets.phase8.journals];

  const hasActiveRef = (refType: string, refId: string) =>
    workingJournals.some(
      (j) =>
        j.Reference_Type === refType &&
        j.Reference_ID === refId &&
        j.Status === 'Posted'
    );

  // 1. Purchase Receipts
  for (const rcp of datasets.phase3.receipts) {
    if (hasActiveRef('Purchase_Receipt', rcp.Receipt_ID)) continue;
    const items = datasets.phase3.receiptItems.filter(
      (ri) => ri.Receipt_ID === rcp.Receipt_ID
    );
    let totalCost = 0;
    for (const it of items) {
      totalCost = round2(totalCost + it.Quantity_Received * it.Unit_Cost_Snapshot);
    }
    if (totalCost <= 0) continue;

    const {journalId, reusedExisting} = await postBalancedJournalInSheet(
      token,
      financeSpreadsheetId,
      actorEmail,
      {
        entryDate: (rcp.Receipt_Date || '').slice(0, 10),
        referenceType: 'Purchase_Receipt',
        referenceId: rcp.Receipt_ID,
        description: `Purchase receipt ${rcp.Receipt_ID} (PO ${rcp.Purchase_ID})`,
        lines: [
          {
            Account_Code: '1200',
            Store_ID: rcp.Receiving_Store_ID,
            Debit: totalCost,
            Credit: 0,
            Memo: `Inventory received under ${rcp.Receipt_ID}`,
          },
          {
            Account_Code: '2010',
            Store_ID: rcp.Receiving_Store_ID,
            Debit: 0,
            Credit: totalCost,
            Memo: `Supplier payable for PO ${rcp.Purchase_ID}`,
          },
        ],
      },
      accounts,
      workingJournals
    );
    if (!reusedExisting) {
      postedReceipts += 1;
      workingJournals.push({
        rowNumber: 0,
        Journal_ID: journalId,
        Entry_Date: (rcp.Receipt_Date || '').slice(0, 10),
        Reference_Type: 'Purchase_Receipt',
        Reference_ID: rcp.Receipt_ID,
        Description: `Purchase receipt ${rcp.Receipt_ID}`,
        Total_Debit: totalCost,
        Total_Credit: totalCost,
        Status: 'Posted',
        Created_By: actorEmail,
        Created_At: new Date().toISOString(),
      });
    }
  }

  // 2. Deliveries (Delivered-only COGS + Revenue)
  const orderMap = new Map(datasets.phase4.orders.map((o) => [o.Order_ID, o]));
  const oiCostMap = new Map<string, number>();
  for (const oi of datasets.phase4.orderItems) {
    oiCostMap.set(oi.Order_Item_ID, oi.Unit_Cost_Snapshot);
  }

  for (const del of datasets.phase5.deliveries) {
    if (hasActiveRef('Delivery', del.Delivery_ID)) continue;
    const ord = orderMap.get(del.Order_ID);
    if (!ord) continue;

    const oItems = datasets.phase4.orderItems.filter(
      (oi) => oi.Order_ID === ord.Order_ID
    );
    const dItems = datasets.phase5.deliveryItems.filter(
      (di) => di.Delivery_ID === del.Delivery_ID
    );
    const oiMap = new Map(oItems.map((oi) => [oi.Order_Item_ID, oi]));
    const orderItemsSubtotal = round2(
      oItems.reduce((acc, oi) => acc + oi.Subtotal, 0)
    );

    let deliveredGrossRev = 0;
    let deliveredCogs = 0;
    for (const dl of dItems) {
      if (dl.Delivered_Qty <= 0) continue;
      const oi = oiMap.get(dl.Order_Item_ID);
      if (!oi) continue;
      const unitNetPrice = oi.Subtotal / Math.max(1, oi.Quantity);
      deliveredGrossRev = round2(
        deliveredGrossRev + dl.Delivered_Qty * unitNetPrice
      );
      deliveredCogs = round2(
        deliveredCogs + dl.Delivered_Qty * oi.Unit_Cost_Snapshot
      );
    }

    if (deliveredGrossRev <= 0 && deliveredCogs <= 0) continue;

    const proportionalDiscount =
      orderItemsSubtotal > 0
        ? round2(ord.Order_Discount * (deliveredGrossRev / orderItemsSubtotal))
        : 0;
    const netSalesRevenue = Math.max(
      0,
      round2(deliveredGrossRev - proportionalDiscount)
    );
    const isFirstDeliveredBatch = !workingJournals.some(
      (j) =>
        j.Reference_Type === 'Delivery' &&
        j.Status === 'Posted' &&
        j.Description.includes(`for order ${ord.Order_ID}`)
    );
    const shippingRev = isFirstDeliveredBatch ? round2(ord.Shipping_Charge) : 0;
    const packagingCost = isFirstDeliveredBatch
      ? round2(ord.Packaging_Charge)
      : 0;
    const storeCashCode =
      ord.Fulfillment_Store_ID === 'STR-02' ? '1011' : '1010';
    const isPos = ord.Order_Source === 'Physical Store';
    const receivableCode = isPos ? storeCashCode : '1100';
    const receivableAmount = round2(netSalesRevenue + shippingRev);

    const lines: AccountingLineInput[] = [];
    if (receivableAmount > 0) {
      lines.push({
        Account_Code: receivableCode,
        Store_ID: ord.Fulfillment_Store_ID,
        Debit: receivableAmount,
        Credit: 0,
        Memo: isPos
          ? `POS cash collected for ${ord.Order_ID}`
          : `Courier receivable for ${ord.Order_ID}`,
      });
      if (netSalesRevenue > 0) {
        lines.push({
          Account_Code: '4010',
          Store_ID: ord.Fulfillment_Store_ID,
          Debit: 0,
          Credit: netSalesRevenue,
          Memo: `Delivered product sales (${del.Delivery_ID})`,
        });
      }
      if (shippingRev > 0) {
        lines.push({
          Account_Code: '4020',
          Store_ID: ord.Fulfillment_Store_ID,
          Debit: 0,
          Credit: shippingRev,
          Memo: `Customer shipping charge (${ord.Order_ID})`,
        });
      }
    }
    if (deliveredCogs > 0) {
      lines.push({
        Account_Code: '5010',
        Store_ID: ord.Fulfillment_Store_ID,
        Debit: deliveredCogs,
        Credit: 0,
        Memo: `Delivered-only COGS for ${ord.Order_ID}`,
      });
      lines.push({
        Account_Code: '1200',
        Store_ID: ord.Fulfillment_Store_ID,
        Debit: 0,
        Credit: deliveredCogs,
        Memo: 'Inventory relief for delivered items',
      });
    }
    if (packagingCost > 0) {
      lines.push({
        Account_Code: '6020',
        Store_ID: ord.Fulfillment_Store_ID,
        Debit: packagingCost,
        Credit: 0,
        Memo: `Packaging expense for ${ord.Order_ID}`,
      });
      lines.push({
        Account_Code: storeCashCode,
        Store_ID: ord.Fulfillment_Store_ID,
        Debit: 0,
        Credit: packagingCost,
        Memo: `Packaging cash outlay for ${ord.Order_ID}`,
      });
    }
    if (lines.length < 2) continue;

    const desc = `Delivery confirmation ${del.Delivery_ID} for order ${ord.Order_ID}`;
    const {journalId, reusedExisting} = await postBalancedJournalInSheet(
      token,
      financeSpreadsheetId,
      actorEmail,
      {
        entryDate: (del.Confirmed_At || '').slice(0, 10),
        referenceType: 'Delivery',
        referenceId: del.Delivery_ID,
        description: desc,
        lines,
      },
      accounts,
      workingJournals
    );
    if (!reusedExisting) {
      postedDeliveries += 1;
      const tot = round2(lines.reduce((acc, l) => acc + l.Debit, 0));
      workingJournals.push({
        rowNumber: 0,
        Journal_ID: journalId,
        Entry_Date: (del.Confirmed_At || '').slice(0, 10),
        Reference_Type: 'Delivery',
        Reference_ID: del.Delivery_ID,
        Description: desc,
        Total_Debit: tot,
        Total_Credit: tot,
        Status: 'Posted',
        Created_By: actorEmail,
        Created_At: new Date().toISOString(),
      });
    }
  }

  // 3. Damaged Returns Write-Off
  for (const ret of datasets.phase5.returns) {
    if (ret.Status !== 'Inspected') continue;
    if (hasActiveRef('Return_WriteOff', ret.Return_ID)) continue;
    const damaged = datasets.phase5.returnItems.filter(
      (ri) =>
        ri.Return_ID === ret.Return_ID &&
        ri.Inspection_Result === 'Damaged/Unsellable'
    );
    let writeOff = 0;
    for (const d of damaged) {
      writeOff = round2(
        writeOff + d.Quantity * (oiCostMap.get(d.Order_Item_ID) ?? 0)
      );
    }
    if (writeOff <= 0) continue;

    const {journalId, reusedExisting} = await postBalancedJournalInSheet(
      token,
      financeSpreadsheetId,
      actorEmail,
      {
        entryDate: (ret.Inspected_At || '').slice(0, 10),
        referenceType: 'Return_WriteOff',
        referenceId: ret.Return_ID,
        description: `Damaged return write-off ${ret.Return_ID} (Order ${ret.Order_ID})`,
        lines: [
          {
            Account_Code: '5020',
            Store_ID: ret.Receiving_Store_ID,
            Debit: writeOff,
            Credit: 0,
            Memo: 'Damaged/unsellable returned stock write-off',
          },
          {
            Account_Code: '1200',
            Store_ID: ret.Receiving_Store_ID,
            Debit: 0,
            Credit: writeOff,
            Memo: 'Inventory asset reduction for damaged return',
          },
        ],
      },
      accounts,
      workingJournals
    );
    if (!reusedExisting) {
      postedDamagedReturns += 1;
      workingJournals.push({
        rowNumber: 0,
        Journal_ID: journalId,
        Entry_Date: (ret.Inspected_At || '').slice(0, 10),
        Reference_Type: 'Return_WriteOff',
        Reference_ID: ret.Return_ID,
        Description: `Damaged return write-off ${ret.Return_ID}`,
        Total_Debit: writeOff,
        Total_Credit: writeOff,
        Status: 'Posted',
        Created_By: actorEmail,
        Created_At: new Date().toISOString(),
      });
    }
  }

  // 4. Paid Courier Settlements (single recognition, no double-counting)
  for (const pay of datasets.phase7.payments) {
    if (pay.Status.toLowerCase() !== 'paid') continue;
    if (hasActiveRef('Courier_Payment', pay.Payment_Record_ID)) continue;

    const gross = round2(pay.Gross_Collected);
    const courierFees = round2(
      pay.Total_Delivery_Charges +
        pay.Total_Return_Charges +
        pay.Total_Other_Deductions
    );
    const netPayable = round2(pay.Net_Payable_Amount);
    if (gross <= 0 && netPayable <= 0 && courierFees <= 0) continue;

    const lines: AccountingLineInput[] = [];
    if (netPayable > 0) {
      lines.push({
        Account_Code: '1020',
        Debit: netPayable,
        Credit: 0,
        Memo: `Steadfast bank settlement ${pay.Steadfast_Payment_ID}`,
      });
    }
    if (courierFees > 0) {
      lines.push({
        Account_Code: '6010',
        Debit: courierFees,
        Credit: 0,
        Memo: `Courier charges (Del ${pay.Total_Delivery_Charges}, Ret ${pay.Total_Return_Charges}, Other ${pay.Total_Other_Deductions})`,
      });
    }
    if (gross > 0) {
      lines.push({
        Account_Code: '1100',
        Debit: 0,
        Credit: gross,
        Memo: `Clear courier receivable ${pay.Steadfast_Payment_ID}`,
      });
    }

    const totalDr = round2(netPayable + courierFees);
    const diff = round2(gross - totalDr);
    if (diff > 0) {
      lines.push({
        Account_Code: '6010',
        Debit: diff,
        Credit: 0,
        Memo: 'Courier settlement deduction variance',
      });
    } else if (diff < 0) {
      lines.push({
        Account_Code: '4010',
        Debit: 0,
        Credit: Math.abs(diff),
        Memo: 'Courier settlement over-remittance variance',
      });
    }
    if (lines.length < 2) continue;

    const {journalId, reusedExisting} = await postBalancedJournalInSheet(
      token,
      financeSpreadsheetId,
      actorEmail,
      {
        entryDate: (pay.Payment_Date || '').slice(0, 10),
        referenceType: 'Courier_Payment',
        referenceId: pay.Payment_Record_ID,
        description: `Steadfast payout settlement ${pay.Steadfast_Payment_ID} (${pay.Payment_Record_ID})`,
        lines,
      },
      accounts,
      workingJournals
    );
    if (!reusedExisting) {
      postedCourierSettlements += 1;
      const tot = round2(lines.reduce((acc, l) => acc + l.Debit, 0));
      workingJournals.push({
        rowNumber: 0,
        Journal_ID: journalId,
        Entry_Date: (pay.Payment_Date || '').slice(0, 10),
        Reference_Type: 'Courier_Payment',
        Reference_ID: pay.Payment_Record_ID,
        Description: `Steadfast payout ${pay.Steadfast_Payment_ID}`,
        Total_Debit: tot,
        Total_Credit: tot,
        Status: 'Posted',
        Created_By: actorEmail,
        Created_At: new Date().toISOString(),
      });
    }
  }

  return {
    postedReceipts,
    postedDeliveries,
    postedDamagedReturns,
    postedCourierSettlements,
  };
}

export function computeAccountingReports(
  phase8: BmsPhase8Dataset,
  phase4: BmsPhase4Dataset,
  filters?: {dateFrom?: string; dateTo?: string; storeId?: string}
): AccountingReportSummary {
  const dateFrom = (filters?.dateFrom ?? '').trim();
  const dateTo = (filters?.dateTo ?? '').trim();
  const storeId = (filters?.storeId ?? '').trim();

  const postedIds = new Set<string>();
  for (const j of phase8.journals) {
    if (j.Status !== 'Posted') continue;
    const d = (j.Entry_Date || '').slice(0, 10);
    if (dateFrom && d < dateFrom) continue;
    if (dateTo && d > dateTo) continue;
    postedIds.add(j.Journal_ID);
  }

  const debitsByAcc = new Map<string, number>();
  const creditsByAcc = new Map<string, number>();
  for (const l of phase8.journalLines) {
    if (!postedIds.has(l.Journal_ID)) continue;
    if (storeId && l.Store_ID && l.Store_ID !== storeId) continue;
    debitsByAcc.set(l.Account_ID, round2((debitsByAcc.get(l.Account_ID) ?? 0) + l.Debit));
    creditsByAcc.set(l.Account_ID, round2((creditsByAcc.get(l.Account_ID) ?? 0) + l.Credit));
  }

  let totalTrialDebit = 0;
  let totalTrialCredit = 0;
  const trialBalance: StatementAccountLine[] = [];
  const revenueLines: StatementAccountLine[] = [];
  const cogsLines: StatementAccountLine[] = [];
  const expenseLines: StatementAccountLine[] = [];
  const assetLines: StatementAccountLine[] = [];
  const liabilityLines: StatementAccountLine[] = [];
  const equityLines: StatementAccountLine[] = [];

  let totalRevenue = 0;
  let totalCogs = 0;
  let totalExpenses = 0;
  let totalAssets = 0;
  let totalLiabilities = 0;
  let totalEquityAccounts = 0;

  for (const acc of phase8.accounts) {
    const dr = debitsByAcc.get(acc.Account_ID) ?? 0;
    const cr = creditsByAcc.get(acc.Account_ID) ?? 0;
    const balance =
      acc.Normal_Balance === 'Debit' ? round2(dr - cr) : round2(cr - dr);

    totalTrialDebit = round2(totalTrialDebit + dr);
    totalTrialCredit = round2(totalTrialCredit + cr);

    const row: StatementAccountLine = {
      Account_ID: acc.Account_ID,
      Account_Code: acc.Account_Code,
      Account_Name: acc.Account_Name,
      Account_Type: acc.Account_Type,
      Normal_Balance: acc.Normal_Balance,
      Debit: dr,
      Credit: cr,
      Balance: balance,
    };
    trialBalance.push(row);

    if (acc.Account_Type === 'Revenue') {
      totalRevenue = round2(totalRevenue + balance);
      revenueLines.push(row);
    } else if (acc.Account_Type === 'COGS') {
      totalCogs = round2(totalCogs + balance);
      cogsLines.push(row);
    } else if (acc.Account_Type === 'Expense') {
      totalExpenses = round2(totalExpenses + balance);
      expenseLines.push(row);
    } else if (acc.Account_Type === 'Asset') {
      totalAssets = round2(totalAssets + balance);
      assetLines.push(row);
    } else if (acc.Account_Type === 'Liability') {
      totalLiabilities = round2(totalLiabilities + balance);
      liabilityLines.push(row);
    } else if (acc.Account_Type === 'Equity') {
      const signedEquity = acc.Account_Code === '3020' ? -balance : balance;
      totalEquityAccounts = round2(totalEquityAccounts + signedEquity);
      equityLines.push({...row, Balance: signedEquity});
    }
  }

  const grossProfit = round2(totalRevenue - totalCogs);
  const netProfit = round2(grossProfit - totalExpenses);
  const totalEquityWithEarnings = round2(totalEquityAccounts + netProfit);
  const totalLiabilitiesAndEquity = round2(
    totalLiabilities + totalEquityWithEarnings
  );

  // Order Profitability: Profit = Amount Received from Courier - Delivered Product Cost - Packaging Charge
  const oiByOrder = new Map<string, typeof phase4.orderItems>();
  for (const oi of phase4.orderItems) {
    const arr = oiByOrder.get(oi.Order_ID) ?? [];
    arr.push(oi);
    oiByOrder.set(oi.Order_ID, arr);
  }

  const orderProfitability: OrderProfitabilityRow[] = [];
  for (const ord of phase4.orders) {
    if (storeId && ord.Fulfillment_Store_ID !== storeId) continue;
    const od = (ord.Order_Date || '').slice(0, 10);
    if (dateFrom && od < dateFrom) continue;
    if (dateTo && od > dateTo) continue;

    const lines = oiByOrder.get(ord.Order_ID) ?? [];
    let deliveredQty = 0;
    let returnedQty = 0;
    let deliveredProductCost = 0;
    for (const li of lines) {
      deliveredQty += li.Delivered_Qty;
      returnedQty += li.Returned_Qty;
      deliveredProductCost = round2(
        deliveredProductCost + li.Delivered_Qty * li.Unit_Cost_Snapshot
      );
    }

    const amountReceived = round2(ord.Courier_Net_Payable);
    const packagingCharge = round2(ord.Packaging_Charge);
    const profit = round2(amountReceived - deliveredProductCost - packagingCharge);

    orderProfitability.push({
      Order_ID: ord.Order_ID,
      Order_Date: ord.Order_Date,
      Fulfillment_Store_ID: ord.Fulfillment_Store_ID,
      Order_Status: ord.Order_Status,
      Payment_Status: ord.Payment_Status,
      Delivered_Qty: deliveredQty,
      Returned_Qty: returnedQty,
      Amount_Received_From_Courier: amountReceived,
      Delivered_Product_Cost: deliveredProductCost,
      Packaging_Charge: packagingCharge,
      Profit: profit,
    });
  }

  return {
    trialBalance,
    totalTrialDebit,
    totalTrialCredit,
    trialBalanced: Math.abs(totalTrialDebit - totalTrialCredit) <= 0.01,
    totalRevenue,
    totalCogs,
    grossProfit,
    totalExpenses,
    netProfit,
    revenueLines,
    cogsLines,
    expenseLines,
    totalAssets,
    totalLiabilities,
    totalEquityAccounts,
    totalEquityWithEarnings,
    totalLiabilitiesAndEquity,
    balanceSheetBalanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) <= 0.01,
    assetLines,
    liabilityLines,
    equityLines,
    orderProfitability,
  };
}
