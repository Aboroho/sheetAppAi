# Database Schema — Google Sheets Relational Design

## 1. Workbook Organization & Conventions

To avoid Google Sheets' 10-million-cell limit and keep AppSheet mobile sync fast, tables are organized across **4 Google Sheets workbooks**:

1. **Workbook 1 — Master & HR (`BMS_Master_HR`)**: `Stores`, `Employees`, `Users`, `Roles`, `Permissions`, `User_Roles`, `Categories`, `Products`, `Variants`, `Customers`, `Attendance`, `Salaries`
2. **Workbook 2 — Inventory & Purchases (`BMS_Inventory_Purchasing`)**: `Inventory_Balances`, `Stock_Movements`, `Stock_Reservations`, `Stock_Transfers`, `Stock_Transfer_Items`, `Inventory_Adjustments`, `Suppliers`, `Purchases`, `Purchase_Items`, `Purchase_Receipts`, `Purchase_Receipt_Items`
3. **Workbook 3 — Orders & Fulfillment (`BMS_Orders_Fulfillment`)**: `Orders`, `Order_Items`, `Order_Status_History`, `Deliveries`, `Delivery_Items`, `Returns`, `Return_Items`, `Exchanges`
4. **Workbook 4 — Courier, Accounting & Reliability (`BMS_Finance_Courier`)**: `Courier_Bookings`, `Courier_Tracking_History`, `Courier_Payments`, `Courier_Payment_Orders`, `Courier_Payment_Snapshots`, `Courier_Payment_Adjustments`, `Accounts`, `Journal_Entries`, `Journal_Lines`, `Expenses`, `Audit_Logs`, `Operation_Logs`

### Global Schema Rules
- **Primary Keys**: Every table uses an immutable string ID (`[PREFIX]-[YYYYMMDD]-[6CHAR]` or UUID v4). **Spreadsheet row numbers are NEVER used as keys.**
- **Timestamps**: ISO-8601 UTC/Business Timezone strings (`YYYY-MM-DDTHH:mm:ssZ`).
- **Protected Sheets**: Operational ledger, balance, journal, snapshot, and audit sheets are protected via Google Sheets `Protection` so only the Apps Script owner account can write to them.

---

## 2. Workbook 1 — Organization, Users, Catalog & Customers

### `Stores`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Store_ID` | Text | **PK** | Immutable (`STR-01`, `STR-02`) |
| `Store_Name` | Text | Required | Unique physical store name |
| `Store_Code` | Text | Required | Short prefix for SKUs/Invoices |
| `Address` | LongText | Required | Physical location |
| `Phone` | Phone | Required | Store contact |
| `Is_Active` | Yes/No | Required | Default `TRUE` |
| `Created_At` | DateTime | System | Immutable |

### `Roles`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Role_ID` | Text | **PK** | e.g., `ROL-ADMIN`, `ROL-MANAGER`, `ROL-SALES`, `ROL-INVENTORY`, `ROL-PURCHASE`, `ROL-COURIER`, `ROL-ACCOUNTANT` |
| `Role_Name` | Enum | Required | `Administrator`, `Manager`, `Salesperson`, `Inventory Staff`, `Purchase Manager`, `Courier Staff`, `Accountant` |
| `Description` | Text | Optional | Scope summary |

### `Permissions`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Permission_ID` | Text | **PK** | Unique permission ID |
| `Role_ID` | Text | **FK -> Roles** | Target role |
| `Module` | Enum | Required | `Products`, `Inventory`, `Purchases`, `Orders`, `Deliveries`, `Courier`, `CourierPayments`, `Accounting`, `Employees`, `Reports`, `Settings` |
| `Can_View` | Yes/No | Required | Read access |
| `Can_Create` | Yes/No | Required | Insert access |
| `Can_Edit` | Yes/No | Required | Pre-dispatch / standard edit |
| `Can_Edit_Locked` | Yes/No | Required | Post-dispatch / sensitive edits |
| `Can_Approve` | Yes/No | Required | Financial / adjustment / transfer approval |
| `Scope_All_Stores` | Yes/No | Required | `FALSE` restricts to assigned `Store_ID` |

