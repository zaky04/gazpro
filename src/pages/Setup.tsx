/** Mise en service guidée : une seule question par écran, de grandes cibles, la voix si activée. */
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ArrowRight, CheckCircle2, Plus, X } from 'lucide-react';
import { db, saveSettings } from '../db/db';
import { applyGuidedSetup, sameName, type SetupProduct } from '../db/setup';
import { useAuth } from '../lib/auth-context';
import { useSettings } from '../lib/hooks';
import { BRAND_COLORS } from '../lib/brand';
import { countTotal, parseDenominations } from '../lib/cash';
import { formatMoney, formatNumber, parseAmount, plural } from '../lib/format';
import { Button, inputCls } from '../components/ui';
import { BrandMark, ColorChoice, PhotoButton } from '../components/BrandLook';
import { SpeakButton, Stepper, useSpoken } from '../components/simple';
import { useToast } from '../components/Toast';
import { cx } from '../lib/cx';

type PriceField = 'salePrice' | 'purchasePrice' | 'depositPrice';

type Step =
  | { kind: 'name' | 'supplier' | 'brands' | 'sizes' | 'cash' | 'summary' }
  | { kind: 'price'; size: string; field: PriceField }
  | { kind: 'stock'; brand: string; size: string };

const PRICE_FIELDS: PriceField[] = ['salePrice', 'purchasePrice', 'depositPrice'];

const bigInput = cx(inputCls, '!h-14 !text-[22px] font-bold');

