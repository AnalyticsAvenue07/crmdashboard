/**
 * baileysCompat.test.js — Direct smoke & compatibility tests against the real
 * installed @whiskeysockets/baileys@7.3.0 package (no network, no real messages).
 */
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import * as baileys from '@whiskeysockets/baileys';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');
const baileysPkg = require('../node_modules/@whiskeysockets/baileys/package.json');

describe('Baileys 7.3.0 package & ESM compatibility', () => {
  test('package.json pins @whiskeysockets/baileys to exact 7.3.0 without caret', () => {
    expect(pkg.type).toBe('module');
    expect(pkg.dependencies['@whiskeysockets/baileys']).toBe('7.3.0');
    expect(baileysPkg.version).toBe('7.3.0');
    expect(baileysPkg.type).toBe('module');
  });

  test('removes legacy isJidUser and exposes Baileys 7.x JID helpers', () => {
    expect('isJidUser' in baileys).toBe(false);
    expect(typeof baileys.isPnUser).toBe('function');
    expect(typeof baileys.isLidUser).toBe('function');
    expect(typeof baileys.isHostedPnUser).toBe('function');
    expect(typeof baileys.isHostedLidUser).toBe('function');
    expect(typeof baileys.jidDecode).toBe('function');
    expect(typeof baileys.jidNormalizedUser).toBe('function');
    expect(typeof baileys.default).toBe('function');
    expect(baileys.default).toBe(baileys.makeWASocket);
    expect(typeof baileys.useMultiFileAuthState).toBe('function');
    expect(typeof baileys.fetchLatestBaileysVersion).toBe('function');
    expect(typeof baileys.makeCacheableSignalKeyStore).toBe('function');
    expect(baileys.DisconnectReason.loggedOut).toBe(401);
    expect(baileys.DisconnectReason.restartRequired).toBe(515);
  });

  test('JID helpers correctly distinguish PN, LID, hosted, and group JIDs', () => {
    expect(baileys.isPnUser('919876543210@s.whatsapp.net')).toBe(true);
    expect(baileys.isPnUser('1234567890@lid')).toBe(false);
    expect(baileys.isPnUser('120363012345@g.us')).toBe(false);

    expect(baileys.isLidUser('1234567890@lid')).toBe(true);
    expect(baileys.isLidUser('919876543210@s.whatsapp.net')).toBe(false);

    expect(baileys.isHostedPnUser('919876543210:99@hosted')).toBe(true);
    expect(baileys.isHostedLidUser('1234567890:99@hosted.lid')).toBe(true);

    expect(baileys.jidDecode('919876543210:1@s.whatsapp.net')).toMatchObject({
      user: '919876543210',
      server: 's.whatsapp.net',
      device: 1,
      domainType: baileys.WAJIDDomains.WHATSAPP,
    });
    expect(baileys.jidDecode('1234567890@lid')).toMatchObject({
      user: '1234567890',
      server: 'lid',
      domainType: baileys.WAJIDDomains.LID,
    });
  });

  test('useMultiFileAuthState loads existing 6.x-format auth directory without resetting creds', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wa-baileys7-compat-'));
    try {
      const existingCreds = {
        registrationId: 12345,
        advSecretKey: 'existing-secret-key',
        me: {
          id: '919999999999:1@s.whatsapp.net',
          lid: '555666777@lid',
          name: 'TeleCRM Test',
        },
        registered: true,
        accountSettings: { unarchiveChats: false },
      };
      await fs.writeFile(
        path.join(tmpDir, 'creds.json'),
        JSON.stringify(existingCreds),
        'utf8',
      );
      await fs.writeFile(
        path.join(tmpDir, 'lid-mapping-919876543210.json'),
        JSON.stringify('1122334455'),
        'utf8',
      );
      await fs.writeFile(
        path.join(tmpDir, 'lid-mapping-1122334455_reverse.json'),
        JSON.stringify('919876543210'),
        'utf8',
      );
      await fs.writeFile(
        path.join(tmpDir, 'session-919876543210.0.json'),
        JSON.stringify({ _sessions: {} }),
        'utf8',
      );

      const { state } = await baileys.useMultiFileAuthState(tmpDir);
      expect(state.creds.registered).toBe(true);
      expect(state.creds.registrationId).toBe(12345);
      expect(state.creds.me.id).toBe('919999999999:1@s.whatsapp.net');
      expect(state.creds.me.lid).toBe('555666777@lid');

      const forwardMap = await state.keys.get('lid-mapping', ['919876543210']);
      expect(forwardMap['919876543210']).toBe('1122334455');

      const reverseMap = await state.keys.get('lid-mapping', ['1122334455_reverse']);
      expect(reverseMap['1122334455_reverse']).toBe('919876543210');

      const sessions = await state.keys.get('session', ['919876543210.0']);
      expect(sessions['919876543210.0']).toBeDefined();

      // Existing creds.json must remain untouched
      const after = JSON.parse(await fs.readFile(path.join(tmpDir, 'creds.json'), 'utf8'));
      expect(after.registrationId).toBe(12345);
      expect(after.registered).toBe(true);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  test('LIDMappingStore supports PN-to-LID and cached LID-to-PN resolution in Baileys 7.3.0', async () => {
    const { LIDMappingStore } = await import(
      '../node_modules/@whiskeysockets/baileys/lib/Signal/lid-mapping.js'
    );
    const storeMap = new Map();
    const fakeKeys = {
      get: async (type, ids) => {
        const out = {};
        for (const id of ids) {
          const val = storeMap.get(`${type}:${id}`);
          if (val !== undefined && val !== null) out[id] = val;
        }
        return out;
      },
      set: async (data) => {
        for (const [type, entries] of Object.entries(data)) {
          for (const [id, val] of Object.entries(entries)) {
            if (val === null) storeMap.delete(`${type}:${id}`);
            else storeMap.set(`${type}:${id}`, val);
          }
        }
      },
      transaction: async (work) => work(),
    };
    const silentLogger = {
      trace: () => {},
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
    };

    const lidMapping = new LIDMappingStore(fakeKeys, silentLogger, async (pns) => (
      pns.map((pn) => ({ pn, lid: '9988776655@lid' }))
    ));

    try {
      // Uncached local-only lookup returns null without calling USync
      expect(
        await lidMapping.getLIDForPN('919876543210@s.whatsapp.net', { useUSync: false }),
      ).toBeNull();

      // USync-enabled lookup fetches, stores, and returns LID
      expect(await lidMapping.getLIDForPN('919876543210@s.whatsapp.net')).toBe('9988776655@lid');

      // Reverse lookup succeeds once mapping is cached/stored
      expect(await lidMapping.getPNForLID('9988776655@lid')).toBe('919876543210:0@s.whatsapp.net');

      // Unknown LID returns null
      expect(await lidMapping.getPNForLID('1010101010@lid')).toBeNull();
    } finally {
      lidMapping.close();
    }
  });
});