### `Employees`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Employee_ID` | Text | **PK** | `EMP-...` |
| `Full_Name` | Text | Required | Employee legal/display name |
| `Phone` | Phone | Required | Unique mobile number |
| `Email` | Email | Required | Google Workspace login email |
| `Primary_Store_ID` | Text | **FK -> Stores** | Default store assignment |
| `Role_ID` | Text | **FK -> Roles** | Primary role |
| `Base_Salary` | Price | Required | Monthly base salary (`>= 0`) |
| `Join_Date` | Date | Required | Employment start |
| `Status` | Enum | Required | `Active`, `On Leave`, `Inactive` |

### `Users` & `User_Roles`
- **`Users`**: `User_ID` (PK), `Employee_ID` (FK -> Employees), `Login_Email` (Email, Unique), `Active_Store_ID` (FK -> Stores), `Is_Active` (Yes/No), `Last_Active_At` (DateTime).
- **`User_Roles`**: `User_Role_ID` (PK), `User_ID` (FK -> Users), `Role_ID` (FK -> Roles), `Store_ID` (FK -> Stores, optional override), `Is_Active` (Yes/No).

### `Categories`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Category_ID` | Text | **PK** | `CAT-...` |
| `Category_Name` | Text | Required | e.g., `Heels`, `Flats`, `Sneakers`, `Tote Bags`, `Crossbody Bags` |
| `Product_Type` | Enum | Required | `Shoes`, `Bags` |
| `Requires_Size` | Yes/No | Required | `TRUE` for Shoes, `FALSE` (or optional) for Bags |
| `Is_Active` | Yes/No | Required | Default `TRUE` |

### `Products`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Product_ID` | Text | **PK** | `PRD-...` |
| `Category_ID` | Text | **FK -> Categories** | Determines Shoes vs Bags rules |
| `Product_Name` | Text | Required | Model name |
| `Brand_Line` | Text | Optional | Collection/style name |
| `Default_Selling_Price` | Price | Required | `>= 0` |
| `Image_URL` | Image | Optional | Drive/AppSheet image path |
| `Description` | LongText | Optional | Material, heel height, dimensions |
| `Is_Active` | Yes/No | Required | Deactivate instead of delete |
| `Has_Transactions` | Yes/No | System | Locked `TRUE` once purchased or sold |
| `Created_At` | DateTime | System | Immutable |

### `Variants`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Variant_ID` | Text | **PK** | `VAR-...` |
| `Product_ID` | Text | **FK -> Products** | Parent product |
| `SKU` | Text | Unique | Business-wide unique SKU |
| `Color` | Text | Required | Required for both Shoes & Bags |
| `Size` | Text | Conditional | Required if `Product.Category.Requires_Size = TRUE` |
| `Selling_Price` | Price | Required | Variant selling price (`>= 0`) |
| `Weighted_Avg_Cost` | Price | System | Updated ONLY by Apps Script on Purchase Receipt |
| `Reorder_Level` | Number | Required | Low-stock threshold (`>= 0`) |
| `Image_URL` | Image | Optional | Color-specific photo |
| `Is_Active` | Yes/No | Required | Deactivate instead of delete |

### `Customers`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Customer_ID` | Text | **PK** | `CUS-...` |
| `Customer_Name` | Text | Required | Full name |
| `Phone` | Phone | Unique | Normalized 11-digit primary phone (lookup key) |
| `Alt_Phone` | Phone | Optional | Secondary phone |
| `Address` | LongText | Required | Street/house delivery address |
| `District` | Text | Required | District name |
| `Area` | Text | Required | Delivery zone/thana |
| `Notes` | LongText | Optional | Preferences / delivery remarks |
| `Created_At` | DateTime | System | Immutable |

---

## 3. Workbook 2 — Inventory & Purchases

