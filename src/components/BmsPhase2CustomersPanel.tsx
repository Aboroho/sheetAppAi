import React, {useMemo, useState} from 'react';
import {
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import {
  generateBmsId,
  normalizePhone,
  type BmsCustomer,
  type BmsPhase2Dataset,
} from '../lib/bmsPhase2Sheets';

interface BmsPhase2CustomersPanelProps {
  dataset: BmsPhase2Dataset;
  isLoading: boolean;
  onRefresh: () => void;
  onRequestSaveCustomer: (
    isEdit: boolean,
    customerName: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
}

export const BmsPhase2CustomersPanel: React.FC<BmsPhase2CustomersPanelProps> = ({
  dataset,
  isLoading,
  onRefresh,
  onRequestSaveCustomer,
}) => {
  const [phoneSearch, setPhoneSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    null
  );
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);

  const [customerForm, setCustomerForm] = useState<{
    isOpen: boolean;
    editing: BmsCustomer | null;
    Customer_Name: string;
    Phone: string;
    Alt_Phone: string;
    Address: string;
    District: string;
    Area: string;
    Notes: string;
    error: string | null;
  }>({
    isOpen: false,
    editing: null,
    Customer_Name: '',
    Phone: '',
    Alt_Phone: '',
    Address: '',
    District: 'Dhaka',
    Area: '',
    Notes: '',
    error: null,
  });

  const ordersByCustomer = useMemo(() => {
    const map = new Map<string, typeof dataset.orders>();
    for (const o of dataset.orders) {
      const list = map.get(o.Customer_ID) ?? [];
      list.push(o);
      map.set(o.Customer_ID, list);
    }
    return map;
  }, [dataset.orders]);

  const filteredCustomers = useMemo(() => {
    const rawQ = phoneSearch.trim().toLowerCase();
    const normQ = normalizePhone(phoneSearch);
    if (!rawQ) return dataset.customers;

    return dataset.customers.filter((c) => {
      const cPhone = normalizePhone(c.Phone);
      const cAlt = normalizePhone(c.Alt_Phone);
      return (
        c.Customer_Name.toLowerCase().includes(rawQ) ||
        c.District.toLowerCase().includes(rawQ) ||
        c.Area.toLowerCase().includes(rawQ) ||
        (normQ && (cPhone.includes(normQ) || cAlt.includes(normQ)))
      );
    });
  }, [dataset.customers, phoneSearch]);

  const selectedCustomer = useMemo(
    () =>
      dataset.customers.find((c) => c.Customer_ID === selectedCustomerId) ??
      null,
    [dataset.customers, selectedCustomerId]
  );

  const selectedCustomerOrders = useMemo(
    () =>
      selectedCustomer
        ? ordersByCustomer.get(selectedCustomer.Customer_ID) ?? []
        : [],
    [selectedCustomer, ordersByCustomer]
  );

  const handlePhoneLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setLookupMessage(null);
    const norm = normalizePhone(phoneSearch);
    if (!norm) return;

    const exact = dataset.customers.find(
      (c) =>
        normalizePhone(c.Phone) === norm ||
        (c.Alt_Phone && normalizePhone(c.Alt_Phone) === norm)
    );
    if (exact) {
      setSelectedCustomerId(exact.Customer_ID);
      setLookupMessage(
        `Matched existing customer: ${exact.Customer_Name} (${exact.Phone})`
      );
    } else {
      setLookupMessage(
        `No customer found for "${norm}". You can create a new customer profile with this number.`
      );
    }
  };

  const openCreateCustomer = (prefillPhone = '') => {
    setCustomerForm({
      isOpen: true,
      editing: null,
      Customer_Name: '',
      Phone: prefillPhone ? normalizePhone(prefillPhone) : '',
      Alt_Phone: '',
      Address: '',
      District: 'Dhaka',
      Area: '',
      Notes: '',
      error: null,
    });
  };

  const openEditCustomer = (c: BmsCustomer) => {
    setCustomerForm({
      isOpen: true,
      editing: c,
      Customer_Name: c.Customer_Name,
      Phone: c.Phone,
      Alt_Phone: c.Alt_Phone,
      Address: c.Address,
      District: c.District,
      Area: c.Area,
      Notes: c.Notes,
      error: null,
    });
  };

  const handleSubmitCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customerForm.Customer_Name.trim();
    const phone = normalizePhone(customerForm.Phone);
    const altPhone = normalizePhone(customerForm.Alt_Phone);
    const address = customerForm.Address.trim();
    const district = customerForm.District.trim();
    const area = customerForm.Area.trim();

    if (!name) {
      setCustomerForm((prev) => ({
        ...prev,
        error: 'Customer Name is required.',
      }));
      return;
    }
    if (!phone || phone.length < 10) {
      setCustomerForm((prev) => ({
        ...prev,
        error: 'Enter a valid 11-digit phone number.',
      }));
      return;
    }
    if (!address || !district || !area) {
      setCustomerForm((prev) => ({
        ...prev,
        error: 'Address, District, and Area are all required.',
      }));
      return;
    }

    const dup = dataset.customers.find(
      (c) =>
        normalizePhone(c.Phone) === phone &&
        (!customerForm.editing ||
          c.Customer_ID !== customerForm.editing.Customer_ID)
    );
    if (dup) {
      setCustomerForm((prev) => ({
        ...prev,
        error: `Phone ${phone} is already registered to ${dup.Customer_Name} (${dup.Customer_ID}).`,
      }));
      return;
    }

    const editing = customerForm.editing;
    const values: Record<string, string> = {
      Customer_ID: editing ? editing.Customer_ID : generateBmsId('CUS'),
      Customer_Name: name,
      Phone: phone,
      Alt_Phone: altPhone,
      Address: address,
      District: district,
      Area: area,
      Notes: customerForm.Notes.trim(),
      Created_At: editing ? editing.Created_At : new Date().toISOString(),
    };

    setCustomerForm((prev) => ({...prev, isOpen: false, error: null}));
    onRequestSaveCustomer(Boolean(editing), name, values, editing?.rowNumber);
  };

  return (
    <div className="space-y-6">
      {/* Phone Lookup & Actions Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <form
            onSubmit={handlePhoneLookup}
            className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]"
          >
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={phoneSearch}
                onChange={(e) => setPhoneSearch(e.target.value)}
                placeholder="Lookup by phone (e.g. 017..., +88017...) or name..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              Identify by Phone
            </button>
          </form>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              aria-label="Refresh customers"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => openCreateCustomer(phoneSearch)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New Customer
            </button>
          </div>
        </div>

        {lookupMessage && (
          <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              {lookupMessage}
            </span>
            <button
              type="button"
              onClick={() => setLookupMessage(null)}
              className="text-slate-400 hover:text-slate-700"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Customers Directory + Order History Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div
          className={
            selectedCustomer
              ? 'xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden'
              : 'xl:col-span-12 bg-white border border-slate-200 rounded-xl overflow-hidden'
          }
        >
          {filteredCustomers.length === 0 ? (
            <div className="p-10 text-center">
              <div className="text-sm font-medium text-slate-900">
                No customer profiles found
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Add a customer profile to track phone numbers, delivery
                addresses, and order history.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="py-2.5 px-4 text-xs font-medium text-slate-500">
                      Customer
                    </th>
                    <th className="py-2.5 px-3 text-xs font-medium text-slate-500">
                      Phone
                    </th>
                    <th className="py-2.5 px-3 text-xs font-medium text-slate-500">
                      Location
                    </th>
                    <th className="py-2.5 px-3 text-right text-xs font-medium text-slate-500">
                      Orders
                    </th>
                    <th className="py-2.5 px-4 text-right text-xs font-medium text-slate-500">
                      Edit
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomers.map((c) => {
                    const count = (ordersByCustomer.get(c.Customer_ID) ?? [])
                      .length;
                    const active = c.Customer_ID === selectedCustomerId;
                    return (
                      <tr
                        key={c.Customer_ID}
                        onClick={() => setSelectedCustomerId(c.Customer_ID)}
                        className={`cursor-pointer transition-colors ${
                          active ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="text-sm font-medium text-slate-900">
                            {c.Customer_Name}
                          </div>
                          <div className="text-xs text-slate-400 font-mono">
                            {c.Customer_ID}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-mono tabular-nums text-slate-700">
                          <div>{c.Phone}</div>
                          {c.Alt_Phone && (
                            <div className="text-slate-400">{c.Alt_Phone}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600">
                          {c.Area} <span aria-hidden="true">·</span> {c.District}
                        </td>
                        <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-800">
                          {count}
                        </td>
                        <td
                          className="py-3 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openEditCustomer(c)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                            aria-label={`Edit ${c.Customer_Name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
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

        {selectedCustomer && (
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-mono text-slate-400">
                  {selectedCustomer.Customer_ID}
                </div>
                <h3 className="text-base font-semibold text-slate-900">
                  {selectedCustomer.Customer_Name}
                </h3>
                <div className="mt-1 text-xs text-slate-600 font-mono tabular-nums">
                  {selectedCustomer.Phone}
                  {selectedCustomer.Alt_Phone
                    ? ` · ${selectedCustomer.Alt_Phone}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
                aria-label="Close customer profile"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="space-y-1 text-xs">
                <div className="font-medium text-slate-500">
                  Delivery Address
                </div>
                <div className="text-sm text-slate-800">
                  {selectedCustomer.Address}
                </div>
                <div className="text-slate-500">
                  {selectedCustomer.Area} · {selectedCustomer.District}
                </div>
                {selectedCustomer.Notes && (
                  <div className="pt-2 text-slate-600">
                    Notes: {selectedCustomer.Notes}
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-700">
                    Order History
                  </h4>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {selectedCustomerOrders.length} orders
                  </span>
                </div>

                {selectedCustomerOrders.length === 0 ? (
                  <div className="border border-dashed border-slate-200 rounded-lg p-5 text-center text-xs text-slate-500">
                    No orders recorded for this customer yet.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {selectedCustomerOrders.map((o) => (
                      <div
                        key={o.Order_ID}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-medium text-slate-900">
                            {o.Order_ID}
                          </div>
                          <div className="text-slate-500">
                            {o.Order_Date.slice(0, 10)} · {o.Order_Source} ·{' '}
                            {o.Order_Status}
                          </div>
                        </div>
                        <div className="font-mono font-semibold tabular-nums text-slate-900 shrink-0">
                          {o.Grand_Total.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Customer Create/Edit Modal */}
      {customerForm.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {customerForm.editing ? 'Edit Customer' : 'New Customer'}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setCustomerForm((prev) => ({...prev, isOpen: false}))
                }
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitCustomer} className="p-6 space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={customerForm.Customer_Name}
                  onChange={(e) =>
                    setCustomerForm((prev) => ({
                      ...prev,
                      Customer_Name: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Primary Phone
                  </label>
                  <input
                    type="tel"
                    value={customerForm.Phone}
                    onChange={(e) =>
                      setCustomerForm((prev) => ({
                        ...prev,
                        Phone: e.target.value,
                      }))
                    }
                    placeholder="017XXXXXXXX"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Alternative Phone
                  </label>
                  <input
                    type="tel"
                    value={customerForm.Alt_Phone}
                    onChange={(e) =>
                      setCustomerForm((prev) => ({
                        ...prev,
                        Alt_Phone: e.target.value,
                      }))
                    }
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    District
                  </label>
                  <input
                    type="text"
                    value={customerForm.District}
                    onChange={(e) =>
                      setCustomerForm((prev) => ({
                        ...prev,
                        District: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Area / Zone
                  </label>
                  <input
                    type="text"
                    value={customerForm.Area}
                    onChange={(e) =>
                      setCustomerForm((prev) => ({
                        ...prev,
                        Area: e.target.value,
                      }))
                    }
                    placeholder="e.g. Dhanmondi, Mirpur"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Delivery Address
                </label>
                <textarea
                  rows={2}
                  value={customerForm.Address}
                  onChange={(e) =>
                    setCustomerForm((prev) => ({
                      ...prev,
                      Address: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Notes
                </label>
                <input
                  type="text"
                  value={customerForm.Notes}
                  onChange={(e) =>
                    setCustomerForm((prev) => ({
                      ...prev,
                      Notes: e.target.value,
                    }))
                  }
                  placeholder="Optional delivery or sizing notes"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {customerForm.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {customerForm.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setCustomerForm((prev) => ({...prev, isOpen: false}))
                  }
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                >
                  Review &amp; Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
