export interface EmailValidationResult {
  valid: boolean;
  code?: string;
  error?: string;
  suggestion?: string;
  normalizedEmail?: string;
  domain?: string;
  mxVerified?: boolean;
}

const MX_CACHE_TTL_MS = 15 * 60 * 1000;
const mxDomainCache = new Map<string, { deliverable: boolean; expiresAt: number }>();

const RESERVED_INVALID_TLDS = new Set([
  'invalid',
  'test',
  'example',
  'localhost',
  'local',
  'internal',
  'lan',
  'arpa',
  'onion',
  'corp',
  'home',
]);

const DOMAIN_TYPO_SUGGESTIONS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gimail.com': 'gmail.com',
  'ggmail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.om': 'gmail.com',
  'gmail.cmo': 'gmail.com',
  'gmail.comm': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.net': 'gmail.com',
  'gmail.org': 'gmail.com',
  'gmail.in': 'gmail.com',
  'gmail.edu': 'gmail.com',
  'googlemial.com': 'googlemail.com',
  'googlemal.com': 'googlemail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outloook.com': 'outlook.com',
  'oulook.com': 'outlook.com',
  'outlook.co': 'outlook.com',
  'outlook.con': 'outlook.com',
  'outlook.cm': 'outlook.com',
  'hotmial.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'homail.com': 'hotmail.com',
  'hotmaill.com': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'hotmail.cm': 'hotmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'yahho.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'yahoo.cm': 'yahoo.com',
  'ymial.com': 'ymail.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'iclould.com': 'icloud.com',
  'icloud.co': 'icloud.com',
  'icloud.con': 'icloud.com',
  'protonmal.com': 'protonmail.com',
  'protonmial.com': 'protonmail.com',
  'protonmail.co': 'protonmail.com',
  'protonmail.con': 'protonmail.com',
  'prton.me': 'proton.me',
  'protn.me': 'proton.me',
  'rediffmial.com': 'rediffmail.com',
  'redifmail.com': 'rediffmail.com',
  'zohomial.com': 'zohomail.com',
};

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  '1secmail.com',
  '1secmail.org',
  '1secmail.net',
  'esiix.com',
  'wwjmp.com',
  'dcctb.com',
  'emailfake.com',
  'generator.email',
  'tempm.com',
  'moakt.com',
  'tmail.ws',
  'anonbox.net',
  'luxusmail.org',
  'inboxes.com',
  'mailslurp.com',
  'guerrillamail.de',
  'guerrillamail.biz',
  'guerrillamail.info',
  'linshiyouxiang.net',
  '10minutemail.com',
  '10minutemail.net',
  '20minutemail.com',
  'temp-mail.org',
  'temp-mail.io',
  'tempmail.com',
  'tempmail.net',
  'tempmail.org',
  'tempmailo.com',
  'tmpmail.org',
  'tmpmail.net',
  'tempail.com',
  'tempr.email',
  'mailinator.com',
  'mailinater.com',
  'mailin8r.com',
  'notmailinator.com',
  'tmailinator.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'sharklasers.com',
  'grr.la',
  'pokemail.net',
  'spam4.me',
  'yopmail.com',
  'yopmail.fr',
  'yopmail.net',
  'cool.fr.nf',
  'jetable.org',
  'jetable.com',
  'trashmail.com',
  'trashmail.net',
  'trashmail.org',
  'trashmail.me',
  'trash-mail.com',
  'trash-mail.at',
  'trash-mail.de',
  'trashemail.de',
  'trashymail.com',
  'dispostable.com',
  'mailnesia.com',
  'maildrop.cc',
  'getnada.com',
  'nada.email',
  'inboxbear.com',
  'mohmal.com',
  'fakeinbox.com',
  'fakemailgenerator.com',
  'throwawaymail.com',
  'throwaway.email',
  'throwam.com',
  'mintemail.com',
  'mytemp.email',
  'burnermail.io',
  'emailondeck.com',
  'harakirimail.com',
  'inboxkitten.com',
  'mailcatch.com',
  'mailnull.com',
  'mailsac.com',
  'spamgourmet.com',
  'wegwerfmail.de',
  'dropmail.me',
  'crazymailing.com',
  'discard.email',
  'discardmail.com',
  'mailpoof.com',
  'mailforspam.com',
  'spambox.us',
  'binkmail.com',
  'bobmail.info',
  'devnullmail.com',
  'dodgit.com',
  'e4ward.com',
  'emailias.com',
  'ephemail.net',
  'filzmail.com',
  'getairmail.com',
  'gishpuppy.com',
  'incognitomail.org',
  'instantemailaddress.com',
  'kasmail.com',
  'mailblocks.com',
  'mailexpire.com',
  'mailmetrash.com',
  'mailscrap.com',
  'mailshell.com',
  'mailsiphon.com',
  'mailzilla.com',
  'meltmail.com',
  'mt2015.com',
  'nobulk.com',
  'nomail2me.com',
  'nowmymail.com',
  'objectmail.com',
  'oneoffemail.com',
  'onewaymail.com',
  'pookmail.com',
  'proxymail.eu',
  'quickinbox.com',
  'rcpt.at',
  'rmqkr.net',
  'safetymail.info',
  'selfdestructingmail.com',
  'sendspamhere.com',
  'shiftmail.com',
  'slopsbox.com',
  'snakemail.com',
  'sneakemail.com',
  'sofort-mail.de',
  'sogetthis.com',
  'spam.la',
  'spambob.com',
  'spambog.com',
  'spamcero.com',
  'spamday.com',
  'spamex.com',
  'spamfree24.org',
  'spamhole.com',
  'spaml.com',
  'spammotel.com',
  'spamobox.com',
  'spamspot.com',
  'spamtroll.net',
  'superrito.com',
  'teleworm.us',
  'tempemail.com',
  'tempemail.net',
  'tempinbox.com',
  'tempmail2.com',
  'tempomail.fr',
  'temporaryemail.net',
  'temporaryinbox.com',
  'thankyou2010.com',
  'thisisnotmyrealemail.com',
  'tradermail.info',
  'wegwerfadresse.de',
  'wh4f.org',
  'whyspam.me',
  'willselfdestruct.com',
  'wuzupmail.net',
  'xagloo.com',
  'xmaily.com',
  'zehnminutenmail.de',
  'zippymail.info',
]);

