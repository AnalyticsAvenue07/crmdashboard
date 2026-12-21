/**
 * inboundForwarder.test.js — unit tests for WhatsApp bridge inbound forwarding.
 */

import { jest } from '@jest/globals';

describe('inboundForwarder', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('skips forwarding when INBOUND_WEBHOOK_SECRET is unset', async () => {
    delete process.env.INBOUND_WEBHOOK_SECRET;
    const { forwardInboundMessage } = await import('../src/inboundForwarder.js');

    const globalFetch = jest.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve({ ok: true }));

    await forwardInboundMessage({
      messageId: 'wa_msg_test_01',
      from: '919876543210@s.whatsapp.net',
      to: 'crm@s.whatsapp.net',
      body: 'Hello',
      timestamp: 1730550000,
      messageType: 'text',
      fromMe: false,
      isGroup: false,
    });

    expect(globalFetch).not.toHaveBeenCalled();
    globalFetch.mockRestore();
  });

  test('calls backend with X-Inbound-Secret and JSON payload when secret is set', async () => {
    process.env.INBOUND_WEBHOOK_SECRET = 'test_inbound_secret';
    process.env.BACKEND_INBOUND_URL = 'http://127.0.0.1:8000/api/communicate/inbound/whatsapp';

    const mockResponse = {
      ok: true,
      status: 200,
      json: () => Promise.resolve({ status: 'stored', log_id: 42 }),
      text: () => Promise.resolve('{"status":"stored"}'),
    };
    const globalFetch = jest.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve(mockResponse));

    const { forwardInboundMessage } = await import('../src/inboundForwarder.js');

    await forwardInboundMessage({
      messageId: 'wa_msg_test_02',
      from: '919876543210@s.whatsapp.net',
      to: 'crm@s.whatsapp.net',
      body: 'I want to enroll',
      timestamp: 1730550000,
      messageType: 'text',
      fromMe: false,
      isGroup: false,
    });

    expect(globalFetch).toHaveBeenCalledTimes(1);
    const [url, options] = globalFetch.mock.calls[0];
    expect(url).toBe('http://127.0.0.1:8000/api/communicate/inbound/whatsapp');
    expect(options.method).toBe('POST');
    expect(options.headers['X-Inbound-Secret']).toBe('test_inbound_secret');
    expect(options.headers['Content-Type']).toBe('application/json');

    const parsedBody = JSON.parse(options.body);
    expect(parsedBody.messageId).toBe('wa_msg_test_02');
    expect(parsedBody.body).toBe('I want to enroll');

    globalFetch.mockRestore();
  });

  test('does not throw when backend returns error status', async () => {
    process.env.INBOUND_WEBHOOK_SECRET = 'test_inbound_secret';
    const mockResponse = {
      ok: false,
      status: 500,
      text: () => Promise.resolve('Internal server error'),
    };
    const globalFetch = jest.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve(mockResponse));

    const { forwardInboundMessage } = await import('../src/inboundForwarder.js');

    await expect(
      forwardInboundMessage({
        messageId: 'wa_msg_test_03',
        from: '919876543210@s.whatsapp.net',
        to: 'crm@s.whatsapp.net',
        body: 'Test failure handling',
        timestamp: 1730550000,
        messageType: 'text',
        fromMe: false,
        isGroup: false,
      })
    ).resolves.not.toThrow();

    globalFetch.mockRestore();
  });

  test('does not throw on network connection failure', async () => {
    process.env.INBOUND_WEBHOOK_SECRET = 'test_inbound_secret';
    const globalFetch = jest.spyOn(global, 'fetch').mockImplementation(() =>
      Promise.reject(new Error('ECONNREFUSED'))
    );

    const { forwardInboundMessage } = await import('../src/inboundForwarder.js');

    await expect(
      forwardInboundMessage({
        messageId: 'wa_msg_test_04',
        from: '919876543210@s.whatsapp.net',
        to: 'crm@s.whatsapp.net',
        body: 'Network fail test',
        timestamp: 1730550000,
        messageType: 'text',
        fromMe: false,
        isGroup: false,
      })
    ).resolves.not.toThrow();

    globalFetch.mockRestore();
  });
});