### `Inventory_Balances` (1 row per `Store_ID` + `Variant_ID`)
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Balance_ID` | Text | **PK** | Composite key string `${Store_ID}__${Variant_ID}` |
| `Store_ID` | Text | **FK -> Stores** | Independent store |
| `Variant_ID` | Text | **FK -> Variants** | Product variant |
| `Physical_Stock` | Number | System | On-hand sellable units (`>= 0`) |
| `Reserved_Stock` | Number | System | Locked for pending/confirmed orders (`>= 0`) |
| `Available_Stock` | Number | System | Always `Physical_Stock - Reserved_Stock` (`>= 0`) |
| `Courier_Stock` | Number | System | Dispatched units currently with courier (`>= 0`) |
| `In_Transit_Stock` | Number | System | Units dispatched via transfer awaiting destination receipt |
| `Returned_Awaiting_Inspection` | Number | System | Returned units pending physical inspection |
| `Damaged_Stock` | Number | System | Unsellable/damaged units |
| `Last_Movement_ID` | Text | **FK -> Stock_Movements** | Traceability |
| `Updated_At` | DateTime | System | Last mutation time |

### `Stock_Movements` (Append-Only Ledger)
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Movement_ID` | Text | **PK** | `MOV-...` |
| `Timestamp` | DateTime | System | Immutable |
| `Store_ID` | Text | **FK -> Stores** | Affected store |
| `Variant_ID` | Text | **FK -> Variants** | Affected variant |
| `Movement_Type` | Enum | Required | `PURCHASE_RECEIPT`, `RESERVE`, `RELEASE_RESERVATION`, `DISPATCH`, `DELIVERY_CONFIRMED`, `RETURN_AWAITING_INSPECTION`, `RETURN_RESTOCK_SELLABLE`, `RETURN_MARK_DAMAGED`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT_ADD`, `ADJUSTMENT_SUB` |
| `Quantity` | Number | Required | Positive integer magnitude |
| `Bucket_From` | Text | Optional | Source stock bucket |
| `Bucket_To` | Text | Optional | Target stock bucket |
| `Unit_Cost` | Price | System | Cost snapshot at movement time |
| `Reference_Type` | Enum | Required | `PurchaseReceipt`, `Order`, `Delivery`, `Return`, `Transfer`, `Adjustment` |
| `Reference_ID` | Text | Required | Source transaction PK |
| `Actor_Email` | Email | System | User triggering operation |
| `Notes` | Text | Optional | Context |

### `Stock_Reservations`
- `Reservation_ID` (PK), `Order_ID` (FK -> Orders), `Order_Item_ID` (FK -> Order_Items), `Store_ID` (FK -> Stores), `Variant_ID` (FK -> Variants), `Quantity` (Number > 0), `Status` (`Active`, `Fulfilled`, `Released`), `Created_At`, `Updated_At`.

### `Stock_Transfers` & `Stock_Transfer_Items`
- **`Stock_Transfers`**: `Transfer_ID` (PK), `Source_Store_ID` (FK -> Stores), `Destination_Store_ID` (FK -> Stores, `!= Source_Store_ID`), `Status` (`Draft`, `In Transit`, `Received`, `Canceled`), `Dispatched_By`, `Dispatched_At`, `Received_By`, `Received_At`, `Notes`.
- **`Stock_Transfer_Items`**: `Transfer_Item_ID` (PK), `Transfer_ID` (FK -> Stock_Transfers), `Variant_ID` (FK -> Variants), `Quantity_Sent`, `Quantity_Received`.

### `Inventory_Adjustments`
- `Adjustment_ID` (PK), `Store_ID` (FK -> Stores), `Variant_ID` (FK -> Variants), `Adjustment_Type` (`Increase`, `Decrease`, `Mark Damaged`, `Write Off`), `Quantity`, `Reason` (Required), `Approved_By`, `Created_By`, `Created_At`.

### `Suppliers`, `Purchases`, `Purchase_Items`, `Purchase_Receipts`, `Purchase_Receipt_Items`
- **`Suppliers`**: `Supplier_ID` (PK), `Supplier_Name`, `Phone`, `Address`, `Notes`, `Is_Active`.
- **`Purchases`**: `Purchase_ID` (PK), `Supplier_ID` (FK -> Suppliers), `Receiving_Store_ID` (FK -> Stores), `Purchase_Date`, `Additional_Expense` (Price >= 0), `Subtotal_Cost`, `Total_Cost`, `Paid_Amount`, `Payment_Status` (`Unpaid`, `Partial`, `Paid`), `Receipt_Status` (`Pending`, `Partially Received`, `Fully Received`), `Created_By`, `Notes`.
- **`Purchase_Items`**: `Purchase_Item_ID` (PK), `Purchase_ID` (FK -> Purchases), `Variant_ID` (FK -> Variants), `Ordered_Qty`, `Received_Qty`, `Unit_Cost` (historical cost preserved), `Allocated_Expense_Per_Unit`, `Landed_Unit_Cost`.
- **`Purchase_Receipts`**: `Receipt_ID` (PK), `Purchase_ID` (FK -> Purchases), `Receiving_Store_ID` (FK -> Stores), `Receipt_Date`, `Received_By`, `Notes`.
- **`Purchase_Receipt_Items`**: `Receipt_Item_ID` (PK), `Receipt_ID` (FK -> Purchase_Receipts), `Purchase_Item_ID` (FK -> Purchase_Items), `Variant_ID` (FK -> Variants), `Quantity_Received`, `Unit_Cost_Snapshot`.

---

## 4. Workbook 3 — Orders, Deliveries, Returns & Exchanges

### `Orders`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Order_ID` | Text | **PK** | Unique invoice/order ID (`ORD-...`, sent as `invoice` to Steadfast) |
| `Customer_ID` | Text | **FK -> Customers** | Customer record |
| `Order_Source` | Enum | Required | `Facebook`, `Website`, `Physical Store`, `Other` |
| `Fulfillment_Store_ID` | Text | **FK -> Stores** | Entire order fulfilled by this single store |
| `Salesperson_ID` | Text | **FK -> Employees** | Credited staff |
| `Order_Date` | DateTime | Required | Creation timestamp |
| `Order_Status` | Enum | Required | `Pending`, `Confirmed`, `Processing`, `Ready for Dispatch`, `Dispatched`, `Delivered`, `Partially Delivered`, `Returned`, `Canceled`, `On Hold` |
| `Items_Subtotal` | Price | System | Sum of line subtotals |
| `Order_Discount` | Price | Required | Order-level discount (`>= 0`) |
| `Packaging_Charge` | Price | Required | Charged/incurred packaging cost |
| `Shipping_Charge` | Price | Required | Customer delivery fee |
| `Grand_Total` | Price | System | `Items_Subtotal - Order_Discount + Shipping_Charge` |
| `Payment_Status` | Enum | System | `Unpaid`, `Partially Paid`, `Settled` |
| `Courier_Collected_Amount` | Price | System | Updated by Payment Sync |
| `Courier_Delivery_Fee` | Price | System | Updated by Payment Sync |
| `Courier_Return_Fee` | Price | System | Updated by Payment Sync |
| `Courier_Other_Deductions` | Price | System | Updated by Payment Sync |
| `Courier_Net_Payable` | Price | System | Updated by Payment Sync |
| `Steadfast_Payment_ID` | Text | **FK -> Courier_Payments** | Linked payout batch |
| `Is_Exchange_Order` | Yes/No | System | `TRUE` if created via exchange |
| `Original_Order_ID` | Text | **FK -> Orders** | Self-reference if exchange |
| `Notes` | LongText | Optional | Order remarks |

