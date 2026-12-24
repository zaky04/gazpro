import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, resetDb, seedProduct } from './helpers';
import { getSettings } from '../src/db/db';
import { readBackup } from '../src/lib/backup';
import {
  DRIVE_KEEP,
  downloadFromDrive,
  driveAccount,
  driveDeviceId,
  findNewerDriveBackup,
  forgetDriveToken,
  markDriveSeen,
  loadDriveAccount,
  uploadToDrive,
} from '../src/lib/drive';

const PASSPHRASE = 'motdepasse-solide';
let calls: { method: string; url: string; body: unknown }[];

const json = (body: unknown, headers?: Record<string, string>) =>
  new Response(JSON.stringify(body), { status: 200, headers });

beforeEach(async () => {
  await resetDb();
  calls = [];
  forgetDriveToken();
  vi.stubGlobal('window', {
    google: {
      accounts: {
        oauth2: {
          initTokenClient: ({ callback }: { callback: (r: object) => void }) => ({
            requestAccessToken: () => callback({ access_token: 'jeton', expires_in: 3600 }),
          }),
        },
      },
    },
  });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ method, url, body: init.body });
    if (url.includes('uploadType=resumable')) return json({}, { Location: 'https://upload.test/session' });
    if (url.includes('/about?')) return json({ user: { emailAddress: 'essai@example.com' } });
    if (url.includes('alt=media')) return new Response('contenu');
    if (url.includes('gazpro-folder')) return json({ files: [{ id: 'dossier' }] });
    if (url.includes('gazpro-backup')) {
      return json({ files: Array.from({ length: DRIVE_KEEP + 2 }, (_, i) => ({ id: `f${i}` })) });
    }
    return json({ id: 'nouveau' });
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('sauvegarde Google Drive', () => {
  it('envoie une copie chiffrée et lisible, note la date et écarte les plus anciennes', async () => {
    await seedProduct(5);
    await uploadToDrive(PASSPHRASE);

    const sent = await (calls.find((c) => c.method === 'PUT')!.body as Blob).text();
    expect(sent).not.toContain('"products"');
    const { data } = await readBackup(sent, PASSPHRASE);
    expect(data.products).toHaveLength(await db.products.count());
    expect((await getSettings()).lastBackupAt).not.toBe('');

    const trashed = calls.filter((c) => c.method === 'PATCH').map((c) => c.url.split('/').pop());
    expect(trashed).toEqual([`f${DRIVE_KEEP}`, `f${DRIVE_KEEP + 1}`]);
  });

  it('ne fait le ménage que parmi les copies de cet appareil', async () => {
    await uploadToDrive(PASSPHRASE);
    const device = driveDeviceId();
    expect(String(calls.find((c) => c.method === 'POST')!.body)).toContain(device);

    const lists = calls
      .filter((c) => c.method === 'GET' && c.url.includes('gazpro-backup'))
      .map((c) => new URL(c.url).searchParams.get('q'));
    expect(lists).toHaveLength(1);
    expect(lists[0]).toContain(`value='${device}'`);
  });

  it('annonce en français une coupure pendant la lecture', async () => {
    vi.stubGlobal('fetch', async () => {
      const response = new Response('');
      response.text = () => Promise.reject(new TypeError('network error'));
      return response;
    });
    await expect(downloadFromDrive('abc')).rejects.toThrow(/injoignable/);
  });

  it('refuse un mot de passe trop court sans rien envoyer', async () => {
    await expect(uploadToDrive('court')).rejects.toThrow(/8 caractères/);
    expect(calls).toHaveLength(0);
  });

  it('ne marque pas la sauvegarde faite si l’envoi échoue', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 500 }));
    await expect(uploadToDrive(PASSPHRASE)).rejects.toThrow(/500/);
    expect((await getSettings()).lastBackupAt).toBe('');
  });

  it('affiche le compte connecté puis l’oublie à la déconnexion', async () => {
    await expect(loadDriveAccount()).resolves.toBe('essai@example.com');
    forgetDriveToken();
    expect(driveAccount()).toBeNull();
  });

  it('signale la copie d’un autre appareil tant qu’elle n’a pas été reprise', async () => {
    const copy = { id: 'x', createdTime: '2026-12-20T09:00:00Z', parents: ['compte-a'], appProperties: { device: 'autre' } };
    vi.stubGlobal('fetch', async () => json({ files: [copy] }));

    await expect(findNewerDriveBackup()).resolves.toMatchObject({ id: 'x' });
    markDriveSeen('compte-a', copy.createdTime);
    await expect(findNewerDriveBackup()).resolves.toBeNull();

    copy.createdTime = '2026-12-21T09:00:00Z';
    await expect(findNewerDriveBackup()).resolves.toMatchObject({ id: 'x' });

    copy.appProperties.device = driveDeviceId();
    await expect(findNewerDriveBackup()).resolves.toBeNull();
  });

  it('télécharge une copie', async () => {
    await expect(downloadFromDrive('abc')).resolves.toBe('contenu');
  });
});
