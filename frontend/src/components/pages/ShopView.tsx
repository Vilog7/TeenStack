import { useState, useEffect, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  ShoppingBag,
  Package,
  Truck,
  CheckCircle2,
  ShieldCheck,
  Coins,
  Search,
  Layers,
  Award,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { StudentAvatar } from '../ui/StudentAvatar';
import { ModalDialog } from '../ui/ModalDialog';
import { api } from '../../lib/api';
import { assetUrl, SPRINGS } from '../../lib/tokens';
import type {
  DigitalInventoryItem,
  NavSection,
  ShopCategory,
  ShopOrder,
  ShopProduct,
  UserAccount,
} from '../../types';

interface ShopViewProps {
  user: UserAccount;
  onUpdateUser: (next: UserAccount) => void;
  onNavigate: (sec: NavSection) => void;
}

type ShopTab = 'digital' | 'collection' | 'physical' | 'orders';

const RARITY_STYLES: Record<string, string> = {
  LEGENDARY: 'border-amber-400/50 bg-amber-500/15 text-amber-200',
  EPIC: 'border-[#743BFF]/50 bg-[#743BFF]/20 text-[#C4B5FD]',
  RARE: 'border-[#258BFF]/50 bg-[#258BFF]/20 text-[#93C5FD]',
  COMMON: 'border-white/15 bg-white/8 text-[#A5A9BC]',
};

export function ShopView({ user, onUpdateUser, onNavigate }: ShopViewProps) {
  const [activeTab, setActiveTab] = useState<ShopTab>('digital');
  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [digitalProducts, setDigitalProducts] = useState<ShopProduct[]>([]);
  const [physicalProducts, setPhysicalProducts] = useState<ShopProduct[]>([]);
  const [inventory, setInventory] = useState<DigitalInventoryItem[]>([]);
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [availableToins, setAvailableToins] = useState<number>(user.toinsBalance ?? 0);

  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  // Digital Purchase Confirmation Modal
  const [confirmDigital, setConfirmDigital] = useState<ShopProduct | null>(null);
  const [buyingDigital, setBuyingDigital] = useState(false);

  // Physical Product Detail & Guardian Checkout Modal
  const [selectedPhysical, setSelectedPhysical] = useState<ShopProduct | null>(null);
  const [qty, setQty] = useState(1);
  const [shippingAddress, setShippingAddress] = useState('');
  const [guardianEmail, setGuardianEmail] = useState(user.profile.privacy.guardianEmail || '');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [guardianTokensMap, setGuardianTokensMap] = useState<Record<string, string>>({});

  const loadShopEverything = async () => {
    setLoading(true);
    try {
      const [catRes, invRes, ordRes, walRes] = await Promise.all([
        api.getShopCatalog(),
        api.getDigitalInventory(),
        api.getPhysicalOrders(),
        api.getToinsWallet(),
      ]);
      setCategories(catRes.categories);
      setDigitalProducts(catRes.digitalProducts);
      setPhysicalProducts(catRes.physicalProducts);
      setInventory(invRes.items);
      setOrders(ordRes.orders);
      setAvailableToins(walRes.wallet.availableToins);
    } catch (err: any) {
      setNotice({ text: err.message || 'Unable to load TeenStack Shop', tone: 'err' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShopEverything();
  }, []);

  const handleConfirmDigitalPurchase = async () => {
    if (!confirmDigital || buyingDigital) return;
    setBuyingDigital(true);
    try {
      const res = await api.purchaseDigitalProduct(
        confirmDigital.id,
        `buy:${user.id}:${confirmDigital.id}`
      );
      setAvailableToins(res.newBalance);
      setInventory(res.inventory.items);
      setDigitalProducts((prev) =>
        prev.map((p) => (p.id === confirmDigital.id ? { ...p, ownedByMe: true } : p))
      );
      if (res.user) onUpdateUser(res.user);
      setNotice({
        text: `Unlocked "${confirmDigital.name}"! Open My Collection to equip it on your profile.`,
        tone: 'ok',
      });
      setConfirmDigital(null);
    } catch (err: any) {
      setNotice({ text: err.message || 'Digital purchase failed', tone: 'err' });
    } finally {
      setBuyingDigital(false);
    }
  };

  const handleToggleEquip = async (item: DigitalInventoryItem) => {
    try {
      const res = await api.equipCosmetic({
        productId: item.productId,
        slot: item.cosmeticSlot,
        equip: !item.equipped,
      });
      setInventory(res.items);
      const eqSet = new Set(Object.values(res.equippedBySlot).map((x) => x.productId));
      setDigitalProducts((prev) =>
        prev.map((p) => ({ ...p, equippedByMe: eqSet.has(p.id) }))
      );
      if (res.user) onUpdateUser(res.user);
      setNotice({
        text: !item.equipped
          ? `Equipped "${item.name}" to your ${item.cosmeticSlot.replace('_', ' ')} slot!`
          : `Unequipped "${item.name}".`,
        tone: 'ok',
      });
    } catch (err: any) {
      setNotice({ text: err.message || 'Could not update equipped cosmetic', tone: 'err' });
    }
  };

  const handlePlacePhysicalOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedPhysical || placingOrder) return;
    setPlacingOrder(true);
    try {
      const res = await api.createPhysicalOrder({
        items: [{ productId: selectedPhysical.id, quantity: qty }],
        shippingAddress,
        guardianEmail,
        idempotencyKey: `ord:${user.id}:${selectedPhysical.id}:${Date.now()}`,
      });
      if (res.order.devGuardianApprovalToken) {
        setGuardianTokensMap((prev) => ({
          ...prev,
          [res.order.id]: res.order.devGuardianApprovalToken!,
        }));
      }
      setOrders((prev) => [res.order, ...prev]);
      setSelectedPhysical(null);
      setShippingAddress('');
      setActiveTab('orders');
      const catalogRefresh = await api.getShopCatalog();
      setPhysicalProducts(catalogRefresh.physicalProducts);
      setNotice({
        text: res.order.requiresGuardianApproval
          ? `Order ${res.order.id} created in AWAITING_GUARDIAN_APPROVAL — guardian approval required before payment!`
          : `Order ${res.order.id} ready for verified checkout payment!`,
        tone: 'ok',
      });
    } catch (err: any) {
      setNotice({ text: err.message || 'Could not initiate physical order', tone: 'err' });
    } finally {
      setPlacingOrder(false);
    }
  };

  const isMinor = user.verifiedAgeBand !== 'VERIFIED_18_PLUS';

  const visibleDigital = digitalProducts.filter((p) => {
    if (categoryFilter && p.categoryId !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return `${p.name} ${p.description} ${p.cosmeticSlot}`.toLowerCase().includes(q);
    }
    return true;
  });

  const visiblePhysical = physicalProducts.filter((p) => {
    if (categoryFilter && p.categoryId !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return `${p.name} ${p.description} ${p.brand}`.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {/* Banner Feedback */}
      {notice && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            notice.tone === 'ok'
              ? 'border-[#27D9D0]/45 bg-[#27D9D0]/12 text-[#27D9D0]'
              : 'border-rose-500/45 bg-rose-500/12 text-rose-200'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-white/75 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* SHOP HEADER */}
      <section className="ts-surface-elevated rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#743BFF]/40 bg-[#743BFF]/16 px-3 py-0.5 text-[11px] font-bold text-[#C4B5FD]">
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>UNIFIED STUDENT MARKETPLACE · DIGITAL (Ƭ) + PHYSICAL (₹ INR)</span>
            </div>
            <h1 className="font-heading text-2xl font-bold text-white">TeenStack Shop</h1>
            <p className="text-xs text-[#A5A9BC]">
              Redeem earned Toins (Ƭ) for profile & server cosmetics, or order verified STEM & study hardware in INR (₹).
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('toins')}
            className="inline-flex items-center gap-2 self-start rounded-2xl border border-[#27D9D0]/40 bg-[#080910]/85 px-4 py-2.5 text-xs font-bold text-white hover:border-[#27D9D0]"
          >
            <Coins className="h-4 w-4 text-[#27D9D0]" />
            <span>Wallet: {availableToins.toLocaleString('en-IN')} Ƭ</span>
          </button>
        </div>

        {/* 4 Marketplace Section Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('digital');
              setCategoryFilter('');
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === 'digital'
                ? 'bg-gradient-to-r from-[#258BFF] to-[#743BFF] text-white'
                : 'border border-white/10 bg-[#080910]/70 text-[#A5A9BC] hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Digital Vault (Ƭ)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('collection')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === 'collection'
                ? 'bg-gradient-to-r from-[#258BFF] to-[#743BFF] text-white'
                : 'border border-white/10 bg-[#080910]/70 text-[#A5A9BC] hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>My Collection ({inventory.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('physical');
              setCategoryFilter('');
            }}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === 'physical'
                ? 'bg-gradient-to-r from-[#258BFF] to-[#743BFF] text-white'
                : 'border border-white/10 bg-[#080910]/70 text-[#A5A9BC] hover:text-white'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            <span>Physical Store (₹ INR)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
              activeTab === 'orders'
                ? 'bg-gradient-to-r from-[#258BFF] to-[#743BFF] text-white'
                : 'border border-white/10 bg-[#080910]/70 text-[#A5A9BC] hover:text-white'
            }`}
          >
            <Truck className="h-3.5 w-3.5" />
            <span>Orders & Tracking ({orders.length})</span>
          </button>
        </div>
      </section>

      {/* SEARCH & CATEGORY FILTER BAR FOR CATALOG TABS */}
      {(activeTab === 'digital' || activeTab === 'physical') && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('')}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                !categoryFilter
                  ? 'border-[#27D9D0] bg-[#27D9D0]/15 text-[#27D9D0]'
                  : 'border-white/10 bg-[#080910] text-[#A5A9BC]'
              }`}
            >
              All
            </button>
            {categories
              .filter((c) =>
                activeTab === 'digital' ? c.productKind === 'DIGITAL' : c.productKind === 'PHYSICAL'
              )
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    categoryFilter === cat.id
                      ? 'border-[#27D9D0] bg-[#27D9D0]/15 text-[#27D9D0]'
                      : 'border-white/10 bg-[#080910] text-[#A5A9BC]'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A5A9BC]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeTab} items...`}
              className="h-9 w-full rounded-xl border border-white/12 bg-[#080910] pr-3 pl-9 text-xs text-white"
            />
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-xs text-[#A5A9BC]">Loading marketplace catalog...</div>
      ) : activeTab === 'digital' ? (
        /* TAB 1: DIGITAL COSMETICS VAULT (Ƭ) */
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleDigital.map((prod) => {
            const price = prod.toinsPrice || 0;
            const owned = Boolean(prod.ownedByMe);
            const canAfford = availableToins >= price;
            const rarityClass = RARITY_STYLES[prod.rarity || 'EPIC'] || RARITY_STYLES.EPIC;

            return (
              <motion.article
                key={prod.id}
                whileHover={{ y: -3 }}
                transition={SPRINGS.micro}
                className="ts-surface flex flex-col justify-between overflow-hidden rounded-3xl"
              >
                <div>
                  {/* Live Visual Cosmetic Preview */}
                  <div
                    className="relative flex h-36 items-center justify-center overflow-hidden bg-[#0b0e1d] p-4"
                    style={
                      prod.previewTheme?.cardGradient || prod.previewTheme?.bannerGradient
                        ? {
                            background:
                              prod.previewTheme.cardGradient || prod.previewTheme.bannerGradient,
                          }
                        : undefined
                    }
                  >
                    <img
                      src={assetUrl(prod.imageUrl)}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover opacity-30"
                    />
                    <div className="relative z-10 flex flex-col items-center gap-2">
                      {prod.cosmeticSlot === 'profile_frame' ? (
                        <StudentAvatar
                          presetOrUrl={user.profile.avatarUrl || user.profile.avatarPreset}
                          name={user.fullName}
                          size="lg"
                          equippedFrame={{
                            ringGradient: prod.previewTheme?.ringGradient,
                            glowShadow: prod.previewTheme?.glowShadow,
                          }}
                        />
                      ) : prod.cosmeticSlot === 'sticker_pack' ? (
                        <div className="flex flex-wrap justify-center gap-2 rounded-2xl border border-white/15 bg-[#080910]/80 px-4 py-2 text-xs font-bold text-white">
                          {(
                            prod.previewTheme?.stickers ||
                            prod.previewTheme?.emotes || ['🚀', '⚡', '🔥']
                          )
                            .slice(0, 4)
                            .map((e) => (
                              <span key={e}>{e}</span>
                            ))}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2 rounded-2xl border border-[#27D9D0]/45 bg-[#080910]/85 px-4 py-2 text-xs font-bold text-white shadow-lg">
                          <span>{prod.previewTheme?.icon || '✦'}</span>
                          <span>{prod.previewTheme?.label || prod.name}</span>
                        </div>
                      )}
                    </div>

                    <span
                      className={`absolute top-3 right-3 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${rarityClass}`}
                    >
                      {prod.rarity || 'EPIC'}
                    </span>
                  </div>

                  <div className="space-y-1.5 p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#27D9D0]">
                      {(prod.cosmeticSlot || 'cosmetic').replace('_', ' ')} · {prod.compatibilityInfo}
                    </div>
                    <h2 className="font-heading text-sm font-bold text-white">{prod.name}</h2>
                    <p className="line-clamp-2 text-xs leading-relaxed text-[#A5A9BC]">
                      {prod.description}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-white/10 px-4 py-3">
                  <span className="font-heading text-base font-bold text-[#27D9D0]">
                    {prod.formattedPrice}
                  </span>

                  {owned ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab('collection')}
                      className="inline-flex items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-300"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{prod.equippedByMe ? 'EQUIPPED' : 'OWNED'}</span>
                    </button>
                  ) : !canAfford ? (
                    <button
                      type="button"
                      disabled
                      className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-[11px] font-bold text-[#A5A9BC] opacity-65"
                    >
                      INSUFFICIENT TOINS
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDigital(prod)}
                      className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-4 py-2 text-xs font-bold text-white shadow-[0_8px_22px_rgba(37,139,255,0.35)]"
                    >
                      BUY WITH TOINS
                    </button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      ) : activeTab === 'collection' ? (
        /* TAB 2: MY DIGITAL COLLECTION & SLOT EQUIPPING */
        <section className="space-y-4">
          {inventory.length === 0 ? (
            <div className="ts-surface rounded-3xl p-8 text-center">
              <Award className="mx-auto h-8 w-8 text-[#743BFF]" />
              <h2 className="mt-2 font-heading text-base font-bold text-white">
                Your Digital Collection is Empty
              </h2>
              <p className="mt-1 text-xs text-[#A5A9BC]">
                Redeem your earned Toins (Ƭ) in the Digital Vault to unlock avatar frames, skins, and community badges.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('digital')}
                className="mt-4 rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2 text-xs font-bold text-white"
              >
                Browse Digital Vault
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {inventory.map((item) => (
                <div
                  key={item.inventoryId}
                  className={`ts-surface flex flex-col justify-between rounded-3xl p-4 ${
                    item.equipped ? 'ring-2 ring-[#27D9D0]' : ''
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                      <span className="text-[#27D9D0]">{item.cosmeticSlot.replace('_', ' ')}</span>
                      <span className="text-[#A5A9BC]">{item.rarity}</span>
                    </div>
                    <h3 className="font-heading text-sm font-bold text-white">{item.name}</h3>
                    <p className="text-xs text-[#A5A9BC]">{item.description}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                    <span className="text-[11px] text-[#A5A9BC]">{item.compatibilityInfo}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleEquip(item)}
                      className={`rounded-xl px-4 py-1.5 text-xs font-bold ${
                        item.equipped
                          ? 'border border-[#27D9D0]/50 bg-[#27D9D0]/18 text-[#27D9D0]'
                          : 'bg-[#258BFF] text-white'
                      }`}
                    >
                      {item.equipped ? 'Equipped · Unequip' : 'Equip Item'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : activeTab === 'physical' ? (
        /* TAB 3: PHYSICAL CAMPUS STORE (₹ INR + GUARDIAN SAFEGUARDS) */
        <div className="space-y-4">
          {isMinor && (
            <div className="flex items-start gap-3 rounded-2xl border border-[#258BFF]/40 bg-[#258BFF]/12 p-4 text-xs">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#27D9D0]" />
              <div>
                <div className="font-bold text-white">Guardian-Approved Student Checkout Active</div>
                <p className="mt-0.5 text-[#A5A9BC]">
                  Because your account is in the 13–17 student age band, physical INR orders reserve stock and send a cryptographic one-time approval request to your parent/guardian before any payment session is unlocked.
                </p>
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visiblePhysical.map((prod) => {
              const outOfStock = (prod.availableStock ?? 0) <= 0 || prod.availabilityStatus === 'OUT_OF_STOCK';
              return (
                <motion.article
                  key={prod.id}
                  whileHover={{ y: -3 }}
                  transition={SPRINGS.micro}
                  className="ts-surface flex flex-col justify-between overflow-hidden rounded-3xl"
                >
                  <div>
                    <div className="relative h-40 overflow-hidden bg-[#080910]">
                      <img
                        src={assetUrl(prod.imageUrl)}
                        alt={prod.name}
                        className="h-full w-full object-cover"
                      />
                      <span
                        className={`absolute top-3 right-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          outOfStock
                            ? 'bg-rose-600/90 text-white'
                            : 'bg-[#080910]/85 text-[#27D9D0]'
                        }`}
                      >
                        {outOfStock ? 'OUT OF STOCK' : `In Stock: ${prod.availableStock}`}
                      </span>
                    </div>

                    <div className="space-y-1.5 p-4">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#93C5FD]">
                        {prod.brand} · {prod.deliveryEstimate}
                      </div>
                      <h2 className="font-heading text-sm font-bold text-white">{prod.name}</h2>
                      <p className="line-clamp-2 text-xs leading-relaxed text-[#A5A9BC]">
                        {prod.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/10 px-4 py-3">
                    <div>
                      <div className="font-heading text-base font-bold text-white">
                        {prod.formattedPrice}
                      </div>
                      <div className="text-[10px] text-[#A5A9BC]">Real Currency (INR)</div>
                    </div>

                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => {
                        setSelectedPhysical(prod);
                        setQty(1);
                      }}
                      className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
                    >
                      {outOfStock ? 'Unavailable' : isMinor ? 'Request Order' : 'Checkout (₹)'}
                    </button>
                  </div>
                </motion.article>
              );
            })}
          </div>
        </div>
      ) : (
        /* TAB 4: PHYSICAL ORDERS, GUARDIAN APPROVAL & SHIPMENT TRACKING */
        <section className="space-y-3.5">
          {orders.length === 0 ? (
            <div className="ts-surface rounded-3xl p-8 text-center text-xs text-[#A5A9BC]">
              No physical orders placed yet. Explore STEM kits and keyboards in the Physical Store!
            </div>
          ) : (
            orders.map((ord) => {
              const sandboxGuardianToken =
                ord.devGuardianApprovalToken || guardianTokensMap[ord.id];
              return (
                <div key={ord.id} className="ts-surface space-y-3 rounded-3xl p-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <span className="font-heading text-sm font-bold text-white">
                        Order {ord.id}
                      </span>
                      <span className="ml-2 text-[#A5A9BC]">
                        · {new Date(ord.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-heading text-sm font-bold text-[#27D9D0]">
                        {ord.formattedTotal}
                      </span>
                      <span className="rounded-full border border-white/15 bg-[#080910] px-3 py-0.5 text-[10px] font-bold text-white">
                        {ord.orderStatus}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    {ord.items.map((it) => (
                      <div key={it.productId} className="flex justify-between text-[#A5A9BC]">
                        <span>
                          {it.quantity}x <strong className="text-white">{it.productTitle}</strong>
                        </span>
                        <span>₹{it.lineTotalInr.toLocaleString('en-IN')}</span>
                      </div>
                    ))}
                  </div>

                  {/* Guardian Approval Step for Minor Students */}
                  {ord.orderStatus === 'AWAITING_GUARDIAN_APPROVAL' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5">
                      <div className="flex items-center gap-2 text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          Awaiting verified guardian approval ({ord.guardianEmailMasked || 'guardian'}). Payment checkout is locked until approved.
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {sandboxGuardianToken && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const upd = await api.submitGuardianOrderDecision({
                                  guardianToken: sandboxGuardianToken,
                                  decision: 'APPROVE',
                                });
                                setOrders((prev) =>
                                  prev.map((o) => (o.id === ord.id ? upd.order : o))
                                );
                                setNotice({
                                  text: 'Guardian approved order! Verified payment checkout is now unlocked.',
                                  tone: 'ok',
                                });
                              } catch (err: any) {
                                setNotice({ text: err.message, tone: 'err' });
                              }
                            }}
                            className="rounded-xl bg-emerald-600 px-3.5 py-1.5 font-bold text-white"
                          >
                            Guardian Portal: Approve (Dev Preview)
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={async () => {
                            const upd = await api.cancelPhysicalOrder(ord.id);
                            setOrders((prev) => prev.map((o) => (o.id === ord.id ? upd.order : o)));
                          }}
                          className="rounded-xl border border-rose-500/40 px-3 py-1.5 text-rose-300"
                        >
                          Cancel Order
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Server-Verified Payment Step */}
                  {ord.orderStatus === 'APPROVED_AWAITING_PAYMENT' && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#258BFF]/40 bg-[#258BFF]/12 p-3.5">
                      <span className="text-[#93C5FD]">
                        Authorized for checkout. Orders are marked paid strictly via HMAC-verified payment provider webhooks.
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const upd = await api.simulateSandboxOrderPayment(
                                ord.id,
                                'payment.captured'
                              );
                              setOrders((prev) =>
                                prev.map((o) => (o.id === ord.id ? upd.order : o))
                              );
                              setNotice({
                                text: `Signed payment webhook verified for ${ord.id}! Shipment label created.`,
                                tone: 'ok',
                              });
                            } catch (err: any) {
                              setNotice({ text: err.message, tone: 'err' });
                            }
                          }}
                          className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-4 py-1.5 font-bold text-white"
                        >
                          Complete Sandbox Payment (Signed Webhook)
                        </button>

                        <button
                          type="button"
                          onClick={async () => {
                            const upd = await api.cancelPhysicalOrder(ord.id);
                            setOrders((prev) => prev.map((o) => (o.id === ord.id ? upd.order : o)));
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-1.5 text-[#A5A9BC]"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Shipment Tracking */}
                  {ord.shipment && (
                    <div className="rounded-2xl border border-[#27D9D0]/30 bg-[#080910]/80 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#27D9D0]">
                          {ord.shipment.carrierName} · Tracking #{ord.shipment.trackingNumber}
                        </span>
                        <span className="text-[#A5A9BC]">
                          ETA: {ord.shipment.estimatedDelivery}
                        </span>
                      </div>
                      <div className="mt-2 space-y-1 border-l-2 border-[#27D9D0]/40 pl-3">
                        {ord.shipment.timeline.map((step, i) => (
                          <div key={i} className="text-[11px] text-[#A5A9BC]">
                            <strong className="text-white">{step.status}</strong> — {step.note}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      {/* DIGITAL TOINS CONFIRMATION MODAL */}
      <ModalDialog
        open={Boolean(confirmDigital)}
        onClose={() => setConfirmDigital(null)}
        title="Confirm Digital Toins Redemption"
        subtitle="Digital items unlock immediately in My Collection via atomic ledger debit."
      >
        {confirmDigital && (
          <div className="space-y-4 text-xs">
            <div className="rounded-2xl border border-white/10 bg-[#080910] p-4">
              <div className="font-heading text-sm font-bold text-white">{confirmDigital.name}</div>
              <p className="mt-1 text-[#A5A9BC]">{confirmDigital.description}</p>
              <div className="mt-3 space-y-1 border-t border-white/10 pt-3">
                <div className="flex justify-between">
                  <span className="text-[#A5A9BC]">Current Wallet Balance</span>
                  <span className="font-bold text-white">{availableToins} Ƭ</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#A5A9BC]">Item Price</span>
                  <span className="font-bold text-[#27D9D0]">-{confirmDigital.toinsPrice} Ƭ</span>
                </div>
                <div className="flex justify-between border-t border-white/10 pt-1.5">
                  <span className="font-semibold text-white">Balance After Redemption</span>
                  <span className="font-bold text-emerald-400">
                    {availableToins - (confirmDigital.toinsPrice || 0)} Ƭ
                  </span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDigital(null)}
                className="rounded-xl border border-white/12 px-4 py-2 text-[#A5A9BC]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={buyingDigital}
                onClick={handleConfirmDigitalPurchase}
                className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2 font-bold text-white"
              >
                {buyingDigital ? 'Redeeming...' : `Confirm (${confirmDigital.formattedPrice})`}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* PHYSICAL PRODUCT SPECS & GUARDIAN CHECKOUT MODAL */}
      <ModalDialog
        open={Boolean(selectedPhysical)}
        onClose={() => setSelectedPhysical(null)}
        title={selectedPhysical?.name || 'Physical Product Checkout'}
        subtitle={`${selectedPhysical?.sellerName || 'TeenStack Campus Store'} · ${selectedPhysical?.warrantyInfo || '1-Year Warranty'}`}
        maxWidthClass="max-w-xl"
      >
        {selectedPhysical && (
          <form onSubmit={handlePlacePhysicalOrder} className="space-y-4 text-xs">
            <div className="rounded-2xl border border-white/10 bg-[#080910] p-3.5">
              <p className="text-[#A5A9BC]">{selectedPhysical.description}</p>
              {selectedPhysical.specs && Object.keys(selectedPhysical.specs).length > 0 && (
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-2.5">
                  {Object.entries(selectedPhysical.specs).map(([k, v]) => (
                    <div key={k}>
                      <span className="text-[10px] uppercase text-[#A5A9BC]">{k}: </span>
                      <span className="font-semibold text-white">{v}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-2.5 text-[11px] text-[#27D9D0]">
                {selectedPhysical.deliveryEstimate} · {selectedPhysical.returnPolicy}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="font-semibold text-white">Quantity</span>
                <input
                  type="number"
                  min={1}
                  max={Math.min(5, selectedPhysical.availableStock || 1)}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                  className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
                />
              </label>

              <div className="rounded-xl border border-white/10 bg-[#080910] p-2.5">
                <div className="text-[10px] text-[#A5A9BC]">Estimated Total (incl. shipping)</div>
                <div className="font-heading text-base font-bold text-white">
                  ₹
                  {(
                    (selectedPhysical.inrPrice || 0) * qty +
                    ((selectedPhysical.inrPrice || 0) * qty >= 1999 ? 0 : 99)
                  ).toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {isMinor && (
              <label className="block space-y-1">
                <span className="font-semibold text-white">
                  Parent / Guardian Email (Required for Under-18 Order Approval) *
                </span>
                <input
                  type="email"
                  required
                  value={guardianEmail}
                  onChange={(e) => setGuardianEmail(e.target.value)}
                  placeholder="parent@example.com"
                  className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
                />
              </label>
            )}

            <label className="block space-y-1">
              <span className="font-semibold text-white">Delivery Address (Encrypted at Rest) *</span>
              <textarea
                required
                minLength={10}
                rows={2}
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder="House/Flat No, Street, City, State & PIN Code"
                className="w-full rounded-xl border border-white/14 bg-[#080910] p-3 text-white"
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSelectedPhysical(null)}
                className="rounded-xl border border-white/12 px-4 py-2 text-[#A5A9BC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={placingOrder}
                className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2 font-bold text-white"
              >
                {placingOrder
                  ? 'Creating Order...'
                  : isMinor
                  ? 'Request Guardian Approval'
                  : 'Proceed to Payment'}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