### `Order_Items`
| Column | Type | Key / Ref | Rules & Notes |
| :--- | :--- | :--- | :--- |
| `Order_Item_ID` | Text | **PK** | `OI-...` |
| `Order_ID` | Text | **FK -> Orders** | Parent order |
| `Product_ID` | Text | **FK -> Products** | Product |
| `Variant_ID` | Text | **FK -> Variants** | Specific color/size variant |
| `SKU` | Text | System | Snapshot of variant SKU |
| `Quantity` | Number | Required | Ordered qty (`> 0`) |
| `Selling_Price` | Price | Required | Unit price (`>= 0`) |
| `Line_Discount` | Price | Required | Discount (`>= 0`) |
| `Subtotal` | Price | System | `(Quantity * Selling_Price) - Line_Discount` |
| `Unit_Cost_Snapshot` | Price | System | WAC captured at delivery/COGS posting |
| `Delivered_Qty` | Number | System | Confirmed delivered qty |
| `Returned_Qty` | Number | System | Confirmed returned qty |

### `Order_Status_History`
- `History_ID` (PK), `Order_ID` (FK -> Orders), `From_Status`, `To_Status`, `Changed_By`, `Changed_At`, `Reason`.

### `Deliveries`, `Delivery_Items`, `Returns`, `Return_Items`, `Exchanges`
- **`Deliveries`**: `Delivery_ID` (PK), `Order_ID` (FK -> Orders), `Confirmed_By`, `Confirmed_At`, `Delivery_Outcome` (`Full Delivery`, `Partial Delivery`, `Full Return`), `Notes`.
- **`Delivery_Items`**: `Delivery_Item_ID` (PK), `Delivery_ID` (FK -> Deliveries), `Order_Item_ID` (FK -> Order_Items), `Variant_ID` (FK -> Variants), `Delivered_Qty`, `Returned_Qty`.
- **`Returns`**: `Return_ID` (PK), `Order_ID` (FK -> Orders), `Delivery_ID` (FK -> Deliveries), `Receiving_Store_ID` (FK -> Stores), `Received_By`, `Received_At`, `Inspected_By`, `Inspected_At`, `Status` (`Awaiting Inspection`, `Completed`), `Notes`.
- **`Return_Items`**: `Return_Item_ID` (PK), `Return_ID` (FK -> Returns), `Order_Item_ID` (FK -> Order_Items), `Variant_ID` (FK -> Variants), `Quantity`, `Condition` (`New/Sealed`, `Minor Box Damage`, `Worn/Soiled`, `Defective`), `Inspection_Result` (`Sellable`, `Damaged/Unsellable`).
- **`Exchanges`**: `Exchange_ID` (PK), `Original_Order_ID` (FK -> Orders), `Return_ID` (FK -> Returns), `Replacement_Order_ID` (FK -> Orders), `Fulfillment_Store_ID` (FK -> Stores), `Price_Difference` (Price), `Status` (`Pending`, `Completed`, `Canceled`), `Created_By`, `Created_At`, `Notes`.

