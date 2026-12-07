import React, {useMemo, useState} from 'react';
import {
  Ban,
  CheckCircle2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  generateBmsId,
  type BmsCategory,
  type BmsPhase2Dataset,
  type BmsProduct,
  type BmsVariant,
} from '../lib/bmsPhase2Sheets';

interface BmsPhase2CatalogPanelProps {
  dataset: BmsPhase2Dataset;
  isLoading: boolean;
  onRefresh: () => void;
  onRequestSaveProduct: (
    isEdit: boolean,
    productName: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
  onRequestSaveVariant: (
    isEdit: boolean,
    sku: string,
    values: Record<string, string>,
    rowNumber?: number
  ) => void;
  onRequestToggleProductActive: (
    product: BmsProduct,
    nextActive: boolean
  ) => void;
}

function isSafeImageUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export const BmsPhase2CatalogPanel: React.FC<BmsPhase2CatalogPanelProps> = ({
  dataset,
  isLoading,
  onRefresh,
  onRequestSaveProduct,
  onRequestSaveVariant,
  onRequestToggleProductActive,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Shoes' | 'Bags'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive' | 'all'>('active');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'variants' | 'purchases' | 'sales'>('variants');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Product Form Modal state
  const [productForm, setProductForm] = useState<{
    isOpen: boolean;
    editing: BmsProduct | null;
    Category_ID: string;
    Product_Name: string;
    Brand_Line: string;
    Default_Selling_Price: string;
    Image_URL: string;
    Description: string;
    Is_Active: boolean;
    error: string | null;
  }>({
    isOpen: false,
    editing: null,
    Category_ID: dataset.categories[0]?.Category_ID ?? 'CAT-HEELS',
    Product_Name: '',
    Brand_Line: '',
    Default_Selling_Price: '',
    Image_URL: '',
    Description: '',
    Is_Active: true,
    error: null,
  });

  // Variant Form Modal state
  const [variantForm, setVariantForm] = useState<{
    isOpen: boolean;
    editing: BmsVariant | null;
    product: BmsProduct | null;
    SKU: string;
    Color: string;
    Size: string;
    Selling_Price: string;
    Reorder_Level: string;
    Image_URL: string;
    Is_Active: boolean;
    error: string | null;
  }>({
    isOpen: false,
    editing: null,
    product: null,
    SKU: '',
    Color: '',
    Size: '',
    Selling_Price: '',
    Reorder_Level: '5',
    Image_URL: '',
    Is_Active: true,
    error: null,
  });

  const categoryMap = useMemo(() => {
    const map = new Map<string, BmsCategory>();
    for (const c of dataset.categories) map.set(c.Category_ID, c);
    return map;
  }, [dataset.categories]);

  const variantsByProduct = useMemo(() => {
    const map = new Map<string, BmsVariant[]>();
    for (const v of dataset.variants) {
      const list = map.get(v.Product_ID) ?? [];
      list.push(v);
      map.set(v.Product_ID, list);
    }
    return map;
  }, [dataset.variants]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataset.products.filter((p) => {
      const cat = categoryMap.get(p.Category_ID);
      if (typeFilter !== 'ALL' && cat?.Product_Type !== typeFilter) return false;
      if (statusFilter === 'active' && !p.Is_Active) return false;
      if (statusFilter === 'inactive' && p.Is_Active) return false;
      if (!q) return true;

      const pVariants = variantsByProduct.get(p.Product_ID) ?? [];
      return (
        p.Product_Name.toLowerCase().includes(q) ||
        p.Brand_Line.toLowerCase().includes(q) ||
        p.Product_ID.toLowerCase().includes(q) ||
        pVariants.some(
          (v) =>
            v.SKU.toLowerCase().includes(q) ||
            v.Color.toLowerCase().includes(q)
        )
      );
    });
  }, [
    dataset.products,
    categoryMap,
    variantsByProduct,
    typeFilter,
    statusFilter,
    searchQuery,
  ]);

  const selectedProduct = useMemo(
    () => dataset.products.find((p) => p.Product_ID === selectedProductId) ?? null,
    [dataset.products, selectedProductId]
  );

  const selectedCategory = selectedProduct
    ? categoryMap.get(selectedProduct.Category_ID) ?? null
    : null;

  const selectedVariants = useMemo(
    () =>
      selectedProduct
        ? variantsByProduct.get(selectedProduct.Product_ID) ?? []
        : [],
    [selectedProduct, variantsByProduct]
  );

  const selectedPurchaseHistory = useMemo(() => {
    const varIds = new Set(selectedVariants.map((v) => v.Variant_ID));
    return dataset.purchaseItems.filter((pi) => varIds.has(pi.Variant_ID));
  }, [dataset.purchaseItems, selectedVariants]);

  const selectedSalesHistory = useMemo(() => {
    if (!selectedProduct) return [];
    const varIds = new Set(selectedVariants.map((v) => v.Variant_ID));
    return dataset.orderItems.filter(
      (oi) =>
        oi.Product_ID === selectedProduct.Product_ID ||
        varIds.has(oi.Variant_ID)
    );
  }, [dataset.orderItems, selectedProduct, selectedVariants]);

  const openCreateProduct = () => {
    setProductForm({
      isOpen: true,
      editing: null,
      Category_ID:
        dataset.categories.find((c) => c.Is_Active)?.Category_ID ?? 'CAT-HEELS',
      Product_Name: '',
      Brand_Line: '',
      Default_Selling_Price: '',
      Image_URL: '',
      Description: '',
      Is_Active: true,
      error: null,
    });
  };

  const openEditProduct = (p: BmsProduct) => {
    setProductForm({
      isOpen: true,
      editing: p,
      Category_ID: p.Category_ID,
      Product_Name: p.Product_Name,
      Brand_Line: p.Brand_Line,
      Default_Selling_Price: String(p.Default_Selling_Price),
      Image_URL: p.Image_URL,
      Description: p.Description,
      Is_Active: p.Is_Active,
      error: null,
    });
  };

  const handleSubmitProductForm = (e: React.FormEvent) => {
    e.preventDefault();
    const name = productForm.Product_Name.trim();
    const price = Number(productForm.Default_Selling_Price);
    if (!name) {
      setProductForm((prev) => ({...prev, error: 'Product Name is required.'}));
      return;
    }
    if (Number.isNaN(price) || price < 0) {
      setProductForm((prev) => ({
        ...prev,
        error: 'Selling price must be 0 or greater.',
      }));
      return;
    }

    const editing = productForm.editing;
    const values: Record<string, string> = {
      Product_ID: editing ? editing.Product_ID : generateBmsId('PRD'),
      Category_ID: productForm.Category_ID,
      Product_Name: name,
      Brand_Line: productForm.Brand_Line.trim(),
      Default_Selling_Price: String(price),
      Image_URL: productForm.Image_URL.trim(),
      Description: productForm.Description.trim(),
      Is_Active: productForm.Is_Active ? 'TRUE' : 'FALSE',
      Has_Transactions: editing?.Has_Transactions ? 'TRUE' : 'FALSE',
      Created_At: editing ? editing.Created_At : new Date().toISOString(),
    };

    setProductForm((prev) => ({...prev, isOpen: false, error: null}));
    onRequestSaveProduct(Boolean(editing), name, values, editing?.rowNumber);
  };

  const openCreateVariant = (product: BmsProduct) => {
    const cat = categoryMap.get(product.Category_ID);
    const requiresSize = cat ? cat.Requires_Size : true;
    setVariantForm({
      isOpen: true,
      editing: null,
      product,
      SKU: '',
      Color: '',
      Size: requiresSize ? '' : 'One Size',
      Selling_Price: String(product.Default_Selling_Price || 0),
      Reorder_Level: '5',
      Image_URL: product.Image_URL || '',
      Is_Active: true,
      error: null,
    });
  };

  const openEditVariant = (product: BmsProduct, v: BmsVariant) => {
    setVariantForm({
      isOpen: true,
      editing: v,
      product,
      SKU: v.SKU,
      Color: v.Color,
      Size: v.Size,
      Selling_Price: String(v.Selling_Price),
      Reorder_Level: String(v.Reorder_Level),
      Image_URL: v.Image_URL,
      Is_Active: v.Is_Active,
      error: null,
    });
  };

  const handleSubmitVariantForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!variantForm.product) return;

