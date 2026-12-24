/**
 * phone.test.js — Tests for phone number normalization and JID conversion.
 */
import { normalizePhone, toWhatsAppJid, isValidUserJid } from '../src/utils/phone.js';

describe('normalizePhone', () => {
  test('accepts E.164 format', () => {
    expect(normalizePhone('+919876543210')).toEqual({ normalized: '+919876543210', error: null });
  });

  test('accepts E.164 with spaces and dashes', () => {
    expect(normalizePhone('+91 98765-43210')).toEqual({ normalized: '+919876543210', error: null });
  });

  test('converts 00 prefix to +', () => {
    expect(normalizePhone('00919876543210')).toEqual({ normalized: '+919876543210', error: null });
  });

  test('infers +91 for 10-digit Indian mobile starting with 9', () => {
    const result = normalizePhone('9876543210');
    expect(result.normalized).toBe('+919876543210');
    expect(result.error).toBeNull();
    expect(result.inferred).toBe(true);
  });

  test('infers +91 for 10-digit Indian mobile starting with 6', () => {
    const result = normalizePhone('6543219876');
    expect(result.normalized).toBe('+916543219876');
    expect(result.error).toBeNull();
  });

  test('converts 12-digit 91XXXXXXXXXX to E.164', () => {
    expect(normalizePhone('919876543210')).toEqual({ normalized: '+919876543210', error: null });
  });

  test('rejects missing phone', () => {
    expect(normalizePhone('')).toEqual({ normalized: null, error: 'Phone number is missing.' });
    expect(normalizePhone(null)).toEqual({ normalized: null, error: 'Phone number is missing.' });
    expect(normalizePhone(undefined)).toEqual({ normalized: null, error: 'Phone number is missing.' });
  });

  test('rejects non-Indian ambiguous number', () => {
    const result = normalizePhone('12345');
    expect(result.normalized).toBeNull();
    expect(result.error).toContain('could not be resolved');
  });

  test('accepts US number in E.164', () => {
    expect(normalizePhone('+12025550123')).toEqual({ normalized: '+12025550123', error: null });
  });

  test('rejects number that is too short', () => {
    const result = normalizePhone('+12345');
    expect(result.normalized).toBeNull();
  });
});

describe('toWhatsAppJid', () => {
  test('converts E.164 to WhatsApp JID', () => {
    expect(toWhatsAppJid('+919876543210')).toBe('919876543210@s.whatsapp.net');
  });

  test('strips + from JID', () => {
    expect(toWhatsAppJid('+12025550123')).toBe('12025550123@s.whatsapp.net');
  });

  test('handles number without + already', () => {
    expect(toWhatsAppJid('919876543210')).toBe('919876543210@s.whatsapp.net');
  });

  test('throws for invalid phone lengths or non-digits', () => {
    expect(() => toWhatsAppJid('')).toThrow();
    expect(() => toWhatsAppJid('+12345')).toThrow();
    expect(() => toWhatsAppJid('not-a-number')).toThrow();
    expect(() => toWhatsAppJid('+1234567890123456')).toThrow();
  });
});

describe('isValidUserJid', () => {
  test('accepts valid individual user JIDs', () => {
    expect(isValidUserJid('919876543210@s.whatsapp.net')).toBe(true);
    expect(isValidUserJid('12025550123@s.whatsapp.net')).toBe(true);
  });

  test('rejects group, leading +, short, or malformed JIDs', () => {
    expect(isValidUserJid('120363012345@g.us')).toBe(false);
    expect(isValidUserJid('+919876543210@s.whatsapp.net')).toBe(false);
    expect(isValidUserJid('12345@s.whatsapp.net')).toBe(false);
    expect(isValidUserJid('919876543210')).toBe(false);
    expect(isValidUserJid(null)).toBe(false);
  });
});
