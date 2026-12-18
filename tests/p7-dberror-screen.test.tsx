import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DbErrorScreen } from '../src/components/DbErrorScreen';

describe('M6 : écran d’erreur de la base', () => {
  it('s’affiche sans dépendre de la base et montre le message adapté', () => {
    const html = renderToString(
      <DbErrorScreen error={Object.assign(new Error('blocked'), { name: 'SecurityError' })} />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('Le navigateur bloque le stockage local');
    expect(html).toContain('SecurityError');
    expect(html).toContain('Réessayer');
  });
});
