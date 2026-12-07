export type ColumnType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'boolean'
  | 'email'
  | 'url'
  | 'status';

export interface ColumnSchema {
  index: number;
  name: string;
  type: ColumnType;
  options: string[];
  visible: boolean;
}

export interface SheetRow {
  rowNumber: number;
  values: Record<string, string>;
  raw: string[];
}

export interface SpreadsheetSummary {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface AppsScriptFile {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export interface SheetTab {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTab[];
}

export type ViewMode = 'table' | 'deck' | 'board';

export interface AppsScriptAction {
  id: string;
  name: string;
  description: string;
  scriptUrl: string;
  method: 'POST' | 'GET';
  triggerScope: 'row' | 'table';
  payloadTemplate: string;
}

export interface ScriptExecutionLog {
  id: string;
  actionName: string;
  timestamp: string;
  status: number;
  durationMs: number;
  ok: boolean;
  requestPayload: unknown;
  responseBody: string;
  parsedJson: unknown;
  error?: string;
}

export interface AppConfig {
  appName: string;
  viewMode: ViewMode;
  titleColumn: string;
  subtitleColumn: string;
  groupByColumn: string;
  previewDevice: 'desktop' | 'mobile';
}

export type PendingConfirmation =
  | {
      kind: 'add_row';
      spreadsheetTitle: string;
      tabTitle: string;
      values: Record<string, string>;
    }
  | {
      kind: 'update_row';
      spreadsheetTitle: string;
      tabTitle: string;
      rowNumber: number;
      values: Record<string, string>;
      changedFields: string[];
    }
  | {
      kind: 'delete_row';
      spreadsheetTitle: string;
      tabTitle: string;
      rowNumber: number;
      summaryLabel: string;
    }
  | {
      kind: 'create_sheet';
      title: string;
    }
  | {
      kind: 'run_script';
      action: AppsScriptAction;
      resolvedPayload: Record<string, unknown>;
      rowSummary?: string;
    }
  | {
      kind: 'provision_bms_workbook';
      workbookKey:
        | 'BMS_Master_HR'
        | 'BMS_Inventory_Purchasing'
        | 'BMS_Orders_Fulfillment'
        | 'BMS_Finance_Courier';
      title: string;
    }
  | {
      kind: 'bms_save_product';
      isEdit: boolean;
      productName: string;
      rowNumber?: number;
      values: Record<string, string>;
    }
  | {
      kind: 'bms_save_variant';
      isEdit: boolean;
      sku: string;
      rowNumber?: number;
      values: Record<string, string>;
    }
  | {
      kind: 'bms_toggle_product_active';
      productName: string;
      rowNumber: number;
      nextActive: boolean;
      values: Record<string, string>;
    }
  | {
      kind: 'bms_save_customer';
      isEdit: boolean;
      customerName: string;
      rowNumber?: number;
      values: Record<string, string>;
    }
  | {
      kind: 'bms_save_supplier';
      isEdit: boolean;
      supplierName: string;
      rowNumber?: number;
      values: Record<string, string>;
    }
  | {
      kind: 'bms_adjust_inventory';
      sku: string;
      storeId: string;
      adjustmentType: 'Opening' | 'Increase' | 'Decrease' | 'Damaged_WriteOff';
      quantity: number;
      reason: string;
      variantId: string;
      unitCost: number;
    }
  | {
      kind: 'bms_dispatch_transfer';
      sourceStoreId: string;
      destStoreId: string;
      notes: string;
      items: Array<{Variant_ID: string; SKU: string; Quantity: number; WAC: number}>;
    }
  | {
      kind: 'bms_receive_transfer';
      transferId: string;
      sourceStoreId: string;
      destStoreId: string;
      notes: string;
    }
  | {
      kind: 'bms_create_purchase';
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
    }
  | {
      kind: 'bms_receive_purchase';
      purchaseId: string;
      storeId: string;
      receiptDate: string;
      notes: string;
      items: Array<{
        Purchase_Item_ID: string;
        SKU: string;
        Quantity_Received: number;
      }>;
    }
  | {
      kind: 'bms_create_order';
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
    }
  | {
      kind: 'bms_edit_order';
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
    }
  | {
      kind: 'bms_update_order_status';
      orderId: string;
      fromStatus: string;
      toStatus: string;
      storeId: string;
      reason: string;
    }
  | {
      kind: 'bms_confirm_delivery';
      orderId: string;
      storeId: string;
      notes: string;
      items: Array<{
        Order_Item_ID: string;
        SKU: string;
        Delivered_Qty: number;
        Returned_Qty: number;
      }>;
    }
  | {
      kind: 'bms_receive_return';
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
    }
  | {
      kind: 'bms_inspect_return';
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
    }
  | {
      kind: 'bms_create_exchange';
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
    }
  | {
      kind: 'bms_courier_book_single';
      orderId: string;
      customerName: string;
      recipientPhone: string;
      recipientAddress: string;
      codAmount: number;
      note: string;
    }
  | {
      kind: 'bms_courier_book_bulk';
      items: Array<{
        orderId: string;
        customerName: string;
        recipientPhone: string;
        recipientAddress: string;
        codAmount: number;
        note: string;
      }>;
    }
  | {
      kind: 'bms_courier_sync_tracking';
      bookings: Array<{
        Booking_ID: string;
        Order_ID: string;
        Steadfast_Consignment_ID: string;
        Invoice: string;
        Courier_Status: string;
        rowNumber: number;
      }>;
    }
  | {
      kind: 'bms_courier_sync_payment';
      steadfastPaymentId: string;
      isRefetch: boolean;
    }
  | {
      kind: 'bms_courier_add_payment_adjustment';
      paymentRecordId: string;
      steadfastPaymentId: string;
      orderId: string;
      amount: number;
      adjustmentType: string;
      reason: string;
    }
  | {
      kind: 'bms_courier_resolve_unmatched_order';
      paymentOrderId: string;
      paymentRecordId: string;
      consignmentId: string;
      externalInvoice: string;
      targetOrderId: string;
      netAmount: number;
      reason: string;
    }
  | {
      kind: 'bms_record_expense';
      storeId: string;
      expenseDate: string;
      category: string;
      amount: number;
      paymentAccountId: string;
      description: string;
    }
  | {
      kind: 'bms_record_supplier_payment';
      purchaseId: string;
      amount: number;
      paymentAccountId: string;
      paymentDate: string;
      notes: string;
    }
  | {
      kind: 'bms_record_owner_equity';
      transactionType: 'Investment' | 'Withdrawal';
      amount: number;
      cashBankAccountId: string;
      entryDate: string;
      description: string;
    }
  | {
      kind: 'bms_record_cash_bank_transfer';
      fromAccountId: string;
      toAccountId: string;
      amount: number;
      entryDate: string;
      description: string;
    }
  | {
      kind: 'bms_create_manual_journal';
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
    }
  | {
      kind: 'bms_reverse_journal';
      journalId: string;
      journalDescription: string;
      amount: number;
      reason: string;
    }
  | {
      kind: 'bms_sync_operational_journals';
      pendingSummary: string;
    }
  | {
      kind: 'bms_save_employee';
      isEdit: boolean;
      employeeId?: string;
      rowNumber?: number;
      fullName: string;
      phone: string;
      email: string;
      primaryStoreId: string;
      roleId: string;
      baseSalary: number;
      joinDate: string;
      status: string;
    }
  | {
      kind: 'bms_set_employee_status';
      employeeId: string;
      fullName: string;
      nextStatus: 'Active' | 'On Leave' | 'Inactive';
      reason: string;
    }
  | {
      kind: 'bms_assign_user_role';
      employeeId: string;
      fullName: string;
      roleId: string;
      roleName: string;
      storeId: string;
      isActive: boolean;
      setAsActiveStore: boolean;
    }
  | {
      kind: 'bms_save_permission';
      permissionId?: string;
      rowNumber?: number;
      roleId: string;
      roleName: string;
      module: string;
      canView: boolean;
      canCreate: boolean;
      canEdit: boolean;
      canEditLocked: boolean;
      canApprove: boolean;
      scopeAllStores: boolean;
      reason: string;
    }
  | {
      kind: 'bms_record_attendance';
      isEdit: boolean;
      attendanceId?: string;
      rowNumber?: number;
      employeeId: string;
      employeeName: string;
      storeId: string;
      date: string;
      status: string;
      checkIn: string;
      checkOut: string;
      notes: string;
    }
  | {
      kind: 'bms_record_salary_advance';
      employeeId: string;
      employeeName: string;
      amount: number;
      paymentAccountId: string;
      monthKey: string;
      entryDate: string;
      notes: string;
    }
  | {
      kind: 'bms_process_monthly_salary';
      employeeId: string;
      employeeName: string;
      monthKey: string;
      baseAmount: number;
      bonus: number;
      advanceDeducted: number;
      netPaid: number;
      paymentStatus: 'Pending' | 'Paid';
      paymentAccountId: string;
      entryDate: string;
    }
  | {
      kind: 'bms_pay_pending_salary';
      salaryId: string;
      employeeName: string;
      monthKey: string;
      netPaid: number;
      paymentAccountId: string;
      entryDate: string;
    };



