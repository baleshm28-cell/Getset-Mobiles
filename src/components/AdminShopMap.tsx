import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import L from 'leaflet';
import {
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Save,
  Store,
  User,
} from 'lucide-react';
import { fetchShopProfile, updateAdminShopProfile } from '../lib/operationsApi';
import type { ShopProfile } from '../types/navigation';

interface AdminShopMapProps {
  initialProfile?: ShopProfile | null;
  onProfileSaved?: (profile: ShopProfile) => void;
}

async function compressImageToDataUrl(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => reject(new Error('Could not read image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

export function AdminShopMap({ initialProfile, onProfileSaved }: AdminShopMapProps) {
  const [ownerName, setOwnerName] = useState(initialProfile?.ownerName ?? '');
  const [shopName, setShopName] = useState(initialProfile?.shopName ?? '');
  const [fullAddress, setFullAddress] = useState(initialProfile?.fullAddress ?? '');
  const [phone, setPhone] = useState(initialProfile?.phone ?? '');
  const [hours, setHours] = useState(initialProfile?.hours ?? '');
  const [ownerPhotoUrl, setOwnerPhotoUrl] = useState(initialProfile?.ownerPhotoUrl ?? '');
  const [shopPhotoUrl, setShopPhotoUrl] = useState(initialProfile?.shopPhotoUrl ?? '');
  const [lat, setLat] = useState<number>(initialProfile?.lat ?? 12.9716);
  const [lng, setLng] = useState<number>(initialProfile?.lng ?? 77.5946);
  const [isSample, setIsSample] = useState<boolean>(initialProfile?.isSample ?? true);
  const [loading, setLoading] = useState(!initialProfile);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    let active = true;
    void fetchShopProfile()
      .then((profile) => {
        if (!active) return;
        setOwnerName(profile.ownerName);
        setShopName(profile.shopName);
        setFullAddress(profile.fullAddress);
        setPhone(profile.phone);
        setHours(profile.hours);
        setOwnerPhotoUrl(profile.ownerPhotoUrl ?? '');
        setShopPhotoUrl(profile.shopPhotoUrl ?? '');
        setLat(profile.lat);
        setLng(profile.lng);
        setIsSample(Boolean(profile.isSample));
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not load shop profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const pinIcon = L.divIcon({
      className: 'gsm-osm-pin',
      html: '<div style="width:28px;height:28px;border-radius:999px;background:#9c4221;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(35,26,20,0.45);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:800;font-size:12px;">G</div>',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const marker = L.marker([lat, lng], {
      draggable: true,
      icon: pinIcon,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setLat(Number(pos.lat.toFixed(6)));
      setLng(Number(pos.lng.toFixed(6)));
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const nextLat = Number(ev.latlng.lat.toFixed(6));
      const nextLng = Number(ev.latlng.lng.toFixed(6));
      marker.setLatLng([nextLat, nextLng]);
      setLat(nextLat);
      setLng(nextLng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [loading]);

  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    }
    if (mapRef.current) {
      mapRef.current.panTo([lat, lng], { animate: true });
    }
  }, [lat, lng]);

  const handlePhotoUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'owner' | 'shop',
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const dataUrl = await compressImageToDataUrl(file);
      if (target === 'owner') setOwnerPhotoUrl(dataUrl);
      else setShopPhotoUrl(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process selected photo.');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    setSaving(true);
    try {
      const saved = await updateAdminShopProfile({
        ownerName: ownerName.trim(),
        shopName: shopName.trim(),
        fullAddress: fullAddress.trim(),
        phone: phone.trim(),
        hours: hours.trim(),
        ownerPhotoUrl: ownerPhotoUrl.trim(),
        shopPhotoUrl: shopPhotoUrl.trim(),
        lat,
        lng,
      });
      setIsSample(Boolean(saved.isSample));
      setStatusMsg('Shop profile & map pin saved. All new bills use this address automatically.');
      onProfileSaved?.(saved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save shop profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.15fr_0.95fr]">
        <form onSubmit={handleSave} className="gsm-card space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)] transition-transform duration-200 hover:scale-105">
                <Store className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-[var(--gsm-ink)]">Shop details &amp; billing address</h2>
                <p className="text-sm text-[var(--gsm-ink-muted)]">
                  Shown on reservation &amp; purchase bills and customer store info.
                </p>
              </div>
            </div>
            {isSample && (
              <span className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-[var(--gsm-warning-ink)]">
                Sample profile — update with your shop info
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--gsm-ink)]">
                <User className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                Owner name
              </span>
              <input
                type="text"
                required
                minLength={2}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="gsm-input mt-1.5 min-h-[46px] w-full px-3.5 text-base"
              />
            </label>

            <label className="block text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--gsm-ink)]">
                <Store className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                Shop name
              </span>
              <input
                type="text"
                required
                minLength={2}
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                className="gsm-input mt-1.5 min-h-[46px] w-full px-3.5 text-base"
              />
            </label>

            <label className="block text-sm sm:col-span-2">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--gsm-ink)]">
                <MapPin className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                Full shop address (used on bills)
              </span>
              <textarea
                rows={3}
                required
                minLength={8}
                value={fullAddress}
                onChange={(e) => setFullAddress(e.target.value)}
                className="gsm-input mt-1.5 w-full px-3.5 py-2.5 text-base"
              />
            </label>

            <label className="block text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--gsm-ink)]">
                <Phone className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                Shop phone
              </span>
              <input
                type="text"
                required
                minLength={6}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="gsm-input font-mono mt-1.5 min-h-[46px] w-full px-3.5 text-base"
              />
            </label>

            <label className="block text-sm">
              <span className="flex items-center gap-1.5 font-semibold text-[var(--gsm-ink)]">
                <Clock className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                Business hours
              </span>
              <input
                type="text"
                required
                minLength={3}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className="gsm-input mt-1.5 min-h-[46px] w-full px-3.5 text-base"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-[var(--gsm-border)] pt-4 sm:grid-cols-2">
            <div className="gsm-card-muted space-y-2.5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--gsm-ink)]">
                  <Camera className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                  Owner photo
                </span>
                <label className="gsm-btn gsm-btn-outline min-h-[38px] cursor-pointer px-3 text-xs">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void handlePhotoUpload(e, 'owner')}
                  />
                </label>
              </div>
              {ownerPhotoUrl ? (
                <img
                  src={ownerPhotoUrl}
                  alt={ownerName || 'Shop owner'}
                  className="h-32 w-full rounded-xl object-cover"
                />
              ) : (
                <p className="rounded-xl border border-dashed border-[var(--gsm-border)] py-8 text-center text-xs text-[var(--gsm-ink-muted)]">
                  No owner photo uploaded yet
                </p>
              )}
              <input
                type="text"
                value={ownerPhotoUrl}
                onChange={(e) => setOwnerPhotoUrl(e.target.value)}
                placeholder="Or paste https:// / /assets/ URL"
                className="gsm-input min-h-[40px] w-full px-3 text-xs"
              />
            </div>

            <div className="gsm-card-muted space-y-2.5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-[var(--gsm-ink)]">
                  <Store className="h-4 w-4 text-[var(--gsm-accent-text)]" aria-hidden="true" />
                  Shop front photo
                </span>
                <label className="gsm-btn gsm-btn-outline min-h-[38px] cursor-pointer px-3 text-xs">
                  Upload
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void handlePhotoUpload(e, 'shop')}
                  />
                </label>
              </div>
              {shopPhotoUrl ? (
                <img
                  src={shopPhotoUrl}
                  alt={shopName || 'Shop storefront'}
                  className="h-32 w-full rounded-xl object-cover"
                />
              ) : (
                <p className="rounded-xl border border-dashed border-[var(--gsm-border)] py-8 text-center text-xs text-[var(--gsm-ink-muted)]">
                  No shop photo uploaded yet
                </p>
              )}
              <input
                type="text"
                value={shopPhotoUrl}
                onChange={(e) => setShopPhotoUrl(e.target.value)}
                placeholder="Or paste https:// / /assets/ URL"
                className="gsm-input min-h-[40px] w-full px-3 text-xs"
              />
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-sm font-semibold text-[var(--gsm-danger-ink)]">
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-sm font-semibold text-[var(--gsm-success-ink)]">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {statusMsg}
            </p>
          )}

          <button type="submit" disabled={saving} className="gsm-btn gsm-btn-primary">
            <Save className="h-4 w-4" aria-hidden="true" />
            {saving ? 'Saving shop profile...' : 'Save shop profile'}
          </button>
        </form>

        <section className="gsm-card space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-[var(--gsm-ink)]">Shop location pin (OpenStreetMap)</h3>
              <p className="text-sm text-[var(--gsm-ink-muted)]">
                Click the map or drag the violet pin to set your shop coordinates.
              </p>
            </div>
          </div>

          <div
            ref={mapContainerRef}
            className="h-[340px] w-full overflow-hidden rounded-2xl border border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)]"
          />

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              <span className="font-semibold text-[var(--gsm-ink)]">Latitude</span>
              <input
                type="number"
                step="0.000001"
                value={lat}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setLat(v);
                }}
                className="gsm-input font-mono mt-1 min-h-[42px] w-full px-3 text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="font-semibold text-[var(--gsm-ink)]">Longitude</span>
              <input
                type="number"
                step="0.000001"
                value={lng}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) setLng(v);
                }}
                className="gsm-input font-mono mt-1 min-h-[42px] w-full px-3 text-sm"
              />
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
