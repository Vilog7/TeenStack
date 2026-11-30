import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, XCircle, Loader2, ShieldCheck, ArrowRight } from 'lucide-react';
import { SPRINGS } from '../../lib/tokens';
import { api } from '../../lib/api';
import type { UserAccount } from '../../types';

interface ParentConsentReplyViewProps {
  replyToken: string;
  initialDecision: string;
  currentUser: UserAccount | null;
  onApprovedProceedToSetup: (updatedUser: UserAccount) => void;
  onRejectedReturnToLanding: () => void;
}

export function ParentConsentReplyView({
  replyToken,
  initialDecision,
  currentUser,
  onApprovedProceedToSetup,
  onRejectedReturnToLanding,
}: ParentConsentReplyViewProps) {
  const [status, setStatus] = useState<'loading' | 'choose' | 'approved' | 'rejected' | 'error'>(
    () => {
      const norm = initialDecision.trim().toLowerCase();
      return norm === 'yes' || norm === 'no' ? 'loading' : 'choose';
    }
  );
  const [studentName, setStudentName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const submitDecision = async (decision: 'yes' | 'no') => {
    if (!replyToken) {
      setStatus('error');
      setErrorMsg('Missing parental consent verification token.');
      return;
    }

    setStatus('loading');
    setErrorMsg('');
    try {
      const res = await api.respondToParentConsentEmail(replyToken, decision);
      setStudentName(res.studentName || 'your child');

      if (res.consentStatus === 'APPROVED') {
        const session = await api.me().catch(() => ({ authenticated: false, user: undefined }));
        if (session.authenticated && session.user && session.user.id === res.studentId) {
          onApprovedProceedToSetup(session.user);
          return;
        }
        if (currentUser && currentUser.id === res.studentId) {
          onApprovedProceedToSetup({
            ...currentUser,
            accountStatus: 'ACTIVE',
            verifiedAgeBand: 'VERIFIED_13_17',
          });
          return;
        }
        setStatus('approved');
      } else {
        // Parent entered No -> return back to landing page
        onRejectedReturnToLanding();
      }
    } catch (err: any) {
      setStatus('error');
      setErrorMsg(err.message || 'Unable to record parental consent response.');
    }
  };

  useEffect(() => {
    const norm = initialDecision.trim().toLowerCase();
    if (norm === 'yes' || norm === 'no') {
      void submitDecision(norm);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyToken, initialDecision]);

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-4 py-10 sm:px-6">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRINGS.morph}
        className="ts-surface-elevated space-y-5 rounded-3xl p-6 text-center sm:p-8"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#743BFF]/40 bg-[#743BFF]/15 text-[#27D9D0]">
          <ShieldCheck className="h-6 w-6" />
        </div>

        <div className="font-heading text-xs font-bold uppercase tracking-[0.2em] text-[#27D9D0]">
          TeenStack Parental Consent
        </div>

        {status === 'loading' && (
          <div className="space-y-3 py-4">
            <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#258BFF]" />
            <p className="text-sm text-[#A5A9BC]">Recording your parental consent response...</p>
          </div>
        )}

        {status === 'choose' && (
          <div className="space-y-5">
            <h1 className="font-heading text-2xl font-bold text-white">
              Do you approve your child&apos;s TeenStack registration?
            </h1>
            <p className="text-sm text-[#A5A9BC]">
              Selecting <strong className="text-white">Yes</strong> completes sign-up and unlocks profile setup. Selecting{' '}
              <strong className="text-white">No</strong> cancels registration immediately.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => submitDecision('yes')}
                className="inline-flex min-h-[48px] min-w-[130px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#27D9D0] to-[#258BFF] px-6 py-3 text-sm font-bold text-[#080910]"
              >
                <span>Yes</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => submitDecision('no')}
                className="inline-flex min-h-[48px] min-w-[130px] items-center justify-center rounded-2xl bg-rose-600 px-6 py-3 text-sm font-bold text-white hover:bg-rose-500"
              >
                No
              </button>
            </div>
          </div>
        )}

        {status === 'approved' && (
          <div className="space-y-3 py-2">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#27D9D0]" />
            <h1 className="font-heading text-2xl font-bold text-white">
              Parental Consent Approved
            </h1>
            <p className="text-sm text-[#A5A9BC]">
              Thank you! {studentName}&apos;s TeenStack sign-up is now complete and their screen has automatically moved to Profile Setup.
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-4 py-2">
            <XCircle className="mx-auto h-10 w-10 text-rose-400" />
            <h1 className="font-heading text-xl font-bold text-white">
              Unable to Process Link
            </h1>
            <p className="text-xs text-rose-200 sm:text-sm">{errorMsg}</p>
            <button
              type="button"
              onClick={onRejectedReturnToLanding}
              className="min-h-[44px] rounded-xl border border-white/15 bg-[#111426] px-5 py-2.5 text-xs font-semibold text-white hover:border-white/30"
            >
              Return to TeenStack
            </button>
          </div>
        )}
      </motion.section>
    </div>
  );
}