    const cat = categoryMap.get(variantForm.product.Category_ID);
    const requiresSize = cat ? cat.Requires_Size : true;
    const sku = variantForm.SKU.trim().toUpperCase();
    const color = variantForm.Color.trim();
    const size = variantForm.Size.trim() || (!requiresSize ? 'One Size' : '');
    const price = Number(variantForm.Selling_Price);
    const reorder = Number(variantForm.Reorder_Level || 0);

    if (!sku) {
      setVariantForm((prev) => ({...prev, error: 'Unique SKU is required.'}));
      return;
    }
    if (!color) {
      setVariantForm((prev) => ({...prev, error: 'Color is required.'}));
      return;
    }
    if (requiresSize && !size) {
      setVariantForm((prev) => ({
        ...prev,
        error: `Size is required for ${cat?.Category_Name || 'Shoes'} variants.`,
      }));
      return;
    }
    if (Number.isNaN(price) || price < 0) {
      setVariantForm((prev) => ({
        ...prev,
        error: 'Selling price must be >= 0.',
      }));
      return;
    }

    const dup = dataset.variants.find(
      (v) =>
        v.SKU.trim().toUpperCase() === sku &&
        (!variantForm.editing || v.Variant_ID !== variantForm.editing.Variant_ID)
    );
    if (dup) {
      setVariantForm((prev) => ({
        ...prev,
        error: `SKU "${sku}" is already used by variant ${dup.Variant_ID}.`,
      }));
      return;
    }