---

## 5. Workbook 4 — Courier, Accounting, HR Logs & Reliability

### `Courier_Bookings`
- `Booking_ID` (PK), `Order_ID` (FK -> Orders, Unique active booking), `Steadfast_Consignment_ID` (Text, Unique when booked), `Tracking_Code` (Text), `Invoice` (Text = `Order_ID`), `COD_Amount` (Price), `Courier_Status` (Text — kept strictly separate from `Order_Status`), `Booking_Status` (`Booked`, `Failed`, `Canceled`), `Error_Message`, `Booked_By`, `Booked_At`, `Last_Synced_At`.

### `Courier_Tracking_History`
- `Tracking_Log_ID` (PK), `Booking_ID` (FK -> Courier_Bookings), `Order_ID` (FK -> Orders), `Courier_Status`, `Raw_Payload_JSON`, `Checked_At`.

### `Courier_Payments`, `Courier_Payment_Orders`, `Courier_Payment_Snapshots`, `Courier_Payment_Adjustments`
- **`Courier_Payments`**: `Payment_Record_ID` (PK), `Steadfast_Payment_ID` (Text, Unique), `Payment_Date`, `Status` (`Draft`, `Synced`, `Discrepancy`, `Settled`), `Gross_Collected`, `Total_Delivery_Charges`, `Total_Return_Charges`, `Total_Other_Deductions`, `Net_Payable_Amount`, `Matched_Count`, `Unmatched_Count`, `Last_Fetched_At`, `Synced_By`.
- **`Courier_Payment_Orders`**: `Payment_Order_ID` (PK), `Payment_Record_ID` (FK -> Courier_Payments), `Steadfast_Payment_ID`, `Consignment_ID`, `External_Invoice` (`Order_ID`), `Matched_Order_ID` (FK -> Orders, nullable if unmatched), `Match_Status` (`Matched`, `Unmatched`, `Already Settled Conflict`), `Collected_Amount`, `Delivery_Charge`, `Return_Charge`, `Other_Deduction`, `Net_Amount`, `Updated_At`.
- **`Courier_Payment_Snapshots`**: `Snapshot_ID` (PK), `Payment_Record_ID` (FK -> Courier_Payments), `Steadfast_Payment_ID`, `Fetched_At`, `Payload_Hash`, `Has_Changes` (Yes/No), `Diff_Summary`, `Raw_API_JSON` (LongText).
- **`Courier_Payment_Adjustments`**: `Adjustment_ID` (PK), `Payment_Record_ID` (FK -> Courier_Payments), `Order_ID` (FK -> Orders, optional), `Amount` (Price, signed), `Adjustment_Type` (`Shortfall`, `Overpayment`, `Penalty Waiver`, `Manual Match`), `Reason` (Required), `Created_By`, `Created_At`.

