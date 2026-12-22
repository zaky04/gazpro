import { useState } from 'react';
import { saveCustomer, updateCustomer } from '../db/db';
import { useAuth } from '../lib/auth-context';
import type { Customer, PriceLevel } from '../db/types';
import { useSettings } from '../lib/hooks';
import { Button, Field, inputCls, Modal, selectCls, textareaCls } from './ui';
import { useToast } from './Toast';

export function CustomerModal({
  customer,
  onClose,
  onSaved,
}: {
  customer: Customer | null;
  onClose: () => void;
  onSaved?: (id: number) => void;
}) {
  const { show } = useToast();
  const settings = useSettings();
  const [name, setName] = useState(customer?.name ?? '');
  const [phone, setPhone] = useState(customer?.phone ?? '');
  const [area, setArea] = useState(customer?.area ?? '');
  const [address, setAddress] = useState(customer?.address ?? '');
  const [landmark, setLandmark] = useState(customer?.landmark ?? '');
  const [notes, setNotes] = useState(customer?.notes ?? '');
  const [creditLimit, setCreditLimit] = useState(
    customer?.creditLimit ? String(customer.creditLimit) : '',
  );
  const [creditDays, setCreditDays] = useState(
    customer?.creditDays ? String(customer.creditDays) : '',
  );
  const [priceLevel, setPriceLevel] = useState<PriceLevel>(customer?.priceLevel ?? 'retail');
  const [active, setActive] = useState(customer?.active ?? true);
  const [creditAllowed, setCreditAllowed] = useState(!customer?.creditBlocked);
  const { can } = useAuth();
  const canManage = can('customer.manage');
  const [saving, setSaving] = useState(false);

  const limitValue = Math.max(0, Number.parseInt(creditLimit, 10) || 0);
  const daysValue = Math.max(0, Number.parseInt(creditDays, 10) || 0);

  async function submit() {
    if (!name.trim()) {
      show('Indiquez le nom du client.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (customer) {
        await updateCustomer(customer.id!, {
          name,
          phone,
          area,
          address,
          landmark,
          notes,
          creditLimit: limitValue,
          creditDays: daysValue,
          priceLevel,
          creditBlocked: !creditAllowed,
          active,
        });
        show('Client modifié.');
        onSaved?.(customer.id!);
      } else {
        const id = await saveCustomer({
          name,
          phone,
          area,
          address,
          landmark,
          notes,
          creditLimit: limitValue,
          creditDays: daysValue,
          priceLevel,
          creditBlocked: !creditAllowed,
        });
        show('Client ajouté.');
        onSaved?.(id);
      }
      onClose();
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title={customer ? 'Modifier le client' : 'Nouveau client'}
      subtitle={`Les ${settings.labels.sales.toLowerCase()} en ${settings.labels.credit.toLowerCase()} et les ${settings.labels.creditPayments.toLowerCase()} seront suivis sur sa fiche.`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={submit} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label={`Nom du ${settings.labels.customer.toLowerCase()}`}>
          <input
            className={inputCls}
            placeholder="Ex. Awa Traoré"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
            maxLength={80}
          />
        </Field>
        <Field label="Téléphone (facultatif)">
          <input
            className={inputCls}
            placeholder="+225 …"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={30}
          />
        </Field>
        <div className="rounded-md border border-slate-200 bg-slate-50/60 px-3 py-3">
          <p className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            Adresse de {settings.labels.delivery.toLowerCase()}
          </p>
          <div className="space-y-3">
            <Field label="Quartier (facultatif)">
              <input
                className={inputCls}
                placeholder="Ex. Cocody Angré"
                value={area}
                onChange={(event) => setArea(event.target.value)}
                maxLength={60}
              />
            </Field>
            <Field label="Adresse / repère (facultatif)">
              <input
                className={inputCls}
                placeholder="Ex. Rue L 45, villa 12"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                maxLength={120}
              />
            </Field>
            <Field label="Point de repère (facultatif)">
              <input
                className={inputCls}
                placeholder="Ex. en face de la pharmacie"
                value={landmark}
                onChange={(event) => setLandmark(event.target.value)}
                maxLength={120}
              />
            </Field>
          </div>
        </div>
        <Field label="Note (facultatif)">
          <textarea
            className={textareaCls}
            placeholder="Conditions, préférences, historique…"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={300}
          />
        </Field>
        {canManage ? (
        <>
        <label className="flex cursor-pointer items-center gap-2.5 text-[13px] font-semibold text-slate-800">
          <input
            type="checkbox"
            checked={creditAllowed}
            onChange={(event) => setCreditAllowed(event.target.checked)}
          />
          {settings.labels.credit} autorisé
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label={`Plafond de ${settings.labels.credit.toLowerCase()} (FCFA)`}
            hint="Vide ou 0 = pas de plafond."
          >
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="Ex. 100 000"
              value={creditLimit}
              onChange={(event) => setCreditLimit(event.target.value)}
            />
          </Field>
          <Field label="Délai de paiement (jours)" hint="Indicatif : 0 = non défini.">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="Ex. 30"
              value={creditDays}
              onChange={(event) => setCreditDays(event.target.value)}
            />
          </Field>
        </div>
        <Field
          label="Tarif appliqué"
          hint={`Le tarif de gros s’applique aux ${settings.labels.products.toLowerCase()} dotés d’un prix de gros. Un prix négocié sur la fiche reste prioritaire.`}
        >
          <select
            className={selectCls}
            value={priceLevel}
            onChange={(event) => setPriceLevel(event.target.value as PriceLevel)}
          >
            <option value="retail">Détail (prix standard)</option>
            <option value="wholesale">Gros / revendeur</option>
          </select>
        </Field>
        </>
        ) : (
          <p className="rounded-md border-l-2 border-clay-500 bg-clay-50 px-3 py-2 text-[13px] text-clay-800">
            Le {settings.labels.credit.toLowerCase()} et le tarif de ce {settings.labels.customer.toLowerCase()} sont
            décidés par le gérant ou le patron.
          </p>
        )}
        {customer ? (
          <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-slate-200 px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="size-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
            />
            <span className="text-[12.5px] font-medium text-slate-700">
              {settings.labels.customer} actif (proposé à la {settings.labels.sale.toLowerCase()})
            </span>
          </label>
        ) : null}
      </div>
    </Modal>
  );
}
