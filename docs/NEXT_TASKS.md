# Next Tasks

## Completed in Phase 9
- Implemented `/apps-script/16_EmployeeService.gs` for employee profiles, Google login `Users` & `User_Roles`, 7-role `Permissions` matrix with sole-Administrator lockout protection, duplicate-safe daily `Attendance` & leave logging, `Salaries` advances + monthly payroll + pending settlements integrated with Phase 8 double-entry accounting (`2100` & `6030`), unified activity history, and AppSheet Security Filter formulas.
- Wired `employee.*` actions into `13_Router.gs`, added `runPhase9Tests()`, and built the confirmation-gated `Employees` tab (`bmsPhase9Sheets.ts` + `BmsPhase9EmployeesPanel.tsx` with live `USEREMAIL()` Security Filter simulator) in `BMS App`.

## Phase 10 Tasks (Next — Reports & End-to-End Testing)
1. **Executive & Store Reports**:
   - Build store-wise sales, stock valuation, supplier/courier dues, product profitability, and monthly net income reports backed by live Google Sheets ledgers.
2. **End-to-End Verification & Concurrency Invariants**:
   - Execute full cross-phase Apps Script and web console verification covering concurrency, idempotency, stock-bucket conservation, and double-entry accounting invariants (`Assets = Liabilities + Equity`).
