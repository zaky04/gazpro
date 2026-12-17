import { describe, expect, it } from 'vitest';
import { toWhatsAppNumber } from '../src/lib/reminders';

// B10 / B19 / B32 : numéros ivoiriens à 10 chiffres (réforme 2021) : le 0 initial fait partie du numéro.
describe('toWhatsAppNumber (B10, B19, B32)', () => {
  it('numéro local à 10 chiffres : garde le 0 initial', () => {
    expect(toWhatsAppNumber('07 07 45 20 80', '225')).toBe('2250707452080');
  });
  it('+225 suivi de 10 chiffres', () => {
    expect(toWhatsAppNumber('+225 07 07 45 20 80', '225')).toBe('2250707452080');
  });
  it('00225 suivi de 10 chiffres', () => {
    expect(toWhatsAppNumber('00225 07 07 45 20 80', '225')).toBe('2250707452080');
  });
  it('ancien numéro à 8 chiffres', () => {
    expect(toWhatsAppNumber('07 45 20 80', '225')).toBe('22507452080');
  });
  it('vide', () => {
    expect(toWhatsAppNumber('', '225')).toBe('');
  });
});