export function SetupPage() {
  const settings = useSettings();
  const { labels } = settings;
  const { user } = useAuth();
  const { show } = useToast();
  const navigate = useNavigate();
  const data = useLiveQuery(
    async () => ({
      brands: await db.brands.toArray(),
      products: await db.products.toArray(),
      suppliers: await db.suppliers.toArray(),
      cashLines: await db.cashMovements.count(),
    }),
    [],
  );

  const [index, setIndex] = useState(0);
  const [storeName, setStoreName] = useState<string | null>(null);
  const [supplier, setSupplier] = useState('');
  const [brands, setBrands] = useState<{ name: string; color?: string; photo?: string }[] | null>(null);
  const [sizes, setSizes] = useState<string[] | null>(null);
  const [draft, setDraft] = useState('');
  const [draftColor, setDraftColor] = useState(BRAND_COLORS[0].value);
  const [prices, setPrices] = useState<Record<string, Partial<Record<PriceField, string>>>>({});
  const [stock, setStock] = useState<Record<string, { full: number; empty: number }>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [simple, setSimple] = useState(true);
  const [voice, setVoice] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const brandList = brands ?? data?.brands.map((b) => ({ name: b.name, color: b.color, photo: b.photo })) ?? [];
  const sizeList = sizes ?? [...new Set(data?.products.map((p) => p.name) ?? [])];
  const exists = (brand: string, size: string) => {
    const brandRow = data?.brands.find((b) => sameName(b.name, brand));
    return Boolean(brandRow && data?.products.some((p) => p.brandId === brandRow.id && sameName(p.name, size)));
  };
  const combos = brandList
    .flatMap((brand) => sizeList.map((size) => ({ brand: brand.name, size })))
    .filter((combo) => !exists(combo.brand, combo.size));
  const newSizes = sizeList.filter((size) => combos.some((combo) => combo.size === size));
  const askCash = data?.cashLines === 0;

  const steps: Step[] = [
    { kind: 'name' },
    { kind: 'supplier' },
    { kind: 'brands' },
    { kind: 'sizes' },
    ...newSizes.flatMap((size) => PRICE_FIELDS.map((field): Step => ({ kind: 'price', size, field }))),
    ...combos.map((combo): Step => ({ kind: 'stock', ...combo })),
    ...(askCash ? [{ kind: 'cash' } as Step] : []),
    { kind: 'summary' },
  ];
  const step = steps[Math.min(index, steps.length - 1)];
  const comboKey = (brand: string, size: string) => `${brand}\n${size}`;
  const cash = countTotal(counts);

  const priceQuestion: Record<PriceField, (size: string) => string> = {
    salePrice: (size) => `À combien vendez-vous la recharge ${size} ?`,
    purchasePrice: (size) => `Combien payez-vous la recharge ${size} au fournisseur ?`,
    depositPrice: (size) => `Combien prenez-vous pour la bouteille ${size} elle-même ? (0 si rien)`,
  };
  const question = done
    ? 'Votre magasin est prêt.'
    : step.kind === 'name'
      ? 'Comment s’appelle votre magasin ?'
      : step.kind === 'supplier'
        ? 'Qui vous livre le gaz ?'
        : step.kind === 'brands'
          ? 'Quelles marques vendez-vous ?'
          : step.kind === 'sizes'
            ? 'Quelles tailles de bouteilles vendez-vous ?'
            : step.kind === 'price'
              ? priceQuestion[step.field](step.size)
              : step.kind === 'stock'
                ? `${step.brand} ${step.size} : combien en avez-vous maintenant ?`
                : step.kind === 'cash'
                  ? 'Combien d’argent y a-t-il dans la caisse ?'
                  : 'Tout est bon ?';
  useSpoken(data ? question : null);

  if (!data) return null;

  function problem(): string | null {
    if (step.kind === 'brands' && brandList.length === 0) return `Ajoutez au moins une ${labels.brand.toLowerCase()}.`;
    if (step.kind === 'sizes' && sizeList.length === 0) return 'Ajoutez au moins une taille.';
    if (step.kind === 'price' && step.field !== 'depositPrice' && parseAmount(prices[step.size]?.[step.field] ?? '') <= 0) {
      return 'Indiquez un prix.';
    }
    return null;
  }

  function next() {
    const issue = problem();
    if (issue) return show(issue, 'error');
    setDraft('');
    setIndex((current) => current + 1);
  }

  function addDraft() {
    const value = draft.trim();
    if (!value) return;
    if (step.kind === 'brands') {
      if (!brandList.some((b) => sameName(b.name, value))) {
        setBrands([...brandList, { name: value, color: draftColor }]);
        const free = BRAND_COLORS.findIndex((color) => color.value === draftColor);
        setDraftColor(BRAND_COLORS[(free + 1) % BRAND_COLORS.length].value);
      }
    } else if (!sizeList.some((size) => sameName(size, value))) {
      setSizes([...sizeList, value]);
    }
    setDraft('');
  }

  const chosen: SetupProduct[] = combos
    .filter((combo) => !skipped.has(comboKey(combo.brand, combo.size)))
    .map((combo) => ({
      ...combo,
      salePrice: parseAmount(prices[combo.size]?.salePrice ?? ''),
      purchasePrice: parseAmount(prices[combo.size]?.purchasePrice ?? ''),
      depositPrice: Math.max(0, parseAmount(prices[combo.size]?.depositPrice ?? '')),
      full: stock[comboKey(combo.brand, combo.size)]?.full ?? 0,
      empty: stock[comboKey(combo.brand, combo.size)]?.empty ?? 0,
    }));

  async function save() {
    setSaving(true);
    try {
      await applyGuidedSetup({
        storeName: storeName ?? settings.storeName,
        supplierName: supplier,
        brands: brandList,
        products: chosen,
        cash: askCash ? cash : 0,
        createdBy: user?.name,
        labels,
      });
      await saveSettings({ simpleMode: simple, voiceEnabled: voice ?? settings.voiceEnabled });
      setDone(true);
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    } finally {
      setSaving(false);
    }
  }

  const heading = (
    <div className="flex items-start justify-between gap-3">
      <h1 className="font-serif text-[26px] font-medium leading-tight text-slate-900">{question}</h1>
      <SpeakButton text={question} />
    </div>
  );

  if (done) {
    return (
      <div className="mx-auto max-w-md space-y-4 text-center">
        <CheckCircle2 className="mx-auto size-20 text-emerald-700" />
        {heading}
        <Button className="w-full" size="lg" onClick={() => navigate('/')}>
          Commencer
        </Button>
      </div>
    );
  }

  let body: ReactNode = null;
  if (step.kind === 'name') {
    body = (
      <input
        className={bigInput}
        aria-label={question}
        value={storeName ?? settings.storeName}
        onChange={(event) => setStoreName(event.target.value)}
        maxLength={60}
      />
    );
  } else if (step.kind === 'supplier') {
    body = (
      <>
        {data.suppliers.length > 0 ? (
          <p className="text-[15px]">Déjà enregistré : {data.suppliers.map((s) => s.name).join(', ')}.</p>
        ) : null}
        <input
          className={bigInput}
          aria-label={question}
          placeholder={`Nom du ${labels.supplier.toLowerCase()}`}
          value={supplier}
          onChange={(event) => setSupplier(event.target.value)}
          maxLength={60}
        />
      </>
    );
  } else if (step.kind === 'brands' || step.kind === 'sizes') {
    const isBrand = step.kind === 'brands';
    body = (
      <>
        <ul className="space-y-2">
          {(isBrand ? brandList : sizeList.map((name) => ({ name, color: undefined, photo: undefined }))).map((item) => (
            <li key={item.name} className="flex items-center gap-3 rounded-md border-2 border-slate-200 bg-surface p-2.5">
              {isBrand ? <BrandMark color={item.color} photo={item.photo} /> : null}
              <span className="min-w-0 flex-1 truncate text-[20px] font-bold">{item.name}</span>
              {isBrand ? (
                <PhotoButton
                  label="Photo"
                  ariaLabel={`Photo de ${item.name}`}
                  onPhoto={(photo) =>
                    setBrands(brandList.map((b) => (b.name === item.name ? { ...b, photo } : b)))
                  }
                />
              ) : null}
              <button
                type="button"
                aria-label={`Retirer ${item.name}`}
                className="grid size-11 place-items-center rounded-md text-slate-500"
                onClick={() =>
                  isBrand
                    ? setBrands(brandList.filter((b) => b.name !== item.name))
                    : setSizes(sizeList.filter((size) => size !== item.name))
                }
              >
                <X className="size-6" />
              </button>
            </li>
          ))}
        </ul>
        <input
          className={bigInput}
          aria-label={isBrand ? labels.brand : 'Taille'}
          placeholder={isBrand ? `Nom de la ${labels.brand.toLowerCase()}` : 'Taille (ex. 6 kg)'}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addDraft();
          }}
          maxLength={40}
        />
        {isBrand ? <ColorChoice value={draftColor} onChange={setDraftColor} /> : null}
        <Button className="w-full" size="lg" variant="outline" onClick={addDraft} disabled={!draft.trim()}>
          <Plus className="size-5" /> Ajouter
        </Button>
      </>
    );
  } else if (step.kind === 'price') {
    const value = prices[step.size]?.[step.field] ?? '';
    body = (
      <>
        <input
          key={`${step.size}-${step.field}`}
          className={cx(bigInput, 'text-center')}
          inputMode="numeric"
          aria-label={question}
          placeholder="0"
          value={value}
          onChange={(event) =>
            setPrices((current) => ({
              ...current,
              [step.size]: { ...current[step.size], [step.field]: event.target.value.replace(/\D/g, '') },
            }))
          }
          onKeyDown={(event) => {
            if (event.key === 'Enter') next();
          }}
          autoFocus
          maxLength={7}
        />
        <p className="figure text-center text-[30px] font-bold">{formatMoney(parseAmount(value))}</p>
      </>
    );
  } else if (step.kind === 'stock') {
    const key = comboKey(step.brand, step.size);
    const current = stock[key] ?? { full: 0, empty: 0 };
    body = (
      <>
        <div className="flex justify-center">
          <BrandMark
            color={brandList.find((b) => b.name === step.brand)?.color}
            photo={brandList.find((b) => b.name === step.brand)?.photo}
            className="size-20"
          />
        </div>
        {(['full', 'empty'] as const).map((side) => {
          const title = side === 'full' ? labels.fullBottles : labels.emptyBottles;
          return (
            <div key={side} className="flex items-center justify-between gap-2">
              <span className="text-[17px] font-bold">{title}</span>
              <Stepper
                label={`${step.brand} ${step.size} : ${title}`}
                value={current[side]}
                onChange={(qty) => setStock((all) => ({ ...all, [key]: { ...current, [side]: qty } }))}
              />
            </div>
          );
        })}
        <button
          type="button"
          className="w-full py-2 text-[15px] font-semibold text-slate-600 underline"
          onClick={() => {
            setSkipped((all) => new Set(all).add(key));
            next();
          }}
        >
          Je ne vends pas cette bouteille
        </button>
      </>
    );
  } else if (step.kind === 'cash') {
    body = (
      <>
        {parseDenominations(settings.cashDenominations).map((value) => (
          <div key={value} className="flex items-center justify-between gap-2">
            <span className="figure text-[22px] font-bold">{formatNumber(value)}</span>
            <Stepper
              label={`${value} francs`}
              value={counts[value] ?? 0}
              onChange={(qty) => setCounts((current) => ({ ...current, [value]: qty }))}
            />
          </div>
        ))}
        <p className="figure text-center text-[30px] font-bold">{formatMoney(cash)}</p>
      </>
    );
  } else {
    const full = chosen.reduce((sum, item) => sum + item.full, 0);
    const empty = chosen.reduce((sum, item) => sum + item.empty, 0);
    body = (
      <>
        <ul className="space-y-1 rounded-md border-2 border-slate-200 bg-surface p-3 text-[16px]">
          <li>
            <strong>{chosen.length}</strong> {plural(chosen.length, labels.product, labels.products)} à créer
          </li>
          <li>
            <strong>{full}</strong> pleines et <strong>{empty}</strong> vides
          </li>
          {askCash ? (
            <li>
              Caisse : <strong>{formatMoney(cash)}</strong>
            </li>
          ) : null}
        </ul>
        {(
          [
            ['Mode simple (quatre grandes tuiles)', simple, setSimple],
            ['Lire les montants à voix haute', voice ?? settings.voiceEnabled, setVoice],
          ] as const
        ).map(([title, checked, change]) => (
          <label key={title} className="flex min-h-12 cursor-pointer items-center gap-3 text-[16px] font-semibold">
            <input type="checkbox" className="size-6" checked={checked} onChange={(e) => change(e.target.checked)} />
            {title}
          </label>
        ))}
        <Button className="w-full" size="lg" onClick={save} disabled={saving}>
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </Button>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-brand-800 pointer-coarse:min-h-11">
          <ArrowLeft className="size-5" /> Quitter
        </Link>
        <span className="text-[13px] font-semibold text-slate-600">
          {Math.min(index, steps.length - 1) + 1} / {steps.length}
        </span>
      </div>
      {heading}
      {body}
      <div className="flex gap-2">
        {index > 0 ? (
          <Button
            variant="outline"
            size="lg"
            className="flex-1"
            onClick={() => {
              setDraft('');
              setIndex((current) => current - 1);
            }}
          >
            <ArrowLeft className="size-5" /> Avant
          </Button>
        ) : null}
        {step.kind !== 'summary' ? (
          <Button
            size="lg"
            className="flex-1"
            onClick={() => {
              if (step.kind === 'stock') {
                setSkipped((all) => {
                  const copy = new Set(all);
                  copy.delete(comboKey(step.brand, step.size));
                  return copy;
                });
              }
              next();
            }}
          >
            Suivant <ArrowRight className="size-5" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
