import { ArrowLeft, ShieldCheck, Scale } from 'lucide-react';

interface LegalDocumentViewProps {
  docType: 'terms' | 'privacy';
  onSwitchDoc: (next: 'terms' | 'privacy') => void;
  onBackToSignup: () => void;
}

export function LegalDocumentView({
  docType,
  onSwitchDoc,
  onBackToSignup,
}: LegalDocumentViewProps) {
  const isTerms = docType === 'terms';

  return (
    <div className="relative z-10 mx-auto max-w-4xl px-4 py-8 text-white sm:px-8 sm:py-12">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToSignup}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/14 bg-[#111426] px-3.5 py-2 text-xs font-semibold text-white hover:border-[#27D9D0]"
          >
            <ArrowLeft className="h-4 w-4 text-[#27D9D0]" />
            <span>Back to Sign Up</span>
          </button>
          <span className="font-heading text-base font-bold uppercase tracking-[0.2em] text-white">
            TEEN<span className="text-[#27D9D0]">STACK</span>
          </span>
        </div>

        <div className="inline-flex rounded-xl border border-white/12 bg-[#111426] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => onSwitchDoc('terms')}
            className={`rounded-lg px-3.5 py-1.5 transition-colors ${
              isTerms
                ? 'bg-gradient-to-r from-[#743BFF] to-[#258BFF] text-white'
                : 'text-[#A5A9BC] hover:text-white'
            }`}
          >
            Terms of Service
          </button>
          <button
            type="button"
            onClick={() => onSwitchDoc('privacy')}
            className={`rounded-lg px-3.5 py-1.5 transition-colors ${
              !isTerms
                ? 'bg-gradient-to-r from-[#743BFF] to-[#258BFF] text-white'
                : 'text-[#A5A9BC] hover:text-white'
            }`}
          >
            Privacy Policy
          </button>
        </div>
      </header>

      <main className="ts-surface-elevated mt-6 space-y-6 rounded-3xl p-6 sm:p-9">
        <div className="space-y-2 border-b border-white/10 pb-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#27D9D0]/35 bg-[#27D9D0]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#27D9D0]">
            {isTerms ? <Scale className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            <span>{isTerms ? 'Platform Agreement' : 'Student Data Protection'}</span>
          </div>
          <h1 className="font-heading text-2xl font-bold text-white sm:text-3xl">
            {isTerms ? 'TeenStack Terms of Service' : 'TeenStack Privacy Policy'}
          </h1>
          <p className="text-xs text-[#A5A9BC]">Effective Date: November 2026 · TeenStack Ecosystem</p>
        </div>

        {isTerms ? (
          <div className="space-y-5 text-xs leading-relaxed text-[#A5A9BC] sm:text-sm">
            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">1. Eligibility & Account Verification</h2>
              <p>
                TeenStack is a student networking, learning, community, and showcase ecosystem designed for eligible students aged 13 and above. Accounts for students aged 13–17 require verifiable age confirmation and verifiable parental or legal-guardian consent prior to full activation.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">2. Community Conduct & Student Safety</h2>
              <p>
                Members agree to collaborate constructively, share authentic student projects, respect intellectual property, and refrain from harassment, bullying, spam, or sharing private personal contact details in public channels. Moderators and automated safety filters enforce these standards across all posts, chats, and communities.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">3. Toins Virtual Points & TeenStack Shop</h2>
              <p>
                Toins (Ƭ) are internal, non-transferable platform loyalty rewards earned through verified learning and community participation. Toins carry no cash value, are not cryptocurrency or bank deposits, and may only be redeemed for eligible digital cosmetics inside TeenStack. Physical store orders in INR (₹) for students under 18 require explicit guardian approval before payment processing.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">4. Account Termination & Updates</h2>
              <p>
                You or your verified guardian may request account restriction, consent withdrawal, or permanent account deletion at any time. TeenStack reserves the right to suspend accounts that violate student safety rules or attempt to manipulate platform rewards.
              </p>
            </section>
          </div>
        ) : (
          <div className="space-y-5 text-xs leading-relaxed text-[#A5A9BC] sm:text-sm">
            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">1. Data Minimization & What We Collect</h2>
              <p>
                We collect only the information needed to operate your student account: your name, contact email, mobile number, date-of-birth declaration, username, hashed password, and the projects, posts, and learning progress you choose to create. TeenStack never stores raw government ID numbers, Aadhaar numbers, or biometric scans.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">2. Encryption & Security Safeguards</h2>
              <p>
                Sensitive personal fields (such as email, mobile number, and shipping addresses) are encrypted at rest using AES-256-GCM, and passwords are protected with salted Scrypt hashing.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">3. Minor Protection & Marketing Preferences</h2>
              <p>
                In compliance with the Digital Personal Data Protection (DPDP) Act 2023, TeenStack strictly disables behavioral tracking and third-party targeted advertising for minor students under 18. Optional marketing messages are sent only when explicitly opted into and can be turned off at any time.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="font-heading text-base font-bold text-white">4. Access, Export & Right to Erasure</h2>
              <p>
                Students and verified parents can export their account data in JSON format from Profile Settings, withdraw parental consent at any time, or request complete data erasure.
              </p>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
