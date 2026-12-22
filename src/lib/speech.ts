/**
 * Lecture à voix haute. Une phrase enregistrée par le magasin (dans sa langue, par ex. le dioula) est
 * jouée en priorité ; sinon la voix française de l'appareil lit le texte. Aucune donnée n'est envoyée
 * par l'application. Les montants restent dits en français.
 */
import { db } from '../db/db';

/** Phrases courtes que le magasin peut enregistrer avec sa propre voix. */
export const VOICE_PHRASES = [
  { key: 'saleDone', text: 'Vente enregistrée' },
  { key: 'giveChange', text: 'Rendez la monnaie' },
  { key: 'creditSale', text: 'Vente à crédit enregistrée' },
  { key: 'total', text: 'Total' },
  { key: 'paymentDone', text: 'Enregistré. Tout est payé' },
  { key: 'paymentLeft', text: 'Il reste à payer' },
  { key: 'purchasePaid', text: 'Enregistré. Vous avez payé' },
  { key: 'purchaseOwed', text: 'Enregistré. Vous devez' },
  { key: 'cashOk', text: 'La caisse est juste' },
  { key: 'cashShort', text: 'Il manque de l’argent' },
  { key: 'cashOver', text: 'Il y a de l’argent en trop' },
] as const;

export type PhraseKey = (typeof VOICE_PHRASES)[number]['key'];

/** Un texte simple, ou une phrase enregistrable suivie au besoin d'un montant. */
export type Spoken = string | { phrase: PhraseKey; text: string; amount?: number };

export const voiceSettingKey = (phrase: PhraseKey) => `voice:${phrase}`;

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** « 12 500 » est lu « douze mille cinq cents francs » : on transmet le nombre sans séparateurs. */
export function spokenAmount(amount: number): string {
  return `${Math.round(Math.abs(amount))} francs`;
}

let playing: HTMLAudioElement | null = null;
/** Une nouvelle annonce annule celle qui se prépare encore. */
let turn = 0;

function readAloud(text: string): void {
  if (!canSpeak()) return;
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'fr-FR';
  utterance.rate = 0.9;
  // Une voix locale fonctionne hors ligne : on la préfère quand l'appareil en propose une.
  const voice = synth.getVoices().find((item) => item.localService && item.lang.startsWith('fr'));
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}

export function stopSpeaking(): void {
  turn += 1;
  playing?.pause();
  playing = null;
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Joue un enregistrement ; `then` est appelé à la fin. */
export function playClip(data: string, then?: () => void): Promise<void> {
  stopSpeaking();
  const audio = new Audio(data);
  playing = audio;
  if (then) audio.onended = then;
  return audio.play();
}

export function speak(message: Spoken): void {
  stopSpeaking();
  if (typeof message === 'string') return readAloud(message);
  const current = turn;
  void (async () => {
    const clip = (await db.settings.get(voiceSettingKey(message.phrase)))?.value;
    if (current !== turn) return;
    if (!clip?.startsWith('data:audio/')) return readAloud(message.text);
    const amount = message.amount;
    try {
      await playClip(clip, amount === undefined ? undefined : () => readAloud(spokenAmount(amount)));
    } catch {
      // Lecture refusée ou format inconnu : la voix française prend le relais.
      readAloud(message.text);
    }
  })();
}
