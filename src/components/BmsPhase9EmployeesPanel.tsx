import React, {useMemo, useState} from 'react';
import {
  Activity,
  CalendarCheck,
  Check,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {BmsStore} from '../lib/bmsPhase2Sheets';
import type {BmsPhase3Dataset} from '../lib/bmsPhase3Sheets';
import type {BmsPhase4Dataset} from '../lib/bmsPhase4Sheets';
import type {BmsPhase8Dataset} from '../lib/bmsPhase8Sheets';
import {
  APPSHEET_SECURITY_FILTER_SPECS,
  ATTENDANCE_STATUSES,
  computeOutstandingAdvance,
  EMPLOYEE_STATUSES,
  PERMISSION_MODULES,
  resolveEffectiveUserContext,
  type BmsAttendance,
  type BmsEmployee,
  type BmsPermission,
  type BmsPhase9Dataset,
  type BmsSalary,
} from '../lib/bmsPhase9Sheets';

interface BmsPhase9EmployeesPanelProps {
  stores: BmsStore[];
  userEmail: string;
  phase3Dataset: BmsPhase3Dataset;
  phase4Dataset: BmsPhase4Dataset;
  phase8Dataset: BmsPhase8Dataset;
  phase9Dataset: BmsPhase9Dataset;
  isLoading: boolean;
  onRefresh: () => void;
  onRequestSaveEmployee: (payload: {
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
  }) => void;
  onRequestSetEmployeeStatus: (payload: {
    employeeId: string;
    fullName: string;
    nextStatus: 'Active' | 'On Leave' | 'Inactive';
    reason: string;
  }) => void;
  onRequestAssignUserRole: (payload: {
    employeeId: string;
    fullName: string;
    roleId: string;
    roleName: string;
    storeId: string;
    isActive: boolean;
    setAsActiveStore: boolean;
  }) => void;
  onRequestSavePermission: (payload: {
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
  }) => void;
  onRequestRecordAttendance: (payload: {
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
  }) => void;
  onRequestRecordSalaryAdvance: (payload: {
    employeeId: string;
    employeeName: string;
    amount: number;
    paymentAccountId: string;
    monthKey: string;
    entryDate: string;
    notes: string;
  }) => void;
  onRequestProcessMonthlySalary: (payload: {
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
  }) => void;
  onRequestPayPendingSalary: (payload: {
    salaryId: string;
    employeeName: string;
    monthKey: string;
    netPaid: number;
    paymentAccountId: string;
    entryDate: string;
  }) => void;
}

type EmployeeSubView =
  | 'directory'
  | 'permissions'
  | 'attendance'
  | 'salaries'
  | 'activity';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function statusBadgeStyle(status: string): string {
  if (status === 'Active' || status === 'Present' || status === 'Paid') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (status === 'On Leave' || status === 'Leave' || status === 'Pending' || status === 'Half Day') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (status === 'Advance' || status === 'Late') {
    return 'bg-sky-50 text-sky-800 border-sky-200';
  }
  return 'bg-red-50 text-red-800 border-red-200';
}

export const BmsPhase9EmployeesPanel: React.FC<BmsPhase9EmployeesPanelProps> = ({
  stores,
  userEmail,
  phase3Dataset,
  phase4Dataset,
  phase8Dataset,
  phase9Dataset,
  isLoading,
  onRefresh,
  onRequestSaveEmployee,
  onRequestSetEmployeeStatus,
  onRequestAssignUserRole,
  onRequestSavePermission,
  onRequestRecordAttendance,
  onRequestRecordSalaryAdvance,
  onRequestProcessMonthlySalary,
  onRequestPayPendingSalary,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const currentMonthStr = todayStr.slice(0, 7);

  const [subView, setSubView] = useState<EmployeeSubView>('directory');
  const [searchTerm, setSearchTerm] = useState('');
  const [storeFilter, setStoreFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState(currentMonthStr);
  const [selectedActivityEmpId, setSelectedActivityEmpId] = useState('ALL');

  // Role & Permissions editor state
  const [selectedRoleId, setSelectedRoleId] = useState(
    phase9Dataset.roles[0]?.Role_ID ?? 'ROL-ADMIN'
  );
  const [permDrafts, setPermDrafts] = useState<Record<string, BmsPermission>>({});
  const [permReason, setPermReason] = useState('');
  const [simulatedEmail, setSimulatedEmail] = useState(userEmail);

  // Employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<BmsEmployee | null>(null);
  const [empForm, setEmpForm] = useState({
    Full_Name: '',
    Phone: '',
    Email: '',
    Primary_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
    Role_ID: 'ROL-SALES',
    Base_Salary: '15000',
    Join_Date: todayStr,
    Status: 'Active',
  });
  const [empFormError, setEmpFormError] = useState('');

  // Status modal
  const [statusModalEmp, setStatusModalEmp] = useState<BmsEmployee | null>(null);
  const [nextEmpStatus, setNextEmpStatus] = useState<'Active' | 'On Leave' | 'Inactive'>('Inactive');
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState('');

  // Role/Store assignment modal
  const [assignModalEmp, setAssignModalEmp] = useState<BmsEmployee | null>(null);
  const [assignForm, setAssignForm] = useState({
    Role_ID: 'ROL-SALES',
    Store_ID: '',
    Is_Active: true,
    Set_As_Active_Store: false,
  });

  // Attendance modal
  const [attModalOpen, setAttModalOpen] = useState(false);
  const [editingAttendance, setEditingAttendance] = useState<BmsAttendance | null>(null);
  const [attForm, setAttForm] = useState({
    Employee_ID: '',
    Store_ID: stores[0]?.Store_ID ?? 'STR-01',
    Date: todayStr,
    Status: 'Present',
    Check_In: '10:00',
    Check_Out: '20:00',
    Notes: '',
  });
  const [attError, setAttError] = useState('');

  // Advance modal
  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [advForm, setAdvForm] = useState({
    Employee_ID: '',
    Amount: '',
    Payment_Account_ID: 'ACC-1020',
    Month_Key: currentMonthStr,
    Entry_Date: todayStr,
    Notes: '',
  });
  const [advError, setAdvError] = useState('');

  // Process Salary modal
  const [salModalOpen, setSalModalOpen] = useState(false);
  const [salForm, setSalForm] = useState({
    Employee_ID: '',
    Month_Key: currentMonthStr,
    Base_Amount: '',
    Bonus: '0',
    Advance_Deducted: '0',
    Payment_Status: 'Paid' as 'Pending' | 'Paid',
    Payment_Account_ID: 'ACC-1020',
    Entry_Date: todayStr,
  });
  const [salError, setSalError] = useState('');

  // Pay pending salary modal
  const [payPendingSal, setPayPendingSal] = useState<BmsSalary | null>(null);
  const [payPendingAcc, setPayPendingAcc] = useState('ACC-1020');
  const [payPendingDate, setPayPendingDate] = useState(todayStr);

  const operatorCtx = useMemo(
    () => resolveEffectiveUserContext(userEmail, phase9Dataset),
    [userEmail, phase9Dataset]
  );

  const simulatedCtx = useMemo(
    () => resolveEffectiveUserContext(simulatedEmail || userEmail, phase9Dataset),
    [simulatedEmail, userEmail, phase9Dataset]
  );

  const roleMap = useMemo(
    () => new Map(phase9Dataset.roles.map((r) => [r.Role_ID, r])),
    [phase9Dataset.roles]
  );
  const storeMap = useMemo(
    () => new Map(stores.map((s) => [s.Store_ID, s])),
    [stores]
  );
  const empMap = useMemo(
    () => new Map(phase9Dataset.employees.map((e) => [e.Employee_ID, e])),
    [phase9Dataset.employees]
  );
  const cashBankAccounts = useMemo(
    () =>
      phase8Dataset.accounts.filter(
        (a) =>
          a.Is_Active &&
          a.Account_Type === 'Asset' &&
          ['1010', '1011', '1020'].includes(a.Account_Code)
      ),
    [phase8Dataset.accounts]
  );

  const activeCashBankDefault =
    cashBankAccounts.find((a) => a.Account_Code === '1020')?.Account_ID ??
    cashBankAccounts[0]?.Account_ID ??
    'ACC-1020';

  const outstandingAdvanceByEmp = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of phase9Dataset.employees) {
      map.set(e.Employee_ID, computeOutstandingAdvance(phase9Dataset.salaries, e.Employee_ID));
    }
    return map;
  }, [phase9Dataset.employees, phase9Dataset.salaries]);

  const totalOutstandingAdvances = useMemo(() => {
    let sum = 0;
    outstandingAdvanceByEmp.forEach((v) => {
      sum = round2(sum + v);
    });
    return sum;
  }, [outstandingAdvanceByEmp]);

  const monthSalariesPaidTotal = useMemo(
    () =>
      round2(
        phase9Dataset.salaries
          .filter(
            (s) =>
              s.Month_Key === monthFilter &&
              s.Payment_Status === 'Paid'
          )
          .reduce((acc, s) => acc + s.Net_Paid, 0)
      ),
    [phase9Dataset.salaries, monthFilter]
  );

  const filteredEmployees = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return phase9Dataset.employees.filter((e) => {
      if (storeFilter !== 'ALL' && e.Primary_Store_ID !== storeFilter) return false;
      if (roleFilter !== 'ALL' && e.Role_ID !== roleFilter) return false;
      if (!q) return true;
      return (
        e.Full_Name.toLowerCase().includes(q) ||
        e.Employee_ID.toLowerCase().includes(q) ||
        e.Email.toLowerCase().includes(q) ||
        e.Phone.includes(q)
      );
    });
  }, [phase9Dataset.employees, storeFilter, roleFilter, searchTerm]);

  const filteredAttendance = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...phase9Dataset.attendance]
      .filter((a) => {
        if (monthFilter && !a.Date.startsWith(monthFilter)) return false;
        if (storeFilter !== 'ALL' && a.Store_ID !== storeFilter) return false;
        const emp = empMap.get(a.Employee_ID);
        if (roleFilter !== 'ALL' && emp?.Role_ID !== roleFilter) return false;
        if (!q) return true;
        return (
          a.Attendance_ID.toLowerCase().includes(q) ||
          (emp?.Full_Name.toLowerCase().includes(q) ?? false) ||
          a.Notes.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.Date.localeCompare(a.Date));
  }, [phase9Dataset.attendance, monthFilter, storeFilter, roleFilter, searchTerm, empMap]);

  const attendanceSummaryByEmp = useMemo(() => {
    const map = new Map<
      string,
      {Present: number; Late: number; HalfDay: number; Leave: number; Absent: number}
    >();
    for (const emp of filteredEmployees) {
      map.set(emp.Employee_ID, {
        Present: 0,
        Late: 0,
        HalfDay: 0,
        Leave: 0,
        Absent: 0,
      });
    }
    for (const a of phase9Dataset.attendance) {
      if (monthFilter && !a.Date.startsWith(monthFilter)) continue;
      const entry = map.get(a.Employee_ID);
      if (!entry) continue;
      if (a.Status === 'Present') entry.Present++;
      else if (a.Status === 'Late') entry.Late++;
      else if (a.Status === 'Half Day') entry.HalfDay++;
      else if (a.Status === 'Leave') entry.Leave++;
      else if (a.Status === 'Absent') entry.Absent++;
    }
    return map;
  }, [filteredEmployees, phase9Dataset.attendance, monthFilter]);

  const filteredSalaries = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...phase9Dataset.salaries]
      .filter((s) => {
        if (monthFilter && s.Month_Key !== monthFilter) return false;
        const emp = empMap.get(s.Employee_ID);
        if (storeFilter !== 'ALL' && emp?.Primary_Store_ID !== storeFilter) return false;
        if (roleFilter !== 'ALL' && emp?.Role_ID !== roleFilter) return false;
        if (!q) return true;
        return (
          s.Salary_ID.toLowerCase().includes(q) ||
          (emp?.Full_Name.toLowerCase().includes(q) ?? false) ||
          s.Journal_ID.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.Month_Key.localeCompare(a.Month_Key));
  }, [phase9Dataset.salaries, monthFilter, storeFilter, roleFilter, searchTerm, empMap]);

  const activityTimeline = useMemo(() => {
    const selectedEmp =
      selectedActivityEmpId === 'ALL'
        ? null
        : empMap.get(selectedActivityEmpId) ?? null;
    const selectedEmail = selectedEmp?.Email.trim().toLowerCase() ?? '';
    const q = searchTerm.trim().toLowerCase();

    const items: Array<{
      id: string;
      timestamp: string;
      actor: string;
      source: string;
      entity: string;
      action: string;
      detail: string;
    }> = [];

    for (const a of phase9Dataset.auditLogs) {
      const actorLower = a.Actor_Email.trim().toLowerCase();
      if (
        selectedEmp &&
        actorLower !== selectedEmail &&
        a.Entity_ID !== selectedEmp.Employee_ID
      ) {
        continue;
      }
      items.push({
        id: a.Audit_ID,
        timestamp: a.Timestamp,
        actor: a.Actor_Email || 'system',
        source: 'Audit Log',
        entity: `${a.Entity_Type} ${a.Entity_ID}`,
        action: a.Action,
        detail: a.Reason || a.Action,
      });
    }

    for (const o of phase4Dataset.orders) {
      if (selectedEmp && o.Salesperson_ID !== selectedEmp.Employee_ID) continue;
      if (!selectedEmp && storeFilter !== 'ALL' && o.Fulfillment_Store_ID !== storeFilter) {
        continue;
      }
      const sp = empMap.get(o.Salesperson_ID);
      items.push({
        id: `ORD-${o.Order_ID}`,
        timestamp: o.Order_Date,
        actor: sp?.Email || o.Salesperson_ID || '—',
        source: 'Order',
        entity: o.Order_ID,
        action: `ORDER_${o.Order_Status.toUpperCase()}`,
        detail: `${o.Fulfillment_Store_ID} · ${o.Order_Source} · Total ${o.Grand_Total.toLocaleString()}`,
      });
    }

    for (const m of phase3Dataset.movements) {
      const actorLower = m.Actor_Email.trim().toLowerCase();
      if (selectedEmp && actorLower !== selectedEmail) continue;
      if (!selectedEmp && storeFilter !== 'ALL' && m.Store_ID !== storeFilter) continue;
      items.push({
        id: m.Movement_ID,
        timestamp: m.Timestamp,
        actor: m.Actor_Email || 'system',
        source: 'Stock Ledger',
        entity: `${m.Reference_Type} ${m.Reference_ID}`,
        action: m.Movement_Type,
        detail: `${m.Store_ID} · Qty ${m.Quantity} · ${m.Notes || m.Variant_ID}`,
      });
    }

    for (const ex of phase8Dataset.expenses) {
      const actorLower = ex.Recorded_By.trim().toLowerCase();
      if (selectedEmp && actorLower !== selectedEmail) continue;
      if (!selectedEmp && storeFilter !== 'ALL' && ex.Store_ID !== storeFilter) continue;
      items.push({
        id: ex.Expense_ID,
        timestamp: ex.Expense_Date,
        actor: ex.Recorded_By,
        source: 'Expense',
        entity: ex.Expense_ID,
        action: ex.Category.toUpperCase(),
        detail: `${ex.Store_ID} · ${ex.Amount.toLocaleString()} · ${ex.Description}`,
      });
    }

    return items
      .filter((it) => {
        if (!q) return true;
        return (
          it.actor.toLowerCase().includes(q) ||
          it.entity.toLowerCase().includes(q) ||
          it.action.toLowerCase().includes(q) ||
          it.detail.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 150);
  }, [
    phase9Dataset.auditLogs,
    phase4Dataset.orders,
    phase3Dataset.movements,
    phase8Dataset.expenses,
    selectedActivityEmpId,
    storeFilter,
    searchTerm,
    empMap,
  ]);

  const rolePermissionsRows = useMemo(() => {
    return PERMISSION_MODULES.map((mod) => {
      const key = `${selectedRoleId}__${mod}`;
      const existing = phase9Dataset.permissions.find(
        (p) => p.Role_ID === selectedRoleId && p.Module === mod
      );
      return (
        permDrafts[key] ??
        existing ?? {
          rowNumber: 0,
          Permission_ID: '',
          Role_ID: selectedRoleId,
          Module: mod,
          Can_View: false,
          Can_Create: false,
          Can_Edit: false,
          Can_Edit_Locked: false,
          Can_Approve: false,
          Scope_All_Stores: false,
        }
      );
    });
  }, [selectedRoleId, phase9Dataset.permissions, permDrafts]);

  const openNewEmployeeModal = () => {
    setEditingEmployee(null);
    setEmpForm({
      Full_Name: '',
      Phone: '',
      Email: '',
      Primary_Store_ID: stores[0]?.Store_ID ?? 'STR-01',
      Role_ID: 'ROL-SALES',
      Base_Salary: '15000',
      Join_Date: todayStr,
      Status: 'Active',
    });
    setEmpFormError('');
    setEmpModalOpen(true);
  };

  const openEditEmployeeModal = (emp: BmsEmployee) => {
    setEditingEmployee(emp);
    setEmpForm({
      Full_Name: emp.Full_Name,
      Phone: emp.Phone,
      Email: emp.Email,
      Primary_Store_ID: emp.Primary_Store_ID,
      Role_ID: emp.Role_ID,
      Base_Salary: String(emp.Base_Salary),
      Join_Date: emp.Join_Date || todayStr,
      Status: emp.Status,
    });
    setEmpFormError('');
    setEmpModalOpen(true);
  };

  const submitEmployeeForm = (e: React.FormEvent) => {
    e.preventDefault();
    const salary = Number(empForm.Base_Salary);
    if (!empForm.Full_Name.trim()) {
      setEmpFormError('Full name is required.');
      return;
    }
    if (!empForm.Phone.trim() || empForm.Phone.replace(/\D/g, '').length < 10) {
      setEmpFormError('Valid 10–11 digit phone number is required.');
      return;
    }
    if (!empForm.Email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(empForm.Email.trim())) {
      setEmpFormError('Valid Google login email is required.');
      return;
    }
    if (Number.isNaN(salary) || salary < 0) {
      setEmpFormError('Base salary must be zero or positive.');
      return;
    }
    setEmpModalOpen(false);
    onRequestSaveEmployee({
      isEdit: Boolean(editingEmployee),
      employeeId: editingEmployee?.Employee_ID,
      rowNumber: editingEmployee?.rowNumber,
      fullName: empForm.Full_Name.trim(),
      phone: empForm.Phone.trim(),
      email: empForm.Email.trim().toLowerCase(),
      primaryStoreId: empForm.Primary_Store_ID,
      roleId: empForm.Role_ID,
      baseSalary: round2(salary),
      joinDate: empForm.Join_Date,
      status: empForm.Status,
    });
  };

  const openAttendanceModal = (emp?: BmsEmployee, existing?: BmsAttendance) => {
    if (existing) {
      setEditingAttendance(existing);
      setAttForm({
        Employee_ID: existing.Employee_ID,
        Store_ID: existing.Store_ID,
        Date: existing.Date.slice(0, 10),
        Status: existing.Status,
        Check_In: existing.Check_In,
        Check_Out: existing.Check_Out,
        Notes: existing.Notes,
      });
    } else {
      const targetEmp =
        emp ??
        phase9Dataset.employees.find((x) => x.Status !== 'Inactive') ??
        phase9Dataset.employees[0];
      setEditingAttendance(null);
      setAttForm({
        Employee_ID: targetEmp?.Employee_ID ?? '',
        Store_ID: targetEmp?.Primary_Store_ID || stores[0]?.Store_ID || 'STR-01',
        Date: todayStr,
        Status: 'Present',
        Check_In: '10:00',
        Check_Out: '20:00',
        Notes: '',
      });
    }
    setAttError('');
    setAttModalOpen(true);
  };

  const submitAttendanceForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!attForm.Employee_ID) {
      setAttError('Select an employee.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(attForm.Date)) {
      setAttError('Date must be YYYY-MM-DD.');
      return;
    }
    const emp = empMap.get(attForm.Employee_ID);
    setAttModalOpen(false);
    onRequestRecordAttendance({
      isEdit: Boolean(editingAttendance),
      attendanceId: editingAttendance?.Attendance_ID,
      rowNumber: editingAttendance?.rowNumber,
      employeeId: attForm.Employee_ID,
      employeeName: emp?.Full_Name ?? attForm.Employee_ID,
      storeId: attForm.Store_ID,
      date: attForm.Date,
      status: attForm.Status,
      checkIn: attForm.Check_In.trim(),
      checkOut: attForm.Check_Out.trim(),
      notes: attForm.Notes.trim(),
    });
  };

  const openAdvanceModal = () => {
    const firstActive =
      phase9Dataset.employees.find((x) => x.Status !== 'Inactive') ??
      phase9Dataset.employees[0];
    setAdvForm({
      Employee_ID: firstActive?.Employee_ID ?? '',
      Amount: '',
      Payment_Account_ID: activeCashBankDefault,
      Month_Key: monthFilter || currentMonthStr,
      Entry_Date: todayStr,
      Notes: '',
    });
    setAdvError('');
    setAdvModalOpen(true);
  };

  const submitAdvanceForm = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(advForm.Amount);
    if (!advForm.Employee_ID) {
      setAdvError('Select an employee.');
      return;
    }
    if (Number.isNaN(amount) || amount <= 0) {
      setAdvError('Advance amount must be greater than zero.');
      return;
    }
    if (!advForm.Payment_Account_ID) {
      setAdvError('Select a payment Cash/Bank account.');
      return;
    }
    const emp = empMap.get(advForm.Employee_ID);
    setAdvModalOpen(false);
    onRequestRecordSalaryAdvance({
      employeeId: advForm.Employee_ID,
      employeeName: emp?.Full_Name ?? advForm.Employee_ID,
      amount: round2(amount),
      paymentAccountId: advForm.Payment_Account_ID,
      monthKey: advForm.Month_Key,
      entryDate: advForm.Entry_Date,
      notes: advForm.Notes.trim(),
    });
  };

  const openSalaryModal = () => {
    const firstActive =
      phase9Dataset.employees.find((x) => x.Status !== 'Inactive') ??
      phase9Dataset.employees[0];
    const empId = firstActive?.Employee_ID ?? '';
    const outAdv = empId ? outstandingAdvanceByEmp.get(empId) ?? 0 : 0;
    const base = firstActive?.Base_Salary ?? 0;
    setSalForm({
      Employee_ID: empId,
      Month_Key: monthFilter || currentMonthStr,
      Base_Amount: String(base),
      Bonus: '0',
      Advance_Deducted: String(Math.min(outAdv, base)),
      Payment_Status: 'Paid',
      Payment_Account_ID: activeCashBankDefault,
      Entry_Date: todayStr,
    });
    setSalError('');
    setSalModalOpen(true);
  };

  const selectedSalOutstanding = salForm.Employee_ID
    ? outstandingAdvanceByEmp.get(salForm.Employee_ID) ?? 0
    : 0;
  const computedGrossSalary = round2(
    (Number(salForm.Base_Amount) || 0) + (Number(salForm.Bonus) || 0)
  );
  const computedNetSalary = round2(
    computedGrossSalary - (Number(salForm.Advance_Deducted) || 0)
  );

  const submitSalaryForm = (e: React.FormEvent) => {
    e.preventDefault();
    const base = round2(Number(salForm.Base_Amount) || 0);
    const bonus = round2(Number(salForm.Bonus) || 0);
    const advDed = round2(Number(salForm.Advance_Deducted) || 0);
    if (!salForm.Employee_ID) {
      setSalError('Select an employee.');
      return;
    }
    if (base < 0 || bonus < 0 || advDed < 0) {
      setSalError('Salary values cannot be negative.');
      return;
    }
    if (base + bonus <= 0) {
      setSalError('Gross salary (Base + Bonus) must be greater than zero.');
      return;
    }
    if (advDed > selectedSalOutstanding + 0.001) {
      setSalError(
        `Advance deduction (${advDed.toLocaleString()}) exceeds outstanding advance (${selectedSalOutstanding.toLocaleString()}).`
      );
      return;
    }
    if (advDed > base + bonus) {
      setSalError('Advance deduction cannot exceed Gross Salary.');
      return;
    }
    if (
      salForm.Payment_Status === 'Paid' &&
      computedNetSalary > 0 &&
      !salForm.Payment_Account_ID
    ) {
      setSalError('Select a Cash/Bank payment account.');
      return;
    }
    const emp = empMap.get(salForm.Employee_ID);
    setSalModalOpen(false);
    onRequestProcessMonthlySalary({
      employeeId: salForm.Employee_ID,
      employeeName: emp?.Full_Name ?? salForm.Employee_ID,
      monthKey: salForm.Month_Key,
      baseAmount: base,
      bonus,
      advanceDeducted: advDed,
      netPaid: computedNetSalary,
      paymentStatus: salForm.Payment_Status,
      paymentAccountId: salForm.Payment_Account_ID,
      entryDate: salForm.Entry_Date,
    });
  };

  const togglePermField = (
    row: BmsPermission,
    field:
      | 'Can_View'
      | 'Can_Create'
      | 'Can_Edit'
      | 'Can_Edit_Locked'
      | 'Can_Approve'
      | 'Scope_All_Stores'
  ) => {
    const key = `${row.Role_ID}__${row.Module}`;
    setPermDrafts((prev) => ({
      ...prev,
      [key]: {
        ...row,
        [field]: !row[field],
      },
    }));
  };

  const activeStaffCount = phase9Dataset.employees.filter(
    (e) => e.Status === 'Active'
  ).length;
  const onLeaveCount = phase9Dataset.employees.filter(
    (e) => e.Status === 'On Leave'
  ).length;
  const todayPresentCount = phase9Dataset.attendance.filter(
    (a) => a.Date.slice(0, 10) === todayStr && (a.Status === 'Present' || a.Status === 'Late')
  ).length;

  return (
    <div className="space-y-6">
      {/* Header + Active Operator Identification Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Employee Management, Roles &amp; Payroll
              </h2>
              <p className="text-xs text-slate-500">
                Staff profiles, individual Google logins, store isolation, configurable RBAC, attendance, salary advances &amp; activity logs
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => openAttendanceModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              Log Attendance
            </button>
            <button
              type="button"
              onClick={openAdvanceModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Wallet className="w-3.5 h-3.5" />
              Issue Advance
            </button>
            <button
              type="button"
              onClick={openNewEmployeeModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Employee
            </button>
          </div>
        </div>

        {/* Individual Login Identification strip */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold text-slate-800">Signed-in Operator:</span>
            <span className="font-mono text-slate-900">{userEmail}</span>
            <span className="px-2 py-0.5 rounded-md border border-slate-200 bg-white font-mono text-slate-700">
              {operatorCtx.employee
                ? `${operatorCtx.employee.Employee_ID} · ${operatorCtx.employee.Full_Name}`
                : 'Unregistered Email'}
            </span>
            <span className="px-2 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 font-medium text-emerald-800">
              {operatorCtx.roleNames.length > 0
                ? operatorCtx.roleNames.join(', ')
                : 'No Active Role'}
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono text-slate-600">
            <span>
              Store Scope:{' '}
              <strong className="text-slate-900">
                {operatorCtx.scopeAllStores
                  ? 'All Stores'
                  : operatorCtx.activeStoreId || 'None'}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* 6-Metric Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Active Employees</div>
          <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
            {activeStaffCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            of {phase9Dataset.employees.length} total profiles
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">On Leave</div>
          <div className="mt-1 text-xl font-bold text-amber-700 font-mono tabular-nums">
            {onLeaveCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Current employee status</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Checked In Today</div>
          <div className="mt-1 text-xl font-bold text-emerald-700 font-mono tabular-nums">
            {todayPresentCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">{todayStr}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">Outstanding Advances</div>
          <div className="mt-1 text-xl font-bold text-sky-800 font-mono tabular-nums">
            {totalOutstandingAdvances.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Recoverable from payroll</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">
            Payroll Paid ({monthFilter})
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
            {monthSalariesPaidTotal.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Net cash disbursed</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-medium text-slate-500">RBAC Roles</div>
          <div className="mt-1 text-xl font-bold text-slate-900 font-mono tabular-nums">
            {phase9Dataset.roles.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {phase9Dataset.permissions.length} permission rules
          </div>
        </div>
      </div>

      {/* Subview Switcher & Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              {id: 'directory', label: 'Staff Directory', icon: Users},
              {id: 'permissions', label: 'Roles & Security Filters', icon: ShieldCheck},
              {id: 'attendance', label: 'Attendance & Leave', icon: CalendarCheck},
              {id: 'salaries', label: 'Salaries & Advances', icon: Wallet},
              {id: 'activity', label: 'Activity History', icon: Activity},
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subView === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, email, ID..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <select
            value={storeFilter}
            onChange={(e) => setStoreFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            aria-label="Filter by store"
          >
            <option value="ALL">All Stores</option>
            {stores.map((s) => (
              <option key={s.Store_ID} value={s.Store_ID}>
                {s.Store_ID} · {s.Store_Name}
              </option>
            ))}
          </select>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            aria-label="Filter by role"
          >
            <option value="ALL">All Roles</option>
            {phase9Dataset.roles.map((r) => (
              <option key={r.Role_ID} value={r.Role_ID}>
                {r.Role_Name}
              </option>
            ))}
          </select>
          <input
            type="month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
            aria-label="Filter month"
          />
        </div>
      </div>

      {/* Subview 1: Staff Directory */}
      {subView === 'directory' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">Login Identification</th>
                  <th className="px-4 py-3 font-semibold">Store &amp; Roles</th>
                  <th className="px-4 py-3 font-semibold text-right">Base Salary</th>
                  <th className="px-4 py-3 font-semibold text-right">Advance Bal</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No employees match your current filter.
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((emp) => {
                    const user = phase9Dataset.users.find(
                      (u) => u.Employee_ID === emp.Employee_ID
                    );
                    const extraRoles = user
                      ? phase9Dataset.userRoles.filter(
                          (ur) => ur.User_ID === user.User_ID && ur.Is_Active
                        )
                      : [];
                    const advBal = outstandingAdvanceByEmp.get(emp.Employee_ID) ?? 0;
                    const primaryStore = storeMap.get(emp.Primary_Store_ID);
                    const primaryRole = roleMap.get(emp.Role_ID);
                    return (
                      <tr key={emp.Employee_ID} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">
                            {emp.Full_Name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {emp.Employee_ID} · Joined {emp.Join_Date || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-slate-800">{emp.Email}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {emp.Phone} · User: {user?.User_ID || 'Not linked'} (
                            {user?.Is_Active ? 'Login Enabled' : 'Disabled'})
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">
                            {emp.Primary_Store_ID}
                            {primaryStore ? ` — ${primaryStore.Store_Name}` : ''}
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            <span className="px-1.5 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700">
                              {primaryRole?.Role_Name ?? emp.Role_ID}
                            </span>
                            {extraRoles
                              .filter((ur) => ur.Role_ID !== emp.Role_ID || ur.Store_ID !== emp.Primary_Store_ID)
                              .map((ur) => (
                                <span
                                  key={ur.User_Role_ID}
                                  className="px-1.5 py-0.5 rounded-md border border-emerald-200 bg-emerald-50 text-[11px] text-emerald-800"
                                >
                                  +{roleMap.get(ur.Role_ID)?.Role_Name ?? ur.Role_ID}
                                  {ur.Store_ID ? ` (${ur.Store_ID})` : ' (All)'}
                                </span>
                              ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {emp.Base_Salary.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <span className={advBal > 0 ? 'font-semibold text-sky-800' : 'text-slate-400'}>
                            {advBal.toLocaleString()}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${statusBadgeStyle(
                              emp.Status
                            )}`}
                          >
                            {emp.Status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditEmployeeModal(emp)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setAssignModalEmp(emp);
                                setAssignForm({
                                  Role_ID: emp.Role_ID,
                                  Store_ID: emp.Primary_Store_ID,
                                  Is_Active: true,
                                  Set_As_Active_Store: false,
                                });
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              Role/Store
                            </button>
                            <button
                              type="button"
                              onClick={() => openAttendanceModal(emp)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              Attendance
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setStatusModalEmp(emp);
                                setNextEmpStatus(
                                  emp.Status === 'Inactive' ? 'Active' : 'Inactive'
                                );
                                setStatusReason('');
                                setStatusError('');
                              }}
                              className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              {emp.Status === 'Inactive' ? 'Reactivate' : 'Status'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Subview 2: Configurable Roles, Permissions Matrix & AppSheet Security Filters */}
      {subView === 'permissions' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Configurable Role Permissions Matrix
                </h3>
                <p className="text-xs text-slate-500">
                  Select a role and customize module capabilities &amp; store scope. Every rule change writes an Audit_Logs diff.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                  aria-label="Select Role to Configure"
                >
                  {phase9Dataset.roles.map((r) => (
                    <option key={r.Role_ID} value={r.Role_ID}>
                      {r.Role_Name} ({r.Role_ID})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={permReason}
                  onChange={(e) => setPermReason(e.target.value)}
                  placeholder="Optional change reason..."
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-52"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Module</th>
                    <th className="px-3 py-2.5 font-semibold text-center">View</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Create</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Edit</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Edit Locked</th>
                    <th className="px-3 py-2.5 font-semibold text-center">Approve</th>
                    <th className="px-3 py-2.5 font-semibold text-center">All Stores</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rolePermissionsRows.map((row) => {
                    const roleName = roleMap.get(row.Role_ID)?.Role_Name ?? row.Role_ID;
                    const draftKey = `${row.Role_ID}__${row.Module}`;
                    const isDirty = Boolean(permDrafts[draftKey]);
                    return (
                      <tr key={row.Module} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-medium text-slate-900">
                          {row.Module}
                        </td>
                        {(
                          [
                            'Can_View',
                            'Can_Create',
                            'Can_Edit',
                            'Can_Edit_Locked',
                            'Can_Approve',
                            'Scope_All_Stores',
                          ] as const
                        ).map((field) => (
                          <td key={field} className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={row[field]}
                              onChange={() => togglePermField(row, field)}
                              className="w-4 h-4 accent-emerald-700 cursor-pointer"
                              aria-label={`${roleName} ${row.Module} ${field}`}
                            />
                          </td>
                        ))}
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onRequestSavePermission({
                                permissionId: row.Permission_ID || undefined,
                                rowNumber: row.rowNumber || undefined,
                                roleId: row.Role_ID,
                                roleName,
                                module: row.Module,
                                canView: row.Can_View,
                                canCreate: row.Can_Create,
                                canEdit: row.Can_Edit,
                                canEditLocked: row.Can_Edit_Locked,
                                canApprove: row.Can_Approve,
                                scopeAllStores: row.Scope_All_Stores,
                                reason: permReason.trim() || `${roleName} ${row.Module} rule saved`,
                              })
                            }
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md border ${
                              isDirty
                                ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            Save Row
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* AppSheet Security Filter Inspector & Live USEREMAIL() Simulator */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  AppSheet Security Filter Simulator &amp; Server Auth Preview
                </h3>
                <p className="text-xs text-slate-500">
                  Test how USEREMAIL() resolves store isolation and table visibility for any employee login.
                </p>
              </div>
              <select
                value={simulatedEmail}
                onChange={(e) => setSimulatedEmail(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                aria-label="Simulate Login Email"
              >
                {phase9Dataset.users.map((u) => (
                  <option key={u.User_ID} value={u.Login_Email}>
                    {u.Login_Email} ({u.Active_Store_ID})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                <div className="font-semibold text-slate-800">Effective Operator Context</div>
                <div className="font-mono text-slate-700">
                  Email: {simulatedCtx.email} · Active: {simulatedCtx.isActive ? 'TRUE' : 'FALSE'}
                </div>
                <div className="font-mono text-slate-700">
                  Roles: {simulatedCtx.roleNames.join(', ') || 'None'} · Store:{' '}
                  {simulatedCtx.activeStoreId || '—'}
                </div>
                <div className="text-slate-600">
                  Viewable Modules:{' '}
                  {PERMISSION_MODULES.filter(
                    (m) => simulatedCtx.moduleCaps[m]?.Can_View
                  ).join(', ') || 'None'}
                </div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1.5">
                <div className="font-semibold text-slate-800">
                  Live Store-Isolation Evaluation
                </div>
                <div className="text-slate-700">
                  Orders Visible:{' '}
                  <strong className="font-mono">
                    {simulatedCtx.moduleCaps.Orders?.Scope_All_Stores
                      ? 'All Stores'
                      : `${simulatedCtx.activeStoreId} only`}
                  </strong>
                </div>
                <div className="text-slate-700">
                  Accounting &amp; Journal Access:{' '}
                  <strong className="font-mono">
                    {simulatedCtx.moduleCaps.Accounting?.Can_View ? 'Allowed' : 'Hidden'}
                  </strong>
                </div>
                <div className="text-slate-700">
                  Locked Post-Dispatch Order Edit:{' '}
                  <strong className="font-mono">
                    {simulatedCtx.moduleCaps.Orders?.Can_Edit_Locked ? 'Permitted' : 'Blocked'}
                  </strong>
                </div>
              </div>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {APPSHEET_SECURITY_FILTER_SPECS.map((spec) => (
                <div key={spec.table} className="p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {spec.table}
                    </span>
                    <span className="text-[11px] text-slate-500">{spec.ruleSummary}</span>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 font-mono text-[11px] text-slate-700 overflow-x-auto">
                    {spec.appSheetFormula}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Subview 3: Attendance & Leave */}
      {subView === 'attendance' && (
        <div className="space-y-5">
          {/* Monthly Rollup per Employee */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-900">
                Monthly Attendance &amp; Leave Summary ({monthFilter})
              </div>
              <button
                type="button"
                onClick={() => openAttendanceModal()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Record Attendance / Leave
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Employee</th>
                    <th className="px-4 py-2.5 font-semibold">Store</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Present</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Late</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Half Day</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Leave</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Absent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.map((emp) => {
                    const counts = attendanceSummaryByEmp.get(emp.Employee_ID) ?? {
                      Present: 0,
                      Late: 0,
                      HalfDay: 0,
                      Leave: 0,
                      Absent: 0,
                    };
                    return (
                      <tr key={emp.Employee_ID} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          {emp.Full_Name}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600">
                          {emp.Primary_Store_ID}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                          {counts.Present}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-700">
                          {counts.Late}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-700">
                          {counts.HalfDay}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-amber-800">
                          {counts.Leave}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700">
                          {counts.Absent}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Daily Attendance Register */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-xs font-semibold text-slate-900">
              Attendance &amp; Leave Logs ({filteredAttendance.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Date</th>
                    <th className="px-4 py-2.5 font-semibold">Employee</th>
                    <th className="px-4 py-2.5 font-semibold">Store</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Check In / Out</th>
                    <th className="px-4 py-2.5 font-semibold">Notes</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAttendance.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                        No attendance logs for {monthFilter}.
                      </td>
                    </tr>
                  ) : (
                    filteredAttendance.map((att) => {
                      const emp = empMap.get(att.Employee_ID);
                      return (
                        <tr key={att.Attendance_ID} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono text-slate-900">
                            {att.Date}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {emp?.Full_Name ?? att.Employee_ID}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {att.Store_ID}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${statusBadgeStyle(
                                att.Status
                              )}`}
                            >
                              {att.Status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-700">
                            {att.Check_In || '—'} → {att.Check_Out || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {att.Notes || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => openAttendanceModal(emp, att)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Subview 4: Salaries & Advances */}
      {subView === 'salaries' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Payroll &amp; Salary Advances Ledger
              </h3>
              <p className="text-xs text-slate-500">
                Advances debit 2100 Salaries &amp; Advances Payable; monthly payroll records 6030 Salary Expense and recovers open advances automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openAdvanceModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Issue Salary Advance
              </button>
              <button
                type="button"
                onClick={openSalaryModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                <Check className="w-3.5 h-3.5" />
                Process Monthly Salary
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Salary ID</th>
                    <th className="px-4 py-2.5 font-semibold">Employee</th>
                    <th className="px-4 py-2.5 font-semibold">Month</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Base</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Bonus</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Adv Deducted</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Net Amount</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Journal</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSalaries.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-slate-500">
                        No salary or advance transactions recorded for {monthFilter}.
                      </td>
                    </tr>
                  ) : (
                    filteredSalaries.map((sal) => {
                      const emp = empMap.get(sal.Employee_ID);
                      return (
                        <tr key={sal.Salary_ID} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono text-slate-700">
                            {sal.Salary_ID}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {emp?.Full_Name ?? sal.Employee_ID}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-700">
                            {sal.Month_Key}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {sal.Base_Amount.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                            {sal.Bonus.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-sky-800">
                            {sal.Advance_Deducted.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {sal.Net_Paid.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-medium ${statusBadgeStyle(
                                sal.Payment_Status
                              )}`}
                            >
                              {sal.Payment_Status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                            {sal.Journal_ID || '—'}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {sal.Payment_Status === 'Pending' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setPayPendingSal(sal);
                                  setPayPendingAcc(activeCashBankDefault);
                                  setPayPendingDate(todayStr);
                                }}
                                className="px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
                              >
                                Pay Pending
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {sal.Paid_At ? sal.Paid_At.slice(0, 10) : 'Settled'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Subview 5: Unified Employee Activity History */}
      {subView === 'activity' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Employee Activity History
              </h3>
              <p className="text-xs text-slate-500">
                Aggregated actions across Audit_Logs, Orders (Salesperson), Stock_Movements, and Expenses.
              </p>
            </div>
            <select
              value={selectedActivityEmpId}
              onChange={(e) => setSelectedActivityEmpId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              aria-label="Filter activity by employee"
            >
              <option value="ALL">All Employees</option>
              {phase9Dataset.employees.map((emp) => (
                <option key={emp.Employee_ID} value={emp.Employee_ID}>
                  {emp.Full_Name} ({emp.Email})
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Timestamp</th>
                  <th className="px-4 py-2.5 font-semibold">Actor</th>
                  <th className="px-4 py-2.5 font-semibold">Source</th>
                  <th className="px-4 py-2.5 font-semibold">Entity</th>
                  <th className="px-4 py-2.5 font-semibold">Action</th>
                  <th className="px-4 py-2.5 font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activityTimeline.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No recorded activity matches the selected filters.
                    </td>
                  </tr>
                ) : (
                  activityTimeline.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {item.timestamp.replace('T', ' ').slice(0, 19)}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-700">
                        {item.actor}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700">
                          {item.source}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-800">
                        {item.entity}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-emerald-800">
                        {item.action}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{item.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal 1: Add / Edit Employee */}
      {empModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitEmployeeForm}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingEmployee ? `Edit ${editingEmployee.Full_Name}` : 'Add New Employee'}
              </h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {empFormError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {empFormError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={empForm.Full_Name}
                    onChange={(e) => setEmpForm({...empForm, Full_Name: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={empForm.Phone}
                    onChange={(e) => setEmpForm({...empForm, Phone: e.target.value})}
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Google Login Email (used for AppSheet USEREMAIL() &amp; AuthGuard)
                </label>
                <input
                  type="email"
                  value={empForm.Email}
                  onChange={(e) => setEmpForm({...empForm, Email: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  required
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Primary Store</label>
                  <select
                    value={empForm.Primary_Store_ID}
                    onChange={(e) =>
                      setEmpForm({...empForm, Primary_Store_ID: e.target.value})
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {stores.map((s) => (
                      <option key={s.Store_ID} value={s.Store_ID}>
                        {s.Store_ID} · {s.Store_Name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Primary Role</label>
                  <select
                    value={empForm.Role_ID}
                    onChange={(e) => setEmpForm({...empForm, Role_ID: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {phase9Dataset.roles.map((r) => (
                      <option key={r.Role_ID} value={r.Role_ID}>
                        {r.Role_Name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Base Salary</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={empForm.Base_Salary}
                    onChange={(e) => setEmpForm({...empForm, Base_Salary: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Join Date</label>
                  <input
                    type="date"
                    value={empForm.Join_Date}
                    onChange={(e) => setEmpForm({...empForm, Join_Date: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={empForm.Status}
                    onChange={(e) => setEmpForm({...empForm, Status: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {EMPLOYEE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                {editingEmployee ? 'Review Update' : 'Review Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Change Employee Status / Deactivate */}
      {statusModalEmp && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (nextEmpStatus === 'Inactive' && !statusReason.trim()) {
                setStatusError('Reason is required when deactivating an employee.');
                return;
              }
              const target = statusModalEmp;
              setStatusModalEmp(null);
              onRequestSetEmployeeStatus({
                employeeId: target.Employee_ID,
                fullName: target.Full_Name,
                nextStatus: nextEmpStatus,
                reason: statusReason.trim(),
              });
            }}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Change Status — {statusModalEmp.Full_Name}
              </h3>
              <button
                type="button"
                onClick={() => setStatusModalEmp(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {statusError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {statusError}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">New Status</label>
                <select
                  value={nextEmpStatus}
                  onChange={(e) =>
                    setNextEmpStatus(e.target.value as 'Active' | 'On Leave' | 'Inactive')
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {EMPLOYEE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Audit Reason {nextEmpStatus === 'Inactive' ? '(Required)' : '(Optional)'}
                </label>
                <input
                  type="text"
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStatusModalEmp(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg"
              >
                Review Status Change
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: Assign Extra Role / Reassign Active Store */}
      {assignModalEmp && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const target = assignModalEmp;
              setAssignModalEmp(null);
              onRequestAssignUserRole({
                employeeId: target.Employee_ID,
                fullName: target.Full_Name,
                roleId: assignForm.Role_ID,
                roleName: roleMap.get(assignForm.Role_ID)?.Role_Name ?? assignForm.Role_ID,
                storeId: assignForm.Store_ID,
                isActive: assignForm.Is_Active,
                setAsActiveStore: assignForm.Set_As_Active_Store,
              });
            }}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Assign Role &amp; Store — {assignModalEmp.Full_Name}
              </h3>
              <button
                type="button"
                onClick={() => setAssignModalEmp(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Role</label>
                <select
                  value={assignForm.Role_ID}
                  onChange={(e) => setAssignForm({...assignForm, Role_ID: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {phase9Dataset.roles.map((r) => (
                    <option key={r.Role_ID} value={r.Role_ID}>
                      {r.Role_Name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Store Scope Override
                </label>
                <select
                  value={assignForm.Store_ID}
                  onChange={(e) => setAssignForm({...assignForm, Store_ID: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">All Stores (Role Default)</option>
                  {stores.map((s) => (
                    <option key={s.Store_ID} value={s.Store_ID}>
                      {s.Store_ID} · {s.Store_Name}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={assignForm.Is_Active}
                  onChange={(e) => setAssignForm({...assignForm, Is_Active: e.target.checked})}
                  className="w-4 h-4 accent-emerald-700"
                />
                Role Assignment Active
              </label>
              {assignForm.Store_ID && (
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={assignForm.Set_As_Active_Store}
                    onChange={(e) =>
                      setAssignForm({...assignForm, Set_As_Active_Store: e.target.checked})
                    }
                    className="w-4 h-4 accent-emerald-700"
                  />
                  Also switch employee Primary / Active Store to {assignForm.Store_ID}
                </label>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignModalEmp(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg"
              >
                Review Assignment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 4: Attendance & Leave */}
      {attModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitAttendanceForm}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                {editingAttendance ? 'Edit Attendance Record' : 'Log Attendance / Leave'}
              </h3>
              <button
                type="button"
                onClick={() => setAttModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {attError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {attError}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Employee</label>
                <select
                  value={attForm.Employee_ID}
                  disabled={Boolean(editingAttendance)}
                  onChange={(e) => {
                    const emp = empMap.get(e.target.value);
                    setAttForm({
                      ...attForm,
                      Employee_ID: e.target.value,
                      Store_ID: emp?.Primary_Store_ID || attForm.Store_ID,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {phase9Dataset.employees
                    .filter((e) => e.Status !== 'Inactive')
                    .map((emp) => (
                      <option key={emp.Employee_ID} value={emp.Employee_ID}>
                        {emp.Full_Name} ({emp.Primary_Store_ID})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={attForm.Date}
                    disabled={Boolean(editingAttendance)}
                    onChange={(e) => setAttForm({...attForm, Date: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Store</label>
                  <select
                    value={attForm.Store_ID}
                    onChange={(e) => setAttForm({...attForm, Store_ID: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {stores.map((s) => (
                      <option key={s.Store_ID} value={s.Store_ID}>
                        {s.Store_ID} · {s.Store_Name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={attForm.Status}
                  onChange={(e) => setAttForm({...attForm, Status: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {ATTENDANCE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Check In</label>
                  <input
                    type="text"
                    value={attForm.Check_In}
                    onChange={(e) => setAttForm({...attForm, Check_In: e.target.value})}
                    placeholder="10:00"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Check Out</label>
                  <input
                    type="text"
                    value={attForm.Check_Out}
                    onChange={(e) => setAttForm({...attForm, Check_Out: e.target.value})}
                    placeholder="20:00"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={attForm.Notes}
                  onChange={(e) => setAttForm({...attForm, Notes: e.target.value})}
                  placeholder="Optional shift or leave reason..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAttModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg"
              >
                Review Attendance
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 5: Issue Salary Advance */}
      {advModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitAdvanceForm}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Issue Salary Advance</h3>
              <button
                type="button"
                onClick={() => setAdvModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {advError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {advError}
                </div>
              )}
              <div>
                <label className="block font-medium text-slate-700 mb-1">Employee</label>
                <select
                  value={advForm.Employee_ID}
                  onChange={(e) => setAdvForm({...advForm, Employee_ID: e.target.value})}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {phase9Dataset.employees
                    .filter((e) => e.Status !== 'Inactive')
                    .map((emp) => (
                      <option key={emp.Employee_ID} value={emp.Employee_ID}>
                        {emp.Full_Name} (Open Adv:{' '}
                        {(outstandingAdvanceByEmp.get(emp.Employee_ID) ?? 0).toLocaleString()})
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Advance Amount</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={advForm.Amount}
                    onChange={(e) => setAdvForm({...advForm, Amount: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Payroll Month</label>
                  <input
                    type="month"
                    value={advForm.Month_Key}
                    onChange={(e) => setAdvForm({...advForm, Month_Key: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Paid From</label>
                  <select
                    value={advForm.Payment_Account_ID}
                    onChange={(e) =>
                      setAdvForm({...advForm, Payment_Account_ID: e.target.value})
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {cashBankAccounts.map((a) => (
                      <option key={a.Account_ID} value={a.Account_ID}>
                        {a.Account_Code} · {a.Account_Name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Entry Date</label>
                  <input
                    type="date"
                    value={advForm.Entry_Date}
                    onChange={(e) => setAdvForm({...advForm, Entry_Date: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={advForm.Notes}
                  onChange={(e) => setAdvForm({...advForm, Notes: e.target.value})}
                  placeholder="Reason or note for salary advance..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdvModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg"
              >
                Review Advance
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 6: Process Monthly Salary */}
      {salModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submitSalaryForm}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Process Monthly Payroll
              </h3>
              <button
                type="button"
                onClick={() => setSalModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {salError && (
                <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800">
                  {salError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Employee</label>
                  <select
                    value={salForm.Employee_ID}
                    onChange={(e) => {
                      const emp = empMap.get(e.target.value);
                      const outAdv = outstandingAdvanceByEmp.get(e.target.value) ?? 0;
                      const base = emp?.Base_Salary ?? 0;
                      setSalForm({
                        ...salForm,
                        Employee_ID: e.target.value,
                        Base_Amount: String(base),
                        Advance_Deducted: String(Math.min(outAdv, base)),
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {phase9Dataset.employees.map((emp) => (
                      <option key={emp.Employee_ID} value={emp.Employee_ID}>
                        {emp.Full_Name} ({emp.Primary_Store_ID})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Month Key</label>
                  <input
                    type="month"
                    value={salForm.Month_Key}
                    onChange={(e) => setSalForm({...salForm, Month_Key: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
                <span className="text-slate-600">Outstanding Salary Advance Balance:</span>
                <span className="font-mono font-semibold text-sky-800 tabular-nums">
                  {selectedSalOutstanding.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Base Salary</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={salForm.Base_Amount}
                    onChange={(e) => setSalForm({...salForm, Base_Amount: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Bonus</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={salForm.Bonus}
                    onChange={(e) => setSalForm({...salForm, Bonus: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Advance Deducted
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={salForm.Advance_Deducted}
                    onChange={(e) =>
                      setSalForm({...salForm, Advance_Deducted: e.target.value})
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={salForm.Payment_Status}
                    onChange={(e) =>
                      setSalForm({
                        ...salForm,
                        Payment_Status: e.target.value as 'Pending' | 'Paid',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Paid">Paid Immediately</option>
                    <option value="Pending">Pending (Accrue Payable)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Payment Account
                  </label>
                  <select
                    value={salForm.Payment_Account_ID}
                    disabled={salForm.Payment_Status === 'Pending'}
                    onChange={(e) =>
                      setSalForm({...salForm, Payment_Account_ID: e.target.value})
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:opacity-50"
                  >
                    {cashBankAccounts.map((a) => (
                      <option key={a.Account_ID} value={a.Account_ID}>
                        {a.Account_Code} · {a.Account_Name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Entry Date</label>
                  <input
                    type="date"
                    value={salForm.Entry_Date}
                    onChange={(e) => setSalForm({...salForm, Entry_Date: e.target.value})}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between">
                <span className="font-medium text-emerald-900">Net Payable to Employee</span>
                <span className="text-base font-bold font-mono tabular-nums text-emerald-800">
                  {computedNetSalary.toLocaleString()}
                </span>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSalModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg"
              >
                Review Payroll
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 7: Settle Pending Salary */}
      {payPendingSal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const target = payPendingSal;
              setPayPendingSal(null);
              onRequestPayPendingSalary({
                salaryId: target.Salary_ID,
                employeeName: empMap.get(target.Employee_ID)?.Full_Name ?? target.Employee_ID,
                monthKey: target.Month_Key,
                netPaid: target.Net_Paid,
                paymentAccountId: payPendingAcc,
                entryDate: payPendingDate,
              });
            }}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Pay Pending Salary {payPendingSal.Salary_ID}
              </h3>
              <button
                type="button"
                onClick={() => setPayPendingSal(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex justify-between">
                <span>Net Payable Amount</span>
                <span className="font-mono font-bold tabular-nums">
                  {payPendingSal.Net_Paid.toLocaleString()}
                </span>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Payment Account</label>
                <select
                  value={payPendingAcc}
                  onChange={(e) => setPayPendingAcc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {cashBankAccounts.map((a) => (
                    <option key={a.Account_ID} value={a.Account_ID}>
                      {a.Account_Code} · {a.Account_Name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Settlement Date</label>
                <input
                  type="date"
                  value={payPendingDate}
                  onChange={(e) => setPayPendingDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayPendingSal(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg"
              >
                Review Settlement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
