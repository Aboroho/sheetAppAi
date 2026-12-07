import React, {useCallback, useEffect, useMemo, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  ArrowRight,
  Code2,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  LogOut,
  Plus,
} from 'lucide-react';
import {
  clearCachedToken,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './lib/googleAuth';
import {
  appendSheetRow,
  AuthExpiredError,
  createStarterSpreadsheet,
  deleteSheetRow,
  executeAppsScriptProxy,
  getSheetRows,
  getSpreadsheetMetadata,
  listAppsScriptProjects,
  listSpreadsheets,
  updateSheetRow,
} from './lib/googleSheetsApi';
import {interpolatePayloadTemplate} from './lib/appsScriptTemplates';
import type {
  AppConfig,
  AppsScriptAction,
  AppsScriptFile,
  ColumnSchema,
  PendingConfirmation,
  ScriptExecutionLog,
  SheetRow,
  SpreadsheetMetadata,
  SpreadsheetSummary,
} from './types/appsheet';
import {GoogleSignInButton} from './components/GoogleSignInButton';
import {ConfirmMutationModal} from './components/ConfirmMutationModal';
import {SpreadsheetPickerModal} from './components/SpreadsheetPickerModal';
import {RecordFormModal} from './components/RecordFormModal';
import {RecordDetailDrawer} from './components/RecordDetailDrawer';
import {AppViewsWorkspace} from './components/AppViewsWorkspace';
import {AppsScriptPanel} from './components/AppsScriptPanel';
import {DataExplorerPanel} from './components/DataExplorerPanel';
import {BmsWorkspace} from './components/BmsWorkspace';
import {provisionBmsWorkbook} from './lib/bmsPhase1Provisioner';
import {
  saveBmsCustomerToSheet,
  saveBmsProductToSheet,
  saveBmsVariantToSheet,
} from './lib/bmsPhase2Sheets';
import {
  adjustBmsInventoryInSheet,
  createBmsPurchaseInSheet,
  dispatchBmsTransferInSheet,
  receiveBmsPurchaseInSheet,
  receiveBmsTransferInSheet,
  saveBmsSupplierToSheet,
} from './lib/bmsPhase3Sheets';
import {
  createBmsOrderInSheet,
  editBmsOrderInSheet,
  updateBmsOrderStatusInSheet,
} from './lib/bmsPhase4Sheets';
import {
  confirmBmsDeliveryInSheet,
  createBmsExchangeInSheet,
  inspectBmsReturnInSheet,
  receiveBmsReturnInSheet,
} from './lib/bmsPhase5Sheets';
import {
  bookBulkSteadfastInSheet,
  bookSingleSteadfastInSheet,
  syncSteadfastTrackingInSheet,
} from './lib/bmsPhase6Sheets';
import {
  addBmsCourierPaymentAdjustmentInSheet,
  loadBmsPhase7Dataset,
  resolveBmsUnmatchedPaymentOrderInSheet,
  syncSteadfastPaymentInSheet,
} from './lib/bmsPhase7Sheets';
import {
  createBmsManualJournalInSheet,
  loadBmsPhase8Dataset,
  recordBmsCashBankTransferInSheet,
  recordBmsExpenseInSheet,
  recordBmsOwnerEquityInSheet,
  recordBmsSupplierPaymentInSheet,
  reverseBmsJournalInSheet,
  syncBmsOperationalJournalsInSheet,
} from './lib/bmsPhase8Sheets';
import {
  assignBmsUserRoleInSheet,
  payBmsPendingSalaryInSheet,
  processBmsMonthlySalaryInSheet,
  recordBmsAttendanceInSheet,
  recordBmsSalaryAdvanceInSheet,
  saveBmsEmployeeInSheet,
  saveBmsPermissionInSheet,
  setBmsEmployeeStatusInSheet,
} from './lib/bmsPhase9Sheets';
import {loadBmsPhase3Dataset} from './lib/bmsPhase3Sheets';
import {loadBmsPhase4Dataset} from './lib/bmsPhase4Sheets';
import {loadBmsPhase5Dataset} from './lib/bmsPhase5Sheets';
import type {CourierBatchReport} from './components/BmsPhase6CourierPanel';
import type {PaymentSyncReport} from './components/BmsPhase7PaymentsPanel';
import type {OperationalSyncReport} from './components/BmsPhase8AccountingPanel';

type WorkspaceSection = 'views' | 'schema' | 'scripts' | 'bms';

export default function App() {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('views');
  const [notice, setNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Google Drive spreadsheets & Apps Script files
  const [spreadsheets, setSpreadsheets] = useState<SpreadsheetSummary[]>([]);
  const [isLoadingSheets, setIsLoadingSheets] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const [driveScripts, setDriveScripts] = useState<AppsScriptFile[]>([]);
  const [isLoadingDriveScripts, setIsLoadingDriveScripts] = useState(false);

  // Active Spreadsheet & Tab state
  const [metadata, setMetadata] = useState<SpreadsheetMetadata | null>(null);
  const [activeTab, setActiveTab] = useState<string>('');
  const [columns, setColumns] = useState<ColumnSchema[]>([]);
  const [rows, setRows] = useState<SheetRow[]>([]);
  const [isLoadingRows, setIsLoadingRows] = useState(false);

  // AppSheet Builder config
  const [appConfig, setAppConfig] = useState<AppConfig>({
    appName: 'Operations App',
    viewMode: 'table',
    titleColumn: '',
    subtitleColumn: '',
    groupByColumn: '',
    previewDevice: 'desktop',
  });

  // Record detail & form state
  const [selectedRow, setSelectedRow] = useState<SheetRow | null>(null);
  const [formState, setFormState] = useState<{
    isOpen: boolean;
    mode: 'create' | 'edit';
    row: SheetRow | null;
  }>({isOpen: false, mode: 'create', row: null});

  // Apps Script actions & execution logs
  const [scriptActions, setScriptActions] = useState<AppsScriptAction[]>([]);
  const [executionLogs, setExecutionLogs] = useState<ScriptExecutionLog[]>([]);

  // Mandatory confirmation dialog state
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmation | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [bmsRefreshTrigger, setBmsRefreshTrigger] = useState(0);
  const [lastCourierBatchReport, setLastCourierBatchReport] =
    useState<CourierBatchReport | null>(null);
  const [lastPaymentSyncReport, setLastPaymentSyncReport] =
    useState<PaymentSyncReport | null>(null);
  const [lastOperationalSyncReport, setLastOperationalSyncReport] =
    useState<OperationalSyncReport | null>(null);

  const handleApiError = useCallback((err: unknown, fallback: string) => {
    if (err instanceof AuthExpiredError) {
      clearCachedToken();
      setNeedsAuth(true);
      setAuthError(err.message);
      return;
    }
    const msg = err instanceof Error ? err.message : fallback;
    setNotice({type: 'error', message: msg});
  }, []);

  const loadDriveSpreadsheets = useCallback(
    async (query = '') => {
      const token = await getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingSheets(true);
      try {
        const files = await listSpreadsheets(token, query);
        setSpreadsheets(files);
        return files;
      } catch (err) {
        handleApiError(err, 'Failed to list Google Drive spreadsheets.');
        return [];
      } finally {
        setIsLoadingSheets(false);
      }
    },
    [handleApiError]
  );

  const loadDriveScripts = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    setIsLoadingDriveScripts(true);
    try {
      const files = await listAppsScriptProjects(token);
      setDriveScripts(files);
    } catch (err) {
      handleApiError(err, 'Failed to list Google Apps Script files.');
    } finally {
      setIsLoadingDriveScripts(false);
    }
  }, [handleApiError]);

  const loadTabData = useCallback(
    async (spreadsheetId: string, tabTitle: string) => {
      const token = await getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingRows(true);
      try {
        const {columns: nextCols, rows: nextRows} = await getSheetRows(
          token,
          spreadsheetId,
          tabTitle
        );
        setColumns(nextCols);
        setRows(nextRows);
        setAppConfig((prev) => ({
          ...prev,
          titleColumn: nextCols.some((c) => c.name === prev.titleColumn)
            ? prev.titleColumn
            : nextCols[0]?.name ?? '',
          subtitleColumn: nextCols.some((c) => c.name === prev.subtitleColumn)
            ? prev.subtitleColumn
            : nextCols[1]?.name ?? '',
          groupByColumn: nextCols.some((c) => c.name === prev.groupByColumn)
            ? prev.groupByColumn
            : nextCols.find((c) => c.type === 'status')?.name ?? '',
        }));
      } catch (err) {
        handleApiError(err, `Failed to load rows from "${tabTitle}".`);
      } finally {
        setIsLoadingRows(false);
      }
    },
    [handleApiError]
  );

  const openSpreadsheet = useCallback(
    async (spreadsheetId: string) => {
      const token = await getAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }
      setIsLoadingRows(true);
      try {
        const meta = await getSpreadsheetMetadata(token, spreadsheetId);
        setMetadata(meta);
        const firstTab = meta.sheets[0]?.title ?? '';
        setActiveTab(firstTab);
        setAppConfig((prev) => ({
          ...prev,
          appName: meta.title,
          titleColumn: '',
          subtitleColumn: '',
          groupByColumn: '',
        }));
        setSelectedRow(null);
        if (firstTab) {
          await loadTabData(meta.spreadsheetId, firstTab);
        } else {
          setColumns([]);
          setRows([]);
        }
      } catch (err) {
        handleApiError(err, 'Failed to open selected Google Sheet.');
      } finally {
        setIsLoadingRows(false);
      }
    },
    [handleApiError, loadTabData]
  );

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser) => {
        setUser(signedInUser);
        setNeedsAuth(false);
      },
      () => {
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        const [files] = await Promise.all([
          loadDriveSpreadsheets(),
          loadDriveScripts(),
        ]);
        if (files && files.length > 0) {
          await openSpreadsheet(files[0].id);
        } else {
          setIsPickerOpen(true);
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google sign-in was cancelled.';
      setAuthError(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setMetadata(null);
    setSpreadsheets([]);
    setDriveScripts([]);
    setColumns([]);
    setRows([]);
    setSelectedRow(null);
  };

  const handleChangeTab = async (tabTitle: string) => {
    if (!metadata) return;
    setActiveTab(tabTitle);
    setSelectedRow(null);
    await loadTabData(metadata.spreadsheetId, tabTitle);
  };

  const handleToggleColumnVisibility = (columnName: string) => {
    setColumns((prev) =>
      prev.map((c) =>
        c.name === columnName ? {...c, visible: !c.visible} : c
      )
    );
  };

  const rowActions = useMemo(
    () => scriptActions.filter((a) => a.triggerScope === 'row'),
    [scriptActions]
  );

  const handleRequestRunScript = (action: AppsScriptAction, row?: SheetRow) => {
    const resolvedPayload = interpolatePayloadTemplate(
      action.payloadTemplate,
      row ? row.values : {},
      row?.rowNumber
    );
    const titleCol = appConfig.titleColumn || columns[0]?.name || '';
    const rowSummary = row
      ? row.values[titleCol]?.trim() || `Row #${row.rowNumber}`
      : undefined;

    setPendingConfirmation({
      kind: 'run_script',
      action,
      resolvedPayload,
      rowSummary,
    });
  };

  const handleConfirmMutation = async () => {
    if (!pendingConfirmation) return;
    const token = await getAccessToken();
    if (!token) {
      setPendingConfirmation(null);
      setNeedsAuth(true);
      return;
    }

    setIsConfirming(true);
    try {
      if (pendingConfirmation.kind === 'add_row' && metadata) {
        const headers = columns.map((c) => c.name);
        await appendSheetRow(
          token,
          metadata.spreadsheetId,
          pendingConfirmation.tabTitle,
          headers,
          pendingConfirmation.values
        );
        setFormState({isOpen: false, mode: 'create', row: null});
        setNotice({
          type: 'success',
          message: `Added new record to "${pendingConfirmation.tabTitle}".`,
        });
        await loadTabData(metadata.spreadsheetId, pendingConfirmation.tabTitle);
      } else if (pendingConfirmation.kind === 'update_row' && metadata) {
        const headers = columns.map((c) => c.name);
        await updateSheetRow(
          token,
          metadata.spreadsheetId,
          pendingConfirmation.tabTitle,
          pendingConfirmation.rowNumber,
          headers,
          pendingConfirmation.values
        );
        setFormState({isOpen: false, mode: 'create', row: null});
        setSelectedRow(null);
        setNotice({
          type: 'success',
          message: `Updated row ${pendingConfirmation.rowNumber} in "${pendingConfirmation.tabTitle}".`,
        });
        await loadTabData(metadata.spreadsheetId, pendingConfirmation.tabTitle);
      } else if (pendingConfirmation.kind === 'delete_row' && metadata) {
        const sheetObj = metadata.sheets.find(
          (s) => s.title === pendingConfirmation.tabTitle
        );
        if (!sheetObj) {
          throw new Error('Could not locate target sheet tab ID.');
        }
        await deleteSheetRow(
          token,
          metadata.spreadsheetId,
          sheetObj.sheetId,
          pendingConfirmation.rowNumber
        );
        setSelectedRow(null);
        setNotice({
          type: 'success',
          message: `Deleted row ${pendingConfirmation.rowNumber} from "${pendingConfirmation.tabTitle}".`,
        });
        await loadTabData(metadata.spreadsheetId, pendingConfirmation.tabTitle);
      } else if (pendingConfirmation.kind === 'create_sheet') {
        const created = await createStarterSpreadsheet(
          token,
          pendingConfirmation.title
        );
        await loadDriveSpreadsheets();
        await openSpreadsheet(created.spreadsheetId);
        setNotice({
          type: 'success',
          message: `Created "${created.title}" in your Google Drive.`,
        });
      } else if (pendingConfirmation.kind === 'run_script') {
        const {action, resolvedPayload} = pendingConfirmation;
        const result = await executeAppsScriptProxy(
          token,
          action.scriptUrl,
          action.method,
          resolvedPayload
        );
        const logEntry: ScriptExecutionLog = {
          id: `${Date.now()}`,
          actionName: action.name,
          timestamp: new Date().toLocaleTimeString(),
          status: result.status,
          durationMs: result.durationMs,
          ok: result.ok,
          requestPayload: resolvedPayload,
          responseBody: result.body,
          parsedJson: result.parsedJson,
          error: result.error,
        };
        setExecutionLogs((prev) => [logEntry, ...prev]);
        setNotice({
          type: result.ok ? 'success' : 'error',
          message: result.ok
            ? `Apps Script "${action.name}" completed in ${result.durationMs}ms.`
            : `Apps Script "${action.name}" returned status ${result.status}.`,
        });
      } else if (pendingConfirmation.kind === 'provision_bms_workbook') {
        const created = await provisionBmsWorkbook(
          token,
          pendingConfirmation.workbookKey,
          user?.email || 'admin@tasnimshoes.com'
        );
        await loadDriveSpreadsheets();
        await openSpreadsheet(created.spreadsheetId);
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Provisioned "${created.title}" (${created.sheets.length} tables) in Google Drive.`,
        });
      } else if (pendingConfirmation.kind === 'bms_save_product') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook not found in Google Drive.');
        }
        await saveBmsProductToSheet(
          token,
          masterSheet.id,
          pendingConfirmation.values,
          pendingConfirmation.rowNumber
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: pendingConfirmation.isEdit
            ? `Updated product "${pendingConfirmation.productName}".`
            : `Created product "${pendingConfirmation.productName}".`,
        });
      } else if (pendingConfirmation.kind === 'bms_save_variant') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook not found in Google Drive.');
        }
        await saveBmsVariantToSheet(
          token,
          masterSheet.id,
          pendingConfirmation.values,
          pendingConfirmation.rowNumber
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: pendingConfirmation.isEdit
            ? `Updated variant "${pendingConfirmation.sku}".`
            : `Added variant "${pendingConfirmation.sku}".`,
        });
      } else if (pendingConfirmation.kind === 'bms_toggle_product_active') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook not found in Google Drive.');
        }
        await saveBmsProductToSheet(
          token,
          masterSheet.id,
          pendingConfirmation.values,
          pendingConfirmation.rowNumber
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: pendingConfirmation.nextActive
            ? `Reactivated "${pendingConfirmation.productName}".`
            : `Deactivated "${pendingConfirmation.productName}". Historical records preserved.`,
        });
      } else if (pendingConfirmation.kind === 'bms_save_customer') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook not found in Google Drive.');
        }
        await saveBmsCustomerToSheet(
          token,
          masterSheet.id,
          pendingConfirmation.values,
          pendingConfirmation.rowNumber
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: pendingConfirmation.isEdit
            ? `Updated customer "${pendingConfirmation.customerName}".`
            : `Created customer "${pendingConfirmation.customerName}".`,
        });
      } else if (pendingConfirmation.kind === 'bms_save_supplier') {
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        if (!invSheet) {
          throw new Error('BMS_Inventory_Purchasing workbook not found.');
        }
        await saveBmsSupplierToSheet(
          token,
          invSheet.id,
          pendingConfirmation.values,
          pendingConfirmation.rowNumber
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: pendingConfirmation.isEdit
            ? `Updated supplier "${pendingConfirmation.supplierName}".`
            : `Created supplier "${pendingConfirmation.supplierName}".`,
        });
      } else if (pendingConfirmation.kind === 'bms_adjust_inventory') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        if (!masterSheet || !invSheet) {
          throw new Error(
            'Both BMS_Master_HR and BMS_Inventory_Purchasing workbooks are required.'
          );
        }
        await adjustBmsInventoryInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Store_ID: pendingConfirmation.storeId,
            Variant_ID: pendingConfirmation.variantId,
            Adjustment_Type: pendingConfirmation.adjustmentType,
            Quantity: pendingConfirmation.quantity,
            Reason: pendingConfirmation.reason,
            Unit_Cost: pendingConfirmation.unitCost,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Applied ${pendingConfirmation.adjustmentType} (${pendingConfirmation.quantity}) to ${pendingConfirmation.sku} at ${pendingConfirmation.storeId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_dispatch_transfer') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        if (!masterSheet || !invSheet) {
          throw new Error(
            'Both BMS_Master_HR and BMS_Inventory_Purchasing workbooks are required.'
          );
        }
        const trfId = await dispatchBmsTransferInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Source_Store_ID: pendingConfirmation.sourceStoreId,
            Destination_Store_ID: pendingConfirmation.destStoreId,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Dispatched transfer ${trfId} (${pendingConfirmation.sourceStoreId} → ${pendingConfirmation.destStoreId}).`,
        });
      } else if (pendingConfirmation.kind === 'bms_receive_transfer') {
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        if (!invSheet) {
          throw new Error('BMS_Inventory_Purchasing workbook not found.');
        }
        await receiveBmsTransferInSheet(
          token,
          invSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Transfer_ID: pendingConfirmation.transferId,
            Notes: pendingConfirmation.notes,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Confirmed receipt of transfer ${pendingConfirmation.transferId} at ${pendingConfirmation.destStoreId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_create_purchase') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        if (!masterSheet || !invSheet) {
          throw new Error(
            'Both BMS_Master_HR and BMS_Inventory_Purchasing workbooks are required.'
          );
        }
        const poId = await createBmsPurchaseInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Supplier_ID: pendingConfirmation.supplierId,
            Receiving_Store_ID: pendingConfirmation.storeId,
            Purchase_Date: pendingConfirmation.purchaseDate,
            Additional_Expense: pendingConfirmation.additionalExpense,
            Paid_Amount: pendingConfirmation.paidAmount,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Created Purchase Order ${poId} for ${pendingConfirmation.storeId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_receive_purchase') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        if (!masterSheet || !invSheet) {
          throw new Error(
            'Both BMS_Master_HR and BMS_Inventory_Purchasing workbooks are required.'
          );
        }
        const rcpId = await receiveBmsPurchaseInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Purchase_ID: pendingConfirmation.purchaseId,
            Receipt_Date: pendingConfirmation.receiptDate,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Recorded receipt ${rcpId} for ${pendingConfirmation.purchaseId} and updated business-wide WAC.`,
        });
      } else if (pendingConfirmation.kind === 'bms_create_order') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        if (!masterSheet || !invSheet || !ordersSheet) {
          throw new Error(
            'BMS_Master_HR, BMS_Inventory_Purchasing, and BMS_Orders_Fulfillment workbooks are required.'
          );
        }
        const orderId = await createBmsOrderInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          ordersSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Customer_ID: pendingConfirmation.customerId,
            Order_Source: pendingConfirmation.orderSource,
            Fulfillment_Store_ID: pendingConfirmation.storeId,
            Salesperson_ID: pendingConfirmation.salespersonId,
            Order_Date: pendingConfirmation.orderDate,
            Order_Status: pendingConfirmation.orderStatus,
            Order_Discount: pendingConfirmation.orderDiscount,
            Packaging_Charge: pendingConfirmation.packagingCharge,
            Shipping_Charge: pendingConfirmation.shippingCharge,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Created order ${orderId} and reserved inventory at ${pendingConfirmation.storeId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_edit_order') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        if (!masterSheet || !invSheet || !ordersSheet) {
          throw new Error(
            'BMS_Master_HR, BMS_Inventory_Purchasing, and BMS_Orders_Fulfillment workbooks are required.'
          );
        }
        await editBmsOrderInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          ordersSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Order_ID: pendingConfirmation.orderId,
            isLockedEdit: pendingConfirmation.isLockedEdit,
            Order_Source: pendingConfirmation.orderSource,
            Fulfillment_Store_ID: pendingConfirmation.storeId,
            Order_Discount: pendingConfirmation.orderDiscount,
            Packaging_Charge: pendingConfirmation.packagingCharge,
            Shipping_Charge: pendingConfirmation.shippingCharge,
            Notes: pendingConfirmation.notes,
            Reason: pendingConfirmation.reason,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: pendingConfirmation.isLockedEdit
            ? `Recorded audited post-dispatch edit on ${pendingConfirmation.orderId}.`
            : `Updated order ${pendingConfirmation.orderId} and adjusted stock reservations.`,
        });
      } else if (pendingConfirmation.kind === 'bms_update_order_status') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        if (!masterSheet || !invSheet || !ordersSheet) {
          throw new Error(
            'BMS_Master_HR, BMS_Inventory_Purchasing, and BMS_Orders_Fulfillment workbooks are required.'
          );
        }
        await updateBmsOrderStatusInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          ordersSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Order_ID: pendingConfirmation.orderId,
            To_Status: pendingConfirmation.toStatus,
            Reason: pendingConfirmation.reason,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Moved ${pendingConfirmation.orderId} from ${pendingConfirmation.fromStatus} to ${pendingConfirmation.toStatus}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_confirm_delivery') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        if (!masterSheet || !invSheet || !ordersSheet) {
          throw new Error(
            'BMS_Master_HR, BMS_Inventory_Purchasing, and BMS_Orders_Fulfillment workbooks are required.'
          );
        }
        const delId = await confirmBmsDeliveryInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          ordersSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Order_ID: pendingConfirmation.orderId,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Confirmed delivery ${delId} for ${pendingConfirmation.orderId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_receive_return') {
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        if (!invSheet || !ordersSheet) {
          throw new Error(
            'BMS_Inventory_Purchasing and BMS_Orders_Fulfillment workbooks are required.'
          );
        }
        const retId = await receiveBmsReturnInSheet(
          token,
          invSheet.id,
          ordersSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Order_ID: pendingConfirmation.orderId,
            Delivery_ID: pendingConfirmation.deliveryId,
            Receiving_Store_ID: pendingConfirmation.receivingStoreId,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Recorded physical return ${retId} at ${pendingConfirmation.receivingStoreId} (Awaiting Inspection).`,
        });
      } else if (pendingConfirmation.kind === 'bms_inspect_return') {
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        if (!invSheet || !ordersSheet) {
          throw new Error(
            'BMS_Inventory_Purchasing and BMS_Orders_Fulfillment workbooks are required.'
          );
        }
        await inspectBmsReturnInSheet(
          token,
          invSheet.id,
          ordersSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Return_ID: pendingConfirmation.returnId,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Completed return inspection for ${pendingConfirmation.returnId} at ${pendingConfirmation.receivingStoreId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_create_exchange') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        if (!masterSheet || !invSheet || !ordersSheet) {
          throw new Error(
            'BMS_Master_HR, BMS_Inventory_Purchasing, and BMS_Orders_Fulfillment workbooks are required.'
          );
        }
        const res = await createBmsExchangeInSheet(
          token,
          masterSheet.id,
          invSheet.id,
          ordersSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Original_Order_ID: pendingConfirmation.originalOrderId,
            Return_ID: pendingConfirmation.returnId,
            Customer_ID: pendingConfirmation.customerId,
            Order_Source: pendingConfirmation.orderSource,
            Fulfillment_Store_ID: pendingConfirmation.storeId,
            Salesperson_ID: pendingConfirmation.salespersonId,
            Order_Discount: pendingConfirmation.orderDiscount,
            Packaging_Charge: pendingConfirmation.packagingCharge,
            Shipping_Charge: pendingConfirmation.shippingCharge,
            Returned_Credit_Amount: pendingConfirmation.returnedCreditAmount,
            Notes: pendingConfirmation.notes,
            items: pendingConfirmation.items,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Created exchange ${res.exchangeId} with independent replacement order ${res.replacementOrderId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_courier_book_single') {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const booking = await bookSingleSteadfastInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            orderId: pendingConfirmation.orderId,
            customerName: pendingConfirmation.customerName,
            recipientPhone: pendingConfirmation.recipientPhone,
            recipientAddress: pendingConfirmation.recipientAddress,
            codAmount: pendingConfirmation.codAmount,
            note: pendingConfirmation.note,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Booked ${booking.Order_ID} with Steadfast (CID: ${booking.Steadfast_Consignment_ID}, Tracking: ${booking.Tracking_Code}).`,
        });
      } else if (pendingConfirmation.kind === 'bms_courier_book_bulk') {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const res = await bookBulkSteadfastInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          pendingConfirmation.items
        );
        setLastCourierBatchReport({
          timestamp: new Date().toISOString(),
          mode: 'bulk',
          succeededCount: res.succeeded.length,
          failedCount: res.failed.length,
          succeededIds: res.succeeded.map((b) => b.Order_ID),
          failures: res.failed,
        });
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: res.succeeded.length > 0 ? 'success' : 'error',
          message: `Bulk courier booking finished: ${res.succeeded.length} succeeded, ${res.failed.length} failed.`,
        });
      } else if (pendingConfirmation.kind === 'bms_courier_sync_tracking') {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const res = await syncSteadfastTrackingInSheet(
          token,
          financeSheet.id,
          pendingConfirmation.bookings
        );
        setLastCourierBatchReport({
          timestamp: new Date().toISOString(),
          mode: 'sync',
          succeededCount: res.syncedCount,
          failedCount: res.errorCount,
          succeededIds: [],
          failures: res.errors,
        });
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: res.errorCount === 0 ? 'success' : 'error',
          message: `Steadfast tracking sync finished: ${res.syncedCount} updated, ${res.errorCount} failed.`,
        });
      } else if (pendingConfirmation.kind === 'bms_courier_sync_payment') {
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!ordersSheet || !financeSheet) {
          throw new Error(
            'Both BMS_Orders_Fulfillment and BMS_Finance_Courier workbooks are required.'
          );
        }
        const res = await syncSteadfastPaymentInSheet(
          token,
          ordersSheet.id,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          pendingConfirmation.steadfastPaymentId
        );
        setLastPaymentSyncReport({
          timestamp: new Date().toISOString(),
          steadfastPaymentId: res.steadfastPaymentId,
          paymentRecordId: res.paymentRecordId,
          isRefetch: res.isRefetch,
          hasChanges: res.hasChanges,
          diffSummary: res.diffSummary,
          matchedCount: res.matchedCount,
          unmatchedCount: res.unmatchedCount,
          netPayableAmount: res.netPayableAmount,
        });
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `${res.steadfastPaymentId} synced (${res.diffSummary}): ${res.matchedCount} matched, ${res.unmatchedCount} unmatched.`,
        });
      } else if (
        pendingConfirmation.kind === 'bms_courier_add_payment_adjustment'
      ) {
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!ordersSheet || !financeSheet) {
          throw new Error(
            'Both BMS_Orders_Fulfillment and BMS_Finance_Courier workbooks are required.'
          );
        }
        const adjId = await addBmsCourierPaymentAdjustmentInSheet(
          token,
          ordersSheet.id,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Payment_Record_ID: pendingConfirmation.paymentRecordId,
            Order_ID: pendingConfirmation.orderId,
            Amount: pendingConfirmation.amount,
            Adjustment_Type: pendingConfirmation.adjustmentType,
            Reason: pendingConfirmation.reason,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Recorded courier payment adjustment ${adjId} (${pendingConfirmation.amount.toLocaleString()}).`,
        });
      } else if (
        pendingConfirmation.kind === 'bms_courier_resolve_unmatched_order'
      ) {
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!ordersSheet || !financeSheet) {
          throw new Error(
            'Both BMS_Orders_Fulfillment and BMS_Finance_Courier workbooks are required.'
          );
        }
        await resolveBmsUnmatchedPaymentOrderInSheet(
          token,
          ordersSheet.id,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Payment_Order_ID: pendingConfirmation.paymentOrderId,
            Target_Order_ID: pendingConfirmation.targetOrderId,
            Reason: pendingConfirmation.reason,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Matched consignment ${pendingConfirmation.consignmentId || pendingConfirmation.externalInvoice} to ${pendingConfirmation.targetOrderId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_record_expense') {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const res = await recordBmsExpenseInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Store_ID: pendingConfirmation.storeId,
            Expense_Date: pendingConfirmation.expenseDate,
            Category: pendingConfirmation.category,
            Amount: pendingConfirmation.amount,
            Payment_Account_ID: pendingConfirmation.paymentAccountId,
            Description: pendingConfirmation.description,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Recorded expense ${res.expenseId} and balanced journal ${res.journalId}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_record_supplier_payment') {
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!invSheet || !financeSheet) {
          throw new Error(
            'Both BMS_Inventory_Purchasing and BMS_Finance_Courier workbooks are required.'
          );
        }
        const res = await recordBmsSupplierPaymentInSheet(
          token,
          invSheet.id,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Purchase_ID: pendingConfirmation.purchaseId,
            Amount: pendingConfirmation.amount,
            Payment_Account_ID: pendingConfirmation.paymentAccountId,
            Payment_Date: pendingConfirmation.paymentDate,
            Notes: pendingConfirmation.notes,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Recorded supplier payment on ${pendingConfirmation.purchaseId} (${res.nextStatus}, Journal ${res.journalId}).`,
        });
      } else if (pendingConfirmation.kind === 'bms_record_owner_equity') {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const journalId = await recordBmsOwnerEquityInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Transaction_Type: pendingConfirmation.transactionType,
            Amount: pendingConfirmation.amount,
            Cash_Bank_Account_ID: pendingConfirmation.cashBankAccountId,
            Entry_Date: pendingConfirmation.entryDate,
            Description: pendingConfirmation.description,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Posted Owner ${pendingConfirmation.transactionType} (${journalId}).`,
        });
      } else if (
        pendingConfirmation.kind === 'bms_record_cash_bank_transfer'
      ) {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const journalId = await recordBmsCashBankTransferInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            From_Account_ID: pendingConfirmation.fromAccountId,
            To_Account_ID: pendingConfirmation.toAccountId,
            Amount: pendingConfirmation.amount,
            Entry_Date: pendingConfirmation.entryDate,
            Description: pendingConfirmation.description,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Posted Cash/Bank transfer (${journalId}).`,
        });
      } else if (pendingConfirmation.kind === 'bms_create_manual_journal') {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const journalId = await createBmsManualJournalInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Entry_Date: pendingConfirmation.entryDate,
            Description: pendingConfirmation.description,
            lines: pendingConfirmation.lines,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Posted manual balanced journal ${journalId} (${pendingConfirmation.totalDebit.toLocaleString()}).`,
        });
      } else if (pendingConfirmation.kind === 'bms_reverse_journal') {
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!financeSheet) {
          throw new Error('BMS_Finance_Courier workbook is required.');
        }
        const revId = await reverseBmsJournalInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Journal_ID: pendingConfirmation.journalId,
            Reason: pendingConfirmation.reason,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Reversed journal ${pendingConfirmation.journalId} via ${revId}.`,
        });
      } else if (
        pendingConfirmation.kind === 'bms_sync_operational_journals'
      ) {
        const invSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Inventory_Purchasing'
        );
        const ordersSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Orders_Fulfillment'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!invSheet || !ordersSheet || !financeSheet) {
          throw new Error(
            'BMS_Inventory_Purchasing, BMS_Orders_Fulfillment, and BMS_Finance_Courier workbooks are required.'
          );
        }
        const [p3, p4, p5, p7, p8] = await Promise.all([
          loadBmsPhase3Dataset(token, invSheet.id),
          loadBmsPhase4Dataset(token, ordersSheet.id, invSheet.id),
          loadBmsPhase5Dataset(token, ordersSheet.id),
          loadBmsPhase7Dataset(token, financeSheet.id),
          loadBmsPhase8Dataset(token, financeSheet.id),
        ]);
        const res = await syncBmsOperationalJournalsInSheet(
          token,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {phase3: p3, phase4: p4, phase5: p5, phase7: p7, phase8: p8}
        );
        setLastOperationalSyncReport({
          timestamp: new Date().toISOString(),
          ...res,
        });
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Operational journal sync completed: ${res.postedReceipts} receipt(s), ${res.postedDeliveries} delivery(s), ${res.postedDamagedReturns} write-off(s), ${res.postedCourierSettlements} courier settlement(s).`,
        });
      } else if (pendingConfirmation.kind === 'bms_save_employee') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook is required.');
        }
        const res = await saveBmsEmployeeInSheet(
          token,
          masterSheet.id,
          financeSheet?.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Employee_ID: pendingConfirmation.employeeId,
            rowNumber: pendingConfirmation.rowNumber,
            Full_Name: pendingConfirmation.fullName,
            Phone: pendingConfirmation.phone,
            Email: pendingConfirmation.email,
            Primary_Store_ID: pendingConfirmation.primaryStoreId,
            Role_ID: pendingConfirmation.roleId,
            Base_Salary: pendingConfirmation.baseSalary,
            Join_Date: pendingConfirmation.joinDate,
            Status: pendingConfirmation.status,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: pendingConfirmation.isEdit
            ? `Updated employee ${pendingConfirmation.fullName} (${res.employeeId}).`
            : `Created employee ${pendingConfirmation.fullName} (${res.employeeId}) and linked Google login.`,
        });
      } else if (pendingConfirmation.kind === 'bms_set_employee_status') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook is required.');
        }
        await setBmsEmployeeStatusInSheet(
          token,
          masterSheet.id,
          financeSheet?.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Employee_ID: pendingConfirmation.employeeId,
            Status: pendingConfirmation.nextStatus,
            Reason: pendingConfirmation.reason,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Updated ${pendingConfirmation.fullName} status to ${pendingConfirmation.nextStatus}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_assign_user_role') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook is required.');
        }
        await assignBmsUserRoleInSheet(
          token,
          masterSheet.id,
          financeSheet?.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Employee_ID: pendingConfirmation.employeeId,
            Role_ID: pendingConfirmation.roleId,
            Store_ID: pendingConfirmation.storeId,
            Is_Active: pendingConfirmation.isActive,
            Set_As_Active_Store: pendingConfirmation.setAsActiveStore,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Saved ${pendingConfirmation.roleName} assignment for ${pendingConfirmation.fullName}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_save_permission') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook is required.');
        }
        await saveBmsPermissionInSheet(
          token,
          masterSheet.id,
          financeSheet?.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Permission_ID: pendingConfirmation.permissionId,
            rowNumber: pendingConfirmation.rowNumber,
            Role_ID: pendingConfirmation.roleId,
            Module: pendingConfirmation.module,
            Can_View: pendingConfirmation.canView,
            Can_Create: pendingConfirmation.canCreate,
            Can_Edit: pendingConfirmation.canEdit,
            Can_Edit_Locked: pendingConfirmation.canEditLocked,
            Can_Approve: pendingConfirmation.canApprove,
            Scope_All_Stores: pendingConfirmation.scopeAllStores,
            Reason: pendingConfirmation.reason,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Updated ${pendingConfirmation.roleName} permissions for ${pendingConfirmation.module}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_record_attendance') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet) {
          throw new Error('BMS_Master_HR workbook is required.');
        }
        const attId = await recordBmsAttendanceInSheet(
          token,
          masterSheet.id,
          financeSheet?.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Attendance_ID: pendingConfirmation.attendanceId,
            rowNumber: pendingConfirmation.rowNumber,
            Employee_ID: pendingConfirmation.employeeId,
            Store_ID: pendingConfirmation.storeId,
            Date: pendingConfirmation.date,
            Status: pendingConfirmation.status,
            Check_In: pendingConfirmation.checkIn,
            Check_Out: pendingConfirmation.checkOut,
            Notes: pendingConfirmation.notes,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Logged attendance ${attId} (${pendingConfirmation.status}) for ${pendingConfirmation.employeeName} on ${pendingConfirmation.date}.`,
        });
      } else if (pendingConfirmation.kind === 'bms_record_salary_advance') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet || !financeSheet) {
          throw new Error(
            'Both BMS_Master_HR and BMS_Finance_Courier workbooks are required.'
          );
        }
        const res = await recordBmsSalaryAdvanceInSheet(
          token,
          masterSheet.id,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Employee_ID: pendingConfirmation.employeeId,
            Amount: pendingConfirmation.amount,
            Payment_Account_ID: pendingConfirmation.paymentAccountId,
            Month_Key: pendingConfirmation.monthKey,
            Entry_Date: pendingConfirmation.entryDate,
            Notes: pendingConfirmation.notes,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Issued salary advance ${res.salaryId} (${pendingConfirmation.amount.toLocaleString()}) to ${pendingConfirmation.employeeName} (Journal ${res.journalId}).`,
        });
      } else if (pendingConfirmation.kind === 'bms_process_monthly_salary') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet || !financeSheet) {
          throw new Error(
            'Both BMS_Master_HR and BMS_Finance_Courier workbooks are required.'
          );
        }
        const res = await processBmsMonthlySalaryInSheet(
          token,
          masterSheet.id,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Employee_ID: pendingConfirmation.employeeId,
            Month_Key: pendingConfirmation.monthKey,
            Base_Amount: pendingConfirmation.baseAmount,
            Bonus: pendingConfirmation.bonus,
            Advance_Deducted: pendingConfirmation.advanceDeducted,
            Payment_Status: pendingConfirmation.paymentStatus,
            Payment_Account_ID: pendingConfirmation.paymentAccountId,
            Entry_Date: pendingConfirmation.entryDate,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Processed ${pendingConfirmation.monthKey} salary ${res.salaryId} for ${pendingConfirmation.employeeName} (${pendingConfirmation.paymentStatus}, Journal ${res.journalId}).`,
        });
      } else if (pendingConfirmation.kind === 'bms_pay_pending_salary') {
        const masterSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Master_HR'
        );
        const financeSheet = spreadsheets.find(
          (s) => s.name === 'BMS_Finance_Courier'
        );
        if (!masterSheet || !financeSheet) {
          throw new Error(
            'Both BMS_Master_HR and BMS_Finance_Courier workbooks are required.'
          );
        }
        const res = await payBmsPendingSalaryInSheet(
          token,
          masterSheet.id,
          financeSheet.id,
          user?.email || 'admin@tasnimshoes.com',
          {
            Salary_ID: pendingConfirmation.salaryId,
            Payment_Account_ID: pendingConfirmation.paymentAccountId,
            Entry_Date: pendingConfirmation.entryDate,
          }
        );
        setBmsRefreshTrigger((n) => n + 1);
        setNotice({
          type: 'success',
          message: `Settled pending salary ${pendingConfirmation.salaryId} for ${pendingConfirmation.employeeName} (Journal ${res.journalId}).`,
        });
      }
      setPendingConfirmation(null);
    } catch (err) {
      handleApiError(err, 'Failed to complete operation.');
      setPendingConfirmation(null);
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveSection('views')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            SheetCraft
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
            aria-label="Primary"
          >
            <button
              type="button"
              onClick={() => setActiveSection('views')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeSection === 'views'
                  ? 'text-slate-900 border-emerald-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              App Views
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('schema')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeSection === 'schema'
                  ? 'text-slate-900 border-emerald-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Data Schema
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('scripts')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeSection === 'scripts'
                  ? 'text-slate-900 border-emerald-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Apps Scripts
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('bms')}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeSection === 'bms'
                  ? 'text-slate-900 border-emerald-700'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              BMS App
            </button>
            {!needsAuth && (
              <button
                type="button"
                onClick={() => setIsPickerOpen(true)}
                className="py-1 whitespace-nowrap shrink-0 border-b-2 border-transparent hover:text-slate-900 transition-colors"
              >
                Connect Sheet
              </button>
            )}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            {needsAuth ? (
              <GoogleSignInButton
                onClick={handleLogin}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Connecting...' : 'Sign in with Google'}
              />
            ) : (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="truncate max-w-[160px]">
                  {user?.email || 'Connected'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-8">
        {notice && (
          <div
            className={`mb-6 px-4 py-3 rounded-xl border text-sm flex items-center justify-between gap-4 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-xs font-medium underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {needsAuth ? (
          <div className="py-12 max-w-5xl mx-auto space-y-12">
            <div className="bg-white border border-slate-200 rounded-2xl p-8 md:p-12 grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-10 items-center">
              <div className="space-y-6">
                <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                  Turn any Google Sheet and Apps Script into a live AppSheet
                  workspace
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  Connect your Google account to browse spreadsheets from Drive,
                  automatically infer column schemas into Table, Deck, and Board
                  views, edit rows safely, and trigger your Google Sheet Apps
                  Scripts directly from your app.
                </p>

                {authError && (
                  <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
                    {authError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <GoogleSignInButton
                    onClick={handleLogin}
                    disabled={isLoggingIn}
                    label={
                      isLoggingIn
                        ? 'Signing in...'
                        : 'Sign in with Google'
                    }
                  />
                  <span className="text-xs text-slate-500">
                    Read &amp; edit Google Sheets · Browse Drive · Connect Apps
                    Scripts
                  </span>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="text-xs font-semibold text-slate-500">
                  How SheetCraft connects
                </div>
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        01. Live Google Sheets Sync
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Reads tabs, headers, and row records directly from your
                        spreadsheet without duplicating your database.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      <Layers className="w-4 h-4 text-emerald-700" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        02. Multi-View App Builder
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Switch between Table, Card Deck, Kanban Board, Detail
                        Drawers, and Mobile Preview frames.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                      <Code2 className="w-4 h-4 text-emerald-700" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        03. Google Sheet Apps Script Runner
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Bind custom row actions to your deployed Apps Script Web
                        App or copy a ready-made Code.gs tailored to your sheet.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Mobile quick-switcher */}
            <div className="flex md:hidden items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveSection('views')}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeSection === 'views'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                App Views
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('schema')}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeSection === 'schema'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Data Schema
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('scripts')}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeSection === 'scripts'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Apps Scripts
              </button>
              <button
                type="button"
                onClick={() => setActiveSection('bms')}
                className={`flex-1 py-1.5 px-3 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeSection === 'bms'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                BMS App
              </button>
              <button
                type="button"
                onClick={() => setIsPickerOpen(true)}
                className="py-1.5 px-3 text-xs font-medium text-emerald-800 whitespace-nowrap"
              >
                Sheets
              </button>
            </div>

            {activeSection === 'bms' ? (
              <BmsWorkspace
                spreadsheets={spreadsheets}
                refreshTrigger={bmsRefreshTrigger}
                userEmail={user?.email || 'admin@tasnimshoes.com'}
                onRequestProvisionWorkbook={(workbookKey, title) =>
                  setPendingConfirmation({
                    kind: 'provision_bms_workbook',
                    workbookKey,
                    title,
                  })
                }
                onOpenSpreadsheet={(id) => {
                  openSpreadsheet(id);
                  setActiveSection('views');
                }}
                onRequestSaveProduct={(
                  isEdit,
                  productName,
                  values,
                  rowNumber
                ) =>
                  setPendingConfirmation({
                    kind: 'bms_save_product',
                    isEdit,
                    productName,
                    rowNumber,
                    values,
                  })
                }
                onRequestSaveVariant={(isEdit, sku, values, rowNumber) =>
                  setPendingConfirmation({
                    kind: 'bms_save_variant',
                    isEdit,
                    sku,
                    rowNumber,
                    values,
                  })
                }
                onRequestToggleProductActive={(product, nextActive) =>
                  setPendingConfirmation({
                    kind: 'bms_toggle_product_active',
                    productName: product.Product_Name,
                    rowNumber: product.rowNumber,
                    nextActive,
                    values: {
                      Product_ID: product.Product_ID,
                      Category_ID: product.Category_ID,
                      Product_Name: product.Product_Name,
                      Brand_Line: product.Brand_Line,
                      Default_Selling_Price: String(
                        product.Default_Selling_Price
                      ),
                      Image_URL: product.Image_URL,
                      Description: product.Description,
                      Is_Active: nextActive ? 'TRUE' : 'FALSE',
                      Has_Transactions: product.Has_Transactions
                        ? 'TRUE'
                        : 'FALSE',
                      Created_At: product.Created_At,
                    },
                  })
                }
                onRequestSaveCustomer={(
                  isEdit,
                  customerName,
                  values,
                  rowNumber
                ) =>
                  setPendingConfirmation({
                    kind: 'bms_save_customer',
                    isEdit,
                    customerName,
                    rowNumber,
                    values,
                  })
                }
                onRequestSaveSupplier={(
                  isEdit,
                  supplierName,
                  values,
                  rowNumber
                ) =>
                  setPendingConfirmation({
                    kind: 'bms_save_supplier',
                    isEdit,
                    supplierName,
                    rowNumber,
                    values,
                  })
                }
                onRequestAdjustInventory={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_adjust_inventory',
                    ...payload,
                  })
                }
                onRequestDispatchTransfer={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_dispatch_transfer',
                    ...payload,
                  })
                }
                onRequestReceiveTransfer={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_receive_transfer',
                    ...payload,
                  })
                }
                onRequestCreatePurchase={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_create_purchase',
                    ...payload,
                  })
                }
                onRequestReceivePurchase={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_receive_purchase',
                    ...payload,
                  })
                }
                onRequestCreateOrder={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_create_order',
                    ...payload,
                  })
                }
                onRequestEditOrder={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_edit_order',
                    ...payload,
                  })
                }
                onRequestUpdateOrderStatus={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_update_order_status',
                    ...payload,
                  })
                }
                onRequestConfirmDelivery={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_confirm_delivery',
                    ...payload,
                  })
                }
                onRequestReceiveReturn={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_receive_return',
                    ...payload,
                  })
                }
                onRequestInspectReturn={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_inspect_return',
                    ...payload,
                  })
                }
                onRequestCreateExchange={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_create_exchange',
                    ...payload,
                  })
                }
                lastCourierBatchReport={lastCourierBatchReport}
                onClearCourierBatchReport={() =>
                  setLastCourierBatchReport(null)
                }
                onRequestCourierBookSingle={(input) =>
                  setPendingConfirmation({
                    kind: 'bms_courier_book_single',
                    ...input,
                  })
                }
                onRequestCourierBookBulk={(items) =>
                  setPendingConfirmation({
                    kind: 'bms_courier_book_bulk',
                    items,
                  })
                }
                onRequestCourierSyncTracking={(bookings) =>
                  setPendingConfirmation({
                    kind: 'bms_courier_sync_tracking',
                    bookings,
                  })
                }
                lastPaymentSyncReport={lastPaymentSyncReport}
                onClearPaymentSyncReport={() =>
                  setLastPaymentSyncReport(null)
                }
                onRequestSyncPayment={(steadfastPaymentId, isRefetch) =>
                  setPendingConfirmation({
                    kind: 'bms_courier_sync_payment',
                    steadfastPaymentId,
                    isRefetch,
                  })
                }
                onRequestAddPaymentAdjustment={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_courier_add_payment_adjustment',
                    ...payload,
                  })
                }
                onRequestResolveUnmatchedPaymentOrder={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_courier_resolve_unmatched_order',
                    ...payload,
                  })
                }
                lastOperationalSyncReport={lastOperationalSyncReport}
                onClearOperationalSyncReport={() =>
                  setLastOperationalSyncReport(null)
                }
                onRequestSyncOperationalJournals={(pendingSummary) =>
                  setPendingConfirmation({
                    kind: 'bms_sync_operational_journals',
                    pendingSummary,
                  })
                }
                onRequestRecordExpense={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_record_expense',
                    ...payload,
                  })
                }
                onRequestSupplierPayment={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_record_supplier_payment',
                    ...payload,
                  })
                }
                onRequestOwnerEquity={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_record_owner_equity',
                    ...payload,
                  })
                }
                onRequestCashBankTransfer={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_record_cash_bank_transfer',
                    ...payload,
                  })
                }
                onRequestCreateManualJournal={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_create_manual_journal',
                    ...payload,
                  })
                }
                onRequestReverseJournal={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_reverse_journal',
                    ...payload,
                  })
                }
                onRequestSaveEmployee={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_save_employee',
                    ...payload,
                  })
                }
                onRequestSetEmployeeStatus={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_set_employee_status',
                    ...payload,
                  })
                }
                onRequestAssignUserRole={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_assign_user_role',
                    ...payload,
                  })
                }
                onRequestSavePermission={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_save_permission',
                    ...payload,
                  })
                }
                onRequestRecordAttendance={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_record_attendance',
                    ...payload,
                  })
                }
                onRequestRecordSalaryAdvance={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_record_salary_advance',
                    ...payload,
                  })
                }
                onRequestProcessMonthlySalary={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_process_monthly_salary',
                    ...payload,
                  })
                }
                onRequestPayPendingSalary={(payload) =>
                  setPendingConfirmation({
                    kind: 'bms_pay_pending_salary',
                    ...payload,
                  })
                }
                onApiError={handleApiError}
              />
            ) : !metadata ? (
              <div className="max-w-xl mx-auto py-16 text-center space-y-5 bg-white border border-slate-200 rounded-2xl p-8">
                <div className="w-12 h-12 mx-auto rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                  <FolderOpen className="w-6 h-6 text-emerald-700" />
                </div>
                <div>
                  <h1 className="text-xl font-semibold text-slate-900">
                    Select a Google Sheet to launch your app
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-500">
                    Browse spreadsheets from your Google Drive, paste a sheet
                    link, or open the Business Management System workspace.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsPickerOpen(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                  >
                    <span>Browse Google Sheets</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSection('bms')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Open BMS App
                  </button>
                </div>
              </div>
            ) : (
              <>
                {activeSection === 'views' && (
              <AppViewsWorkspace
                metadata={metadata}
                activeTab={activeTab}
                columns={columns}
                rows={rows}
                isLoading={isLoadingRows}
                config={appConfig}
                rowActions={rowActions}
                onChangeTab={handleChangeTab}
                onUpdateConfig={(patch) =>
                  setAppConfig((prev) => ({...prev, ...patch}))
                }
                onToggleColumnVisibility={handleToggleColumnVisibility}
                onRefreshRows={() =>
                  loadTabData(metadata.spreadsheetId, activeTab)
                }
                onCreateRecord={() =>
                  setFormState({isOpen: true, mode: 'create', row: null})
                }
                onSelectRow={(row) => setSelectedRow(row)}
                onEditRow={(row) =>
                  setFormState({isOpen: true, mode: 'edit', row})
                }
                onDeleteRow={(row) => {
                  const titleCol =
                    appConfig.titleColumn || columns[0]?.name || '';
                  const summaryLabel =
                    row.values[titleCol]?.trim() || `Row #${row.rowNumber}`;
                  setPendingConfirmation({
                    kind: 'delete_row',
                    spreadsheetTitle: metadata.title,
                    tabTitle: activeTab,
                    rowNumber: row.rowNumber,
                    summaryLabel,
                  });
                }}
                onQuickStatusUpdate={(row, colName, newValue) => {
                  const nextValues = {...row.values, [colName]: newValue};
                  setPendingConfirmation({
                    kind: 'update_row',
                    spreadsheetTitle: metadata.title,
                    tabTitle: activeTab,
                    rowNumber: row.rowNumber,
                    values: nextValues,
                    changedFields: [colName],
                  });
                }}
                onRunRowAction={(action, row) =>
                  handleRequestRunScript(action, row)
                }
              />
            )}

            {activeSection === 'schema' && (
              <DataExplorerPanel
                metadata={metadata}
                activeTab={activeTab}
                columns={columns}
                rows={rows}
                isLoading={isLoadingRows}
                onChangeTab={handleChangeTab}
                onRefresh={() => loadTabData(metadata.spreadsheetId, activeTab)}
                onSwitchSpreadsheet={() => setIsPickerOpen(true)}
              />
            )}

            {activeSection === 'scripts' && (
              <AppsScriptPanel
                metadata={metadata}
                activeTab={activeTab}
                columns={columns}
                actions={scriptActions}
                driveScripts={driveScripts}
                isLoadingScripts={isLoadingDriveScripts}
                executionLogs={executionLogs}
                onAddAction={(action) =>
                  setScriptActions((prev) => [action, ...prev])
                }
                onRemoveAction={(id) =>
                  setScriptActions((prev) => prev.filter((a) => a.id !== id))
                }
                onRunAction={(action) => handleRequestRunScript(action)}
                onRefreshDriveScripts={loadDriveScripts}
              />
            )}
              </>
            )}
          </div>
        )}
      </main>

      <SpreadsheetPickerModal
        isOpen={isPickerOpen}
        spreadsheets={spreadsheets}
        isLoading={isLoadingSheets}
        activeSpreadsheetId={metadata?.spreadsheetId ?? null}
        onClose={() => setIsPickerOpen(false)}
        onSelectSpreadsheet={openSpreadsheet}
        onRefresh={(q) => loadDriveSpreadsheets(q)}
        onRequestCreateStarter={(title) =>
          setPendingConfirmation({kind: 'create_sheet', title})
        }
      />

      <RecordFormModal
        isOpen={formState.isOpen}
        mode={formState.mode}
        columns={columns}
        initialRow={formState.row}
        onClose={() => setFormState({isOpen: false, mode: 'create', row: null})}
        onSubmit={(values, changedFields) => {
          if (!metadata) return;
          if (formState.mode === 'create') {
            setPendingConfirmation({
              kind: 'add_row',
              spreadsheetTitle: metadata.title,
              tabTitle: activeTab,
              values,
            });
          } else if (formState.row) {
            setPendingConfirmation({
              kind: 'update_row',
              spreadsheetTitle: metadata.title,
              tabTitle: activeTab,
              rowNumber: formState.row.rowNumber,
              values,
              changedFields,
            });
          }
        }}
      />

      <RecordDetailDrawer
        row={selectedRow}
        columns={columns}
        titleColumn={appConfig.titleColumn || columns[0]?.name || ''}
        rowActions={rowActions}
        onClose={() => setSelectedRow(null)}
        onEdit={(row) => setFormState({isOpen: true, mode: 'edit', row})}
        onDelete={(row) => {
          if (!metadata) return;
          const titleCol = appConfig.titleColumn || columns[0]?.name || '';
          const summaryLabel =
            row.values[titleCol]?.trim() || `Row #${row.rowNumber}`;
          setPendingConfirmation({
            kind: 'delete_row',
            spreadsheetTitle: metadata.title,
            tabTitle: activeTab,
            rowNumber: row.rowNumber,
            summaryLabel,
          });
        }}
        onRunRowAction={(action, row) => handleRequestRunScript(action, row)}
      />

      <ConfirmMutationModal
        pending={pendingConfirmation}
        isSubmitting={isConfirming}
        onCancel={() => setPendingConfirmation(null)}
        onConfirm={handleConfirmMutation}
      />
    </div>
  );
}
