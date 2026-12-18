'use client';

import { use, useState, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Truck, CreditCard, Banknote, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';
import { useCartStore } from '@/store/cart-store';
import { useBuyerStore } from '@/store/buyer-store';
import { fetchApi } from '@/lib/api-client';
import { WilayahAddressFields, type WilayahAddressValue } from '@/components/address/WilayahAddressFields';
import { useBuyerCms } from '@/components/buyer/useBuyerCms';
import { BuyerNavbar, BuyerThemeFrame } from '@/components/buyer/BuyerTheme';

function buildAreaId(wilayah: WilayahAddressValue): string {
  if (wilayah.areaId) return wilayah.areaId;
  const { regencyCode, districtCode } = wilayah;
  if (regencyCode && districtCode) {
    return `ID_ID_${regencyCode.replaceAll('.', '')}_${districtCode.replaceAll('.', '')}`;
  }
  return '';
}

export default function CheckoutPage({ params }: { params: Promise<{ store_slug: string }> }) {
  const resolvedParams = use(params);
  const storeSlug = resolvedParams.store_slug;

  const { getItemsByStore, getSubtotal, clearCart } = useCartStore();
  const { buyer } = useBuyerStore();
  const copy = useBuyerCms(storeSlug);
  const [isHydrated, setIsHydrated] = useState(false);

  const items = getItemsByStore(storeSlug);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    areaId: '',
    wilayah: {} as WilayahAddressValue,
    addressDetail: '',
    notes: '',
    courier: '',
    courierService: '',
    shippingCost: 0,
    paymentMethod: 'ONLINE' as 'ONLINE' | 'COD',
  });

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (buyer) {
      setForm((prev) => ({
        ...prev,
        name: prev.name || buyer.fullName || '',
        phone: prev.phone || buyer.phoneNumber || '',
        email: prev.email || buyer.email || '',
        addressDetail: prev.addressDetail || buyer.defaultAddress?.detail || '',
        areaId: buyer.defaultAddress?.areaId || prev.areaId,
        wilayah: {
          provinceCode: buyer.defaultAddress?.provinceCode,
          provinceName: buyer.defaultAddress?.provinceName,
          regencyCode: buyer.defaultAddress?.regencyCode,
          regencyName: buyer.defaultAddress?.regencyName,
          districtCode: buyer.defaultAddress?.districtCode,
          districtName: buyer.defaultAddress?.districtName,
          villageCode: buyer.defaultAddress?.villageCode,
          villageName: buyer.defaultAddress?.villageName,
          areaId: buyer.defaultAddress?.areaId,
          areaName: buyer.defaultAddress?.areaName,
          postalCode: buyer.defaultAddress?.postalCode,
        },
      }));
    }
  }, [buyer]);

  const [loading, setLoading] = useState(false);
  const [loadingRates, setLoadingRates] = useState(false);
  const [shippingOptions, setShippingOptions] = useState<any[]>([]);
  const [orderSuccess, setOrderSuccess] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [ratesAttemptedFor, setRatesAttemptedFor] = useState<string | null>(null);

  const subtotal = getSubtotal(storeSlug);
  const totalAmount = subtotal + form.shippingCost;
  const resolvedAreaId = form.areaId || buildAreaId(form.wilayah);
  const hasStockIssue = items.some(
    (item) => typeof item.stock === 'number' && (item.stock <= 0 || item.quantity > item.stock)
  );

  const loadShippingRates = useCallback(async (destinationAreaId: string, wilayah: WilayahAddressValue) => {
    const nextAreaId = destinationAreaId || buildAreaId(wilayah);
    setForm((prev) => ({ ...prev, wilayah, areaId: nextAreaId, courier: '', courierService: '', shippingCost: 0 }));
    setShippingOptions([]);
    setRatesAttemptedFor(null);
    if (!nextAreaId) return;

    setRatesAttemptedFor(nextAreaId);
    setLoadingRates(true);
    setErrorMessage(null);
    try {
      const res = await fetchApi('/logistics/rates', {
        method: 'POST',
        tenantIdOrSlug: storeSlug,
        body: JSON.stringify({
          destination_area_id: nextAreaId,
          items: items.map((item) => ({
            product_id: item.productId,
            variant_id: item.variantId,
            quantity: item.quantity,
            weight_grams: item.weightGrams,
          })),
        }),
      });
      const rates = res.rates || [];
      setShippingOptions(rates);
      const first = rates[0];
      if (first) {
        setForm((prev) => ({
          ...prev,
          courier: first.courier_code,
          courierService: first.courier_service_code,
          shippingCost: Number(first.price),
        }));
      }
    } catch (error: any) {
      setErrorMessage(error?.message || 'Tarif pengiriman belum tersedia.');
    } finally {
      setLoadingRates(false);
    }
  }, [items, storeSlug]);

  useEffect(() => {
    if (!isHydrated || items.length === 0) return;

    const savedAreaId = buyer?.defaultAddress?.areaId
      || buildAreaId({
          provinceCode: buyer?.defaultAddress?.provinceCode,
          regencyCode: buyer?.defaultAddress?.regencyCode,
          districtCode: buyer?.defaultAddress?.districtCode,
          villageCode: buyer?.defaultAddress?.villageCode,
        } as WilayahAddressValue);

    if (!savedAreaId || shippingOptions.length > 0 || loadingRates || ratesAttemptedFor === savedAreaId) {
      return;
    }

    loadShippingRates(savedAreaId, {
      provinceCode: buyer?.defaultAddress?.provinceCode,
      provinceName: buyer?.defaultAddress?.provinceName,
      regencyCode: buyer?.defaultAddress?.regencyCode,
      regencyName: buyer?.defaultAddress?.regencyName,
      districtCode: buyer?.defaultAddress?.districtCode,
      districtName: buyer?.defaultAddress?.districtName,
      villageCode: buyer?.defaultAddress?.villageCode,
      villageName: buyer?.defaultAddress?.villageName,
      areaId: savedAreaId,
      areaName: buyer?.defaultAddress?.areaName,
      postalCode: buyer?.defaultAddress?.postalCode,
    });
  }, [buyer, isHydrated, items.length, shippingOptions.length, loadingRates, ratesAttemptedFor, loadShippingRates]);

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);

    if (!isHydrated || items.length === 0) {
      setErrorMessage('Keranjang kosong. Tambahkan produk sebelum checkout.');
      setLoading(false);
      return;
    }

    if (hasStockIssue) {
      setErrorMessage('Ada item dengan stok habis atau melebihi stok. Kembali ke keranjang dan perbaiki.');
      setLoading(false);
      return;
    }

    if (!resolvedAreaId || shippingOptions.length === 0 || !form.courier) {
      setErrorMessage('Pilih alamat lengkap (kecamatan) dan tarif pengiriman terlebih dahulu.');
      setLoading(false);
      return;
    }

    const payload = {
      customer_name: form.name,
      customer_phone: form.phone,
      customer_email: form.email || null,
      destination_area_id: resolvedAreaId,
      address_detail: form.addressDetail,
      shipping_notes: form.notes,
      courier_code: form.courier,
      courier_service: form.courierService,
      shipping_cost: form.shippingCost,
      payment_method: form.paymentMethod,
      items: items.map((i) => ({
        product_id: i.productId,
        variant_id: i.variantId,
        quantity: i.quantity,
      })),
    };

    try {
      const res = await fetchApi('/checkout', {
        method: 'POST',
        body: JSON.stringify(payload),
        tenantIdOrSlug: storeSlug,
      });

      clearCart(storeSlug);
      setOrderSuccess(res);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Checkout gagal. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  if (orderSuccess) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center shadow-lg">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-black text-slate-900 mb-2">{copy.checkoutSuccessTitle}</h2>
          <p className="text-sm text-slate-600 mb-6">
             {copy.checkoutSuccessDescription} <span className="font-mono font-bold text-slate-900">{orderSuccess.order_number}</span>
          </p>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-left text-xs space-y-2 mb-6">
            <div className="flex justify-between">
              <span className="text-slate-500">Total Pembayaran:</span>
              <span className="font-bold text-slate-900">Rp {(orderSuccess.total_amount ?? 0).toLocaleString('id-ID')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Metode:</span>
              <span className="font-bold text-slate-900">{form.paymentMethod === 'ONLINE' ? 'QRIS / VA (DOKU)' : 'Bayar di Tempat (COD)'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Kurir Logistik:</span>
              <span className="font-bold text-slate-900">{form.courier.toUpperCase()} {form.courierService.toUpperCase()} (Biteship Auto-AWB)</span>
            </div>
          </div>

          {form.paymentMethod === 'ONLINE' && (
            <Link
              href={orderSuccess.payment?.invoice_url || '#'}
              aria-disabled={!orderSuccess.payment?.invoice_url}
              onClick={(event) => {
                if (!orderSuccess.payment?.invoice_url) event.preventDefault();
              }}
              className="block w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl shadow mb-3 text-sm transition-all"
            >
              Bayar Sekarang via DOKU →
            </Link>
          )}


          <Link
            href={`/${storeSlug}/orders/${orderSuccess.order_number}`}
            className="block w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-3 rounded-xl mb-3 text-sm transition-all"
          >
            Lacak Status Pesanan Ini →
          </Link>

          <Link
            href={`/${storeSlug}`}
            className="block w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium py-3 rounded-xl text-sm transition-all"
          >
            Kembali ke Katalog Toko
          </Link>
        </div>
      </div>
    );
  }


  return (
     <BuyerThemeFrame storeSlug={storeSlug} className="text-[#111111] pb-16">
       <BuyerNavbar storeSlug={storeSlug} />

      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-10 py-6 md:py-10">
        {errorMessage && (
          <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
           </div>
        )}

        <form onSubmit={handleSubmitOrder} className="grid md:grid-cols-12 gap-6 lg:gap-10 items-start">
          {/* Kolom Kiri: Form Identitas & Pengiriman */}
          <div className="md:col-span-7 space-y-4 md:space-y-5">
            {/* Step 1: Identitas Pembeli */}
             <div className="bg-white p-5 md:p-7 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <span className="w-5 h-5 bg-slate-900 text-white text-xs rounded-full flex items-center justify-center font-mono">1</span>
                   Contact
                </h3>
                {buyer && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                    <Sparkles className="w-3.5 h-3.5" /> Terhubung
                  </span>
                )}
                 </div>

              {buyer && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Masuk sebagai <strong>{buyer.fullName}</strong> ({buyer.phoneNumber}). Data pengiriman otomatis terisi!
                  </span>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Nama Penerima</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Amanda Putri"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                   className="w-full text-sm px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">No. WhatsApp (Aktif)</label>
                    <input
                      type="tel"
                      required
                      placeholder="081234567890"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                     className="w-full text-sm px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Email (Opsional)</label>
                    <input
                      type="email"
                      placeholder="amanda@email.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                     className="w-full text-sm px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Step 2: Alamat Pengiriman */}
             <div className="bg-white p-5 md:p-7 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <span className="w-5 h-5 bg-slate-900 text-white text-xs rounded-full flex items-center justify-center font-mono">2</span>
                 Delivery address
              </h3>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Kecamatan / Kelurahan</label>
                  <WilayahAddressFields
                    value={form.wilayah}
                    onChange={(wilayah) => loadShippingRates(wilayah.areaId || '', wilayah)}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Alamat Lengkap & Patokan</label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Nama jalan, nomor rumah, RT/RW, dan patokan dekat lokasi..."
                    value={form.addressDetail}
                    onChange={(e) => setForm({ ...form, addressDetail: e.target.value })}
                     className="w-full text-sm px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 transition"
                  />
                </div>
              </div>
            </div>

            {/* Step 3: Kurir Ekspedisi */}
             <div className="bg-white p-5 md:p-7 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <span className="w-5 h-5 bg-slate-900 text-white text-xs rounded-full flex items-center justify-center font-mono">3</span>
                 Delivery method
              </h3>

              <div className="space-y-2">
                {loadingRates && <p className="text-xs text-slate-500">Mengambil tarif Biteship...</p>}
                {!loadingRates && shippingOptions.length === 0 && (
                  <p className="text-xs text-slate-500">Pilih kecamatan untuk melihat tarif pengiriman.</p>
                )}
                {shippingOptions.map((c) => (
                  <label
                     key={`${c.courier_code}-${c.courier_service_code}`}
                     className={`flex items-center justify-between p-4 md:p-5 rounded-xl border text-xs cursor-pointer transition-all ${
                        form.courier === c.courier_code && form.courierService === c.courier_service_code
                        ? 'border-emerald-500 bg-emerald-50/50 font-medium'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="courier"
                         checked={form.courier === c.courier_code && form.courierService === c.courier_service_code}
                         onChange={() =>
                           setForm({
                             ...form,
                             courier: c.courier_code,
                             courierService: c.courier_service_code,
                             shippingCost: Number(c.price),
                           })
                        }
                        className="text-emerald-600 focus:ring-emerald-500"
                      />
                      <Truck className="w-4 h-4 text-slate-500" />
                       <span className="flex flex-col gap-1"><span className="font-semibold text-slate-900">{c.courier_name} · {c.courier_service_name}</span>{c.duration && <span className="text-[11px] text-slate-500">Estimasi {c.duration}</span>}</span>
                    </div>
                    <span className="font-bold text-slate-900">Rp {Number(c.price).toLocaleString('id-ID')}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Step 4: Metode Pembayaran */}
             <div className="bg-white p-5 md:p-7 rounded-2xl border border-slate-200/80 shadow-sm space-y-5">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <span className="w-5 h-5 bg-slate-900 text-white text-xs rounded-full flex items-center justify-center font-mono">4</span>
                 Payment
              </h3>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setForm({ ...form, paymentMethod: 'ONLINE' })}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    form.paymentMethod === 'ONLINE'
                      ? 'border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <CreditCard className="w-5 h-5 text-emerald-600 mb-1.5" />
                  <div className="font-bold text-xs text-slate-900">QRIS / VA / e-Wallet</div>
                  <div className="text-[11px] text-slate-500">Otomatis & Escrow Aman</div>
                </button>

                <button
                  type="button"
                  onClick={() => setForm({ ...form, paymentMethod: 'COD' })}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    form.paymentMethod === 'COD'
                      ? 'border-emerald-600 bg-emerald-50/60 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <Banknote className="w-5 h-5 text-emerald-600 mb-1.5" />
                  <div className="font-bold text-xs text-slate-900">Bayar di Tempat (COD)</div>
                  <div className="text-[11px] text-slate-500">Proteksi Anti-RTS Aktif</div>
                </button>
              </div>
            </div>
          </div>

          {/* Kolom Kanan: Ringkasan & Submit */}
          <div className="md:col-span-5">
             <div className="bg-white p-5 md:p-7 rounded-2xl border border-slate-200/80 shadow-sm sticky top-24 space-y-5">
              <h3 className="font-bold text-sm text-slate-900 pb-3 border-b border-slate-100">
                Ringkasan Belanja
              </h3>

              {!isHydrated ? (
                <div className="text-xs text-slate-500 italic py-2">Memuat keranjang...</div>
              ) : items.length > 0 ? (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {items.map((item, idx) => (
                    <div key={idx} className="flex justify-between text-xs py-1 border-b border-slate-50">
                      <div>
                        <div className="font-medium text-slate-800">{item.title}</div>
                        <div className="text-[10px] text-slate-400">
                          {item.variantTitle} × {item.quantity}
                        </div>
                      </div>
                      <div className="font-semibold text-slate-900">
                        Rp {(item.price * item.quantity).toLocaleString('id-ID')}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500 italic py-2">
                  Keranjang kosong
                </div>
              )}

              <div className="space-y-2 text-xs pt-2 border-t border-slate-100">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal Produk</span>
                  <span>Rp {subtotal.toLocaleString('id-ID')}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Ongkos Kirim {form.courier ? `(${form.courier.toUpperCase()})` : ''}</span>
                  <span>{form.courier ? `Rp ${form.shippingCost.toLocaleString('id-ID')}` : '-'}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                 <span>Service fee</span>
                 <span className="text-emerald-600 font-medium">Free</span>
                </div>
                <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Total Tagihan</span>
                  <span className="text-emerald-700">Rp {totalAmount.toLocaleString('id-ID')}</span>
                </div>
              </div>

               <button
                type="submit"
                disabled={loading || !isHydrated || loadingRates || !form.courier || shippingOptions.length === 0 || hasStockIssue}
                 className="w-full bg-slate-900 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-4 rounded-xl text-sm transition-all shadow-md flex items-center justify-center gap-2"
              >
                 {loading ? 'Processing...' : loadingRates ? 'Menghitung Ongkir...' : `${copy.checkoutSubmit} · Rp ${totalAmount.toLocaleString('id-ID')}`}
              </button>

              <p className="text-[10px] text-slate-400 text-center leading-tight">
                 Secure checkout
              </p>
            </div>
          </div>
        </form>
       </main>
     </BuyerThemeFrame>
  );
}
