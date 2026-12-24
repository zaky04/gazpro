import { useEffect, useState, useSyncExternalStore } from 'react';
import { Cloud, CloudDownload, CloudUpload } from 'lucide-react';
import { useAuth } from '../lib/auth-context';
import {
  connectDrive,
  DRIVE_KEEP,
  downloadFromDrive,
  driveAccount,
  driveDeviceId,
  findNewerDriveBackup,
  forgetDriveToken,
  isDriveEnabled,
  listDriveBackups,
  loadDriveAccount,
  loadGoogleSignIn,
  markDriveSeen,
  setDriveEnabled,
  subscribeDriveAccount,
  uploadToDrive,
  type DriveBackupFile,
} from '../lib/drive';
import { formatDateTime } from '../lib/format';
import { useSettings } from '../lib/hooks';
import { formatBytes } from '../lib/storage';
import { MIN_PASSPHRASE_LENGTH } from '../lib/vault';
import { askDialog } from './Dialog';
import { useToast } from './Toast';
import { Button, Card, CardHeader, Modal } from './ui';

const originOf = (file: DriveBackupFile) =>
  file.appProperties?.device === driveDeviceId()
    ? 'Cet appareil'
    : `Autre appareil${file.appProperties?.kind ? ` (${file.appProperties.kind.toLowerCase()})` : ''}`;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Opération impossible.');

