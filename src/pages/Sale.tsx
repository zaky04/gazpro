import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  CreditCard,
  MapPin,
  Minus,
  PackagePlus,
  Plus,
  Repeat,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { db, loadCustomerPriceMap, priceFor, saveDelivery, saveSale } from '../db/db';
import type {
  DeliveryPaymentTiming,
  DeliverySlot,
  PaymentMode,
  PriceTier,
  SaleMode,
  StockRow,
} from '../db/types';
import { useCustomers, useSettings, useStock } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import { formatMoney } from '../lib/format';
import { cx } from '../lib/cx';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
  Segmented,
  selectCls,
} from '../components/ui';
import { ReceiptModal, type ReceiptData } from '../components/ReceiptModal';
import { CustomerModal } from '../components/CustomerModal';
import { BrandMark } from '../components/BrandLook';
import { CashTender, SpeakButton, useSpoken } from '../components/simple';
import { spokenAmount } from '../lib/speech';
import { CASH_VALUE, PaymentMethodField, type PaymentMethodValue } from '../components/PaymentMethodField';
import { useToast } from '../components/Toast';
import { foldText, matchesSearch } from '../lib/search';

interface CartLine {
  productId: number;
  qty: number;
  /** Échange de marque : produit du vide rapporté (absent = même marque). */
  returnedProductId?: number;
}

interface ResolvedLine {
  productId: number;
  qty: number;
  returnedProductId?: number;
  row: StockRow;
  unitPrice: number;
  priceTier: PriceTier;
}

type SaleChannel = 'counter' | 'delivery';

