const BLOCKED_EXACT_SUBSCRIBER_NUMBERS = new Set([
  '9876543210',
  '9876543211',
  '9123456789',
  '9123456780',
  '9012345678',
  '8123456789',
  '7123456789',
  '6123456789',
  '6789012345',
  '7890123456',
  '8901234567',
  '9999999999',
  '8888888888',
  '7777777777',
  '6666666666',
  '9000000000',
  '8000000000',
  '7000000000',
  '6000000000',
  '9999900000',
  '9876500000',
  '9999912345',
  '9000012345',
  '8888812345',
  '9810000000',
  '9810000001',
  // Common public receive-SMS-online / temporary virtual numbers
  '7428730894',
  '7428731210',
  '9311859942',
  '7042608568',
  '9958419352',
  '2015550123',
  '7520651001',
]);

const SEQUENTIAL_DIGIT_RUNS = [
  '0123456',
  '1234567',
  '2345678',
  '3456789',
  '9876543',
  '8765432',
  '7654321',
  '6543210',
];

function hasFakeSubscriberPattern(sub) {
  if (BLOCKED_EXACT_SUBSCRIBER_NUMBERS.has(sub)) return true;
  // 6+ identical consecutive digits (e.g. 9999991234, 9000000123, 9111111234)
  if (/(\d)\1{5,}/.test(sub)) return true;
  // Fewer than 3 unique digits across subscriber number (e.g. 9898989898, 9988998899)
  if (new Set(sub.split('')).size < 3) return true;
  // Repeating 2-digit, 3-digit, or 5-digit blocks (e.g. 9129129129, 9845098450)
  if (/^(\d{2})\1{4}$/.test(sub) || /^(\d{5})\1$/.test(sub) || /^(\d{3})\1{2}\d$/.test(sub)) {
    return true;
  }
  // Trailing 6+ zeros (e.g. 9845000000)
  if (/0{6,}$/.test(sub)) return true;
  for (const seq of SEQUENTIAL_DIGIT_RUNS) {
    if (sub.includes(seq)) return true;
  }
  return false;
}

/**
 * Validates that a student or parent phone number is a genuine mobile number
 * and rejects random, sequential, repeated, invalid-prefix, or temporary burner numbers.
 */
export function validateGenuinePhoneNumber(rawPhone, { fieldLabel = 'mobile number' } = {}) {
  const trimmed = String(rawPhone || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      code: 'PHONE_REQUIRED',
      error: `Please enter a valid ${fieldLabel}.`,
    };
  }

  if (!/^\+?[\d\s\-()]{10,20}$/.test(trimmed)) {
    return {
      valid: false,
      code: 'PHONE_FORMAT_INVALID',
      error: `Please enter a valid ${fieldLabel} using digits only (e.g. +91 98450 62719).`,
    };
  }

  const compact = trimmed.replace(/[\s\-()]/g, '');
  const hasPlus = compact.startsWith('+');
  const digitsOnly = hasPlus ? compact.slice(1) : compact;

  if (!/^\d+$/.test(digitsOnly)) {
    return {
      valid: false,
      code: 'PHONE_FORMAT_INVALID',
      error: `Please enter a valid ${fieldLabel}.`,
    };
  }

  // 1. Indian mobile numbers (+91XXXXXXXXXX, 91XXXXXXXXXX, 0XXXXXXXXXX, or XXXXXXXXXX)
  const isIndianExplicit = compact.startsWith('+91');
  const isIndianImplicit =
    !hasPlus &&
    (digitsOnly.length === 10 ||
      (digitsOnly.length === 11 && digitsOnly.startsWith('0')) ||
      (digitsOnly.length === 12 && digitsOnly.startsWith('91')));

  if (isIndianExplicit || isIndianImplicit) {
    let sub10 = digitsOnly;
    if (isIndianExplicit) sub10 = digitsOnly.slice(2);
    else if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) sub10 = digitsOnly.slice(2);
    else if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) sub10 = digitsOnly.slice(1);

    if (sub10.length !== 10) {
      return {
        valid: false,
        code: 'PHONE_LENGTH_INVALID',
        error: `Please enter an exact 10-digit ${fieldLabel}.`,
      };
    }

    if (!/^[6-9]\d{9}$/.test(sub10)) {
      return {
        valid: false,
        code: 'PHONE_PREFIX_INVALID',
        error: `Indian ${fieldLabel}s must start with 6, 7, 8, or 9.`,
      };
    }

    if (hasFakeSubscriberPattern(sub10)) {
      return {
        valid: false,
        code: 'PHONE_RANDOM_OR_FAKE',
        error: `That ${fieldLabel} appears to be fake, sequential, or a temporary number. Please enter a real mobile number.`,
      };
    }

    return {
      valid: true,
      normalizedDigits: sub10,
      e164: `+91${sub10}`,
    };
  }

  // 2. US / Canada (+1) mobile numbers
  if (compact.startsWith('+1')) {
    const sub10 = digitsOnly.slice(1);
    if (sub10.length !== 10 || !/^[2-9]\d{2}[2-9]\d{6}$/.test(sub10)) {
      return {
        valid: false,
        code: 'PHONE_FORMAT_INVALID',
        error: `Please enter a valid 10-digit +1 ${fieldLabel}.`,
      };
    }
    // Reject fictional 555-01XX range & N11 exchanges
    if (/^\d{3}55501\d{2}$/.test(sub10) || /^\d{3}[2-9]11\d{4}$/.test(sub10) || hasFakeSubscriberPattern(sub10)) {
      return {
        valid: false,
        code: 'PHONE_RANDOM_OR_FAKE',
        error: `That ${fieldLabel} appears to be a test, fake, or temporary number.`,
      };
    }
    return {
      valid: true,
      normalizedDigits: digitsOnly,
      e164: `+${digitsOnly}`,
    };
  }

  // 3. Other international E.164 numbers (+<country><subscriber>)
  if (hasPlus) {
    if (digitsOnly.length < 10 || digitsOnly.length > 15 || digitsOnly.startsWith('0')) {
      return {
        valid: false,
        code: 'PHONE_LENGTH_INVALID',
        error: `Please enter a valid international ${fieldLabel} (10–15 digits).`,
      };
    }
    const tail = digitsOnly.slice(-10);
    if (hasFakeSubscriberPattern(tail)) {
      return {
        valid: false,
        code: 'PHONE_RANDOM_OR_FAKE',
        error: `That ${fieldLabel} appears to be fake, repeated, or temporary. Please enter a real mobile number.`,
      };
    }
    return {
      valid: true,
      normalizedDigits: digitsOnly,
      e164: `+${digitsOnly}`,
    };
  }

  return {
    valid: false,
    code: 'PHONE_LENGTH_INVALID',
    error: `Please enter a valid 10-digit ${fieldLabel} (or include your +country code).`,
  };
}
