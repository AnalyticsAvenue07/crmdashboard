/**
 * phone.js — Phone number normalization and JID conversion for WhatsApp.
 *
 * Supports:
 *   +919876543210  (E.164 — preferred)
 *   919876543210   (international without +)
 *   9876543210     (10-digit Indian mobile, auto-prefixes +91)
 *   00919876543210 (00 prefix)
 *
 * Does NOT blindly prepend +91 to all numbers.
 * Does NOT accept group names or non-numeric identifiers.
 */

/**
 * Strip all non-digit characters except a leading '+'.
 * @param {string} raw
 * @returns {string}
 */
function stripFormatting(raw) {
  return raw.replace(/[\s\-().]+/g, '').trim();
}

/**
 * Normalize a phone number to E.164 format (+CountryCodeNumber).
 *
 * @param {string} raw  — raw phone input from API request
 * @returns {{ normalized: string|null, error: string|null }}
 */
export function normalizePhone(raw) {
  if (!raw || typeof raw !== 'string' || !raw.trim()) {
    return { normalized: null, error: 'Phone number is missing.' };
  }

  const cleaned = stripFormatting(raw);

  // Already E.164: +<7-15 digits>
  if (/^\+\d{7,15}$/.test(cleaned)) {
    return { normalized: cleaned, error: null };
  }

  // Starts with 00 country prefix → convert to +
  if (/^00\d{7,13}$/.test(cleaned)) {
    return { normalized: '+' + cleaned.slice(2), error: null };
  }

  // 10-digit Indian mobile (starts with 6, 7, 8, or 9) → assume +91
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    const normalized = '+91' + cleaned;
    return { normalized, error: null, inferred: true };
  }

  // 12-digit number starting with 91 (Indian without +)
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return { normalized: '+' + cleaned, error: null };
  }

  return {
    normalized: null,
    error: `Phone number "${raw}" could not be resolved to an international format. ` +
      'Please provide the full number including country code (e.g. +919876543210).',
  };
}

/**
 * Validate a WhatsApp user JID (<7-15 digits>@s.whatsapp.net).
 * Rejects group JIDs, malformed strings, leading '+', and out-of-range lengths.
 *
 * @param {string} jid
 * @returns {boolean}
 */
export function isValidUserJid(jid) {
  return typeof jid === 'string' && /^\d{7,15}@s\.whatsapp\.net$/.test(jid);
}

/**
 * Convert an E.164 phone number to a WhatsApp JID (JabberID).
 * Baileys uses the format: <digits>@s.whatsapp.net
 * The leading '+' must be stripped.
 *
 * @param {string} e164  — normalized E.164 number (e.g. "+919876543210")
 * @returns {string}     — WhatsApp JID (e.g. "919876543210@s.whatsapp.net")
 */
export function toWhatsAppJid(e164) {
  if (!e164 || typeof e164 !== 'string') {
    throw new Error('Cannot construct WhatsApp JID: phone number is missing.');
  }
  const stripped = stripFormatting(e164);
  if (!/^\+?\d{7,15}$/.test(stripped)) {
    throw new Error('Cannot construct WhatsApp JID: phone number must contain 7 to 15 digits.');
  }
  const digits = stripped.replace(/\D/g, '');
  return `${digits}@s.whatsapp.net`;
}
