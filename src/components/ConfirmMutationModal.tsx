import React from 'react';
import {AlertTriangle, Check, Play, Plus, Trash2, X} from 'lucide-react';
import type {PendingConfirmation} from '../types/appsheet';

interface ConfirmMutationModalProps {
  pending: PendingConfirmation | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmMutationModal: React.FC<ConfirmMutationModalProps> = ({
  pending,
  isSubmitting,
  onCancel,
  onConfirm,
}) => {
  if (!pending) return null;

  let title = 'Confirm Action';
  let description = '';
  let confirmLabel = 'Confirm';
  let isDanger = false;
  let icon = <Check className="w-5 h-5 text-emerald-700" />;

  if (pending.kind === 'add_row') {
    title = `Add new row to "${pending.tabTitle}"?`;
    description = `This will append 1 new record to Google Sheet "${pending.spreadsheetTitle}".`;
    confirmLabel = 'Add Row to Sheet';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'update_row') {
    title = `Update row ${pending.rowNumber} in "${pending.tabTitle}"?`;
    description = `This will overwrite ${pending.changedFields.length || 1} field(s) in "${pending.spreadsheetTitle}".`;
    confirmLabel = 'Save Changes';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'delete_row') {
    title = `Delete row ${pending.rowNumber} from "${pending.tabTitle}"?`;
    description = `This will permanently remove "${pending.summaryLabel}" from Google Sheet "${pending.spreadsheetTitle}". This cannot be undone from SheetCraft.`;
    confirmLabel = 'Delete Row';
    isDanger = true;
    icon = <Trash2 className="w-5 h-5 text-red-600" />;
  } else if (pending.kind === 'create_sheet') {
    title = `Create new Google Sheet "${pending.title}"?`;
    description =
      'This will create a new spreadsheet in your Google Drive with starter columns and sample rows.';
    confirmLabel = 'Create Spreadsheet';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'run_script') {
    title = `Run Apps Script "${pending.action.name}"?`;
    description = pending.rowSummary
      ? `Execute ${pending.action.method} webhook for row "${pending.rowSummary}".`
      : `Execute ${pending.action.method} request to your connected Apps Script Web App.`;
    confirmLabel = 'Run Apps Script';
    icon = <Play className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'provision_bms_workbook') {
    title = `Provision "${pending.title}" in Google Drive?`;
    description =
      'This will create the structured BMS Google Sheet workbook with all schema tabs, frozen header rows, and Phase 1 seed data.';
    confirmLabel = 'Provision Workbook';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_save_product') {
    title = pending.isEdit
      ? `Update product "${pending.productName}"?`
      : `Create product "${pending.productName}"?`;
    description = 'Writes directly to the Products tab in BMS_Master_HR.';
    confirmLabel = pending.isEdit ? 'Save Product' : 'Create Product';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_save_variant') {
    title = pending.isEdit
      ? `Update variant "${pending.sku}"?`
      : `Add variant "${pending.sku}"?`;
    description = 'Writes directly to the Variants tab in BMS_Master_HR.';
    confirmLabel = pending.isEdit ? 'Save Variant' : 'Add Variant';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_toggle_product_active') {
    title = pending.nextActive
      ? `Reactivate "${pending.productName}"?`
      : `Deactivate "${pending.productName}"?`;
    description = pending.nextActive
      ? 'Makes this product available for new orders and purchases.'
      : 'Deactivates this product while preserving all historical purchase and sales records.';
    confirmLabel = pending.nextActive ? 'Reactivate' : 'Deactivate Product';
    isDanger = !pending.nextActive;
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_save_customer') {
    title = pending.isEdit
      ? `Update customer "${pending.customerName}"?`
      : `Create customer "${pending.customerName}"?`;
    description = 'Writes directly to the Customers tab in BMS_Master_HR.';
    confirmLabel = pending.isEdit ? 'Save Customer' : 'Create Customer';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_save_supplier') {
    title = pending.isEdit
      ? `Update supplier "${pending.supplierName}"?`
      : `Create supplier "${pending.supplierName}"?`;
    description = 'Writes directly to Suppliers in BMS_Inventory_Purchasing.';
    confirmLabel = pending.isEdit ? 'Save Supplier' : 'Create Supplier';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_adjust_inventory') {
    title = `${pending.adjustmentType} stock for ${pending.sku}?`;
    description = `Updates ${pending.storeId} inventory balance and appends an immutable Stock_Movements ledger entry.`;
    confirmLabel = 'Confirm Adjustment';
    isDanger =
      pending.adjustmentType === 'Decrease' ||
      pending.adjustmentType === 'Damaged_WriteOff';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_dispatch_transfer') {
    title = `Dispatch transfer ${pending.sourceStoreId} → ${pending.destStoreId}?`;
    description =
      'Moves units from source Available stock into In-Transit stock. Destination stock stays unchanged until receiving confirmation.';
    confirmLabel = 'Dispatch Transfer';
    icon = <Play className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_receive_transfer') {
    title = `Confirm receipt of transfer ${pending.transferId}?`;
    description = `Clears In-Transit stock from ${pending.sourceStoreId} and adds units to Available stock at ${pending.destStoreId}.`;
    confirmLabel = 'Confirm Receipt';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_create_purchase') {
    title = `Create Purchase Order from ${pending.supplierName}?`;
    description = `Records PO for ${pending.storeId} (Total ${pending.totalCost.toLocaleString()}) with allocated landed unit costs.`;
    confirmLabel = 'Create Purchase Order';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_receive_purchase') {
    title = `Receive goods for PO ${pending.purchaseId}?`;
    description = `Adds received quantities to ${pending.storeId}, records a Purchase_Receipts snapshot, and updates business-wide Weighted Average Cost.`;
    confirmLabel = 'Confirm Goods Receipt';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_create_order') {
    title = `Create Order for ${pending.customerName}?`;
    description = `Reserves stock atomically at ${pending.storeId} (${pending.orderStatus}) for Grand Total ${pending.grandTotal.toLocaleString()}.`;
    confirmLabel = 'Create & Reserve Order';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_edit_order') {
    title = pending.isLockedEdit
      ? `Audited Post-Dispatch Edit on ${pending.orderId}?`
      : `Update Order ${pending.orderId}?`;
    description = pending.isLockedEdit
      ? `Logs an immutable Order_Status_History audit entry for post-dispatch adjustment (${pending.reason}).`
      : `Updates order details and re-reserves stock atomically at ${pending.storeId} (Grand Total ${pending.grandTotal.toLocaleString()}).`;
    confirmLabel = pending.isLockedEdit ? 'Apply Audited Edit' : 'Save Order Changes';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_update_order_status') {
    title = `Move ${pending.orderId} to "${pending.toStatus}"?`;
    if (pending.toStatus === 'Canceled') {
      description = `Cancels order and releases active Stock_Reservations back to Available_Stock at ${pending.storeId}.`;
      isDanger = true;
    } else if (pending.toStatus === 'Dispatched') {
      description = `Deducts Physical_Stock & Reserved_Stock and moves units into Courier_Stock at ${pending.storeId}.`;
    } else {
      description = `Transitions status from ${pending.fromStatus} to ${pending.toStatus} and logs Order_Status_History.`;
    }
    confirmLabel = `Set ${pending.toStatus}`;
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_confirm_delivery') {
    title = `Confirm delivery outcome for ${pending.orderId}?`;
    description = `Updates Order_Items quantities, reduces Courier_Stock at ${pending.storeId}, and moves returned quantities to Returned_Awaiting_Inspection (not Available_Stock).`;
    confirmLabel = 'Confirm Delivery';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_receive_return') {
    title = `Record physical return receipt for ${pending.orderId}?`;
    description = `Logs physical arrival at ${pending.receivingStoreId} in Status "Awaiting Inspection". Stock stays off-shelf until inspection passes.`;
    confirmLabel = 'Record Physical Return';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_inspect_return') {
    title = `Complete return inspection for ${pending.returnId}?`;
    description = `Sellable items return to Available_Stock at ${pending.receivingStoreId}; Damaged/Unsellable items quarantine into Damaged_Stock.`;
    confirmLabel = 'Submit Inspection';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_create_exchange') {
    title = `Create exchange replacement for ${pending.originalOrderId}?`;
    description = `Reserves replacement stock independently at ${pending.storeId} (Price Difference: ${pending.priceDifference.toLocaleString()}) with its own dispatch lifecycle.`;
    confirmLabel = 'Create Replacement Order';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_courier_book_single') {
    title = `Book ${pending.orderId} with Steadfast Courier?`;
    description = `Submits parcel consignment for ${pending.customerName} (COD ${pending.codAmount.toLocaleString()}) and records Consignment ID & Tracking Code in Courier_Bookings.`;
    confirmLabel = 'Book Steadfast Parcel';
    icon = <Play className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_courier_book_bulk') {
    title = `Bulk book ${pending.items.length} order(s) with Steadfast?`;
    description =
      'Sends a Steadfast bulk consignment request. Duplicate or invalid orders are isolated independently without blocking valid bookings.';
    confirmLabel = `Book ${pending.items.length} Parcel(s)`;
    icon = <Play className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_courier_sync_tracking') {
    title = `Sync Steadfast tracking for ${pending.bookings.length} booking(s)?`;
    description =
      'Polls live Steadfast parcel statuses into Courier_Bookings & Courier_Tracking_History. Internal Orders.Order_Status remains untouched.';
    confirmLabel = 'Sync Tracking';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_courier_sync_payment') {
    title = pending.isRefetch
      ? `Re-fetch Steadfast Payment ${pending.steadfastPaymentId}?`
      : `Sync Steadfast Payment ${pending.steadfastPaymentId}?`;
    description = pending.isRefetch
      ? 'Captures a new raw API snapshot, detects changes against the prior hash, and updates payment details without creating duplicate records.'
      : 'Fetches payment summary and consignments from Steadfast, stores a verbatim snapshot, matches Order_IDs, and updates internal order payment totals.';
    confirmLabel = pending.isRefetch ? 'Re-fetch Payment' : 'Sync Payment';
    icon = <Play className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_courier_add_payment_adjustment') {
    title = `Record payment adjustment on ${pending.steadfastPaymentId}?`;
    description = `Appends an audited Courier_Payment_Adjustments entry (${pending.amount.toLocaleString()}) with mandatory reason.`;
    confirmLabel = 'Save Adjustment';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_courier_resolve_unmatched_order') {
    title = `Link unmatched consignment to ${pending.targetOrderId}?`;
    description = `Marks payment line ${pending.paymentOrderId} as Matched, updates ${pending.targetOrderId} courier payment fields, and writes an Audit_Logs record.`;
    confirmLabel = 'Confirm Match';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_record_expense') {
    title = `Record ${pending.category} Expense (${pending.amount.toLocaleString()})?`;
    description = `Appends an Expenses record and posts a balanced double-entry journal (${pending.storeId}).`;
    confirmLabel = 'Record Expense';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_record_supplier_payment') {
    title = `Record Supplier Payment for ${pending.purchaseId}?`;
    description = `Updates Paid_Amount on ${pending.purchaseId} and posts Dr Accounts Payable (2010) / Cr Cash or Bank (${pending.amount.toLocaleString()}).`;
    confirmLabel = 'Post Supplier Payment';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_record_owner_equity') {
    title = `Post Owner ${pending.transactionType} (${pending.amount.toLocaleString()})?`;
    description =
      pending.transactionType === 'Investment'
        ? 'Debits Cash/Bank and Credits 3010 Owner Capital / Investment.'
        : 'Debits 3020 Owner Withdrawals / Drawings and Credits Cash/Bank.';
    confirmLabel = `Post ${pending.transactionType}`;
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_record_cash_bank_transfer') {
    title = `Transfer ${pending.amount.toLocaleString()} between accounts?`;
    description = `Posts a balanced journal transferring funds from ${pending.fromAccountId} to ${pending.toAccountId}.`;
    confirmLabel = 'Post Transfer';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_create_manual_journal') {
    title = `Post Manual Double-Entry Journal (${pending.totalDebit.toLocaleString()})?`;
    description = `Posts ${pending.lines.length} balanced Debit/Credit lines to Journal_Entries & Journal_Lines.`;
    confirmLabel = 'Post Balanced Journal';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_reverse_journal') {
    title = `Reverse Posted Journal ${pending.journalId}?`;
    description =
      'Creates a mirrored reversing Journal_Entries record, marks the original Reversed, and writes an Audit_Logs entry.';
    confirmLabel = 'Reverse Journal';
    isDanger = true;
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_sync_operational_journals') {
    title = 'Sync Pending Operational Journals?';
    description =
      'Posts missing balanced journals for Purchase Receipts, Deliveries (delivered-only COGS), Damaged Returns, and Paid Courier Settlements without duplicating existing postings.';
    confirmLabel = 'Sync Journals';
    icon = <Play className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_save_employee') {
    title = pending.isEdit
      ? `Update employee "${pending.fullName}"?`
      : `Create employee "${pending.fullName}"?`;
    description = `Writes Employee profile, Users login (${pending.email}), and primary User_Roles assignment in BMS_Master_HR.`;
    confirmLabel = pending.isEdit ? 'Save Employee' : 'Create Employee';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_set_employee_status') {
    title = `Set ${pending.fullName} status to "${pending.nextStatus}"?`;
    description =
      pending.nextStatus === 'Inactive'
        ? 'Deactivates employee profile and disables login access while preserving all historical HR, order, and audit records.'
        : `Updates employee status and Users active state in BMS_Master_HR.`;
    confirmLabel = `Set ${pending.nextStatus}`;
    isDanger = pending.nextStatus === 'Inactive';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_assign_user_role') {
    title = `${pending.isActive ? 'Assign' : 'Update'} role "${pending.roleName}" for ${pending.fullName}?`;
    description = `Updates User_Roles store scope (${pending.storeId || 'All Stores'}) and logs an Audit_Logs entry.`;
    confirmLabel = 'Save Role Assignment';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_save_permission') {
    title = `Update ${pending.roleName} permissions for ${pending.module}?`;
    description =
      'Modifies the configurable Permissions matrix in BMS_Master_HR and logs the before/after change to Audit_Logs.';
    confirmLabel = 'Save Permission';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_record_attendance') {
    title = pending.isEdit
      ? `Update attendance for ${pending.employeeName}?`
      : `Log ${pending.status} for ${pending.employeeName}?`;
    description = `Records Attendance for ${pending.date} at ${pending.storeId} in BMS_Master_HR.`;
    confirmLabel = pending.isEdit ? 'Update Attendance' : 'Save Attendance';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_record_salary_advance') {
    title = `Issue Salary Advance (${pending.amount.toLocaleString()}) to ${pending.employeeName}?`;
    description =
      'Appends an Advance row in Salaries and posts Dr 2100 Salaries & Advances Payable / Cr Cash or Bank.';
    confirmLabel = 'Issue Advance';
    icon = <Plus className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_process_monthly_salary') {
    title = `Process ${pending.monthKey} payroll for ${pending.employeeName}?`;
    description =
      pending.paymentStatus === 'Paid'
        ? `Posts 6030 Salary Expense, recovers ${pending.advanceDeducted.toLocaleString()} advance, and pays net ${pending.netPaid.toLocaleString()} from ${pending.paymentAccountId}.`
        : `Accrues ${pending.monthKey} salary as Pending in Salaries and credits 2100 Salaries & Advances Payable.`;
    confirmLabel =
      pending.paymentStatus === 'Paid' ? 'Process & Pay Salary' : 'Accrue Pending Salary';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  } else if (pending.kind === 'bms_pay_pending_salary') {
    title = `Settle Pending Salary ${pending.salaryId} (${pending.netPaid.toLocaleString()})?`;
    description = `Marks ${pending.monthKey} salary for ${pending.employeeName} as Paid and posts Dr 2100 / Cr ${pending.paymentAccountId}.`;
    confirmLabel = 'Pay Pending Salary';
    icon = <Check className="w-5 h-5 text-emerald-700" />;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border ${
                isDanger
                  ? 'bg-red-50 border-red-200'
                  : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              {isDanger ? <AlertTriangle className="w-5 h-5 text-red-600" /> : icon}
            </div>
            <div>
              <h3
                id="confirm-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                {title}
              </h3>
              <p className="mt-1 text-sm text-slate-600">{description}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close confirmation dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-4 bg-slate-50/70 max-h-64 overflow-y-auto">
          {(pending.kind === 'add_row' || pending.kind === 'update_row') && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Fields to write
              </div>
              <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                {Object.entries(pending.values).map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-baseline justify-between gap-4 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-700 shrink-0">
                      {k}
                    </span>
                    <span className="text-slate-600 truncate max-w-[260px] font-mono">
                      {v || '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {pending.kind === 'delete_row' && (
            <div className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg p-3">
              Row <span className="font-mono font-semibold tabular-nums">#{pending.rowNumber}</span>{' '}
              <span aria-hidden="true">·</span>{' '}
              <span className="font-medium">{pending.summaryLabel}</span>
            </div>
          )}

          {pending.kind === 'run_script' && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Endpoint and payload preview
              </div>
              <div className="text-xs font-mono text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2 truncate">
                {pending.action.method} {pending.action.scriptUrl}
              </div>
              <pre className="text-xs font-mono text-slate-700 bg-white border border-slate-200 rounded-lg p-3 overflow-x-auto">
                {JSON.stringify(pending.resolvedPayload, null, 2)}
              </pre>
            </div>
          )}

          {pending.kind === 'create_sheet' && (
            <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-3">
              Columns: Title, Owner Email, Status, Priority, Amount, Due Date
            </div>
          )}

          {pending.kind === 'provision_bms_workbook' && (
            <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-lg p-3">
              Workbook: <span className="font-mono font-medium">{pending.title}</span>
            </div>
          )}

          {(pending.kind === 'bms_save_product' ||
            pending.kind === 'bms_save_variant' ||
            pending.kind === 'bms_save_customer' ||
            pending.kind === 'bms_save_supplier') && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
              {Object.entries(pending.values).map(([k, v]) => (
                <div
                  key={k}
                  className="flex items-baseline justify-between gap-4 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-slate-700 shrink-0">{k}</span>
                  <span className="text-slate-600 truncate max-w-[260px] font-mono">
                    {v || '—'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_adjust_inventory' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Store · SKU</span>
                <span className="font-mono font-medium">{pending.storeId} · {pending.sku}</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Type · Qty</span>
                <span className="font-mono font-medium">{pending.adjustmentType} · {pending.quantity}</span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Reason</span>
                <span className="text-slate-700">{pending.reason}</span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_dispatch_transfer' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items.map((it) => (
                <div key={it.Variant_ID} className="flex justify-between px-3 py-2">
                  <span className="font-mono font-medium">{it.SKU}</span>
                  <span className="font-mono tabular-nums">{it.Quantity} units</span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_create_purchase' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items.map((it) => (
                <div key={it.Variant_ID} className="flex justify-between px-3 py-2">
                  <span className="font-mono font-medium">{it.SKU}</span>
                  <span className="font-mono tabular-nums">
                    {it.Ordered_Qty} × {it.Unit_Cost.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_receive_purchase' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items
                .filter((it) => it.Quantity_Received > 0)
                .map((it) => (
                  <div key={it.Purchase_Item_ID} className="flex justify-between px-3 py-2">
                    <span className="font-mono font-medium">{it.SKU}</span>
                    <span className="font-mono tabular-nums text-emerald-800">
                      +{it.Quantity_Received} units
                    </span>
                  </div>
                ))}
            </div>
          )}

          {(pending.kind === 'bms_create_order' ||
            (pending.kind === 'bms_edit_order' && pending.items)) && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {(pending.items ?? []).map((it, idx) => (
                <div key={`${it.Variant_ID}-${idx}`} className="flex justify-between px-3 py-2">
                  <span className="font-mono font-medium">
                    {it.SKU} × {it.Quantity}
                  </span>
                  <span className="font-mono tabular-nums">
                    {(it.Quantity * it.Selling_Price - it.Line_Discount).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_update_order_status' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Transition</span>
                <span className="font-mono font-medium">
                  {pending.fromStatus} → {pending.toStatus}
                </span>
              </div>
              {pending.reason && (
                <div className="flex justify-between px-3 py-2">
                  <span className="text-slate-500">Reason</span>
                  <span className="text-slate-700">{pending.reason}</span>
                </div>
              )}
            </div>
          )}

          {pending.kind === 'bms_confirm_delivery' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items
                .filter((it) => it.Delivered_Qty > 0 || it.Returned_Qty > 0)
                .map((it) => (
                  <div
                    key={it.Order_Item_ID}
                    className="flex justify-between px-3 py-2"
                  >
                    <span className="font-mono font-medium">{it.SKU}</span>
                    <span className="font-mono tabular-nums">
                      Del: {it.Delivered_Qty} · Ret: {it.Returned_Qty}
                    </span>
                  </div>
                ))}
            </div>
          )}

          {pending.kind === 'bms_receive_return' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items
                .filter((it) => it.Quantity > 0)
                .map((it) => (
                  <div
                    key={it.Order_Item_ID}
                    className="flex justify-between px-3 py-2"
                  >
                    <span className="font-mono font-medium">{it.SKU}</span>
                    <span className="font-mono tabular-nums">
                      {it.Quantity} units · {it.Condition}
                    </span>
                  </div>
                ))}
            </div>
          )}

          {pending.kind === 'bms_inspect_return' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items.map((it) => (
                <div
                  key={it.Return_Item_ID}
                  className="flex justify-between px-3 py-2"
                >
                  <span className="font-mono font-medium">
                    {it.SKU} × {it.Quantity}
                  </span>
                  <span
                    className={`font-medium ${
                      it.Inspection_Result === 'Sellable'
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {it.Condition} · {it.Inspection_Result}
                  </span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_create_exchange' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items.map((it, idx) => (
                <div
                  key={`${it.Variant_ID}-${idx}`}
                  className="flex justify-between px-3 py-2"
                >
                  <span className="font-mono font-medium">
                    {it.SKU} × {it.Quantity}
                  </span>
                  <span className="font-mono tabular-nums">
                    {(
                      it.Quantity * it.Selling_Price -
                      it.Line_Discount
                    ).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_courier_book_single' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Order · Phone</span>
                <span className="font-mono font-medium">
                  {pending.orderId} · {pending.recipientPhone}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Recipient</span>
                <span className="text-slate-700 truncate max-w-[260px]">
                  {pending.customerName}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Address</span>
                <span className="text-slate-700 truncate max-w-[260px]">
                  {pending.recipientAddress}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">COD Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.codAmount.toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_courier_book_bulk' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.items.map((it) => (
                <div key={it.orderId} className="flex justify-between px-3 py-2">
                  <span className="font-mono font-medium">
                    {it.orderId} · {it.customerName}
                  </span>
                  <span className="font-mono tabular-nums">
                    COD {it.codAmount.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_courier_sync_tracking' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.bookings.slice(0, 12).map((b) => (
                <div
                  key={b.Booking_ID}
                  className="flex justify-between px-3 py-2"
                >
                  <span className="font-mono font-medium">
                    {b.Order_ID} · CID {b.Steadfast_Consignment_ID || '—'}
                  </span>
                  <span className="font-mono text-slate-600">
                    {b.Courier_Status || 'pending'}
                  </span>
                </div>
              ))}
              {pending.bookings.length > 12 && (
                <div className="px-3 py-2 text-slate-500">
                  +{pending.bookings.length - 12} more consignment(s)
                </div>
              )}
            </div>
          )}

          {pending.kind === 'bms_courier_sync_payment' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Steadfast Payment ID</span>
                <span className="font-mono font-semibold">
                  {pending.steadfastPaymentId}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Mode</span>
                <span className="text-slate-700">
                  {pending.isRefetch
                    ? 'Re-fetch & Change Detection'
                    : 'Initial Payment Sync'}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_courier_add_payment_adjustment' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Payment · Order</span>
                <span className="font-mono font-medium">
                  {pending.steadfastPaymentId} · {pending.orderId || 'Batch-level'}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Type · Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.adjustmentType} · {pending.amount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Reason</span>
                <span className="text-slate-700">{pending.reason}</span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_courier_resolve_unmatched_order' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Consignment · Ext Invoice</span>
                <span className="font-mono font-medium">
                  {pending.consignmentId || '—'} · {pending.externalInvoice || '—'}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Target Order · Net</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.targetOrderId} · {pending.netAmount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Reason</span>
                <span className="text-slate-700">{pending.reason}</span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_record_expense' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Category · Store</span>
                <span className="font-mono font-medium">
                  {pending.category} · {pending.storeId}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Paid From · Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.paymentAccountId} · {pending.amount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Description</span>
                <span className="text-slate-700">{pending.description}</span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_record_supplier_payment' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Purchase · Date</span>
                <span className="font-mono font-medium">
                  {pending.purchaseId} · {pending.paymentDate}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Account · Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.paymentAccountId} · {pending.amount.toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_record_owner_equity' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Type · Account</span>
                <span className="font-mono font-medium">
                  {pending.transactionType} · {pending.cashBankAccountId}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.amount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Description</span>
                <span className="text-slate-700">{pending.description}</span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_record_cash_bank_transfer' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Route</span>
                <span className="font-mono font-medium">
                  {pending.fromAccountId} → {pending.toAccountId}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.amount.toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_create_manual_journal' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {pending.lines.map((l, idx) => (
                <div key={idx} className="flex justify-between px-3 py-2">
                  <span className="font-mono font-medium">{l.Account_ID}</span>
                  <span className="font-mono tabular-nums">
                    {l.Debit > 0
                      ? `Dr ${l.Debit.toLocaleString()}`
                      : `Cr ${l.Credit.toLocaleString()}`}
                  </span>
                </div>
              ))}
            </div>
          )}

          {pending.kind === 'bms_reverse_journal' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Journal · Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.journalId} · {pending.amount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Audit Reason</span>
                <span className="text-slate-700">{pending.reason}</span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_sync_operational_journals' && (
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700">
              Pending events: {pending.pendingSummary}
            </div>
          )}

          {pending.kind === 'bms_save_employee' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Login Email · Phone</span>
                <span className="font-mono font-medium">
                  {pending.email} · {pending.phone}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Store · Role · Base Salary</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.primaryStoreId} · {pending.roleId} · {pending.baseSalary.toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_set_employee_status' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Employee · New Status</span>
                <span className="font-mono font-medium">
                  {pending.employeeId} · {pending.nextStatus}
                </span>
              </div>
              {pending.reason && (
                <div className="flex justify-between px-3 py-2">
                  <span className="text-slate-500">Reason</span>
                  <span className="text-slate-700">{pending.reason}</span>
                </div>
              )}
            </div>
          )}

          {pending.kind === 'bms_assign_user_role' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Employee · Role</span>
                <span className="font-mono font-medium">
                  {pending.fullName} · {pending.roleName}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Store Scope · Active</span>
                <span className="font-mono font-medium">
                  {pending.storeId || 'All Stores'} · {pending.isActive ? 'Enabled' : 'Disabled'}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_save_permission' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Role · Module</span>
                <span className="font-mono font-medium">
                  {pending.roleName} · {pending.module}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Capabilities</span>
                <span className="font-mono text-slate-700">
                  {[
                    pending.canView ? 'View' : '',
                    pending.canCreate ? 'Create' : '',
                    pending.canEdit ? 'Edit' : '',
                    pending.canEditLocked ? 'Locked' : '',
                    pending.canApprove ? 'Approve' : '',
                    pending.scopeAllStores ? 'AllStores' : 'AssignedStore',
                  ]
                    .filter(Boolean)
                    .join(', ') || 'None'}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_record_attendance' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Date · Store · Status</span>
                <span className="font-mono font-medium">
                  {pending.date} · {pending.storeId} · {pending.status}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Check In / Out</span>
                <span className="font-mono text-slate-700">
                  {pending.checkIn || '—'} / {pending.checkOut || '—'}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_record_salary_advance' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Employee · Month</span>
                <span className="font-mono font-medium">
                  {pending.employeeName} · {pending.monthKey}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Account · Amount</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.paymentAccountId} · {pending.amount.toLocaleString()}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_process_monthly_salary' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Base · Bonus · Adv Deducted</span>
                <span className="font-mono tabular-nums">
                  {pending.baseAmount.toLocaleString()} + {pending.bonus.toLocaleString()} −{' '}
                  {pending.advanceDeducted.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Net Payable · Status</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.netPaid.toLocaleString()} · {pending.paymentStatus}
                </span>
              </div>
            </div>
          )}

          {pending.kind === 'bms_pay_pending_salary' && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Salary · Month</span>
                <span className="font-mono font-medium">
                  {pending.salaryId} · {pending.monthKey}
                </span>
              </div>
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-500">Account · Net Paid</span>
                <span className="font-mono font-semibold tabular-nums">
                  {pending.paymentAccountId} · {pending.netPaid.toLocaleString()}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-200 bg-white">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-emerald-700 hover:bg-emerald-800'
            }`}
          >
            {isSubmitting ? 'Applying...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