const FAKE_OR_PLACEHOLDER_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.edu',
  'example.in',
  'test.com',
  'testing.com',
  'tester.com',
  'fake.com',
  'fakemail.com',
  'fakeemail.com',
  'wrong.com',
  'wrongemail.com',
  'random.com',
  'randommail.com',
  'dummy.com',
  'sample.com',
  'none.com',
  'null.com',
  'invalid.com',
  'asdf.com',
  'asdfg.com',
  'asdfgh.com',
  'qwerty.com',
  'zxcv.com',
  'abc.com',
  'abcd.com',
  'xyz.com',
  '123.com',
  '1234.com',
  '12345.com',
  'domain.com',
  'yourdomain.com',
  'mydomain.com',
  'noemail.com',
  'nomail.com',
  'anything.com',
  'something.com',
  'whatever.com',
  'blah.com',
  'idk.com',
]);

const PLACEHOLDER_EXACT_EMAILS = new Set([
  'student@school.edu.in',
  'you@example.com',
  'name@example.com',
  'user@example.com',
  'test@gmail.com',
  'abc@gmail.com',
]);

const FAKE_LOCAL_ROOTS = new Set([
  'fake',
  'fakemail',
  'fakeemail',
  'fakeuser',
  'wrong',
  'wrongemail',
  'random',
  'randomemail',
  'randomuser',
  'dummy',
  'testing',
  'tester',
  'noreply',
  'dontreply',
  'blah',
  'blahblah',
  'whatever',
  'noname',
  'trashmail',
  'spammer',
  'notreal',
  'invalid',
  'asdf',
  'asdfg',
  'asdfgh',
  'asdfghj',
  'asdfghjk',
  'asdfghjkl',
  'qwerty',
  'qwert',
  'qwertyuiop',
  'zxcv',
  'zxcvb',
  'zxcvbn',
  'zxcvbnm',
  'qazwsx',
  'abcdef',
  'abcdefg',
  'xyzxyz',
]);

