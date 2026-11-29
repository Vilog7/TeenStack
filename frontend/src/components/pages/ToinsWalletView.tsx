import { useState, useEffect, useId, type FormEvent } from 'react';
import { motion } from 'motion/react';
import {
  Coins,
  TrendingUp,
  ShoppingBag,
  Flame,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  BookOpen,
  Rocket,
  Users,
  HelpCircle,
  Lock,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { ModalDialog } from '../ui/ModalDialog';
import { api } from '../../lib/api';
import type { NavSection, ToinsWalletDashboard, UserAccount } from '../../types';

interface ToinsWalletViewProps {
  user: UserAccount;
  onUpdateUser: (next: UserAccount) => void;
  onNavigate: (sec: NavSection) => void;
}

const QUIZ_QUESTIONS = [
  {
    q: '1. Why must a virtual economy store transactions in an immutable ledger instead of only mutating a single integer column?',
    options: [
      'Because single integers cannot hold values above 1,000',
      'To guarantee auditable credit/debit history, idempotency, and race-condition safety',
      'So browsers can edit balances directly in localStorage',
    ],
  },
  {
    q: '2. Under India’s DPDP Act 2023 & TeenStack policy, how are third-party behavioral/rewarded ads handled for under-18 students?',
    options: [
      'Enabled automatically on mobile devices',
      'Allowed whenever the client sends an ad-clicked callback',
      'Strictly disabled and blocked server-side for all minor (<18) accounts',
    ],
  },
  {
    q: '3. When verifying a payment or sponsored reward event, which signal is authoritative?',
    options: [
      'Server-side cryptographic HMAC webhook / SSV verification with replay protection',
      'A browser URL query parameter like ?paid=true',
      'A frontend state toggle after closing a popup',
    ],
  },
];

const CATEGORY_LABELS: Record<string, string> = {
  learning_reward: 'Learning Modules',
  skill_challenge: 'Skill Challenges & Quizzes',
  community_participation: 'Community & Q&A Help',
  project_contribution: 'Shipped Projects',
  promotional_reward: 'Promotional Grants',
  marketplace_purchase: 'Digital Vault Redemptions',
  refund: 'Refunds',
  admin_adjustment: 'Admin Ledger Adjustments',
};

export function ToinsWalletView({ user, onUpdateUser, onNavigate }: ToinsWalletViewProps) {
  const [dashboard, setDashboard] = useState<ToinsWalletDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [txFilter, setTxFilter] = useState<string>('');
  const [claimingCode, setClaimingCode] = useState<string>('');
  const [banner, setBanner] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  // Interactive Skill Quiz & Weekly Challenge Modals
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<number[]>([-1, -1, -1]);

  const [challengeOpen, setChallengeOpen] = useState(false);
  const [challengeWriteup, setChallengeWriteup] = useState('');

  const ledgerCaptionId = useId();

  const loadWallet = async () => {
    setLoading(true);
    try {
      const data = await api.getToinsWallet();
      setDashboard(data);
    } catch (err: any) {
      setBanner({ text: err.message || 'Unable to load Toins wallet', tone: 'err' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWallet();
  }, []);

  const triggerClaim = async (payload: {
    ruleCode: string;
    quizAnswers?: number[];
    challengeSubmission?: string;
  }) => {
    setClaimingCode(payload.ruleCode);
    setBanner(null);
    try {
      const res = await api.claimToinsReward({
        ...payload,
        idempotencyKey: `ui-claim:${user.id}:${payload.ruleCode}:${new Date().toISOString().slice(0, 13)}`,
      });
      setDashboard(res.dashboard);
      if (res.user) onUpdateUser(res.user);
      setBanner({
        text: `+${res.awardedToins} Ƭ credited to your verified Toins ledger!`,
        tone: 'ok',
      });
      setQuizOpen(false);
      setChallengeOpen(false);
    } catch (err: any) {
      setBanner({ text: err.message || 'Reward verification check did not pass', tone: 'err' });
    } finally {
      setClaimingCode('');
    }
  };

  const handleQuizSubmit = (e: FormEvent) => {
    e.preventDefault();
    triggerClaim({ ruleCode: 'COMPLETE_SKILL_QUIZ', quizAnswers });
  };

  const handleChallengeSubmit = (e: FormEvent) => {
    e.preventDefault();
    triggerClaim({ ruleCode: 'WEEKLY_CHALLENGE', challengeSubmission: challengeWriteup });
  };

  if (loading && !dashboard) {
    return (
      <div className="flex min-h-[50dvh] items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-[#258BFF] border-t-[#27D9D0] ts-spin" />
      </div>
    );
  }

  const wallet = dashboard?.wallet;
  const dailyPct = wallet
    ? Math.min(100, Math.round((wallet.earnedToday / Math.max(1, wallet.dailyEarnCap)) * 100))
    : 0;
  const weeklyPct = wallet
    ? Math.min(100, Math.round((wallet.earnedThisWeek / Math.max(1, wallet.weeklyEarnCap)) * 100))
    : 0;

  const filteredTxs = (dashboard?.transactions || []).filter(
    (t) => !txFilter || t.category === txFilter
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Status Toast / Feedback */}
      {banner && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            banner.tone === 'ok'
              ? 'border-[#27D9D0]/45 bg-[#27D9D0]/12 text-[#27D9D0]'
              : 'border-rose-500/45 bg-rose-500/12 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-white/70 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      {/* 1. WALLET HERO & STATS */}
      <section className="ts-surface-elevated relative overflow-hidden rounded-3xl p-5 sm:p-7">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#258BFF]/40 bg-[#258BFF]/14 px-3 py-1 text-[11px] font-bold text-[#93C5FD]">
              <Coins className="h-3.5 w-3.5 text-[#27D9D0]" />
              <span>TOINS LEDGER WALLET · INTERNAL PLATFORM REWARDS (Ƭ)</span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3 pt-1">
              <h1 className="font-heading text-3xl font-bold tracking-tight text-white sm:text-5xl">
                {wallet ? wallet.formattedBalance : '0 Ƭ'}
              </h1>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  wallet?.eligibilityStatus === 'ELIGIBLE'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                }`}
              >
                {wallet?.eligibilityStatus || 'ELIGIBLE'}
              </span>
              {wallet && wallet.promoMultiplier > 1 && (
                <span className="rounded-full bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-3 py-0.5 text-[11px] font-bold text-white">
                  {wallet.promoMultiplier}x {wallet.promoCampaignName || 'Boost Active'}
                </span>
              )}
            </div>

            <p className="max-w-xl text-xs leading-relaxed text-[#A5A9BC]">
              Earn Toins (Ƭ) by completing verified skill lessons, acing mastery quizzes, shipping projects, and helping peers in Communities. Redeem in the Digital Vault! Toins are non-transferable platform loyalty points, not cryptocurrency or cash.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2.5 text-xs font-bold text-white shadow-[0_12px_30px_rgba(37,139,255,0.35)]"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Redeem in TeenStack Shop</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => triggerClaim({ ruleCode: 'LEARNING_STREAK' })}
              disabled={claimingCode === 'LEARNING_STREAK'}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#27D9D0]/45 bg-[#27D9D0]/14 px-4 py-2.5 text-xs font-bold text-[#27D9D0] hover:bg-[#27D9D0]/20 disabled:opacity-50"
            >
              <Flame className="h-4 w-4" />
              <span>Daily Streak Check-In (+5 Ƭ)</span>
            </button>
          </div>
        </div>

        {/* 4 Metric Cards */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#080910]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A5A9BC]">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              <span>Lifetime Earned</span>
            </div>
            <div className="mt-1 font-heading text-lg font-bold text-white sm:text-xl">
              {(wallet?.lifetimeEarned || 0).toLocaleString('en-IN')} Ƭ
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080910]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A5A9BC]">
              <ShoppingBag className="h-3.5 w-3.5 text-[#743BFF]" />
              <span>Lifetime Spent</span>
            </div>
            <div className="mt-1 font-heading text-lg font-bold text-white sm:text-xl">
              {(wallet?.lifetimeSpent || 0).toLocaleString('en-IN')} Ƭ
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080910]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A5A9BC]">
              <Clock className="h-3.5 w-3.5 text-amber-300" />
              <span>Pending Verification</span>
            </div>
            <div className="mt-1 font-heading text-lg font-bold text-white sm:text-xl">
              {(wallet?.pendingRewards || 0).toLocaleString('en-IN')} Ƭ
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#080910]/70 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A5A9BC]">
              <Flame className="h-3.5 w-3.5 text-[#27D9D0]" />
              <span>Learning Streak</span>
            </div>
            <div className="mt-1 font-heading text-lg font-bold text-[#27D9D0] sm:text-xl">
              {wallet?.streakDays || 0} day{wallet?.streakDays === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        {/* Anti-Inflation Daily & Weekly Cap Bars */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/8 bg-[#080910]/55 p-3">
            <div className="flex justify-between text-[11px]">
              <span className="text-[#A5A9BC]">Daily Earning Limit</span>
              <span className="font-semibold text-white">
                {wallet?.earnedToday || 0} / {wallet?.dailyEarnCap || 300} Ƭ
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/8">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#258BFF] to-[#27D9D0]"
                style={{ width: `${dailyPct}%` }}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-white/8 bg-[#080910]/55 p-3">
            <div className="flex justify-between text-[11px]">
              <span className="text-[#A5A9BC]">Weekly Earning Limit</span>
              <span className="font-semibold text-white">
                {wallet?.earnedThisWeek || 0} / {wallet?.weeklyEarnCap || 1500} Ƭ
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/8">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#743BFF] to-[#258BFF]"
                style={{ width: `${weeklyPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. VERIFIED EARNING ENGINE & REWARD BREAKDOWN */}
      <div className="grid gap-5 lg:grid-cols-3">
        <section className="ts-surface space-y-3.5 rounded-3xl p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-heading text-base font-bold text-white">
                Verified Ways to Earn Toins
              </h2>
              <p className="text-xs text-[#A5A9BC]">
                Every reward is server-verified with cooldowns and duplicate-claim protection.
              </p>
            </div>
            <Sparkles className="h-5 w-5 text-[#27D9D0]" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {(dashboard?.rewardRules || []).map((rule) => (
              <motion.div
                key={rule.ruleCode}
                whileHover={{ y: -2 }}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#080910]/75 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-heading text-xs font-bold text-white">{rule.title}</h3>
                    <span className="shrink-0 rounded-full border border-[#27D9D0]/40 bg-[#27D9D0]/14 px-2.5 py-0.5 text-xs font-bold text-[#27D9D0]">
                      +{rule.toinsAmount} Ƭ
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#A5A9BC]">
                    {rule.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 text-[11px]">
                  <span className="text-[#A5A9BC]">
                    Today: {rule.claimedTodayCount}/{rule.dailyLimitCount}
                  </span>

                  {rule.ruleCode === 'COMPLETE_SKILL_QUIZ' ? (
                    <button
                      type="button"
                      onClick={() => setQuizOpen(true)}
                      disabled={!rule.canClaimNow}
                      className="rounded-xl bg-[#258BFF] px-3 py-1.5 font-bold text-white disabled:opacity-40"
                    >
                      {rule.canClaimNow ? 'Take Quiz' : 'Limit Reached'}
                    </button>
                  ) : rule.ruleCode === 'WEEKLY_CHALLENGE' ? (
                    <button
                      type="button"
                      onClick={() => setChallengeOpen(true)}
                      disabled={!rule.canClaimNow}
                      className="rounded-xl bg-[#743BFF] px-3 py-1.5 font-bold text-white disabled:opacity-40"
                    >
                      {rule.canClaimNow ? 'Submit Challenge' : 'Completed'}
                    </button>
                  ) : rule.ruleCode === 'COMMUNITY_EVENT' ? (
                    <button
                      type="button"
                      onClick={() => triggerClaim({ ruleCode: 'COMMUNITY_EVENT' })}
                      disabled={!rule.canClaimNow || claimingCode === 'COMMUNITY_EVENT'}
                      className="rounded-xl border border-[#258BFF]/50 bg-[#258BFF]/18 px-3 py-1.5 font-bold text-[#93C5FD] disabled:opacity-40"
                    >
                      Verify Activity
                    </button>
                  ) : rule.ruleCode === 'LEARNING_STREAK' ? (
                    <button
                      type="button"
                      onClick={() => triggerClaim({ ruleCode: 'LEARNING_STREAK' })}
                      disabled={!rule.canClaimNow}
                      className="rounded-xl border border-[#27D9D0]/45 bg-[#27D9D0]/12 px-3 py-1.5 font-bold text-[#27D9D0] disabled:opacity-40"
                    >
                      {rule.canClaimNow ? 'Check In' : 'Checked In'}
                    </button>
                  ) : rule.ruleCode === 'COMPLETE_SKILL_LESSON' ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('learn')}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/12 px-3 py-1.5 font-semibold text-white hover:bg-white/8"
                    >
                      <BookOpen className="h-3 w-3 text-[#27D9D0]" /> Open Learn
                    </button>
                  ) : rule.ruleCode === 'PUBLISH_PROJECT' ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('profile')}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/12 px-3 py-1.5 font-semibold text-white hover:bg-white/8"
                    >
                      <Rocket className="h-3 w-3 text-[#743BFF]" /> Add Project
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('communities')}
                      className="inline-flex items-center gap-1 rounded-xl border border-white/12 px-3 py-1.5 font-semibold text-white hover:bg-white/8"
                    >
                      <Users className="h-3 w-3 text-[#258BFF]" /> Communities
                    </button>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        </section>

        {/* Breakdown + DPDP Ad Compliance Status */}
        <aside className="space-y-4">
          <div className="ts-surface space-y-3 rounded-3xl p-5">
            <h2 className="font-heading text-sm font-bold text-white">Reward Breakdown</h2>
            {Object.keys(dashboard?.rewardBreakdown || {}).length === 0 ? (
              <p className="text-xs text-[#A5A9BC]">Complete your first quest to see category totals.</p>
            ) : (
              <div className="space-y-2.5">
                {Object.entries(dashboard?.rewardBreakdown || {}).map(([cat, amt]) => (
                  <div
                    key={cat}
                    className="flex items-center justify-between rounded-xl border border-white/8 bg-[#080910]/70 px-3 py-2 text-xs"
                  >
                    <span className="text-[#A5A9BC]">{CATEGORY_LABELS[cat] || cat}</span>
                    <span className="font-heading font-bold text-[#27D9D0]">+{amt} Ƭ</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 4.3: Advertising Compliance Status */}
          <div className="ts-surface space-y-2 rounded-3xl p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              {dashboard?.advertisingEligibility.eligible ? (
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              ) : (
                <Lock className="h-4 w-4 text-[#27D9D0]" />
              )}
              <span>Sponsored Ad-Rewards Policy</span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#A5A9BC]">
              {dashboard?.advertisingEligibility.eligible
                ? 'Verified 18+ opt-in account: server-verified (SSV) educational sponsor rewards are enabled.'
                : `Protected Student Mode (${dashboard?.advertisingEligibility.verifiedAgeBand || 'Minor Protection'}): Third-party behavioral and rewarded advertising are strictly disabled under DPDP Act 2023 minor safeguards.`}
            </p>
          </div>
        </aside>
      </div>

      {/* 3. IMMUTABLE TRANSACTION LEDGER TABLE (modern-web-guidance: responsive-table) */}
      <section className="ts-surface space-y-3.5 rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-bold text-white">
              Immutable Toins Transaction Ledger
            </h2>
            <p className="text-xs text-[#A5A9BC]">
              Every credit, purchase, refund, and reversal is permanently recorded with an idempotency key.
            </p>
          </div>

          <select
            aria-label="Filter transactions by category"
            value={txFilter}
            onChange={(e) => setTxFilter(e.target.value)}
            className="h-9 rounded-xl border border-white/12 bg-[#080910] px-3 text-xs text-white"
          >
            <option value="">All Categories</option>
            {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby={ledgerCaptionId}
          className="ts-responsive-table-wrap"
        >
          <table
            style={
              {
                '--label-2': '"Category"',
                '--label-3': '"Amount"',
                '--label-4': '"Balance After"',
                '--label-5': '"Status"',
                '--label-6': '"Timestamp"',
              } as React.CSSProperties
            }
          >
            <caption id={ledgerCaptionId} className="ts-visually-hidden">
              Toins wallet transaction history ledger
            </caption>
            <thead>
              <tr>
                <th scope="col">Event & Reference</th>
                <th scope="col">Category</th>
                <th scope="col">Amount</th>
                <th scope="col">Balance After</th>
                <th scope="col">Status</th>
                <th scope="col">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {filteredTxs.length === 0 ? (
                <tr>
                  <th scope="row">No transactions yet</th>
                  <td colSpan={5} className="text-[#A5A9BC]">
                    Complete a lesson or quiz to record your first ledger entry.
                  </td>
                </tr>
              ) : (
                filteredTxs.map((tx) => (
                  <tr key={tx.id}>
                    <th scope="row">
                      <div className="font-semibold text-white">{tx.sourceEvent}</div>
                      <div className="text-[10px] font-normal text-[#A5A9BC]">ID: {tx.id}</div>
                    </th>
                    <td className="text-[#A5A9BC]">
                      {CATEGORY_LABELS[tx.category] || tx.category}
                    </td>
                    <td>
                      <span
                        className={`font-heading font-bold ${
                          tx.signedAmount >= 0 ? 'text-emerald-400' : 'text-rose-300'
                        }`}
                      >
                        {tx.signedAmount >= 0 ? `+${tx.amount}` : `-${tx.amount}`} Ƭ
                      </span>
                    </td>
                    <td className="font-semibold text-white">{tx.balanceAfter} Ƭ</td>
                    <td>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          tx.status === 'COMPLETED'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : tx.status === 'REVERSED'
                            ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        {tx.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-xs text-[#A5A9BC]">
                      {new Date(tx.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* SKILL MASTERY QUIZ MODAL */}
      <ModalDialog
        open={quizOpen}
        onClose={() => setQuizOpen(false)}
        title="TeenStack Systems & Safety Mastery Quiz (+15 Ƭ)"
        subtitle="Answer all 3 questions accurately to earn your verified +15 Ƭ reward."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleQuizSubmit} className="space-y-4 text-xs">
          {QUIZ_QUESTIONS.map((item, qIdx) => (
            <fieldset key={item.q} className="space-y-2 rounded-2xl border border-white/10 bg-[#080910] p-3.5">
              <legend className="px-1 font-semibold text-white">{item.q}</legend>
              {item.options.map((opt, optIdx) => (
                <label
                  key={opt}
                  className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 hover:bg-white/5"
                >
                  <input
                    type="radio"
                    name={`quiz-q-${qIdx}`}
                    required
                    checked={quizAnswers[qIdx] === optIdx}
                    onChange={() =>
                      setQuizAnswers((prev) => prev.map((v, i) => (i === qIdx ? optIdx : v)))
                    }
                    className="accent-[#258BFF]"
                  />
                  <span className="text-[#A5A9BC]">{opt}</span>
                </label>
              ))}
            </fieldset>
          ))}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setQuizOpen(false)}
              className="rounded-xl border border-white/12 px-4 py-2 text-[#A5A9BC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={claimingCode === 'COMPLETE_SKILL_QUIZ'}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2 font-bold text-white"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Verify Answers & Claim +15 Ƭ</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* WEEKLY LEARNING CHALLENGE MODAL */}
      <ModalDialog
        open={challengeOpen}
        onClose={() => setChallengeOpen(false)}
        title="Weekly Engineering Challenge (+30 Ƭ)"
        subtitle="Explain an algorithm, hardware circuit, or UI optimization you built or studied this week."
      >
        <form onSubmit={handleChallengeSubmit} className="space-y-3.5 text-xs">
          <label className="block space-y-1.5">
            <span className="font-semibold text-white">Your Engineering Note or Solution (min 25 chars) *</span>
            <textarea
              required
              minLength={25}
              rows={4}
              value={challengeWriteup}
              onChange={(e) => setChallengeWriteup(e.target.value)}
              placeholder="Example: Implemented exponential backoff + SQLite BEGIN IMMEDIATE ledger locks to eliminate race conditions..."
              className="w-full rounded-xl border border-white/14 bg-[#080910] p-3 text-white"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setChallengeOpen(false)}
              className="rounded-xl border border-white/12 px-4 py-2 text-[#A5A9BC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={claimingCode === 'WEEKLY_CHALLENGE'}
              className="rounded-xl bg-gradient-to-r from-[#743BFF] to-[#258BFF] px-5 py-2 font-bold text-white"
            >
              Submit & Claim +30 Ƭ
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
