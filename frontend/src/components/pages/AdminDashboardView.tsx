import { useState, useEffect, useId, type FormEvent } from 'react';
import {
  Shield,
  BarChart3,
  Users,
  Coins,
  ShoppingBag,
  AlertOctagon,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { ModalDialog } from '../ui/ModalDialog';
import { api } from '../../lib/api';
import type {
  AdminOverviewData,
  AdminUserRow,
  CommunityReportItem,
  ShopOrder,
  UserAccount,
} from '../../types';

interface AdminDashboardViewProps {
  user: UserAccount;
}

type AdminTab = 'analytics' | 'users' | 'moderation' | 'economy' | 'shop';

export function AdminDashboardView({ user }: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [reports, setReports] = useState<CommunityReportItem[]>([]);
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [banner, setBanner] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  // Economy adjustment form
  const [adjUserId, setAdjUserId] = useState('usr-demo-arav');
  const [adjAmount, setAdjAmount] = useState(50);
  const [adjDirection, setAdjDirection] = useState<1 | -1>(1);
  const [adjReason, setAdjReason] = useState('Verified National Hackathon Finalist Grant');

  // Product create modal
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [prodKind, setProdKind] = useState<'DIGITAL' | 'PHYSICAL'>('DIGITAL');
  const [prodName, setProdName] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodPrice, setProdPrice] = useState(120);
  const [prodStock, setProdStock] = useState(20);

  const usersCaptionId = useId();
  const ordersCaptionId = useId();

  const loadAll = async () => {
    try {
      const [ov, us, rp, ords] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminUsers(userSearch),
        api.getAdminCommunityReports(),
        api.getAdminOrders(),
      ]);
      setOverview(ov);
      setUsersList(us.users);
      setReports(rp.reports);
      setOrders(ords.orders);
    } catch (err: any) {
      setBanner({ text: err.message || 'Compliance Admin RBAC access required', tone: 'err' });
    }
  };

  useEffect(() => {
    if (user.role === 'compliance_admin') {
      loadAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.role]);

  if (user.role !== 'compliance_admin') {
    return (
      <div className="ts-surface mx-auto max-w-xl rounded-3xl p-8 text-center">
        <Shield className="mx-auto h-10 w-10 text-rose-400" />
        <h1 className="mt-3 font-heading text-lg font-bold text-white">
          Restricted Compliance Admin Console
        </h1>
        <p className="mt-1 text-xs text-[#A5A9BC]">
          Role-based access control (`compliance_admin`) is enforced on both client and `/api/v1/admin/*` endpoints.
        </p>
      </div>
    );
  }

  const handleAdjustToins = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.adjustAdminToins({
        targetUserId: adjUserId.trim(),
        amount: Number(adjAmount),
        direction: adjDirection,
        reason: adjReason,
      });
      setBanner({ text: 'Ledger adjustment recorded & audited!', tone: 'ok' });
      loadAll();
    } catch (err: any) {
      setBanner({ text: err.message, tone: 'err' });
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.upsertAdminProduct({
        productKind: prodKind,
        categoryId: prodKind === 'DIGITAL' ? 'cat-dig-profile' : 'cat-phy-stem',
        name: prodName,
        description: prodDesc,
        toinsPrice: prodKind === 'DIGITAL' ? Number(prodPrice) : undefined,
        inrPrice: prodKind === 'PHYSICAL' ? Number(prodPrice) : undefined,
        stockQty: prodKind === 'PHYSICAL' ? Number(prodStock) : undefined,
        cosmeticSlot: 'profile_frame',
        rarity: 'EPIC',
      });
      setProdModalOpen(false);
      setProdName('');
      setProdDesc('');
      setBanner({ text: 'New shop product published!', tone: 'ok' });
      loadAll();
    } catch (err: any) {
      setBanner({ text: err.message, tone: 'err' });
    }
  };

  const m = overview?.metrics;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {banner && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            banner.tone === 'ok'
              ? 'border-[#27D9D0]/45 bg-[#27D9D0]/12 text-[#27D9D0]'
              : 'border-rose-500/45 bg-rose-500/12 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      {/* Header */}
      <section className="ts-surface-elevated rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#27D9D0]/40 bg-[#27D9D0]/12 px-3 py-0.5 text-[11px] font-bold text-[#27D9D0]">
              <Shield className="h-3.5 w-3.5" />
              <span>RBAC COMPLIANCE & ECOSYSTEM GOVERNANCE CONSOLE</span>
            </div>
            <h1 className="mt-1 font-heading text-2xl font-bold text-white">
              TeenStack Unified Admin Control Panel
            </h1>
          </div>

          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/14 bg-[#080910] px-4 py-2 text-xs font-bold text-white"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#27D9D0]" />
            <span>Refresh Telemetry</span>
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          {[
            { id: 'analytics', label: 'Analytics Overview', icon: BarChart3 },
            { id: 'users', label: 'User Governance', icon: Users },
            { id: 'moderation', label: `Safety Queue (${reports.length})`, icon: AlertOctagon },
            { id: 'economy', label: 'Toins Economy (Ƭ)', icon: Coins },
            { id: 'shop', label: `Shop & Orders (${orders.length})`, icon: ShoppingBag },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as AdminTab)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold ${
                  tab === item.id
                    ? 'bg-gradient-to-r from-[#258BFF] to-[#743BFF] text-white'
                    : 'border border-white/10 bg-[#080910] text-[#A5A9BC]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {tab === 'analytics' && m && (
        <section className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricTile label="Daily Active Users" value={`${m.dailyActiveUsers} / ${m.totalUsers}`} />
            <MetricTile label="Active Communities" value={`${m.activeCommunities} (${m.communityMessagesCount} msgs)`} />
            <MetricTile label="Learning Completion" value={`${m.learningCompletionRate}%`} />
            <MetricTile label="Toins Issued vs Spent" value={`${m.totalToinsIssued} Ƭ / ${m.totalToinsSpent} Ƭ`} />
            <MetricTile label="Marketplace Conversion" value={`${m.marketplaceConversion}% (${m.paidOrders}/${m.totalOrders})`} />
            <MetricTile label="Open Safety Reports" value={String(m.openReportsTotal)} />
            <MetricTile label="Reward Fraud Alerts" value={String(m.fraudAlertsCount)} />
            <MetricTile
              label="Global Daily Earn Cap"
              value={`${overview.economyConfig.dailyEarnCap} Ƭ`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="ts-surface rounded-3xl p-5 text-xs">
              <h2 className="font-heading text-sm font-bold text-white">Popular Digital Cosmetics</h2>
              <div className="mt-3 space-y-2">
                {overview.popularDigital.map((d) => (
                  <div key={d.id} className="flex justify-between rounded-xl bg-[#080910] px-3 py-2">
                    <span className="font-semibold text-white">{d.name}</span>
                    <span className="text-[#27D9D0]">
                      {d.toins_price} Ƭ · {d.purchases_count} redeemed
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="ts-surface rounded-3xl p-5 text-xs">
              <h2 className="font-heading text-sm font-bold text-white">Recent Audited Admin Actions</h2>
              <div className="mt-3 space-y-2">
                {overview.recentModerationActions.length === 0 ? (
                  <p className="text-[#A5A9BC]">No moderation actions recorded yet.</p>
                ) : (
                  overview.recentModerationActions.slice(0, 6).map((act) => (
                    <div key={act.id} className="rounded-xl bg-[#080910] px-3 py-2">
                      <span className="font-bold text-[#93C5FD]">{act.action_type}</span> on{' '}
                      <span className="text-white">{act.target_id}</span>
                      {act.reason ? ` — ${act.reason}` : ''}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {tab === 'users' && (
        <section className="ts-surface space-y-3 rounded-3xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-white">Student & Account Governance</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await api.getAdminUsers(userSearch);
                setUsersList(res.users);
              }}
              className="flex gap-2"
            >
              <input
                type="search"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search username or email..."
                className="h-9 rounded-xl border border-white/12 bg-[#080910] px-3 text-xs text-white"
              />
              <button type="submit" className="rounded-xl bg-[#258BFF] px-3 text-xs font-bold text-white">
                Search
              </button>
            </form>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby={usersCaptionId}
            className="ts-responsive-table-wrap"
          >
            <table
              style={
                {
                  '--label-2': '"Age Band"',
                  '--label-3': '"Account Status"',
                  '--label-4': '"Toins Wallet"',
                  '--label-5': '"Actions"',
                } as React.CSSProperties
              }
            >
              <caption id={usersCaptionId} className="ts-visually-hidden">
                Platform users governance table
              </caption>
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Age Band</th>
                  <th scope="col">Account Status</th>
                  <th scope="col">Toins Wallet</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <th scope="row">
                      <div>{u.fullName}</div>
                      <div className="text-[10px] font-normal text-[#A5A9BC]">
                        @{u.username} · {u.id}
                      </div>
                    </th>
                    <td className="text-[#A5A9BC]">{u.verifiedAgeBand}</td>
                    <td className="font-semibold text-white">{u.accountStatus}</td>
                    <td className="font-bold text-[#27D9D0]">
                      {u.toinsBalance} Ƭ ({u.walletStatus})
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextWallet =
                            u.walletStatus === 'FROZEN_REVIEW' ? 'ELIGIBLE' : 'FROZEN_REVIEW';
                          await api.updateAdminUserStatus(u.id, {
                            walletStatus: nextWallet,
                            reason: 'Compliance wallet toggle',
                          });
                          loadAll();
                        }}
                        className="rounded-lg border border-white/14 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/10"
                      >
                        {u.walletStatus === 'FROZEN_REVIEW' ? 'Unfreeze Wallet' : 'Freeze Wallet'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'moderation' && (
        <section className="ts-surface space-y-3 rounded-3xl p-5 text-xs">
          <h2 className="font-heading text-base font-bold text-white">
            Platform-Wide Community Safety Reports
          </h2>
          {reports.length === 0 ? (
            <p className="text-[#A5A9BC]">No community reports pending.</p>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="space-y-2 rounded-2xl border border-white/10 bg-[#080910] p-4">
                <div className="flex justify-between">
                  <span className="font-bold text-white">
                    [{r.community_name || r.community_id}] {r.reason_category}
                  </span>
                  <span className="text-[#27D9D0]">{r.status}</span>
                </div>
                {r.message_excerpt && <p className="text-[#A5A9BC]">Message: "{r.message_excerpt}"</p>}
                {r.status === 'OPEN' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.resolveCommunityReport(r.id, {
                          status: 'ACTIONED',
                          deleteMessage: true,
                          banAuthor: true,
                        });
                        loadAll();
                      }}
                      className="rounded-xl bg-rose-600 px-3 py-1.5 font-bold text-white"
                    >
                      Action & Ban
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.resolveCommunityReport(r.id, { status: 'DISMISSED' });
                        loadAll();
                      }}
                      className="rounded-xl border border-white/12 px-3 py-1.5 text-[#A5A9BC]"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {tab === 'economy' && overview && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Reward Rules Live Editor */}
          <section className="ts-surface space-y-3 rounded-3xl p-5 text-xs">
            <h2 className="font-heading text-base font-bold text-white">
              Configurable Reward Rules
            </h2>
            {overview.rewardRules.map((r) => (
              <div
                key={r.rule_code}
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/8 bg-[#080910] p-3"
              >
                <div>
                  <div className="font-bold text-white">{r.title}</div>
                  <div className="text-[10px] text-[#A5A9BC]">{r.rule_code}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#27D9D0]">{r.toins_amount} Ƭ</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.updateAdminRewardRule(r.rule_code, {
                        toinsAmount: r.toins_amount + 5,
                      });
                      loadAll();
                    }}
                    className="rounded-lg border border-white/12 px-2 py-1 text-[10px] text-white"
                  >
                    +5 Ƭ
                  </button>
                </div>
              </div>
            ))}
          </section>

          {/* Manual Audited Toins Grant / Reversal */}
          <section className="ts-surface space-y-4 rounded-3xl p-5 text-xs">
            <h2 className="font-heading text-base font-bold text-white">
              Audited Ledger Credit / Reversal
            </h2>
            <form onSubmit={handleAdjustToins} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[#A5A9BC]">Target Student User ID</span>
                <input
                  required
                  value={adjUserId}
                  onChange={(e) => setAdjUserId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[#A5A9BC]">Amount (Ƭ)</span>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(Number(e.target.value))}
                    className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[#A5A9BC]">Direction</span>
                  <select
                    value={adjDirection}
                    onChange={(e) => setAdjDirection(Number(e.target.value) as 1 | -1)}
                    className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
                  >
                    <option value={1}>Credit (+Ƭ Grant)</option>
                    <option value={-1}>Debit (-Ƭ Reversal)</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[#A5A9BC]">Audit Reason *</span>
                <input
                  required
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
                />
              </label>

              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] py-2 font-bold text-white"
              >
                Commit Ledger Adjustment
              </button>
            </form>

            {overview.fraudAlerts.length > 0 && (
              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="font-bold text-amber-300">Velocity / Fraud Flags</div>
                {overview.fraudAlerts.map((f) => (
                  <div key={f.id} className="rounded-xl bg-amber-500/10 p-2.5 text-amber-200">
                    @{f.username || f.user_id} · {f.rule_code} · {f.verdict} ({f.reason})
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'shop' && (
        <section className="ts-surface space-y-4 rounded-3xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-bold text-white">
              Marketplace Products, Shipments & Refunds
            </h2>
            <button
              type="button"
              onClick={() => setProdModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#258BFF] px-3.5 py-2 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Product</span>
            </button>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby={ordersCaptionId}
            className="ts-responsive-table-wrap"
          >
            <table
              style={
                {
                  '--label-2': '"Student"',
                  '--label-3': '"Total"',
                  '--label-4': '"Status"',
                  '--label-5': '"Fulfillment"',
                } as React.CSSProperties
              }
            >
              <caption id={ordersCaptionId} className="ts-visually-hidden">
                Physical orders fulfillment and refunds table
              </caption>
              <thead>
                <tr>
                  <th scope="col">Order ID</th>
                  <th scope="col">Student</th>
                  <th scope="col">Total</th>
                  <th scope="col">Status</th>
                  <th scope="col">Fulfillment</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <th scope="row">{o.id}</th>
                    <td className="text-[#A5A9BC]">@{o.studentUsername || o.userId}</td>
                    <td className="font-bold text-white">{o.formattedTotal}</td>
                    <td className="text-[#27D9D0]">{o.orderStatus}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        {o.orderStatus === 'PAID_CONFIRMED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api.fulfillAdminOrder(o.id, { action: 'SHIP' });
                              loadAll();
                            }}
                            className="rounded-lg bg-[#258BFF] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Mark Shipped
                          </button>
                        )}
                        {o.orderStatus === 'SHIPPED' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api.fulfillAdminOrder(o.id, { action: 'DELIVER' });
                              loadAll();
                            }}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Mark Delivered
                          </button>
                        )}
                        {['PAID_CONFIRMED', 'SHIPPED', 'DELIVERED'].includes(o.orderStatus) && (
                          <button
                            type="button"
                            onClick={async () => {
                              await api.fulfillAdminOrder(o.id, {
                                action: 'REFUND',
                                reason: 'Admin customer refund',
                              });
                              loadAll();
                            }}
                            className="rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] text-rose-300"
                          >
                            Issue Refund
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ModalDialog
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title="Publish New Marketplace Product"
      >
        <form onSubmit={handleCreateProduct} className="space-y-3 text-xs">
          <label className="block space-y-1">
            <span className="text-white">Category Kind</span>
            <select
              value={prodKind}
              onChange={(e) => setProdKind(e.target.value as 'DIGITAL' | 'PHYSICAL')}
              className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
            >
              <option value="DIGITAL">Digital Cosmetic (Toins Ƭ)</option>
              <option value="PHYSICAL">Physical Hardware (INR ₹)</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-white">Product Name *</span>
            <input
              required
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-white">Description *</span>
            <textarea
              required
              rows={2}
              value={prodDesc}
              onChange={(e) => setProdDesc(e.target.value)}
              className="w-full rounded-xl border border-white/14 bg-[#080910] p-3 text-white"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-white">
                {prodKind === 'DIGITAL' ? 'Price (Ƭ Toins)' : 'Price (₹ INR)'}
              </span>
              <input
                type="number"
                min={1}
                value={prodPrice}
                onChange={(e) => setProdPrice(Number(e.target.value))}
                className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
              />
            </label>

            {prodKind === 'PHYSICAL' && (
              <label className="block space-y-1">
                <span className="text-white">Initial Stock</span>
                <input
                  type="number"
                  min={0}
                  value={prodStock}
                  onChange={(e) => setProdStock(Number(e.target.value))}
                  className="h-9 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
                />
              </label>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProdModalOpen(false)}
              className="rounded-xl border border-white/12 px-4 py-2 text-[#A5A9BC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2 font-bold text-white"
            >
              Publish Product
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="ts-surface rounded-2xl p-4">
      <div className="text-[11px] text-[#A5A9BC]">{label}</div>
      <div className="mt-1 font-heading text-lg font-bold text-white">{value}</div>
    </div>
  );
}