const KEYBOARD_WALKS = [
  'qwert',
  'werty',
  'ertyu',
  'rtyui',
  'tyuio',
  'yuiop',
  'asdfg',
  'sdfgh',
  'dfghj',
  'fghjk',
  'ghjkl',
  'zxcvb',
  'xcvbn',
  'cvbnm',
  'poiuy',
  'oiuyt',
  'lkjhg',
  'kjhgf',
  'mnbvc',
  'nbvcx',
  'qazws',
  'azwsx',
];

const SEQUENTIAL_RUNS = [
  '123456',
  '234567',
  '345678',
  '456789',
  '567890',
  '012345',
  '987654',
  '876543',
  'abcdef',
  'bcdefg',
];

const VERIFIED_MAJOR_PROVIDER_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'outlook.in',
  'hotmail.com',
  'live.com',
  'yahoo.com',
  'yahoo.in',
  'yahoo.co.in',
  'ymail.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'zohomail.in',
  'zohomail.com',
  'aol.com',
  'rediffmail.com',
]);

const TOP_TYPO_TARGETS = [
  'gmail.com',
  'outlook.com',
  'hotmail.com',
  'yahoo.com',
  'icloud.com',
  'protonmail.com',
];

function levenshteinOneEdit(a: string, b: string): boolean {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else {
      edits++;
      if (edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
  }
  if (i < a.length || j < b.length) edits++;
  return edits === 1;
}

function looksLikeRandomGibberish(alphaOnly: string): boolean {
  if (!alphaOnly) return false;
  if (/(.)\1{4,}/.test(alphaOnly)) return true;
  for (const walk of KEYBOARD_WALKS) {
    if (alphaOnly.includes(walk)) return true;
  }
  if (alphaOnly.length >= 5 && !/[aeiouy]/.test(alphaOnly)) return true;
  if (/[^aeiouy]{7,}/.test(alphaOnly)) return true;
  return false;
}

export function validateStudentEmailSync(rawEmail: string): EmailValidationResult {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) {
    return {
      valid: false,
      code: 'EMAIL_REQUIRED',
      error: 'Please enter your email address.',
    };
  }
  if (email.length > 254 || /\s/.test(email)) {
    return {
      valid: false,
      code: 'EMAIL_SYNTAX_INVALID',
      error: 'Please enter a valid email address in the format name@domain.com.',
    };
  }

  if (PLACEHOLDER_EXACT_EMAILS.has(email)) {
    return {
      valid: false,
      code: 'EMAIL_PLACEHOLDER',
      error: 'Please enter your own real email address instead of an example placeholder.',
    };
  }

  const parts = email.split('@');
  if (parts.length !== 2) {
    return {
      valid: false,
      code: 'EMAIL_SYNTAX_INVALID',
      error: 'Please enter a valid email address containing a single @ symbol.',
    };
  }

  const [local, domain] = parts;
  if (!local || local.length > 64 || !domain || domain.length < 4 || domain.length > 253) {
    return {
      valid: false,
      code: 'EMAIL_SYNTAX_INVALID',
      error: 'Please enter a valid email address in the format name@domain.com.',
    };
  }

  if (
    local.startsWith('.') ||
    local.endsWith('.') ||
    local.includes('..') ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
  ) {
    return {
      valid: false,
      code: 'EMAIL_LOCAL_INVALID',
      error: 'The username part before @ contains invalid characters or placement of dots.',
    };
  }

  const domainLabels = domain.split('.');
  if (domainLabels.length < 2) {
    return {
      valid: false,
      code: 'EMAIL_DOMAIN_INVALID',
      error: 'Please include a complete email domain (for example, @gmail.com or @school.edu.in).',
    };
  }

  for (const label of domainLabels) {
    if (!label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      return {
        valid: false,
        code: 'EMAIL_DOMAIN_INVALID',
        error: `The email domain "${domain}" is not formatted correctly.`,
      };
    }
  }

  const tld = domainLabels[domainLabels.length - 1];
  if (!/^(?:[a-z]{2,24}|xn--[a-z0-9]{2,20})$/.test(tld) || RESERVED_INVALID_TLDS.has(tld)) {
    return {
      valid: false,
      code: 'EMAIL_TLD_INVALID',
      error: `".${tld}" is not a valid email top-level domain. Please enter a real email address.`,
    };
  }

  // 1. Typo-squatted / misspelled provider check
  const directSuggestion = DOMAIN_TYPO_SUGGESTIONS[domain];
  if (directSuggestion) {
    const suggestedEmail = `${local}@${directSuggestion}`;
    return {
      valid: false,
      code: 'EMAIL_DOMAIN_TYPO',
      suggestion: suggestedEmail,
      error: `"${domain}" looks like a typo. Did you mean ${suggestedEmail}?`,
    };
  }

  if (!VERIFIED_MAJOR_PROVIDER_DOMAINS.has(domain)) {
    for (const target of TOP_TYPO_TARGETS) {
      if (levenshteinOneEdit(domain, target)) {
        const suggestedEmail = `${local}@${target}`;
        return {
          valid: false,
          code: 'EMAIL_DOMAIN_TYPO',
          suggestion: suggestedEmail,
          error: `"${domain}" looks like a typo. Did you mean ${suggestedEmail}?`,
        };
      }
    }
  }

  // 2. Disposable / burner domain check
  for (const disp of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain === disp || domain.endsWith(`.${disp}`)) {
      return {
        valid: false,
        code: 'EMAIL_DISPOSABLE_BLOCKED',
        error: 'Temporary or disposable email addresses are not permitted on TeenStack.',
      };
    }
  }

  // 3. Explicit fake / dummy / placeholder domain check
  if (FAKE_OR_PLACEHOLDER_DOMAINS.has(domain)) {
    return {
      valid: false,
      code: 'EMAIL_FAKE_DOMAIN',
      error: `"${domain}" is a placeholder or test domain. Please enter your real email address.`,
    };
  }

  // 4. Provider-specific mailbox rules
  const baseLocal = local.split('+')[0];
  const alnumLocal = baseLocal.replace(/[^a-z0-9]/g, '');
  if (alnumLocal.length < 2) {
    return {
      valid: false,
      code: 'EMAIL_LOCAL_TOO_SHORT',
      error: 'Please enter a complete email username before the @ symbol.',
    };
  }

  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    if (!/^[a-z0-9.]+$/.test(baseLocal)) {
      return {
        valid: false,
        code: 'EMAIL_GMAIL_FORMAT',
        error: 'Gmail addresses can only contain letters, numbers, and periods before @gmail.com.',
      };
    }
    const gmailNoDots = baseLocal.replace(/\./g, '');
    if (gmailNoDots.length < 6 || gmailNoDots.length > 30) {
      return {
        valid: false,
        code: 'EMAIL_GMAIL_LENGTH',
        error: 'Gmail usernames must be between 6 and 30 characters before @gmail.com.',
      };
    }
  } else if (domain === 'yahoo.com' || domain === 'yahoo.in' || domain === 'ymail.com') {
    if (!/^[a-z][a-z0-9._]{3,31}$/.test(baseLocal)) {
      return {
        valid: false,
        code: 'EMAIL_PROVIDER_FORMAT',
        error: `Please enter a valid ${domain} address (must start with a letter and be at least 4 characters).`,
      };
    }
  } else if (
    domain === 'outlook.com' ||
    domain === 'outlook.in' ||
    domain === 'hotmail.com' ||
    domain === 'live.com'
  ) {
    if (!/^[a-z][a-z0-9._-]{1,63}$/.test(baseLocal)) {
      return {
        valid: false,
        code: 'EMAIL_PROVIDER_FORMAT',
        error: `Please enter a valid ${domain} address starting with a letter.`,
      };
    }
  } else if (domain === 'icloud.com' || domain === 'me.com') {
    if (!/^[a-z][a-z0-9._]{2,19}$/.test(baseLocal)) {
      return {
        valid: false,
        code: 'EMAIL_PROVIDER_FORMAT',
        error: `Please enter a valid ${domain} address (3–20 characters, starting with a letter).`,
      };
    }
  }

  // 5. Random / placeholder / keyboard-mash local-part & domain heuristics
  const normalizedRoot = baseLocal.replace(/[._-]+/g, '').replace(/\d+$/, '');
  if (
    FAKE_LOCAL_ROOTS.has(normalizedRoot) ||
    /^test\d*$/.test(baseLocal.replace(/[._-]+/g, ''))
  ) {
    return {
      valid: false,
      code: 'EMAIL_RANDOM_OR_FAKE',
      error: 'That looks like a test or random email address. Please enter your real email.',
    };
  }

  if (/(.)\1{4,}/.test(baseLocal)) {
    return {
      valid: false,
      code: 'EMAIL_RANDOM_OR_FAKE',
      error: 'That email address looks randomly typed. Please enter your real email address.',
    };
  }

  for (const seq of SEQUENTIAL_RUNS) {
    if (baseLocal === seq || baseLocal.replace(/\./g, '') === seq) {
      return {
        valid: false,
        code: 'EMAIL_RANDOM_OR_FAKE',
        error: 'That email address looks like a placeholder sequence. Please enter your real email.',
      };
    }
  }

  if (VERIFIED_MAJOR_PROVIDER_DOMAINS.has(domain) && /^\d+$/.test(baseLocal.replace(/\./g, ''))) {
    return {
      valid: false,
      code: 'EMAIL_RANDOM_OR_FAKE',
      error: `All-numeric usernames are not valid ${domain} email addresses.`,
    };
  }

  const localAlpha = baseLocal.replace(/[^a-z]/g, '');
  if (looksLikeRandomGibberish(localAlpha)) {
    return {
      valid: false,
      code: 'EMAIL_RANDOM_OR_FAKE',
      error: 'That email address appears to contain random characters. Please enter your real email.',
    };
  }

  const sldAlpha = domainLabels[0].replace(/[^a-z]/g, '');
  if (sldAlpha.length >= 6 && looksLikeRandomGibberish(sldAlpha)) {
    return {
      valid: false,
      code: 'EMAIL_RANDOM_DOMAIN',
      error: `The domain "${domain}" appears to be randomly typed. Please enter a real email address.`,
    };
  }

  return {
    valid: true,
    normalizedEmail: email,
    domain,
  };
}