    const editing = variantForm.editing;
    const values: Record<string, string> = {
      Variant_ID: editing ? editing.Variant_ID : generateBmsId('VAR'),
      Product_ID: variantForm.product.Product_ID,
      SKU: sku,
      Color: color,
      Size: size,
      Selling_Price: String(price),
      Weighted_Avg_Cost: editing ? String(editing.Weighted_Avg_Cost) : '0',
      Reorder_Level: String(reorder),
      Image_URL: variantForm.Image_URL.trim(),
      Is_Active: variantForm.Is_Active ? 'TRUE' : 'FALSE',
    };

    setVariantForm((prev) => ({...prev, isOpen: false, error: null}));
    onRequestSaveVariant(Boolean(editing), sku, values, editing?.rowNumber);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products, SKUs, or colors..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'Shoes', 'Bags'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'ALL' ? 'All Types' : t}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter product status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'active' | 'inactive' | 'all')
            }
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-600"
          >
            <option value="active">Active Products</option>
            <option value="inactive">Inactive Products</option>
            <option value="all">All Statuses</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="p-2 text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            aria-label="Refresh products"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={openCreateProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Product
          </button>
        </div>
      </div>

      {/* Product Grid + Detail Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div
          className={
            selectedProduct ? 'xl:col-span-5 space-y-3' : 'xl:col-span-12'
          }
        >
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-20 bg-white border border-slate-200 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
              <div className="text-sm font-medium text-slate-900">
                No products match your filters
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Add your first shoe or bag style to start building variants and
                store stock.
              </p>
              <button
                type="button"
                onClick={openCreateProduct}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Product
              </button>
            </div>
          ) : (
            <div
              className={
                selectedProduct
                  ? 'space-y-3'
                  : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
              }
            >
              {filteredProducts.map((p) => {
                const cat = categoryMap.get(p.Category_ID);
                const pVars = variantsByProduct.get(p.Product_ID) ?? [];
                const activeVars = pVars.filter((v) => v.Is_Active).length;
                const isSelected = p.Product_ID === selectedProductId;
                const showImg =
                  isSafeImageUrl(p.Image_URL) && !brokenImages[p.Product_ID];

                return (
                  <div
                    key={p.Product_ID}
                    onClick={() => setSelectedProductId(p.Product_ID)}
                    className={`bg-white border rounded-xl p-4 cursor-pointer transition-colors flex items-start gap-3.5 ${
                      isSelected
                        ? 'border-emerald-600 ring-1 ring-emerald-600'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {showImg ? (
                      <img
                        src={p.Image_URL}
                        alt={p.Product_Name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [p.Product_ID]: true,
                          }))
                        }
                        className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                        <ShoppingBag className="w-5 h-5 text-slate-400" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {p.Product_Name}
                        </h3>
                        <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                          {p.Default_Selling_Price.toLocaleString()}
                        </span>
                      </div>

                      <div className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                        <span>{cat?.Category_Name || p.Category_ID}</span>
                        <span aria-hidden="true">·</span>
                        <span>{cat?.Product_Type || 'Item'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {activeVars}/{pVars.length} variants
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            p.Is_Active ? 'text-emerald-700 font-medium' : 'text-slate-400'
                          }
                        >
                          {p.Is_Active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Product Detail, Store Stock & History */}
        {selectedProduct && (
          <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 flex items-center gap-2 font-mono">
                  <span>{selectedProduct.Product_ID}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedCategory?.Category_Name || selectedProduct.Category_ID}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedCategory?.Requires_Size
                      ? 'Shoes (Color + Size)'
                      : 'Bags (Color-only)'}
                  </span>
                </div>
                <h3 className="mt-1 text-lg font-semibold text-slate-900 truncate">
                  {selectedProduct.Product_Name}
                </h3>
                {selectedProduct.Description && (
                  <p className="mt-1 text-xs text-slate-600">
                    {selectedProduct.Description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedProductId(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
                aria-label="Close product detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {(
                  [
                    {id: 'variants', label: `Variants & Stock (${selectedVariants.length})`},
                    {id: 'purchases', label: `Purchases (${selectedPurchaseHistory.length})`},
                    {id: 'sales', label: `Sales (${selectedSalesHistory.length})`},
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDetailTab(t.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      detailTab === t.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditProduct(selectedProduct)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onRequestToggleProductActive(
                      selectedProduct,
                      !selectedProduct.Is_Active
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap ${
                    selectedProduct.Is_Active
                      ? 'text-red-700 bg-white border-red-200 hover:bg-red-50'
                      : 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  {selectedProduct.Is_Active ? (
                    <>
                      <Ban className="w-3.5 h-3.5" />
                      Deactivate
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Reactivate
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => openCreateVariant(selectedProduct)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Variant
                </button>
              </div>
            </div>

            {detailTab === 'variants' && (
              <div className="overflow-x-auto">
                {selectedVariants.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No variants added yet. Click &ldquo;Add Variant&rdquo; to
                    define colors, sizes, and unique SKUs.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70">
                        <th className="py-2.5 px-4 text-xs font-medium text-slate-500">
                          SKU
                        </th>
                        <th className="py-2.5 px-3 text-xs font-medium text-slate-500">
                          Variant
                        </th>
                        <th className="py-2.5 px-3 text-right text-xs font-medium text-slate-500">
                          Price / WAC
                        </th>
                        {dataset.stores.map((s) => (
                          <th
                            key={s.Store_ID}
                            className="py-2.5 px-3 text-right text-xs font-medium text-slate-500 whitespace-nowrap"
                          >
                            {s.Store_Code || s.Store_ID} Avail
                          </th>
                        ))}
                        <th className="py-2.5 px-4 text-right text-xs font-medium text-slate-500">
                          Edit
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedVariants.map((v) => (
                        <tr key={v.Variant_ID} className="hover:bg-slate-50">
                          <td className="py-3 px-4 text-xs font-mono font-medium text-slate-900">
                            {v.SKU}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700">
                            <span>{v.Color}</span>
                            <span aria-hidden="true"> · </span>
                            <span>{v.Size || 'One Size'}</span>
                            {!v.Is_Active && (
                              <span className="ml-1.5 text-slate-400">
                                (Inactive)
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-800">
                            {v.Selling_Price.toLocaleString()} /{' '}
                            <span className="text-slate-500">
                              {v.Weighted_Avg_Cost.toLocaleString()}
                            </span>
                          </td>
                          {dataset.stores.map((s) => {
                            const bal = dataset.balances.find(
                              (b) =>
                                b.Store_ID === s.Store_ID &&
                                b.Variant_ID === v.Variant_ID
                            );
                            return (
                              <td
                                key={s.Store_ID}
                                className="py-3 px-3 text-right text-xs font-mono tabular-nums text-slate-800"
                              >
                                {bal ? `${bal.Available_Stock} (${bal.Physical_Stock}p)` : '0'}
                              </td>
                            );
                          })}
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => openEditVariant(selectedProduct, v)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                              aria-label={`Edit variant ${v.SKU}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {detailTab === 'purchases' && (
              <div className="p-5">
                {selectedPurchaseHistory.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-500">
                    No purchase history recorded for this product yet.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2">Purchase ID</th>
                        <th className="py-2 text-right">Ordered</th>
                        <th className="py-2 text-right">Received</th>
                        <th className="py-2 text-right">Unit Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedPurchaseHistory.map((pi) => (
                        <tr key={pi.Purchase_Item_ID}>
                          <td className="py-2.5 font-mono text-slate-800">
                            {pi.Purchase_ID}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {pi.Ordered_Qty}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {pi.Received_Qty}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {pi.Unit_Cost.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {detailTab === 'sales' && (
              <div className="p-5">
                {selectedSalesHistory.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-500">
                    No sales history recorded for this product yet.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2">Order ID</th>
                        <th className="py-2">SKU</th>
                        <th className="py-2 text-right">Qty / Deliv / Ret</th>
                        <th className="py-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedSalesHistory.map((oi) => (
                        <tr key={oi.Order_Item_ID}>
                          <td className="py-2.5 font-mono text-slate-800">
                            {oi.Order_ID}
                          </td>
                          <td className="py-2.5 font-mono text-slate-600">
                            {oi.SKU}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {oi.Quantity} / {oi.Delivered_Qty} / {oi.Returned_Qty}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {oi.Subtotal.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Product Create/Edit Modal */}
      {productForm.isOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {productForm.editing ? 'Edit Product' : 'New Product'}
              </h3>
              <button
                type="button"
                onClick={() =>
                  setProductForm((prev) => ({...prev, isOpen: false}))
                }
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitProductForm} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Category
                  </label>
                  <select
                    value={productForm.Category_ID}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        Category_ID: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {dataset.categories.map((c) => (
                      <option key={c.Category_ID} value={c.Category_ID}>
                        {c.Category_Name} ({c.Product_Type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Default Selling Price
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={productForm.Default_Selling_Price}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        Default_Selling_Price: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Product Name
                  </label>
                  <input
                    type="text"
                    value={productForm.Product_Name}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        Product_Name: e.target.value,
                      }))
                    }
                    placeholder="e.g. Bella Block Heel"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Brand / Collection
                  </label>
                  <input
                    type="text"
                    value={productForm.Brand_Line}
                    onChange={(e) =>
                      setProductForm((prev) => ({
                        ...prev,
                        Brand_Line: e.target.value,
                      }))
                    }
                    placeholder="Optional"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Image URL
                </label>
                <input
                  type="url"
                  value={productForm.Image_URL}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      Image_URL: e.target.value,
                    }))
                  }
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={productForm.Description}
                  onChange={(e) =>
                    setProductForm((prev) => ({
                      ...prev,
                      Description: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {productForm.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {productForm.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setProductForm((prev) => ({...prev, isOpen: false}))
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

      {/* Variant Create/Edit Modal */}
      {variantForm.isOpen && variantForm.product && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {variantForm.editing
                    ? `Edit Variant (${variantForm.editing.SKU})`
                    : `Add Variant to ${variantForm.product.Product_Name}`}
                </h3>
                <p className="text-xs text-slate-500">
                  {categoryMap.get(variantForm.product.Category_ID)?.Requires_Size
                    ? 'Shoes category: Color and Size are both required.'
                    : 'Bags category: Color is required; Size defaults to One Size.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setVariantForm((prev) => ({...prev, isOpen: false}))
                }
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitVariantForm} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Unique SKU
                  </label>
                  <input
                    type="text"
                    value={variantForm.SKU}
                    onChange={(e) =>
                      setVariantForm((prev) => ({
                        ...prev,
                        SKU: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="e.g. SH-BELLA-BLK-38"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Color
                  </label>
                  <input
                    type="text"
                    value={variantForm.Color}
                    onChange={(e) =>
                      setVariantForm((prev) => ({
                        ...prev,
                        Color: e.target.value,
                      }))
                    }
                    placeholder="e.g. Black, Nude, Tan"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Size
                  </label>
                  <input
                    type="text"
                    value={variantForm.Size}
                    onChange={(e) =>
                      setVariantForm((prev) => ({
                        ...prev,
                        Size: e.target.value,
                      }))
                    }
                    placeholder={
                      categoryMap.get(variantForm.product.Category_ID)
                        ?.Requires_Size
                        ? '36 - 41'
                        : 'One Size'
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Selling Price
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={variantForm.Selling_Price}
                    onChange={(e) =>
                      setVariantForm((prev) => ({
                        ...prev,
                        Selling_Price: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">
                    Reorder Level
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={variantForm.Reorder_Level}
                    onChange={(e) =>
                      setVariantForm((prev) => ({
                        ...prev,
                        Reorder_Level: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={variantForm.Is_Active}
                  onChange={(e) =>
                    setVariantForm((prev) => ({
                      ...prev,
                      Is_Active: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Variant is Active</span>
              </label>

              {variantForm.error && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {variantForm.error}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setVariantForm((prev) => ({...prev, isOpen: false}))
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