### `Accounts`, `Journal_Entries`, `Journal_Lines`, `Expenses`
- **`Accounts`**: `Account_ID` (PK), `Account_Code` (Unique e.g. `1010`), `Account_Name`, `Account_Type` (`Asset`, `Liability`, `Equity`, `Revenue`, `COGS`, `Expense`), `Normal_Balance` (`Debit`, `Credit`), `Is_Active`.
- **`Journal_Entries`**: `Journal_ID` (PK), `Entry_Date`, `Reference_Type`, `Reference_ID`, `Description`, `Total_Debit`, `Total_Credit` (`== Total_Debit`), `Status` (`Posted`, `Reversed`), `Created_By`, `Created_At`.
- **`Journal_Lines`**: `Line_ID` (PK), `Journal_ID` (FK -> Journal_Entries), `Account_ID` (FK -> Accounts), `Store_ID` (FK -> Stores, optional), `Debit` (`>= 0`), `Credit` (`>= 0`), `Memo`.
- **`Expenses`**: `Expense_ID` (PK), `Store_ID` (FK -> Stores, or `SHARED`), `Expense_Date`, `Category` (`Rent`, `Utilities`, `Marketing`, `Packaging`, `Salary`, `Transport`, `Misc`), `Amount`, `Payment_Account_ID` (FK -> Accounts), `Description`, `Journal_ID` (FK -> Journal_Entries), `Recorded_By`.

### `Attendance` & `Salaries`
- **`Attendance`**: `Attendance_ID` (PK), `Employee_ID` (FK -> Employees), `Store_ID` (FK -> Stores), `Date`, `Status` (`Present`, `Absent`, `Late`, `Leave`, `Half Day`), `Check_In`, `Check_Out`, `Notes`.
- **`Salaries`**: `Salary_ID` (PK), `Employee_ID` (FK -> Employees), `Month_Key` (`YYYY-MM`), `Base_Amount`, `Advance_Deducted`, `Bonus`, `Net_Paid`, `Payment_Status` (`Pending`, `Paid`), `Journal_ID` (FK -> Journal_Entries), `Paid_At`.

### `Audit_Logs` & `Operation_Logs`
- **`Audit_Logs`**: `Audit_ID` (PK), `Timestamp`, `Actor_Email`, `Entity_Type`, `Entity_ID`, `Action`, `Before_JSON`, `After_JSON`, `Reason`.
- **`Operation_Logs`**: `Op_ID` (PK), `Idempotency_Key` (Unique), `Action_Name`, `Actor_Email`, `Status` (`Started`, `Succeeded`, `Failed`), `Result_JSON`, `Error_Message`, `Created_At`, `Completed_At`.
