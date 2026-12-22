/** Couleur et photo des marques : de quoi reconnaître une bouteille sans lire son nom. */

/** Couleurs proposées (simple aide visuelle : n'importe quelle autre couleur reste possible). */
export const BRAND_COLORS = [
  { value: '#c62828', label: 'Rouge' },
  { value: '#1565c0', label: 'Bleu' },
  { value: '#2e7d32', label: 'Vert' },
  { value: '#f9a825', label: 'Jaune' },
  { value: '#ef6c00', label: 'Orange' },
  { value: '#6a1b9a', label: 'Violet' },
  { value: '#5d4037', label: 'Marron' },
  { value: '#263238', label: 'Noir' },
];

export function safeColor(color: string | undefined): string | undefined {
  return color && /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
}

/** Une sauvegarde importée ne doit pas pouvoir faire charger une image depuis internet. */
export function safePhoto(photo: string | undefined): string | undefined {
  return photo && photo.startsWith('data:image/') ? photo : undefined;
}

const PHOTO_SIZE = 240;

/** Réduit une photo (appareil photo ou galerie) avant de l'enregistrer : quelques dizaines de Ko. */
export async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, PHOTO_SIZE / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image impossible à lire sur cet appareil.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.75);
  } catch {
    throw new Error('Cette image n’a pas pu être lue. Essayez une autre photo.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