/** Sauvegarde chiffrée sur Google Drive (désactivée tant qu'on ne l'active pas sur l'appareil). */
export function DriveBackupCard({ onRestore }: { onRestore: (load: () => Promise<string>) => Promise<boolean> }) {
  const { can } = useAuth();
  const { show } = useToast();
  const settings = useSettings();
  const [enabled, setEnabled] = useState(isDriveEnabled);
  const [busy, setBusy] = useState('');
  const [files, setFiles] = useState<DriveBackupFile[] | null>(null);
  const [newer, setNewer] = useState<DriveBackupFile | null>(null);
  const account = useSyncExternalStore(subscribeDriveAccount, driveAccount);

  // Préchargée pour que la fenêtre Google s'ouvre au clic sans être bloquée.
  useEffect(() => {
    if (enabled) loadGoogleSignIn().catch(() => {});
  }, [enabled]);

  if (!can('backup.export') && !can('backup.import')) return null;

  function toggle(next: boolean) {
    setDriveEnabled(next);
    setEnabled(next);
  }

  async function send(anyway = false) {
    setNewer(null);
    // Posé avant toute attente : un second clic ne doit pas lancer un deuxième envoi.
    setBusy('Connexion à Google…');
    try {
      // La connexion d'abord : elle doit suivre directement le clic.
      await connectDrive();
      const owner = await loadDriveAccount();
      if (!anyway) {
        const found = await findNewerDriveBackup();
        if (found) {
          setNewer(found);
          return;
        }
      }
      const passphrase = await askDialog({
        title: 'Envoyer sur Google Drive',
        message: `${owner ? `Compte Google : ${owner}. ` : ''}La copie est chiffrée avec ce mot de passe. Notez-le : sans lui, la sauvegarde est irrécupérable.`,
        label: 'Mot de passe de la sauvegarde',
        hint: `${MIN_PASSPHRASE_LENGTH} caractères minimum.`,
        type: 'password',
        confirmLabel: 'Continuer',
      });
      if (passphrase === null) return;
      if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
        show(`Le mot de passe doit contenir au moins ${MIN_PASSPHRASE_LENGTH} caractères.`, 'error');
        return;
      }
      const again = await askDialog({
        title: 'Confirmer le mot de passe',
        label: 'Saisissez-le une seconde fois',
        type: 'password',
        confirmLabel: 'Envoyer',
      });
      if (again === null) return;
      if (again !== passphrase) {
        show('Les deux mots de passe ne correspondent pas.', 'error');
        return;
      }
      setBusy('Envoi en cours…');
      await uploadToDrive(passphrase);
      show('Sauvegarde envoyée sur Google Drive.');
    } catch (error) {
      show(messageOf(error), 'error');
    } finally {
      setBusy('');
    }
  }

  async function openList() {
    setBusy('Connexion à Google…');
    try {
      await connectDrive();
      setBusy('Recherche des sauvegardes…');
      await loadDriveAccount();
      const found = await listDriveBackups();
      if (found.length === 0) show('Aucune sauvegarde GazPro sur ce compte Google.', 'error');
      else setFiles(found);
    } catch (error) {
      show(messageOf(error), 'error');
    } finally {
      setBusy('');
    }
  }

  async function changeAccount() {
    setBusy('Connexion à Google…');
    try {
      // Sans jeton en mémoire, Google redemande le compte.
      forgetDriveToken();
      await connectDrive();
      await loadDriveAccount();
    } catch (error) {
      show(messageOf(error), 'error');
    } finally {
      setBusy('');
    }
  }

  async function restore(file: DriveBackupFile) {
    setFiles(null);
    setBusy('Restauration…');
    try {
      const restored = await onRestore(() => {
        setBusy('Téléchargement de la copie…');
        show('Téléchargement de la copie…');
        return downloadFromDrive(file.id);
      });
      // L'appareil est désormais au niveau de cette copie.
      if (restored) markDriveSeen(file.parents?.[0], file.createdTime);
    } finally {
      setBusy('');
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader
        title="Google Drive"
        subtitle="Une copie chiffrée hors de l’appareil, dans votre propre compte Google."
        action={<Cloud className="size-4 text-slate-300" />}
      />
      <div className="space-y-3 p-4 pt-3 sm:p-5 sm:pt-3">
        {!enabled ? (
          <>
            <p className="text-[13px] text-slate-600">
              En l’activant, GazPro contacte Google sur cet appareil. Il n’envoie une copie que lorsque vous
              le demandez.
            </p>
            <Button variant="outline" onClick={() => toggle(true)}>
              <Cloud className="size-4" /> Activer Google Drive
            </Button>
          </>
        ) : (
          <>
            {account ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="min-w-0 break-all text-[13px] text-slate-700">
                  Connecté : <span className="font-semibold text-slate-900">{account}</span>
                </p>
                <Button size="sm" variant="outline" onClick={() => void changeAccount()} disabled={Boolean(busy)}>
                  Changer de compte
                </Button>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2.5">
              {can('backup.export') ? (
                <Button onClick={() => void send()} disabled={Boolean(busy)}>
                  <CloudUpload className="size-4" /> Envoyer sur Drive
                </Button>
              ) : null}
              {can('backup.import') ? (
                <Button variant="outline" onClick={() => void openList()} disabled={Boolean(busy)}>
                  <CloudDownload className="size-4" /> Restaurer depuis Drive
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => toggle(false)} disabled={Boolean(busy)}>
                Désactiver
              </Button>
            </div>
            <p role="status" className="text-[12px] text-slate-600">
              {busy ||
                (settings.lastBackupAt
                  ? `Dernière sauvegarde (tous moyens) : ${formatDateTime(settings.lastBackupAt)}.`
                  : 'Aucune sauvegarde pour le moment.')}{' '}
              Les {DRIVE_KEEP} dernières copies de cet appareil sont gardées sur Drive.
            </p>
          </>
        )}
      </div>

      <Modal
        open={newer !== null}
        onClose={() => setNewer(null)}
        title="Une copie plus récente existe"
        width="sm"
      >
        {newer ? (
          <div className="space-y-4">
            <p className="text-[13px] leading-relaxed text-slate-600">
              {originOf(newer)} a envoyé une sauvegarde le {formatDateTime(newer.createdTime)}, que cet appareil
              n’a pas reprise. Récupérez-la d’abord pour ne pas continuer sur des données en retard. La
              restauration remplace les données de cet appareil : les deux ne sont pas fusionnées.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setNewer(null)}>
                Annuler
              </Button>
              {can('backup.export') ? (
                <Button variant="outline" onClick={() => void send(true)}>
                  Envoyer quand même
                </Button>
              ) : null}
              {can('backup.import') ? (
                <Button
                  onClick={() => {
                    const file = newer;
                    setNewer(null);
                    void restore(file);
                  }}
                >
                  Restaurer cette copie
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={files !== null}
        onClose={() => setFiles(null)}
        title="Restaurer depuis Drive"
        subtitle={`Choisissez la copie à remettre sur cet appareil.${account ? ` Compte : ${account}.` : ''}`}
      >
        <ul className="divide-y divide-slate-100">
          {files?.map((file) => (
            <li key={file.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-slate-900">{formatDateTime(file.createdTime)}</p>
                <p className="truncate text-[12px] text-slate-500">
                  {originOf(file)}
                  {' · '}
                  {file.name}
                  {file.size ? ` · ${formatBytes(Number(file.size))}` : ''}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => void restore(file)}>
                Restaurer
              </Button>
            </li>
          ))}
        </ul>
      </Modal>
    </Card>
  );
}