function CartContent({
  lines,
  mode,
  paymentMode,
  setPaymentMode,
  pay,
  setPay,
  customer,
  setCustomer,
  customerId,
  setCustomerId,
  customers,
  canCredit,
  onNewCustomer,
  gasTotal,
  depositTotal,
  total,
  onQty,
  onRemove,
  onReturned,
  brandChoices,
  onCheckout,
  saving,
  channel,
  setChannel,
  deliveryFee,
  setDeliveryFee,
  deliverySlot,
  setDeliverySlot,
  deliveryTiming,
  setDeliveryTiming,
  deliveryArea,
  setDeliveryArea,
  deliveryAddress,
  setDeliveryAddress,
  deliveryLandmark,
  setDeliveryLandmark,
  deliveryNote,
  setDeliveryNote,
  tendered,
  setTendered,
}: {
  tendered: number;
  setTendered: (value: number) => void;
  lines: ResolvedLine[];
  mode: SaleMode;
  paymentMode: PaymentMode;
  setPaymentMode: (value: PaymentMode) => void;
  pay: PaymentMethodValue;
  setPay: (value: PaymentMethodValue) => void;
  customer: string;
  setCustomer: (value: string) => void;
  customerId: number | null;
  setCustomerId: (value: number | null) => void;
  customers: {
    id?: number;
    name: string;
    phone?: string;
    balance: number;
    creditLimit?: number;
    creditDays?: number;
    creditBlocked?: boolean;
    active: boolean;
    area?: string;
    address?: string;
    landmark?: string;
  }[];
  canCredit: boolean;
  onNewCustomer: () => void;
  gasTotal: number;
  depositTotal: number;
  total: number;
  onQty: (productId: number, qty: number) => void;
  onRemove: (productId: number) => void;
  onReturned: (productId: number, returnedProductId: number | undefined) => void;
  brandChoices: StockRow[];
  onCheckout: () => void;
  saving: boolean;
  channel: SaleChannel;
  setChannel: (value: SaleChannel) => void;
  deliveryFee: string;
  setDeliveryFee: (value: string) => void;
  deliverySlot: DeliverySlot;
  setDeliverySlot: (value: DeliverySlot) => void;
  deliveryTiming: DeliveryPaymentTiming;
  setDeliveryTiming: (value: DeliveryPaymentTiming) => void;
  deliveryArea: string;
  setDeliveryArea: (value: string) => void;
  deliveryAddress: string;
  setDeliveryAddress: (value: string) => void;
  deliveryLandmark: string;
  setDeliveryLandmark: (value: string) => void;
  deliveryNote: string;
  setDeliveryNote: (value: string) => void;
}) {
  const settings = useSettings();
  const { can } = useAuth();
  const totalQty = lines.reduce((sum, line) => sum + line.qty, 0);
  const selected = customers.find((item) => item.id === customerId) ?? null;
  const activeCustomers = customers.filter((item) => item.active);
  const creditLimit = selected?.creditLimit ?? 0;
  const creditDue = Math.max(0, selected?.balance ?? 0);
  const fee = channel === 'delivery' ? Math.max(0, Number.parseInt(deliveryFee, 10) || 0) : 0;
  const grandTotal = total + fee;
  const afterCredit = creditDue + grandTotal;
  const creditBlocked = paymentMode === 'credit' && Boolean(selected?.creditBlocked);
  const overLimit = paymentMode === 'credit' && creditLimit > 0 && afterCredit > creditLimit;
  const tenderShown =
    settings.simpleMode &&
    channel === 'counter' &&
    paymentMode === 'cash' &&
    pay.method === 'cash' &&
    lines.length > 0;
  const tenderShort = tenderShown && tendered > 0 && tendered < grandTotal;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-md border border-slate-200 bg-slate-50 text-brand-700">
            <ShoppingCart className="size-4" />
          </span>
          <div>
            <p className="text-[16px] font-medium leading-tight text-slate-900">Panier</p>
            <p className="text-[12px] text-slate-500">
              {totalQty} {(totalQty > 1 ? settings.labels.bottles : settings.labels.bottle).toLowerCase()} ·{' '}
              {mode === 'exchange'
                ? settings.labels.exchange.toLowerCase()
                : settings.labels.withBottle.toLowerCase()}
            </p>
          </div>
        </div>
        <Badge tone={mode === 'exchange' ? 'brand' : 'amber'}>
          {mode === 'exchange' ? (
            <>
              <Repeat className="size-3" /> {settings.labels.exchange}
            </>
          ) : (
            <>
              <PackagePlus className="size-3" /> {settings.labels.withBottle}
            </>
          )}
        </Badge>
      </div>

      <Segmented
        value={channel}
        onChange={(value) => setChannel(value as SaleChannel)}
        options={[
          {
            value: 'counter',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <ShoppingCart className="size-3.5" /> Comptoir
              </span>
            ),
          },
          {
            value: 'delivery',
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Truck className="size-3.5" /> {settings.labels.delivery}
              </span>
            ),
          },
        ].filter((option) => option.value !== 'delivery' || can('delivery.manage'))}
        className="mt-3 w-full [&>button]:flex-1"
      />

      {lines.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <div className="grid size-11 place-items-center rounded-md border border-dashed border-slate-300 text-slate-300">
            <ShoppingCart className="size-5" />
          </div>
          <p className="mt-3 text-[14px] font-medium text-slate-600">Panier vide</p>
          <p className="mt-1 max-w-[200px] text-[12px] text-slate-400">
            Touchez une {settings.labels.bottle.toLowerCase()} à gauche pour l’ajouter à l’opération.
          </p>
        </div>
      ) : (
        <ul className="mt-3 flex-1 divide-y divide-slate-100 overflow-y-auto">
          {lines.map((line) => (
            <li key={line.productId} className="py-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-[12.5px] font-semibold text-slate-800">
                    {line.row.brandColor || line.row.brandPhoto ? (
                      <BrandMark color={line.row.brandColor} photo={line.row.brandPhoto} className="size-6" />
                    ) : null}
                    {line.row.brandName} · {line.row.name}
                  </p>
                  <p className="text-[12px] text-slate-400">
                    {formatMoney(line.unitPrice)} l’unité
                    {line.priceTier === 'wholesale'
                      ? ' · tarif gros'
                      : line.priceTier === 'custom'
                        ? ' · prix négocié'
                        : ''}
                    {mode === 'with_bottle' && line.row.depositPrice > 0
                      ? ` + ${formatMoney(line.row.depositPrice)} ${settings.labels.deposit.toLowerCase()}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(line.productId)}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 hover:bg-red-50 hover:text-red-600"
                  aria-label="Retirer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <div className="inline-flex items-center rounded-md border border-slate-200">
                  <button
                    type="button"
                    onClick={() => onQty(line.productId, line.qty - 1)}
                    className="grid size-8 place-items-center text-slate-500 hover:bg-slate-50"
                    aria-label="Diminuer"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="w-8 text-center text-[13px] font-bold tabular-nums text-slate-800">
                    {line.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => onQty(line.productId, line.qty + 1)}
                    disabled={line.qty >= Math.max(0, line.row.full - (line.row.reserved ?? 0))}
                    className="grid size-8 place-items-center text-slate-500 hover:bg-slate-50 disabled:opacity-30"
                    aria-label="Augmenter"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
                <p className="text-[14px] font-medium tabular-nums text-slate-900">
                  {formatMoney(
                    (line.unitPrice + (mode === 'with_bottle' ? line.row.depositPrice : 0)) *
                      line.qty,
                  )}
                </p>
              </div>
              {settings.officialPriceAlert &&
              line.row.officialPrice &&
              line.unitPrice > line.row.officialPrice ? (
                <p className="mt-1.5 rounded-[4px] bg-clay-50 px-2 py-1 text-[12px] font-medium text-clay-800">
                  Au-dessus du prix officiel ({formatMoney(line.row.officialPrice)}) de{' '}
                  {formatMoney(line.unitPrice - line.row.officialPrice)}.
                </p>
              ) : null}
              {mode === 'exchange' &&
              channel === 'counter' &&
              line.row.kind !== 'accessory' &&
              brandChoices.length > 1 ? (
                <label className="mt-2 flex items-center gap-2 text-[12px] text-slate-500">
                  <span className="shrink-0">Vide rapporté</span>
                  <select
                    className="min-w-0 flex-1 rounded-[4px] border border-slate-200 bg-surface px-2 py-1 text-[12px] text-slate-700"
                    value={line.returnedProductId ?? line.productId}
                    onChange={(event) => {
                      const value = Number(event.target.value);
                      onReturned(line.productId, value === line.productId ? undefined : value);
                    }}
                  >
                    {brandChoices.map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.id === line.productId
                          ? `Même ${settings.labels.brand.toLowerCase()} (${choice.brandName})`
                          : `${choice.brandName} · ${choice.name}`}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {line.returnedProductId && line.returnedProductId !== line.productId ? (
                <p className="mt-1 text-[12px] font-medium text-clay-700">
                  {settings.labels.exchange} de {settings.labels.brand.toLowerCase()} suivi : le client sera à rétablir.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-slate-600">Paiement</p>
          {canCredit ? (
            <Segmented
              value={paymentMode}
              onChange={(value) => setPaymentMode(value as PaymentMode)}
              options={[
                {
                  value: 'cash',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <Wallet className="size-3.5" /> {settings.labels.cash}
                    </span>
                  ),
                },
                {
                  value: 'credit',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <CreditCard className="size-3.5" /> {settings.labels.credit}
                    </span>
                  ),
                },
              ]}
              className="w-full [&>button]:flex-1"
            />
          ) : (
            <p className="flex items-center gap-1.5 rounded-md border-l-2 border-brand-600 bg-brand-50 px-3 py-2 text-[12px] font-medium text-brand-800">
              <Wallet className="size-3.5" /> Réglé en {settings.labels.cash.toLowerCase()}
            </p>
          )}
        </div>

        {channel === 'counter' && paymentMode === 'cash' ? (
          <PaymentMethodField value={pay} onChange={setPay} />
        ) : null}

        {channel === 'delivery' ? (
          <div className="space-y-2.5">
            <Field label={`${settings.labels.customer} à livrer (obligatoire)`}>
              <div className="flex gap-2">
                <select
                  className={selectCls}
                  value={customerId ?? ''}
                  onChange={(event) =>
                    setCustomerId(event.target.value ? Number(event.target.value) : null)
                  }
                >
                  <option value="">Choisir un {settings.labels.customer.toLowerCase()}…</option>
                  {activeCustomers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.area ? ` — ${item.area}` : ''}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  onClick={onNewCustomer}
                  className="shrink-0 px-3"
                  aria-label={`Nouveau ${settings.labels.customer.toLowerCase()}`}
                  title={`Nouveau ${settings.labels.customer.toLowerCase()}`}
                >
                  <UserPlus className="size-4" />
                </Button>
              </div>
            </Field>
            {selected ? (
              <p className="flex items-start gap-1.5 rounded-md border-l-2 border-brand-600 bg-brand-50/70 px-3 py-2 text-[12px] leading-snug text-brand-900">
                <MapPin className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  {selected.phone ? (
                    <>
                      <span className="font-semibold">{selected.phone}</span>
                      {' · '}
                    </>
                  ) : null}
                  {[selected.area, selected.address, selected.landmark].filter(Boolean).join(' · ') ||
                    'Adresse non renseignée : complétez les champs ci-dessous.'}
                </span>
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Field label="Quartier">
                <input
                  className={inputCls}
                  placeholder="Ex. Angré"
                  value={deliveryArea}
                  onChange={(event) => setDeliveryArea(event.target.value)}
                  maxLength={60}
                />
              </Field>
              <Field label="Créneau">
                <select
                  className={selectCls}
                  value={deliverySlot}
                  onChange={(event) => setDeliverySlot(event.target.value as DeliverySlot)}
                >
                  <option value="any">Dès que possible</option>
                  <option value="morning">Matin</option>
                  <option value="afternoon">Après-midi</option>
                  <option value="evening">Soir</option>
                </select>
              </Field>
            </div>
            <Field label="Adresse / repère">
              <input
                className={inputCls}
                placeholder="Rue, villa, immeuble…"
                value={deliveryAddress}
                onChange={(event) => setDeliveryAddress(event.target.value)}
                maxLength={120}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Point de repère">
                <input
                  className={inputCls}
                  placeholder="Facultatif"
                  value={deliveryLandmark}
                  onChange={(event) => setDeliveryLandmark(event.target.value)}
                  maxLength={120}
                />
              </Field>
              <Field label={`Frais de ${settings.labels.delivery.toLowerCase()}`}>
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  className={inputCls}
                  placeholder="0"
                  value={deliveryFee}
                  onChange={(event) => setDeliveryFee(event.target.value)}
                />
              </Field>
            </div>
            <Field label="Note pour le livreur (facultatif)">
              <input
                className={inputCls}
                placeholder="Ex. appeler en arrivant, portail bleu…"
                value={deliveryNote}
                onChange={(event) => setDeliveryNote(event.target.value)}
                maxLength={160}
              />
            </Field>
            {paymentMode === 'cash' ? (
              <Field label={`Le ${settings.labels.customer.toLowerCase()} règle`}>
                <Segmented
                  value={deliveryTiming}
                  onChange={(value) => setDeliveryTiming(value as DeliveryPaymentTiming)}
                  options={[
                    { value: 'delivery', label: `À la ${settings.labels.delivery.toLowerCase()}` },
                    { value: 'order', label: 'À la commande' },
                  ]}
                  className="w-full [&>button]:flex-1"
                />
              </Field>
            ) : (
              <p className="rounded-md border-l-2 border-clay-500 bg-clay-50 px-3 py-2 text-[12px] leading-snug text-clay-800">
                Vente à {settings.labels.credit.toLowerCase()} : le livreur remet les {settings.labels.bottles.toLowerCase()}
                sans encaisser. La dette est ajoutée à la fiche client.
              </p>
            )}
            {overLimit ? (
              <p className="rounded-md border-l-2 border-red-500 bg-red-50 px-3 py-2 text-[12px] font-medium leading-snug text-red-800">
                Plafond de {settings.labels.credit.toLowerCase()} dépassé de{' '}
                {formatMoney(afterCredit - creditLimit)} : la livraison à{' '}
                {settings.labels.credit.toLowerCase()} est bloquée.
              </p>
            ) : null}
          </div>
        ) : paymentMode === 'credit' ? (
          <div className="space-y-2">
            <Field label={`Client (obligatoire en ${settings.labels.credit.toLowerCase()})`}>
              <div className="flex gap-2">
                <select
                  className={selectCls}
                  value={customerId ?? ''}
                  onChange={(event) =>
                    setCustomerId(event.target.value ? Number(event.target.value) : null)
                  }
                >
                  <option value="">Choisir un {settings.labels.customer.toLowerCase()}…</option>
                  {activeCustomers.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.balance > 0 ? ` — doit ${formatMoney(item.balance)}` : ''}
                    </option>
                  ))}
                </select>
                <Button
                  variant="outline"
                  onClick={onNewCustomer}
                  className="shrink-0 px-3"
                  aria-label={`Nouveau ${settings.labels.customer.toLowerCase()}`}
                  title={`Nouveau ${settings.labels.customer.toLowerCase()}`}
                >
                  <UserPlus className="size-4" />
                </Button>
              </div>
            </Field>
            {selected ? (
              <div
                className={
                  overLimit
                    ? 'rounded-md border-l-2 border-red-500 bg-red-50 px-3 py-2 text-[12px] leading-snug text-red-800'
                    : 'rounded-md border-l-2 border-clay-500 bg-clay-50 px-3 py-2 text-[12px] leading-snug text-clay-800'
                }
              >
                <p className="font-semibold">
                  {selected.name}
                  {creditDue > 0
                    ? ` doit déjà ${formatMoney(creditDue)}.`
                    : ' n’a aucune dette en cours.'}
                </p>
                {creditBlocked ? null : (
                <p className="mt-0.5">
                  Après cette opération, sa dette sera de{' '}
                  <span className="font-semibold">{formatMoney(afterCredit)}</span>
                  {creditLimit > 0 ? (
                    <>
                      {' '}
                      pour un plafond de <span className="font-semibold">{formatMoney(creditLimit)}</span>.
                    </>
                  ) : (
                    '.'
                  )}
                </p>
                )}
                {creditLimit > 0 ? (
                  <p className={overLimit ? 'mt-0.5 font-semibold' : 'mt-0.5'}>
                    {overLimit
                      ? `Plafond dépassé de ${formatMoney(afterCredit - creditLimit)} : la vente à ${settings.labels.credit.toLowerCase()} est bloquée.`
                      : `${formatMoney(Math.max(0, creditLimit - afterCredit))} de plafond restera disponible.`}
                  </p>
                ) : null}
                {selected.creditDays ? (
                  <p className="mt-0.5 text-[12px] opacity-80">
                    Délai de paiement habituel : {selected.creditDays} jour(s).
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-[12px] leading-snug text-clay-700">
                Sélectionnez le client (ou créez-le) : le montant sera ajouté à sa fiche{' '}
                {settings.labels.credit.toLowerCase()}.
              </p>
            )}
          </div>
        ) : (
          <Field
            label={`${settings.labels.customer} (facultatif)`}
            hint={
              mode === 'with_bottle'
                ? `Choisissez un client enregistré pour suivre sa ${settings.labels.deposit.toLowerCase()}.`
                : undefined
            }
          >
            <input
              className={inputCls}
              placeholder={`Nom du ${settings.labels.customer.toLowerCase()}`}
              value={customer}
              onChange={(event) => {
                const value = event.target.value;
                setCustomer(value);
                // Rattache la saisie libre à une fiche existante pour appliquer
                // ses tarifs et suivre sa consigne.
                const match = customers.find((item) => foldText(item.name).trim() === foldText(value).trim());
                setCustomerId(match?.id ?? null);
              }}
              maxLength={60}
              list="sale-customer-names"
            />
            <datalist id="sale-customer-names">
              {activeCustomers.map((item) => (
                <option key={item.id} value={item.name} />
              ))}
            </datalist>
          </Field>
        )}

        <div className="space-y-1 text-[12.5px]">
          <div className="flex justify-between text-slate-500">
            <span>{settings.labels.products}</span>
            <span className="font-semibold tabular-nums text-slate-700">{formatMoney(gasTotal)}</span>
          </div>
          {mode === 'with_bottle' ? (
            <div className="flex justify-between text-slate-500">
              <span>
                {settings.labels.deposit} ({totalQty})
              </span>
              <span className="font-semibold tabular-nums text-slate-700">
                {formatMoney(depositTotal)}
              </span>
            </div>
          ) : null}
          {fee > 0 ? (
            <div className="flex justify-between text-slate-500">
              <span>Frais de {settings.labels.delivery.toLowerCase()}</span>
              <span className="font-semibold tabular-nums text-slate-700">
                {formatMoney(fee)}
              </span>
            </div>
          ) : null}
          <div className="flex items-center justify-between border-t border-slate-200/80 pt-2">
            <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-slate-500">
              Total
            </span>
            <span className="text-[22px] font-medium leading-none tabular-nums text-brand-800">
              {formatMoney(grandTotal)}
            </span>
          </div>
        </div>

        {tenderShown ? (
          <CashTender due={grandTotal} received={tendered} onChange={setTendered} />
        ) : null}

        {creditBlocked ? (
          <p role="alert" className="rounded-md border-l-2 border-red-600 bg-red-50 px-3 py-2 text-[13px] font-semibold text-red-700">
            {settings.labels.credit} non autorisé : le gérant doit d’abord l’ouvrir sur la fiche.
          </p>
        ) : null}

        <Button
          className="w-full"
          size="lg"
          variant={channel === 'delivery' || paymentMode === 'credit' ? 'amber' : 'primary'}
          disabled={
            lines.length === 0 ||
            saving ||
            creditBlocked ||
            tenderShort ||
            (channel === 'delivery' && !customerId) ||
            (channel === 'counter' && paymentMode === 'credit' && !customerId) ||
            overLimit
          }
          onClick={onCheckout}
        >
          {channel === 'delivery' ? (
            <Truck className="size-5" />
          ) : paymentMode === 'credit' ? (
            <CreditCard className="size-5" />
          ) : (
            <CheckCircle2 className="size-5" />
          )}
          {saving
            ? 'Enregistrement…'
            : channel === 'delivery'
              ? `Planifier la ${settings.labels.delivery.toLowerCase()} ${formatMoney(grandTotal)}`
              : paymentMode === 'credit'
                ? `Vendre à ${settings.labels.credit.toLowerCase()} ${formatMoney(grandTotal)}`
                : `Encaisser ${formatMoney(grandTotal)}`}
        </Button>
        {channel === 'delivery' ? (
          <p className="text-center text-[12px] leading-snug text-slate-400">
            {paymentMode === 'credit'
              ? 'La commande est réservée ; la vente sera comptée à la validation par le livreur.'
              : deliveryTiming === 'order'
                ? 'Le paiement est encaissé maintenant ; le livreur ne demande rien à la remise.'
                : `Le livreur encaisse le montant à la remise des ${settings.labels.bottles.toLowerCase()}.`}
          </p>
        ) : mode === 'exchange' ? (
          <p className="text-center text-[12px] leading-snug text-slate-400">
            {totalQty > 0
              ? `${settings.labels.emptyBottles} rapportées et remises en stock : ${totalQty}.`
              : `Le client rapporte une ${settings.labels.emptyBottle.toLowerCase()} en ${settings.labels.exchange.toLowerCase()}.`}
          </p>
        ) : (
          <p className="text-center text-[12px] leading-snug text-slate-400">
            Le montant remboursable est restitué lorsque la {settings.labels.emptyBottle.toLowerCase()} est rapportée.
          </p>
        )}
      </div>
    </div>
  );
}

export function SalePage() {
  const stock = useStock();
  const settings = useSettings();
  const customers = useCustomers();
  const { user, can } = useAuth();
  const { show } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const suppliers = useLiveQuery(async () => db.brands.toArray(), [], []);

  const [mode, setMode] = useState<SaleMode>('exchange');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [pay, setPay] = useState<PaymentMethodValue>(CASH_VALUE);
  const [channel, setChannel] = useState<SaleChannel>(
    (location.state as { channel?: SaleChannel } | null)?.channel === 'delivery'
      ? 'delivery'
      : 'counter',
  );
  const [deliveryFee, setDeliveryFee] = useState('');
  const [deliverySlot, setDeliverySlot] = useState<DeliverySlot>('any');
  const [deliveryTiming, setDeliveryTiming] = useState<DeliveryPaymentTiming>('delivery');
  const [deliveryArea, setDeliveryArea] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [supplierFilter, setSupplierFilter] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState('');
  const [customerId, setCustomerId] = useState<number | null>(null);
  const [customerModal, setCustomerModal] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [tendered, setTendered] = useState(0);
  /** Mode simple : écran de confirmation après l'encaissement. */
  const [done, setDone] = useState<{ total: number; received: number; credit: boolean; receipt: ReceiptData } | null>(null);

  useEffect(() => {
    if (!customerId) return;
    const selectedCustomer = customers.find((item) => item.id === customerId);
    if (!selectedCustomer) return;
    setDeliveryArea(selectedCustomer.area ?? '');
    setDeliveryAddress(selectedCustomer.address ?? '');
    setDeliveryLandmark(selectedCustomer.landmark ?? '');
    // Uniquement au changement de client : les corrections manuelles restent libres.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const canCredit = can('credit.use');
  const selectedCustomer = useMemo(
    () => customers.find((item) => item.id === customerId),
    [customers, customerId],
  );
  const customerPrices = useLiveQuery(
    async () => (customerId ? loadCustomerPriceMap(customerId) : new Map<number, number>()),
    [customerId],
    new Map<number, number>(),
  );
  const activeRows = useMemo(() => stock.filter((row) => row.active), [stock]);
  const filteredRows = useMemo(() => {
    return activeRows.filter((row) => {
      if (supplierFilter !== 'all' && row.brandId !== supplierFilter) return false;
      return matchesSearch(search, row.brandName, row.name);
    });
  }, [activeRows, supplierFilter, search]);

  const lines = useMemo<ResolvedLine[]>(() => {
    return cart
      .map((line) => {
        const row = stock.find((item) => item.id === line.productId);
        if (!row) return null;
        const price = priceFor(row, {
          priceLevel: selectedCustomer?.priceLevel,
          customPrice: customerPrices.get(line.productId),
          qty: line.qty,
        });
        return {
          ...line,
          row,
          unitPrice: price.unitPrice,
          priceTier: price.tier,
        };
      })
      .filter((line): line is ResolvedLine => Boolean(line));
  }, [cart, stock, selectedCustomer?.priceLevel, customerPrices]);

  const totalQty = lines.reduce((sum, line) => sum + line.qty, 0);
  const gasTotal = lines.reduce((sum, line) => sum + line.unitPrice * line.qty, 0);
  const depositTotal =
    mode === 'with_bottle'
      ? lines.reduce((sum, line) => sum + line.row.depositPrice * line.qty, 0)
      : 0;
  const total = gasTotal + depositTotal;

  function availableOf(row: StockRow): number {
    return Math.max(0, row.full - (row.reserved ?? 0));
  }

  function addToCart(row: StockRow) {
    const available = availableOf(row);
    if (available <= 0) return;
    setCart((current) => {
      const existing = current.find((line) => line.productId === row.id);
      if (existing) {
        if (existing.qty >= available) return current;
        return current.map((line) =>
          line.productId === row.id ? { ...line, qty: line.qty + 1 } : line,
        );
      }
      return [...current, { productId: row.id!, qty: 1 }];
    });
  }

  function setQuantity(productId: number, qty: number) {
    if (qty <= 0) {
      setCart((current) => current.filter((line) => line.productId !== productId));
      return;
    }
    const row = stock.find((item) => item.id === productId);
    const max = row ? availableOf(row) : qty;
    setCart((current) =>
      current.map((line) =>
        line.productId === productId ? { ...line, qty: Math.min(qty, max) } : line,
      ),
    );
  }

  function setReturned(productId: number, returnedProductId: number | undefined) {
    setCart((current) =>
      current.map((line) => (line.productId === productId ? { ...line, returnedProductId } : line)),
    );
  }

  function removeLine(productId: number) {
    setCart((current) => current.filter((line) => line.productId !== productId));
  }

  async function checkout() {
    if (lines.length === 0) return;

    if (channel === 'delivery') {
      const recipient = customers.find((item) => item.id === customerId);
      if (!recipient) {
        show('Choisissez le client à livrer (ou créez sa fiche).', 'error');
        return;
      }
      if (!deliveryArea.trim() && !deliveryAddress.trim()) {
        show('Indiquez au moins le quartier ou l’adresse de livraison.', 'error');
        return;
      }
      const feeValue = Math.max(0, Number.parseInt(deliveryFee, 10) || 0);
      if (
        paymentMode === 'credit' &&
        recipient.creditLimit &&
        Math.max(0, recipient.balance) + total + feeValue > recipient.creditLimit
      ) {
        show(
          `Plafond de ${settings.labels.credit.toLowerCase()} dépassé pour ${recipient.name}.`,
          'error',
        );
        return;
      }
      setSaving(true);
      try {
        const deliveryId = await saveDelivery({
          mode,
          paymentMode,
          customerId: recipient.id,
          customerName: recipient.name,
          phone: recipient.phone,
          area: deliveryArea,
          address: deliveryAddress,
          landmark: deliveryLandmark,
          note: deliveryNote,
          slot: deliverySlot,
          paymentTiming: paymentMode === 'credit' ? 'delivery' : deliveryTiming,
          fee: feeValue,
          items: cart.map((line) => ({
            productId: line.productId,
            qty: line.qty,
            unitPrice: lines.find((item) => item.productId === line.productId)?.unitPrice,
            priceTier: lines.find((item) => item.productId === line.productId)?.priceTier,
          })),
          createdBy: user?.name,
          labels: settings.labels,
        });
        const saved = await db.deliveries.get(deliveryId);
        show(
          `Livraison ${saved?.number ?? ''} planifiée pour ${recipient.name} — à affecter à un livreur.`,
        );
        setCart([]);
        setCustomer('');
        setCustomerId(null);
        setDeliveryFee('');
        setDeliveryNote('');
        setCartOpen(false);
        navigate('/livraisons');
      } catch (error) {
        show(
          error instanceof Error
            ? error.message
            : `Impossible de planifier la ${settings.labels.delivery.toLowerCase()}.`,
          'error',
        );
      } finally {
        setSaving(false);
      }
      return;
    }

    if (paymentMode === 'credit' && !customerId) {
      show(`Choisissez un client : cette opération est en ${settings.labels.credit.toLowerCase()}.`, 'error');
      return;
    }
    const selected = customers.find((item) => item.id === customerId);
    if (
      paymentMode === 'credit' &&
      selected?.creditLimit &&
      Math.max(0, selected.balance) + total > selected.creditLimit
    ) {
      show(
        `Plafond de ${settings.labels.credit.toLowerCase()} dépassé pour ${selected.name}.`,
        'error',
      );
      return;
    }
    setSaving(true);
    try {
      const saleId = await saveSale({
        mode,
        paymentMode,
        paymentMethod: pay.method,
        paymentRef: pay.reference,
        customer: paymentMode === 'credit' ? selected?.name : customer,
        customerId: paymentMode === 'credit' ? (customerId ?? undefined) : undefined,
        lines: cart.map((line) => ({
          productId: line.productId,
          qty: line.qty,
          returnedProductId: line.returnedProductId,
          unitPrice: lines.find((item) => item.productId === line.productId)?.unitPrice,
          priceTier: lines.find((item) => item.productId === line.productId)?.priceTier,
        })),
        createdBy: user?.name,
        labels: settings.labels,
      });
      const date = new Date().toISOString();
      const savedSale = await db.sales.get(saleId);
      const receiptData: ReceiptData = {
        saleId,
        number: savedSale?.number,
        date,
        mode,
        paymentMode,
        paymentMethodLabel:
          paymentMode === 'cash' && pay.method !== 'cash'
            ? settings.paymentMethods.find((m) => m.code === pay.method)?.label
            : undefined,
        paymentRef: paymentMode === 'cash' && pay.method !== 'cash' ? pay.reference.trim() || undefined : undefined,
        customer:
          paymentMode === 'credit' ? selected?.name : customer.trim() || undefined,
        customerPhone: paymentMode === 'credit' ? selected?.phone : undefined,
        remainingDue:
          paymentMode === 'credit' && selected
            ? Math.max(0, selected.balance) + total
            : undefined,
        lines: lines.map((line) => ({
          name: line.row.name,
          supplier: line.row.brandName,
          qty: line.qty,
          unitPrice: line.unitPrice,
          unitDeposit: mode === 'with_bottle' ? line.row.depositPrice : 0,
        })),
        gasTotal,
        depositTotal,
        total,
        store: settings,
        userName: user?.name,
      };
      if (settings.simpleMode) {
        setDone({
          total,
          received: paymentMode === 'cash' && pay.method === 'cash' ? tendered : 0,
          credit: paymentMode === 'credit',
          receipt: receiptData,
        });
      } else {
        setReceipt(receiptData);
      }
      setTendered(0);
      setCart([]);
      setCustomer('');
      setCustomerId(null);
      setPaymentMode('cash');
      setPay(CASH_VALUE);
      setCartOpen(false);
      show(
        paymentMode === 'credit'
          ? `Enregistré : ${settings.labels.sale.toLowerCase()} (${settings.labels.credit.toLowerCase()}) sur la fiche client.`
          : `Enregistré : ${settings.labels.sale.toLowerCase()}.`,
      );
    } catch (error) {
      show(
        error instanceof Error
          ? error.message
          : `Impossible d’enregistrer : ${settings.labels.sale.toLowerCase()}.`,
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  const doneChange = done && done.received > done.total ? done.received - done.total : 0;
  useSpoken(
    done
      ? done.credit
        ? { phrase: 'creditSale', text: `Vente à crédit enregistrée, ${spokenAmount(done.total)}.`, amount: done.total }
        : doneChange > 0
          ? { phrase: 'giveChange', text: `Vente enregistrée. Rendez ${spokenAmount(doneChange)}.`, amount: doneChange }
          : { phrase: 'saleDone', text: `Vente enregistrée, ${spokenAmount(done.total)}.`, amount: done.total }
      : null,
  );

  // Panier vidé : les billets saisis pour lui ne valent plus.
  useEffect(() => {
    if (cart.length === 0) setTendered(0);
  }, [cart.length]);

  const cartProps = {
    tendered,
    setTendered,
    lines,
    mode,
    paymentMode,
    setPaymentMode: (value: PaymentMode) => {
      // Un client choisi pour un crédit ne doit pas laisser son tarif à une vente anonyme.
      if (value === 'cash' && paymentMode === 'credit' && channel === 'counter') {
        setCustomer('');
        setCustomerId(null);
      }
      setPaymentMode(value);
    },
    pay,
    setPay,
    customer,
    setCustomer,
    customerId,
    setCustomerId,
    customers,
    canCredit,
    onNewCustomer: () => setCustomerModal(true),
    gasTotal,
    depositTotal,
    total,
    onQty: setQuantity,
    onRemove: removeLine,
    onReturned: setReturned,
    brandChoices: stock.filter((row) => row.active),
    onCheckout: checkout,
    saving,
    channel,
    setChannel: (value: SaleChannel) => {
      // Au comptoir en espèces, le client n'est plus affiché : son tarif ne doit pas rester.
      if (value === 'counter' && channel === 'delivery' && paymentMode === 'cash') {
        setCustomer('');
        setCustomerId(null);
      }
      setChannel(value);
    },
    deliveryFee,
    setDeliveryFee,
    deliverySlot,
    setDeliverySlot,
    deliveryTiming,
    setDeliveryTiming,
    deliveryArea,
    setDeliveryArea,
    deliveryAddress,
    setDeliveryAddress,
    deliveryLandmark,
    setDeliveryLandmark,
    deliveryNote,
    setDeliveryNote,
  };

  return (
    <div>
      <PageHeader
        title={`Nouvelle ${settings.labels.sale.toLowerCase()}`}
        subtitle={`Choisissez les ${settings.labels.bottles.toLowerCase()}, puis encaissez en un geste.`}
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_390px]">
        <div className="min-w-0">
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(
              [
                {
                  value: 'exchange',
                  title: settings.labels.exchange,
                  description: `Le client rapporte une ${settings.labels.emptyBottle.toLowerCase()}.`,
                  icon: Repeat,
                },
                {
                  value: 'with_bottle',
                  title: settings.labels.withBottle,
                  description: `Le client repart avec une ${settings.labels.bottle.toLowerCase()}.`,
                  icon: PackagePlus,
                },
              ] as const
            ).map((option) => {
              const Icon = option.icon;
              const active = mode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setMode(option.value)}
                  className={cx(
                    'flex items-start gap-3 rounded-md border p-3.5 text-left transition',
                    active
                      ? 'border-brand-600 bg-brand-50/70'
                      : 'border-slate-200 bg-surface hover:border-slate-300',
                  )}
                >
                  <span
                    className={cx(
                      'grid size-8 shrink-0 place-items-center rounded-md',
                      active ? 'tone-solid bg-brand-700 text-white' : 'bg-slate-100 text-slate-500',
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[12.5px] font-semibold text-slate-800">
                      {option.title}
                    </span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">
                      {option.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Recherche sur sa propre ligne : à côté des marques, elle devenait illisible. */}
          <div className="mt-3 flex flex-col gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                className={cx(inputCls, 'pl-10')}
                placeholder="Rechercher un modèle…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Segmented
              value={supplierFilter === 'all' ? 'all' : String(supplierFilter)}
              onChange={(value) =>
                setSupplierFilter(value === 'all' ? 'all' : Number(value))
              }
              options={[
                { value: 'all', label: 'Tous' },
                ...suppliers.map((supplier) => ({
                  value: String(supplier.id),
                  label: supplier.name,
                })),
              ]}
              className="max-w-full overflow-x-auto thin-scrollbar sm:self-start"
            />
          </div>

          {filteredRows.length === 0 ? (
            <Card className="mt-3">
              <EmptyState
                icon={<ShoppingCart className="size-5" />}
                title={
                  activeRows.length > 0
                    ? 'Rien ne correspond'
                    : `Aucune ${settings.labels.bottle.toLowerCase()} disponible`
                }
                description={
                  activeRows.length > 0
                    ? 'Effacez la recherche ou choisissez « Tous ».'
                    : `Ajoutez des ${settings.labels.products.toLowerCase()} dans Paramètres ou approvisionnez votre ${settings.labels.warehouse.toLowerCase()}.`
                }
              />
            </Card>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
              {filteredRows.map((row) => {
                const inCart = cart.find((line) => line.productId === row.id)?.qty ?? 0;
                const available = availableOf(row);
                const disabled = available <= 0 || inCart >= available;
                const shownPrice = priceFor(row, {
                  priceLevel: selectedCustomer?.priceLevel,
                  customPrice: customerPrices.get(row.id!),
                  qty: Math.max(1, inCart),
                });
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => addToCart(row)}
                    disabled={disabled}
                    className={cx(
                      'relative flex flex-col rounded-md border bg-surface p-3 text-left transition',
                      inCart > 0
                        ? 'border-brand-600 bg-brand-50/40'
                        : 'border-slate-200 hover:border-brand-400',
                      disabled && 'cursor-not-allowed opacity-55',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="truncate text-[12px] font-medium text-slate-400">
                        {row.brandName}
                      </span>
                      <span
                        className={cx(
                          'shrink-0 rounded border px-1.5 py-0.5 text-[12px] font-semibold tabular-nums',
                          row.full <= row.lowStock
                            ? 'border-clay-200 bg-clay-50 text-clay-700'
                            : 'border-slate-200 bg-slate-50 text-slate-500',
                        )}
                      >
                        {available}
                      </span>
                    </div>
                    {row.brandColor || row.brandPhoto ? (
                      <BrandMark
                        color={row.brandColor}
                        photo={row.brandPhoto}
                        className={cx('mt-2 w-full', row.brandPhoto ? 'h-20' : 'h-4')}
                      />
                    ) : null}
                    <p className="mt-2 text-[18px] font-medium leading-none tracking-[-0.01em] text-slate-900">
                      {row.name}
                    </p>
                    <p className="mt-2 text-[14px] font-medium tabular-nums text-brand-800">
                      {formatMoney(shownPrice.unitPrice)}
                      {shownPrice.tier === 'wholesale' ? (
                        <span className="ml-1.5 text-[12px] font-semibold uppercase tracking-[0.05em] text-clay-600">
                          gros
                        </span>
                      ) : shownPrice.tier === 'custom' ? (
                        <span className="ml-1.5 text-[12px] font-semibold uppercase tracking-[0.05em] text-brand-600">
                          négocié
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-[12px] text-slate-400">
                      {mode === 'with_bottle' && row.depositPrice > 0
                        ? `+ ${formatMoney(row.depositPrice)} ${settings.labels.deposit.toLowerCase()}`
                        : settings.labels.exchange}
                      {(row.reserved ?? 0) > 0 ? ` · ${row.reserved} en ${settings.labels.delivery.toLowerCase()}` : ''}
                    </p>
                    {inCart > 0 ? (
                      <span className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded tone-solid bg-brand-700 text-[12px] font-semibold text-white">
                        {inCart}
                      </span>
                    ) : null}
                    {available === 0 ? (
                      <span className="-mx-3 -mb-3 mt-2 rounded-b-md bg-red-50 py-1 text-center text-[12px] font-semibold uppercase tracking-[0.08em] text-red-600">
                        {row.full > 0 ? settings.labels.reserved : settings.labels.outOfStock}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="hidden lg:block">
          <Card className="sticky top-6 max-h-[calc(100dvh-3rem)] overflow-hidden p-4">
            <CartContent {...cartProps} />
          </Card>
        </aside>
      </div>

      {/* Barre panier mobile */}
      {totalQty > 0 ? (
        <div className="fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-30 lg:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between gap-3 rounded-md border border-brand-950/50 tone-solid bg-brand-800 px-4 py-3 text-white shadow-lg shadow-brand-950/20 active:bg-brand-900"
          >
            <span className="flex items-center gap-2 text-[12.5px] font-semibold">
              <span className="relative grid size-8 place-items-center rounded-md bg-white/10">
                <ShoppingCart className="size-4" />
                <span className="absolute -right-1 -top-1 grid size-4.5 place-items-center rounded bg-clay-400 text-[12px] font-semibold text-clay-950">
                  {totalQty}
                </span>
              </span>
              Voir le panier
            </span>
            <span className="text-[17px] font-medium tabular-nums">
              {formatMoney(total)}
            </span>
          </button>
        </div>
      ) : null}

      {/* Panier mobile (modale) */}
      {cartOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center lg:hidden">
          <div
            className="absolute inset-0 bg-ink/55 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setCartOpen(false)}
          />
          <div className="relative z-10 max-h-[90dvh] w-full overflow-y-auto rounded-t-[6px] border border-slate-200 bg-surface p-4 animate-slide-up">
            <CartContent {...cartProps} />
            <button
              type="button"
              onClick={() => setCartOpen(false)}
              className="mt-2 w-full py-2 text-center text-[12px] font-semibold text-slate-400"
            >
              Continuer les {settings.labels.sales.toLowerCase()}
            </button>
          </div>
        </div>
      ) : null}

      {customerModal ? (
        <CustomerModal
          customer={null}
          onClose={() => setCustomerModal(false)}
          onSaved={async (id) => {
            setCustomerId(id);
            // Un vendeur ne peut pas ouvrir de crédit : la vente reste alors au comptant.
            const created = await db.customers.get(id);
            if (created?.creditBlocked) setCustomer(created.name);
            else if (channel === 'counter') setPaymentMode('credit');
          }}
        />
      ) : null}

      {done ? (
        <Modal open title="Vente enregistrée" onClose={() => setDone(null)}>
          <div className="space-y-3 text-center">
            <CheckCircle2 className="mx-auto size-20 text-emerald-700" />
            <p className="figure text-[30px] font-bold">{formatMoney(done.total)}</p>
            {done.credit ? (
              <p className="text-[18px] font-semibold text-clay-800">
                {settings.labels.credit} · {done.receipt.customer}
              </p>
            ) : doneChange > 0 ? (
              <div className="rounded-lg border-2 border-clay-500 bg-clay-50 p-4">
                <p className="text-[16px] font-semibold">Monnaie à rendre</p>
                <p className="figure text-[44px] font-bold leading-tight text-clay-800">{formatMoney(doneChange)}</p>
              </div>
            ) : null}
            <div className="flex justify-center">
              <SpeakButton
                text={
                  doneChange > 0
                    ? { phrase: 'giveChange', text: `Rendez ${spokenAmount(doneChange)}`, amount: doneChange }
                    : { phrase: 'total', text: `Total : ${spokenAmount(done.total)}`, amount: done.total }
                }
              />
            </div>
            <Button className="w-full" size="lg" onClick={() => setDone(null)}>
              Nouvelle vente
            </Button>
            <Button
              className="w-full"
              variant="outline"
              onClick={() => {
                setReceipt(done.receipt);
                setDone(null);
              }}
            >
              Voir le reçu
            </Button>
          </div>
        </Modal>
      ) : null}

      <ReceiptModal data={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