interface DohAnswerRecord {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

interface DohResponse {
  Status: number;
  Answer?: DohAnswerRecord[];
}

async function fetchJsonWithTimeout<T>(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<T> {
  const ctrl = new AbortController();
  const id = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(id);
  }
}

function hasValidMxFromDoh(doh: DohResponse): boolean | null {
  // Status 3 = NXDOMAIN (domain definitely does not exist)
  if (doh.Status === 3 || doh.Status === 2) {
    return false;
  }
  if (doh.Status !== 0) {
    return null;
  }
  const answers = Array.isArray(doh.Answer) ? doh.Answer : [];
  const mxRecords = answers.filter((a) => a && a.type === 15 && typeof a.data === 'string');
  const validMx = mxRecords.filter((a) => {
    const parts = a.data.trim().split(/\s+/);
    const exchange = (parts[parts.length - 1] || '').trim();
    return exchange !== '' && exchange !== '.';
  });
  return validMx.length > 0;
}

async function checkDomainMxDeliverable(domain: string): Promise<boolean | null> {
  const cached = mxDomainCache.get(domain);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.deliverable;
  }

  const encoded = encodeURIComponent(domain);

  // 1. Query Google Public DNS-over-HTTPS (CORS enabled)
  try {
    const googleDoh = await fetchJsonWithTimeout<DohResponse>(
      `https://dns.google/resolve?name=${encoded}&type=MX`,
      { Accept: 'application/json' },
      2800
    );
    const verdict = hasValidMxFromDoh(googleDoh);
    if (verdict !== null) {
      mxDomainCache.set(domain, {
        deliverable: verdict,
        expiresAt: Date.now() + MX_CACHE_TTL_MS,
      });
      return verdict;
    }
  } catch {
    // Fallback to Cloudflare DoH below
  }

