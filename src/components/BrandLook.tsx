/** Repère visuel d'une marque (photo ou couleur) et fenêtre pour le choisir. */
import { useState } from 'react';
import { Camera, Check, Trash2 } from 'lucide-react';
import { updateBrand } from '../db/catalog';
import type { Brand } from '../db/types';
import { BRAND_COLORS, safeColor, safePhoto, shrinkPhoto } from '../lib/brand';
import { cx } from '../lib/cx';
import { Button, Modal } from './ui';
import { useToast } from './Toast';

export function BrandMark({ color, photo, className }: { color?: string; photo?: string; className?: string }) {
  const image = safePhoto(photo);
  const tint = safeColor(color);
  if (image) {
    return (
      <img
        src={image}
        alt=""
        className={cx('size-11 shrink-0 rounded-md border-2 bg-white object-contain', className)}
        style={{ borderColor: tint ?? 'var(--color-slate-200)' }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cx('block size-11 shrink-0 rounded-md border border-slate-300', className)}
      style={{ background: tint ?? 'var(--color-slate-100)' }}
    />
  );
}

/** Bouton « Photo » bien visible : ouvre la galerie ou l'appareil photo et rend l'image réduite. */
export function PhotoButton({
  label,
  ariaLabel,
  onPhoto,
  className,
}: {
  label: string;
  ariaLabel?: string;
  onPhoto: (photo: string) => void;
  className?: string;
}) {
  const { show } = useToast();

  async function pick(file: File) {
    try {
      onPhoto(await shrinkPhoto(file));
    } catch (error) {
      show(error instanceof Error ? error.message : 'Photo illisible.', 'error');
    }
  }

  return (
    <label
      className={cx(
        'flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-md border-2 border-brand-700 px-3 text-[15px] font-bold text-brand-800 focus-within:ring-2 focus-within:ring-brand-500',
        className,
      )}
    >
      <Camera className="size-5" /> {label}
      <input
        type="file"
        accept="image/*"
        aria-label={ariaLabel}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) pick(file);
        }}
      />
    </label>
  );
}

/** Pastilles de couleur à grandes cibles. */
export function ColorChoice({ value, onChange }: { value?: string; onChange: (color: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Couleur">
      {BRAND_COLORS.map((color) => (
        <button
          key={color.value}
          type="button"
          title={color.label}
          aria-label={color.label}
          aria-pressed={value === color.value}
          onClick={() => onChange(color.value)}
          className={cx(
            'grid size-11 place-items-center rounded-full border-2 text-white',
            value === color.value ? 'border-slate-900' : 'border-transparent',
          )}
          style={{ background: color.value }}
        >
          {value === color.value ? <Check className="size-5" /> : null}
        </button>
      ))}
    </div>
  );
}

export function BrandLookModal({ brand, onClose }: { brand: Brand; onClose: () => void }) {
  const { show } = useToast();
  const [color, setColor] = useState(brand.color);
  const [photo, setPhoto] = useState(brand.photo);

  async function save() {
    try {
      await updateBrand(brand.id!, { color, photo });
      show('Enregistré.');
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    }
  }

  return (
    <Modal
      open
      title={`Reconnaître « ${brand.name} »`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={save}>
            Enregistrer
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex justify-center">
          <BrandMark color={color} photo={photo} className="size-28" />
        </div>
        <ColorChoice value={color} onChange={setColor} />
        <PhotoButton label={photo ? 'Changer la photo' : 'Choisir une photo'} onPhoto={setPhoto} />
        {photo ? (
          <Button variant="outline" className="w-full" onClick={() => setPhoto(undefined)}>
            <Trash2 className="size-4" /> Retirer la photo
          </Button>
        ) : null}
      </div>
    </Modal>
  );
}
