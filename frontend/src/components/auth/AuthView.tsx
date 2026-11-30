import { useState, useRef, type FormEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { StudentCharactersPanel } from './StudentCharactersPanel';
import { SPRINGS } from '../../lib/tokens';
import { api } from '../../lib/api';
import {
  validateStudentEmailSync,
  verifyStudentEmailDeliverability,
} from '../../lib/emailValidation';
import { validateGenuinePhoneNumber } from '../../lib/phoneValidation';
import type { UserAccount, UserInteraction } from '../../types';

interface AuthViewProps {
  mode: 'login' | 'signup';
  onSwitchMode: (next: 'login' | 'signup') => void;
  onBackToLanding: () => void;
  onOpenParentPortal: () => void;
  onAuthenticated: (
    user: UserAccount,
    interactions: UserInteraction[],
    isNewSignup: boolean
  ) => void;
}

export function AuthView({
  mode,
  onSwitchMode,
  onBackToLanding,
  onAuthenticated,
}: AuthViewProps) {
  // Login state
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showForgotSheet, setShowForgotSheet] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);

  // Section 1: Student Registration Fields (Minimal Lawful Initial Collection)
  const [fullName, setFullName] = useState('');
  const [declaredDob, setDeclaredDob] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [username, setUsername] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  // UI feedback state
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Email authenticity & MX deliverability check state (post-interaction on blur & submit)
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const emailCheckSeqRef = useRef(0);
  const [emailEdited, setEmailEdited] = useState(false);
  const [emailCheckStatus, setEmailCheckStatus] = useState<
    'idle' | 'checking' | 'valid' | 'invalid'
  >('idle');
  const [emailError, setEmailError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const [politeAnnouncement, setPoliteAnnouncement] = useState('');

  const mobileInputRef = useRef<HTMLInputElement | null>(null);
  const [mobileEdited, setMobileEdited] = useState(false);
  const [mobileStatus, setMobileStatus] = useState<'idle' | 'valid' | 'invalid'>('idle');
  const [mobileError, setMobileError] = useState('');

  const runMobileValidation = (candidateMobile: string): boolean => {
    const check = validateGenuinePhoneNumber(candidateMobile, 'student mobile number');
    if (!check.valid) {
      const msg = check.error || 'Please enter a valid 10-digit student mobile number.';
      mobileInputRef.current?.setCustomValidity(msg);
      setMobileStatus('invalid');
      setMobileError(msg);
      return false;
    }
    mobileInputRef.current?.setCustomValidity('');
    setMobileStatus('valid');
    setMobileError('');
    return true;
  };

  const announceEmailIssuePolitely = (msg: string) => {
    setPoliteAnnouncement('');
    window.setTimeout(() => {
      setPoliteAnnouncement(`Email Address: Error: ${msg}`);
    }, 500);
  };

  const runFullEmailValidation = async (
    candidateEmail: string,
    announceOnError = false
  ): Promise<boolean> => {
    const syncRes = validateStudentEmailSync(candidateEmail);
    if (!syncRes.valid) {
      const msg = syncRes.error || 'Please enter a valid email address.';
      emailInputRef.current?.setCustomValidity(msg);
      setEmailCheckStatus('invalid');
      setEmailError(msg);
      setEmailSuggestion(syncRes.suggestion || '');
      if (announceOnError) announceEmailIssuePolitely(msg);
      return false;
    }

    emailInputRef.current?.setCustomValidity('');
    setEmailCheckStatus('checking');
    setEmailError('');
    setEmailSuggestion('');

    const seq = ++emailCheckSeqRef.current;
    const asyncRes = await verifyStudentEmailDeliverability(candidateEmail);
    if (seq !== emailCheckSeqRef.current) {
      return asyncRes.valid;
    }

    if (!asyncRes.valid) {
      const msg = asyncRes.error || 'Please enter a real, active email address.';
      emailInputRef.current?.setCustomValidity(msg);
      setEmailCheckStatus('invalid');
      setEmailError(msg);
      setEmailSuggestion(asyncRes.suggestion || '');
      if (announceOnError) announceEmailIssuePolitely(msg);
      return false;
    }

    emailInputRef.current?.setCustomValidity('');
    setEmailCheckStatus('valid');
    setEmailError('');
    setEmailSuggestion('');
    setPoliteAnnouncement('');
    return true;
  };

  const handleApplyEmailSuggestion = (suggested: string) => {
    setEmail(suggested);
    setEmailEdited(true);
    emailInputRef.current?.setCustomValidity('');
    setEmailSuggestion('');
    setEmailError('');
    void runFullEmailValidation(suggested, false);
    emailInputRef.current?.focus();
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await api.login({ identifier, password: loginPassword, rememberMe });
      onAuthenticated(res.user, res.interactions || [], false);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to sign in. Please check your credentials.');
      setSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const isEmailValid = await runFullEmailValidation(email, false);
    if (!isEmailValid) {
      emailInputRef.current?.focus();
      return;
    }

    const cleanUsername = username.trim().replace(/^@+/, '').toLowerCase();
    if (!/^[a-z0-9_.]{3,24}$/.test(cleanUsername)) {
      setErrorMsg(
        'Username must be 3–24 characters using letters, numbers, underscores (_), or dots (.).'
      );
      return;
    }
    const isMobileOk = runMobileValidation(mobile);
    if (!isMobileOk) {
      mobileInputRef.current?.focus();
      return;
    }
    if (!declaredDob) {
      setErrorMsg('Please enter your date of birth.');
      return;
    }
    if (!acceptedTerms) {
      setErrorMsg('Please accept the Terms of Service to continue.');
      return;
    }
    if (!acceptedPrivacy) {
      setErrorMsg('Please accept the Privacy Policy to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.signup({
        fullName: fullName.trim(),
        username: cleanUsername,
        email: email.trim(),
        phone: mobile.trim(),
        dob: declaredDob,
        age: 16,
        password: signupPassword,
        marketingOptIn,
        acceptedTerms,
        acceptedPrivacy,
      });
      onAuthenticated(res.user, [], true);
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to create registration record.');
      setSubmitting(false);
    }
  };

  return (
    <div className="relative z-10 mx-auto flex min-h-dvh max-w-6xl flex-col justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-6">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBackToLanding}
            aria-label="Back to landing page"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/12 bg-[#111426]/90 text-[#A5A9BC] hover:border-white/25 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onBackToLanding}
            className="font-heading text-base font-bold uppercase tracking-[0.2em] text-white sm:text-lg"
          >
            TEEN<span className="text-[#27D9D0]">STACK</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Morphing Segmented Switcher (Login <-> Sign Up) */}
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="relative inline-flex items-center rounded-2xl border border-white/12 bg-[#111426]/95 p-1"
          >
            {(['login', 'signup'] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  key={tab}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    setErrorMsg('');
                    setShowForgotSheet(false);
                    emailCheckSeqRef.current++;
                    emailInputRef.current?.setCustomValidity('');
                    setEmailCheckStatus('idle');
                    setEmailError('');
                    setEmailSuggestion('');
                    onSwitchMode(tab);
                  }}
                  className={`relative z-10 min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors sm:px-4 sm:text-sm ${
                    active ? 'text-white' : 'text-[#A5A9BC] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="auth-segmented-pill"
                      transition={SPRINGS.pill}
                      className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-[#743BFF] to-[#258BFF] shadow-[0_4px_16px_rgba(116,59,255,0.5)]"
                    />
                  )}
                  {tab === 'login' ? 'Log In' : 'Sign Up'}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Split Card */}
      <main className="my-auto py-3 sm:py-6">
        <motion.div
          layout
          layoutId="primary-auth-card"
          transition={SPRINGS.morph}
          className={`ts-surface-elevated mx-auto flex max-w-5xl flex-col gap-4 rounded-3xl p-3.5 sm:gap-6 sm:p-6 ${
            mode === 'login' ? 'lg:flex-row' : 'lg:flex-row-reverse'
          }`}
        >
          {/* Half 1: Interactive Student Characters Panel */}
          <div className="w-full lg:w-[46%]">
            <StudentCharactersPanel
              mode={mode}
              passwordFocused={passwordFocused}
              passwordVisible={showPassword}
            />
          </div>

          {/* Half 2: Morphing Form Panel */}
          <motion.div
            layout
            transition={SPRINGS.morph}
            className="flex w-full flex-col justify-center px-1 py-1 sm:px-5 sm:py-2 lg:w-[54%]"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {mode === 'login' ? (
                <motion.div
                  key="login-form-pane"
                  layout="position"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={SPRINGS.morph}
                  className="space-y-4 sm:space-y-5"
                >
                  <div>
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#27D9D0] sm:text-[11px]">
                      Student Portal
                    </span>
                    <h1
                      id="login-form-heading"
                      className="mt-0.5 font-heading text-xl font-bold text-white sm:text-3xl"
                    >
                      Log in to TeenStack
                    </h1>
                    <p className="mt-0.5 text-xs text-[#A5A9BC] sm:text-sm">
                      Enter your student email or username to open your workspace.
                    </p>
                  </div>

                  {errorMsg && (
                    <motion.div
                      layout
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <span>{errorMsg}</span>
                    </motion.div>
                  )}

                  {showForgotSheet ? (
                    <motion.div
                      layout
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={SPRINGS.modal}
                      className="space-y-4 rounded-2xl border border-[#258BFF]/35 bg-[#0B0E1F] p-4 sm:p-5"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-white">
                        <KeyRound className="h-4 w-4 text-[#258BFF]" />
                        <span>Reset your student password</span>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="reset-email" className="block text-xs font-medium text-white">
                          Student Email
                        </label>
                        <input
                          id="reset-email"
                          name="reset_email"
                          type="email"
                          autoComplete="email"
                          spellCheck={false}
                          autoCapitalize="none"
                          autoCorrect="off"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="you@school.edu.in"
                          className="ts-input w-full rounded-xl border border-white/14 bg-[#111426] px-3.5 py-2.5 text-base text-white placeholder:text-[#A5A9BC]/50 sm:text-sm"
                        />
                      </div>
                      {resetEmailSent && (
                        <div className="flex items-center gap-2 text-xs text-[#27D9D0]">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Recovery instructions queued for {identifier || 'your inbox'}.</span>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={async () => {
                            await api.requestPasswordReset(identifier.trim());
                            setResetEmailSent(true);
                          }}
                          className="min-h-[44px] rounded-xl bg-[#258BFF] px-4 py-2 text-xs font-semibold text-white"
                        >
                          Send Recovery Link
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowForgotSheet(false);
                            setResetEmailSent(false);
                          }}
                          className="min-h-[44px] rounded-xl border border-white/12 px-3.5 py-2 text-xs text-[#A5A9BC] hover:text-white"
                        >
                          Back to Log In
                        </button>
                      </div>
                    </motion.div>
                  ) : (
                    <form
                      aria-labelledby="login-form-heading"
                      method="POST"
                      action="/api/auth/login"
                      onSubmit={handleLoginSubmit}
                      className="space-y-3.5 sm:space-y-4"
                    >
                      <div>
                        <label htmlFor="login-identifier" className="mb-1.5 block text-xs font-medium text-white">
                          Username or Email
                        </label>
                        <input
                          id="login-identifier"
                          name="username"
                          type="text"
                          required
                          spellCheck={false}
                          autoCapitalize="none"
                          autoCorrect="off"
                          autoComplete="username"
                          enterKeyHint="next"
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="student@school.edu.in or username"
                          className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] px-4 py-2.5 text-base text-white placeholder:text-[#A5A9BC]/45 focus:border-[#743BFF] sm:text-sm"
                        />
                        <div className="ts-field-error mt-1.5 items-center gap-1.5 text-xs text-rose-400">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Please enter your username or email address.</span>
                        </div>
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label htmlFor="login-password" className="text-xs font-medium text-white">
                            Password
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowForgotSheet(true)}
                            className="text-xs font-medium text-[#258BFF] hover:text-[#27D9D0]"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            id="login-password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            enterKeyHint="done"
                            value={loginPassword}
                            onFocus={() => setPasswordFocused(true)}
                            onBlur={() => setPasswordFocused(false)}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="Enter your password"
                            className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] py-2.5 pr-12 pl-4 text-base text-white placeholder:text-[#A5A9BC]/45 focus:border-[#743BFF] sm:text-sm"
                          />
                          <button
                            type="button"
                            aria-pressed={showPassword}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute top-1/2 right-2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[#A5A9BC] hover:text-white"
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-0.5">
                        <div className="flex items-center gap-2 text-xs text-[#A5A9BC]">
                          <input
                            id="login-remember"
                            name="remember_me"
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(e) => setRememberMe(e.target.checked)}
                            className="h-4 w-4 rounded border-white/20 bg-[#0B0E1D] accent-[#743BFF]"
                          />
                          <label htmlFor="login-remember" className="cursor-pointer">
                            Remember me for 30 days
                          </label>
                        </div>
                      </div>

                      <motion.button
                        layout
                        type="submit"
                        disabled={submitting}
                        whileHover={{ scale: 1.01 }}
                        whileTap={{ scale: 0.98 }}
                        transition={SPRINGS.morph}
                        className="mt-1 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#743BFF] to-[#258BFF] px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_28px_-6px_rgba(116,59,255,0.75)] disabled:opacity-70"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="h-4 w-4 ts-spin" />
                            <span>Signing In…</span>
                          </>
                        ) : (
                          <>
                            <span>Log In</span>
                            <ArrowRight className="h-4 w-4" />
                          </>
                        )}
                      </motion.button>
                    </form>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-[#A5A9BC]">
                    <span>
                      New to TeenStack?{' '}
                      <button
                        type="button"
                        onClick={() => onSwitchMode('signup')}
                        className="font-semibold text-[#27D9D0] hover:underline"
                      >
                        Register Student Account →
                      </button>
                    </span>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="signup-form-pane"
                  layout="position"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  transition={SPRINGS.morph}
                  className="space-y-3"
                >
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#27D9D0] sm:text-[11px]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Step 1 of 3 · Identity-Verified Student Registration
                    </span>
                    <h1
                      id="signup-form-heading"
                      className="mt-0.5 font-heading text-xl font-bold text-white sm:text-2xl"
                    >
                      Create Temporary Registration
                    </h1>
                  </div>

                  {errorMsg && (
                    <motion.div
                      layout
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      <span>{errorMsg}</span>
                    </motion.div>
                  )}

                  <form
                    aria-labelledby="signup-form-heading"
                    method="POST"
                    action="/api/auth/signup"
                    onSubmit={handleSignupSubmit}
                    className="space-y-3"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="signup-name" className="mb-1 block text-xs font-medium text-white">
                          Full Name
                        </label>
                        <input
                          id="signup-name"
                          name="full_name"
                          type="text"
                          required
                          minLength={2}
                          autoComplete="name"
                          enterKeyHint="next"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Aarav Kulkarni"
                          className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] px-3.5 py-2 text-base text-white placeholder:text-[#A5A9BC]/45 focus:border-[#743BFF] sm:text-sm"
                        />
                        <div className="ts-field-error mt-1 items-center gap-1.5 text-xs text-rose-400">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Enter your full name as shown on your identity document.</span>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="signup-dob" className="mb-1 block text-xs font-medium text-white">
                          Date of Birth
                        </label>
                        <input
                          id="signup-dob"
                          name="declared_dob"
                          type="date"
                          required
                          autoComplete="bday"
                          value={declaredDob}
                          onChange={(e) => setDeclaredDob(e.target.value)}
                          className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] px-3 py-2 text-base text-white focus:border-[#743BFF] sm:text-sm"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="signup-email" className="mb-1 block text-xs font-medium text-white">
                          Email Address
                        </label>
                        <div className="relative">
                          <input
                            ref={emailInputRef}
                            id="signup-email"
                            name="email"
                            type="email"
                            required
                            spellCheck={false}
                            autoCapitalize="none"
                            autoCorrect="off"
                            autoComplete="email"
                            enterKeyHint="next"
                            value={email}
                            aria-invalid={emailCheckStatus === 'invalid' ? 'true' : 'false'}
                            aria-describedby={
                              emailCheckStatus === 'invalid' ? 'signup-email-error' : undefined
                            }
                            data-email-verified={emailCheckStatus === 'valid' ? 'true' : undefined}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setEmail(nextVal);
                              setEmailEdited(true);
                              emailCheckSeqRef.current++;
                              emailInputRef.current?.setCustomValidity('');
                              if (emailCheckStatus === 'invalid') {
                                const sync = validateStudentEmailSync(nextVal);
                                if (sync.valid) {
                                  setEmailCheckStatus('idle');
                                  setEmailError('');
                                  setEmailSuggestion('');
                                  setPoliteAnnouncement('');
                                }
                              } else if (emailCheckStatus !== 'idle') {
                                setEmailCheckStatus('idle');
                              }
                            }}
                            onBlur={() => {
                              if (!emailEdited && !email.trim()) return;
                              if (!email.trim()) {
                                const msg = 'Please enter your email address.';
                                emailInputRef.current?.setCustomValidity(msg);
                                setEmailCheckStatus('invalid');
                                setEmailError(msg);
                                setEmailSuggestion('');
                                announceEmailIssuePolitely(msg);
                                return;
                              }
                              void runFullEmailValidation(email, true);
                            }}
                            onInvalid={() => {
                              const sync = validateStudentEmailSync(email);
                              const msg = sync.error || 'Please enter a valid email address.';
                              setEmailCheckStatus('invalid');
                              setEmailError(msg);
                              setEmailSuggestion(sync.suggestion || '');
                            }}
                            placeholder="student@school.edu.in"
                            className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] py-2 pr-10 pl-3.5 text-base text-white placeholder:text-[#A5A9BC]/45 focus:border-[#743BFF] sm:text-sm"
                          />
                          {emailCheckStatus === 'checking' && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[#258BFF]"
                            >
                              <Loader2 className="h-4 w-4 animate-spin" />
                            </span>
                          )}
                          {emailCheckStatus === 'valid' && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[#27D9D0]"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </span>
                          )}
                          {emailCheckStatus === 'invalid' && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-rose-400"
                            >
                              <AlertCircle className="h-4 w-4" />
                            </span>
                          )}
                        </div>
                        {emailCheckStatus === 'checking' && (
                          <div className="mt-1 text-[11px] text-[#258BFF]">
                            Checking whether this email domain can receive mail...
                          </div>
                        )}
                        {emailCheckStatus === 'invalid' && emailError && (
                          <div
                            id="signup-email-error"
                            className="mt-1 space-y-1.5 text-xs text-rose-400"
                          >
                            <div className="flex items-start gap-1.5">
                              <span role="img" aria-label="Error" className="mt-0.5 shrink-0">
                                <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <span>{emailError}</span>
                            </div>
                            {emailSuggestion && (
                              <button
                                type="button"
                                onClick={() => handleApplyEmailSuggestion(emailSuggestion)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#27D9D0]/45 bg-[#27D9D0]/12 px-2.5 py-1 text-[11px] font-semibold text-[#27D9D0] hover:bg-[#27D9D0]/22"
                              >
                                <span>Did you mean {emailSuggestion}?</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div>
                        <label htmlFor="signup-mobile" className="mb-1 block text-xs font-medium text-white">
                          Student Mobile Number
                        </label>
                        <div className="relative">
                          <input
                            ref={mobileInputRef}
                            id="signup-mobile"
                            name="mobile"
                            type="tel"
                            required
                            autoComplete="tel"
                            enterKeyHint="next"
                            value={mobile}
                            aria-invalid={mobileStatus === 'invalid' ? 'true' : 'false'}
                            aria-describedby={
                              mobileStatus === 'invalid' ? 'signup-mobile-error' : undefined
                            }
                            data-email-verified={mobileStatus === 'valid' ? 'true' : undefined}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setMobile(nextVal);
                              setMobileEdited(true);
                              mobileInputRef.current?.setCustomValidity('');
                              if (mobileStatus === 'invalid') {
                                const check = validateGenuinePhoneNumber(
                                  nextVal,
                                  'student mobile number'
                                );
                                if (check.valid) {
                                  setMobileStatus('idle');
                                  setMobileError('');
                                }
                              } else if (mobileStatus !== 'idle') {
                                setMobileStatus('idle');
                              }
                            }}
                            onBlur={() => {
                              if (!mobileEdited && !mobile.trim()) return;
                              runMobileValidation(mobile);
                            }}
                            placeholder="+91 98450 62719"
                            className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] py-2 pr-10 pl-3.5 text-base text-white placeholder:text-[#A5A9BC]/45 focus:border-[#743BFF] sm:text-sm"
                          />
                          {mobileStatus === 'valid' && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[#27D9D0]"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </span>
                          )}
                          {mobileStatus === 'invalid' && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-rose-400"
                            >
                              <AlertCircle className="h-4 w-4" />
                            </span>
                          )}
                        </div>
                        {mobileStatus === 'invalid' && mobileError && (
                          <div
                            id="signup-mobile-error"
                            className="mt-1 flex items-start gap-1.5 text-xs text-rose-400"
                          >
                            <span role="img" aria-label="Error" className="mt-0.5 shrink-0">
                              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            </span>
                            <span>{mobileError}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="signup-username" className="mb-1 block text-xs font-medium text-white">
                          Username
                        </label>
                        <div className="relative">
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-semibold text-[#27D9D0]"
                          >
                            @
                          </span>
                          <input
                            id="signup-username"
                            name="username"
                            type="text"
                            required
                            minLength={3}
                            maxLength={24}
                            pattern="[a-z0-9_.]{3,24}"
                            spellCheck={false}
                            autoCapitalize="none"
                            autoCorrect="off"
                            autoComplete="username"
                            enterKeyHint="next"
                            value={username}
                            onChange={(e) =>
                              setUsername(
                                e.target.value.replace(/^@+/, '').replace(/\s+/g, '_').toLowerCase()
                              )
                            }
                            placeholder="aarav_builds"
                            className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] py-2 pr-3.5 pl-8 text-base text-white placeholder:text-[#A5A9BC]/45 focus:border-[#743BFF] sm:text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="signup-password" className="mb-1 block text-xs font-medium text-white">
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="signup-password"
                            name="new_password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            enterKeyHint="done"
                            value={signupPassword}
                            onFocus={() => setPasswordFocused(true)}
                            onBlur={() => setPasswordFocused(false)}
                            onChange={(e) => setSignupPassword(e.target.value)}
                            placeholder="Create password"
                            className="ts-input min-h-[48px] w-full rounded-xl border border-white/14 bg-[#0B0E1D] py-2 pr-12 pl-3.5 text-base text-white placeholder:text-[#A5A9BC]/45 focus:border-[#743BFF] sm:text-sm"
                          />
                          <button
                            type="button"
                            aria-pressed={showPassword}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setShowPassword((v) => !v)}
                            className="absolute top-1/2 right-2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[#A5A9BC] hover:text-white"
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                    </div>

                    <fieldset className="space-y-1 rounded-2xl border border-white/10 bg-[#0B0E1D]/75 px-3.5 py-2">
                      <legend className="ts-visually-hidden">
                        Legal agreements and marketing communication preferences
                      </legend>

                      <div className="flex min-h-[44px] items-center gap-3">
                        <input
                          id="signup-accept-terms"
                          name="accepted_terms"
                          type="checkbox"
                          required
                          checked={acceptedTerms}
                          onChange={(e) => {
                            setAcceptedTerms(e.target.checked);
                            if (errorMsg) setErrorMsg('');
                          }}
                          className="ts-checkbox text-sm"
                        />
                        <label
                          htmlFor="signup-accept-terms"
                          className="cursor-pointer text-xs leading-snug text-[#A5A9BC]"
                        >
                          I agree to the{' '}
                          <a
                            href="#/terms"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[#27D9D0] underline decoration-[#27D9D0]/50 underline-offset-2 hover:text-white"
                          >
                            Terms of Service
                          </a>
                        </label>
                      </div>

                      <div className="flex min-h-[44px] items-center gap-3 border-t border-white/6">
                        <input
                          id="signup-accept-privacy"
                          name="accepted_privacy"
                          type="checkbox"
                          required
                          checked={acceptedPrivacy}
                          onChange={(e) => {
                            setAcceptedPrivacy(e.target.checked);
                            if (errorMsg) setErrorMsg('');
                          }}
                          className="ts-checkbox text-sm"
                        />
                        <label
                          htmlFor="signup-accept-privacy"
                          className="cursor-pointer text-xs leading-snug text-[#A5A9BC]"
                        >
                          I have read and agree to the{' '}
                          <a
                            href="#/privacy"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[#27D9D0] underline decoration-[#27D9D0]/50 underline-offset-2 hover:text-white"
                          >
                            Privacy Policy
                          </a>
                        </label>
                      </div>

                      <div className="flex min-h-[44px] items-center gap-3 border-t border-white/6">
                        <input
                          id="signup-marketing-optin"
                          name="marketing_opt_in"
                          type="checkbox"
                          checked={marketingOptIn}
                          onChange={(e) => setMarketingOptIn(e.target.checked)}
                          className="ts-checkbox text-sm"
                        />
                        <label
                          htmlFor="signup-marketing-optin"
                          className="cursor-pointer text-xs leading-snug text-[#A5A9BC]"
                        >
                          Send me Marketing Messages, hackathon updates, and TeenStack announcements
                        </label>
                      </div>
                    </fieldset>

                    <motion.button
                      layout
                      type="submit"
                      disabled={submitting}
                      whileHover={{ scale: 1.01 }}
                      whileTap={{ scale: 0.98 }}
                      transition={SPRINGS.morph}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#743BFF] via-[#4D63FF] to-[#258BFF] px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_28px_-6px_rgba(116,59,255,0.75)] disabled:opacity-70"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="h-4 w-4 ts-spin" />
                          <span>Creating Pending Registration…</span>
                        </>
                      ) : (
                        <>
                          <span>Continue to Age Verification</span>
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </motion.button>
                  </form>

                  <p className="text-center text-xs text-[#A5A9BC]">
                    Already verified?{' '}
                    <button
                      type="button"
                      onClick={() => onSwitchMode('login')}
                      className="font-semibold text-[#27D9D0] hover:underline"
                    >
                      ← Log In
                    </button>
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      </main>
      <div aria-live="polite" className="ts-visually-hidden">
        {politeAnnouncement}
      </div>
    </div>
  );
}