  // 2. Fallback to Cloudflare DNS-over-HTTPS (CORS enabled)
  try {
    const cfDoh = await fetchJsonWithTimeout<DohResponse>(
      `https://cloudflare-dns.com/dns-query?name=${encoded}&type=MX`,
      { Accept: 'application/dns-json' },
      2800
    );
    const verdict = hasValidMxFromDoh(cfDoh);
    if (verdict !== null) {
      mxDomainCache.set(domain, {
        deliverable: verdict,
        expiresAt: Date.now() + MX_CACHE_TTL_MS,
      });
      return verdict;
    }
  } catch {
    // Offline or blocked network
  }

  return null;
}

/**
 * Full async student email check:
 * 1. Runs all synchronous format, provider, disposable, typo, and anti-gibberish checks.
 * 2. Verifies real mail-exchange (MX) records via the backend `/api/auth/check-email`
 *    or public DNS-over-HTTPS (Google / Cloudflare) when hosted statically on GitHub Pages.
 */
export async function verifyStudentEmailDeliverability(
  rawEmail: string
): Promise<EmailValidationResult> {
  const syncResult = validateStudentEmailSync(rawEmail);
  if (!syncResult.valid || !syncResult.domain || !syncResult.normalizedEmail) {
    return syncResult;
  }

  const { domain, normalizedEmail } = syncResult;
  if (VERIFIED_MAJOR_PROVIDER_DOMAINS.has(domain)) {
    return {
      valid: true,
      normalizedEmail,
      domain,
      mxVerified: true,
    };
  }

  const cached = mxDomainCache.get(domain);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.deliverable) {
      return {
        valid: false,
        code: 'EMAIL_DOMAIN_UNREACHABLE',
        error: `The email domain "@${domain}" cannot receive emails or does not exist. Please enter a real email address.`,
      };
    }
    return {
      valid: true,
      normalizedEmail,
      domain,
      mxVerified: true,
    };
  }

  // Try TeenStack backend first when running against Node server (skip static GitHub Pages 404 HTML)
  if (typeof window !== 'undefined' && !window.location.hostname.endsWith('github.io')) {
    try {
      const apiRes = await fetchJsonWithTimeout<EmailValidationResult>(
        `/api/auth/check-email?email=${encodeURIComponent(normalizedEmail)}`,
        { Accept: 'application/json' },
        2500
      );
      if (apiRes && typeof apiRes.valid === 'boolean') {
        mxDomainCache.set(domain, {
          deliverable: apiRes.valid,
          expiresAt: Date.now() + MX_CACHE_TTL_MS,
        });
        return apiRes;
      }
    } catch {
      // Fall through to browser DNS-over-HTTPS lookup
    }
  }

  const mxDeliverable = await checkDomainMxDeliverable(domain);
  if (mxDeliverable === false) {
    return {
      valid: false,
      code: 'EMAIL_DOMAIN_UNREACHABLE',
      error: `The email domain "@${domain}" cannot receive emails or does not exist. Please enter a real email address.`,
    };
  }

  return {
    valid: true,
    normalizedEmail,
    domain,
    mxVerified: mxDeliverable === true,
  };
}
