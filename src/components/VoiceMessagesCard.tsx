/** Le magasin enregistre ses propres messages (dioula ou autre), joués à la place de la voix française. */
import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Mic, Play, Square, Trash2 } from 'lucide-react';
import { assertRoleCan, db } from '../db/db';
import { deleteVoiceClip, saveVoiceClip } from '../db/catalog';
import { playClip, VOICE_PHRASES, voiceSettingKey, type PhraseKey } from '../lib/speech';
import { Button, Card, CardHeader } from './ui';
import { useToast } from './Toast';

/** Un message court suffit ; la limite garde la sauvegarde légère. */
const MAX_MS = 6000;

async function saveClip(phrase: PhraseKey, blob: Blob): Promise<void> {
  assertRoleCan(undefined, 'settings.store');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  await saveVoiceClip(voiceSettingKey(phrase), data);
}

export function VoiceMessagesCard() {
  const { show } = useToast();
  const [recording, setRecording] = useState<PhraseKey | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const clips = useLiveQuery(
    async () => new Map((await db.settings.where('key').startsWith('voice:').toArray()).map((r) => [r.key, r.value])),
    [],
  );
  const supported = typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

  // Quitter la page coupe le micro.
  useEffect(() => () => recorder.current?.stop(), []);

  async function start(phrase: PhraseKey) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const media = new MediaRecorder(stream, { audioBitsPerSecond: 24_000 });
      const chunks: Blob[] = [];
      const limit = window.setTimeout(() => media.state === 'recording' && media.stop(), MAX_MS);
      media.ondataavailable = (event) => chunks.push(event.data);
      media.onstop = async () => {
        window.clearTimeout(limit);
        stream.getTracks().forEach((track) => track.stop());
        recorder.current = null;
        setRecording(null);
        try {
          // « audio/webm;codecs=opus » : seul le type principal est gardé dans l'adresse data.
          const type = (media.mimeType || 'audio/webm').split(';')[0];
          await saveClip(phrase, new Blob(chunks, { type }));
          show('Message enregistré.');
        } catch (error) {
          show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
        }
      };
      recorder.current = media;
      media.start();
      setRecording(phrase);
    } catch {
      show('Micro indisponible : autorisez-le dans le navigateur puis réessayez.', 'error');
    }
  }

  return (
    <Card className="mt-4">
      <CardHeader
        title="Messages dans votre langue"
        subtitle="Enregistrez chaque phrase avec votre voix (dioula, baoulé…). Elle remplace la voix française ; les montants restent dits en français."
        action={<Mic className="size-4 text-slate-300" />}
      />
      {supported ? (
        <ul className="divide-y divide-slate-100 px-4 pb-3 sm:px-5">
          {VOICE_PHRASES.map((phrase) => {
            const clip = clips?.get(voiceSettingKey(phrase.key));
            const active = recording === phrase.key;
            return (
              <li key={phrase.key} className="flex flex-wrap items-center gap-2 py-2.5">
                <span className="min-w-0 flex-1 text-[14px] font-semibold text-slate-800">
                  « {phrase.text} »
                  <span className="block text-[12px] font-normal text-slate-500">
                    {active ? 'Parlez, puis touchez Arrêter.' : clip ? 'Votre voix' : 'Voix française'}
                  </span>
                </span>
                {clip && !active ? (
                  <>
                    <Button
                      variant="outline"
                      aria-label={`Écouter : ${phrase.text}`}
                      onClick={() => playClip(clip).catch(() => show('Lecture impossible.', 'error'))}
                    >
                      <Play className="size-5" />
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label={`Effacer : ${phrase.text}`}
                      onClick={() => void deleteVoiceClip(voiceSettingKey(phrase.key))}
                    >
                      <Trash2 className="size-5" />
                    </Button>
                  </>
                ) : null}
                {active ? (
                  <Button variant="amber" onClick={() => recorder.current?.stop()}>
                    <Square className="size-5" /> Arrêter
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    disabled={recording !== null}
                    aria-label={`Enregistrer : ${phrase.text}`}
                    onClick={() => start(phrase.key)}
                  >
                    <Mic className="size-5" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-5 pb-4 text-[13px]">Ce navigateur ne permet pas d’enregistrer la voix.</p>
      )}
    </Card>
  );
}
