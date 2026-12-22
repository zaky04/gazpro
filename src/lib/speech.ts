/** Lecture à voix haute par la synthèse vocale de l'appareil (aucune donnée envoyée par l'application). */

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** « 12 500 » est lu « douze mille cinq cents francs » : on transmet le nombre sans séparateurs. */
export function spokenAmount(amount: number): string {
  return `${Math.round(Math.abs(amount))} francs`;
}

export function speak(text: string): void {
  if (!canSpeak()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'fr-FR';
  utterance.rate = 0.9;
  // Une voix locale fonctionne hors ligne : on la préfère quand l'appareil en propose une.
  const voice = synth.getVoices().find((item) => item.localService && item.lang.startsWith('fr'));
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}
