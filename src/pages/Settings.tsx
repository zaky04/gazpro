import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  Database,
  Download,
  Share2,
  Info,
  Mic,
  KeyRound,
  Package,
  Palette,
  Settings2,
  Wallet,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  db,
  DEFAULT_LABELS,
  findBrandReferences,
  findProductReferences,
  findSupplierReferences,
  getSettings,
  saveSettings,
} from '../db/db';
import type { Brand, PaymentMethod, Product, StoreLabels, StoreSettings, Supplier, User } from '../db/types';
import { CASH_PERIOD_MODES, LOGO_STYLES } from '../db/types';
import { LOGO_STYLE_LABELS, LogoGlyph } from '../components/Logo';
import { useSettings, useStock } from '../lib/hooks';
import { useAuth } from '../lib/auth-context';
import { changeOwnPin as updateOwnPin, isTrivialPin, isValidPin, removeUser, TRIVIAL_PIN_MESSAGE } from '../lib/auth';
import { ThemePicker } from '../components/ThemePicker';
import { accessLabel, EMPTY_ACCESS, ROLE_LABELS } from '../lib/permissions';
import { loadAccessConfig } from '../lib/access';
import { AccessCard } from '../components/AccessCard';
import { formatDateTime, formatMoney, percent } from '../lib/format';
import { cx } from '../lib/cx';
import {
  Badge,
  Button,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
  selectCls,
} from '../components/ui';
import { useToast } from '../components/Toast';
import {
  canShareBackup,
  clearHistory,
  downloadBackup,
  importBackup,
  isEncryptedBackup,
  readBackup,
  ShareNotAllowedError,
  shareBackup,
} from '../lib/backup';
import { MIN_PASSPHRASE_LENGTH } from '../lib/vault';
import { askDialog, confirmDialog } from '../components/Dialog';
import { loadDemoData } from '../db/demo';
import {
  addBrand as addBrandRow,
  deleteBrand,
  deleteProduct,
  deleteSupplier,
  saveProduct,
  saveSupplier,
  updateBrand,
} from '../db/catalog';
import { parseDenominations } from '../lib/cash';
import { useInstallPrompt } from '../lib/install';
import { usePwaUpdate, type UpdateCheckStatus } from '../lib/pwa';
import { RoleBadge, initials } from '../components/AuthGate';

/** Délais proposés, plus la valeur déjà enregistrée si elle n'y figure pas. */
function idleLockChoices(current: number): number[] {
  return [...new Set([0, 1, 2, 5, 10, 15, 30, 60, 120, 240, current])].sort((a, b) => a - b);
}

function updateMessageFor(status: UpdateCheckStatus, needRefresh: boolean): string {
  if (needRefresh) return 'Une nouvelle version est prête. Rechargez pour l’installer.';
  switch (status) {
    case 'checking':
      return 'Recherche d’une nouvelle version…';
    case 'uptodate':
      return 'Vous utilisez la dernière version.';
    case 'available':
      return 'Une nouvelle version est prête. Rechargez pour l’installer.';
    case 'offline':
      return 'Connexion requise pour vérifier les mises à jour.';
    case 'unsupported':
      return 'Vérification manuelle indisponible ici (application non installée ou mode développement).';
    case 'error':
      return 'Impossible de vérifier maintenant. Réessayez avec une connexion internet.';
    default:
      return 'L’application vérifie automatiquement au démarrage et au retour sur l’écran.';
  }
}

/** Découpe une liste saisie avec des virgules ou des retours à la ligne. */
function splitList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,;\n]/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
}
import { UserModal } from '../components/UserModal';
import { VoiceMessagesCard } from '../components/VoiceMessagesCard';
import { DriveBackupCard } from '../components/DriveBackupCard';
import { promptSetWipePassword, promptWipeAuthorization } from '../components/wipePrompts';
import { BrandLookModal, BrandMark } from '../components/BrandLook';

/* -------------------------------------------------------------------------- */
/*                             Modale fournisseur                             */
/* -------------------------------------------------------------------------- */

function SupplierModal({
  supplier,
  onClose,
}: {
  supplier: Supplier | null;
  onClose: () => void;
}) {
  const { show } = useToast();
  const settings = useSettings();
  const [name, setName] = useState(supplier?.name ?? '');
  const [phone, setPhone] = useState(supplier?.phone ?? '');
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!name.trim()) {
      show(`Le nom du ${settings.labels.supplier.toLowerCase()} est obligatoire.`, 'error');
      return;
    }
    setSaving(true);
    try {
      if (supplier) {
        await saveSupplier({ id: supplier.id!, name, phone });
        show(`${settings.labels.supplier} modifié.`);
      } else {
        await saveSupplier({ name, phone });
        show(`${settings.labels.supplier} ajouté.`);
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
      title={supplier ? `Modifier le ${settings.labels.supplier.toLowerCase()}` : `Nouveau ${settings.labels.supplier.toLowerCase()}`}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label={`Nom du ${settings.labels.supplier.toLowerCase()}`}>
          <input
            className={inputCls}
            placeholder={`Ex. ${settings.labels.supplier} de gaz…`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoFocus
          />
        </Field>
        <Field label="Téléphone (facultatif)">
          <input
            className={inputCls}
            placeholder="+225 …"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*                               Modale produit                               */
/* -------------------------------------------------------------------------- */

function ProductModal({
  product,
  brands,
  labels,
  accessoriesEnabled,
  onClose,
}: {
  product: Product | null;
  brands: Brand[];
  labels: StoreLabels;
  accessoriesEnabled: boolean;
  onClose: () => void;
}) {
  const { show } = useToast();
  const [brandId, setBrandId] = useState(product?.brandId ?? brands[0]?.id ?? 0);
  const [name, setName] = useState(product?.name ?? '');
  const [purchasePrice, setPurchasePrice] = useState(String(product?.purchasePrice ?? ''));
  const [salePrice, setSalePrice] = useState(String(product?.salePrice ?? ''));
  const [wholesalePrice, setWholesalePrice] = useState(
    product?.wholesalePrice ? String(product.wholesalePrice) : '',
  );
  const [wholesaleMinQty, setWholesaleMinQty] = useState(
    product?.wholesaleMinQty ? String(product.wholesaleMinQty) : '',
  );
  const [depositPrice, setDepositPrice] = useState(String(product?.depositPrice ?? ''));
  const [lowStock, setLowStock] = useState(String(product?.lowStock ?? 3));
  const [kind, setKind] = useState<'gas' | 'accessory'>(product?.kind ?? 'gas');
  const [officialPrice, setOfficialPrice] = useState(
    product?.officialPrice ? String(product.officialPrice) : '',
  );
  const isAccessory = kind === 'accessory';
  const [active, setActive] = useState(product?.active ?? true);
  const [saving, setSaving] = useState(false);

  const purchase = Number.parseInt(purchasePrice, 10) || 0;
  const sale = Number.parseInt(salePrice, 10) || 0;
  const wholesale = Math.max(0, Number.parseInt(wholesalePrice, 10) || 0);
  const wholesaleMin = Math.max(0, Number.parseInt(wholesaleMinQty, 10) || 0);
  const deposit = Number.parseInt(depositPrice, 10) || 0;

  async function save() {
    if (!brandId) {
      show(`Choisissez une ${labels.brand.toLowerCase()}.`, 'error');
      return;
    }
    if (!name.trim()) {
      show('Indiquez le modèle (ex. 6 kg).', 'error');
      return;
    }
    if (sale <= 0) {
      show(`Le prix de ${labels.sale.toLowerCase()} doit être supérieur à zéro.`, 'error');
      return;
    }
    const duplicate = (await db.products.toArray()).find(
      (row) =>
        row.id !== product?.id &&
        row.brandId === brandId &&
        row.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
    if (duplicate) {
      show(`Cette ${labels.brand.toLowerCase()} a déjà un produit portant ce nom.`, 'error');
      return;
    }
    setSaving(true);
    try {
      const values = {
        brandId,
        name: name.trim(),
        purchasePrice: purchase,
        salePrice: sale,
        wholesalePrice: wholesale > 0 ? wholesale : undefined,
        wholesaleMinQty: wholesale > 0 && wholesaleMin > 0 ? wholesaleMin : undefined,
        depositPrice: isAccessory ? 0 : deposit,
        kind: isAccessory ? ('accessory' as const) : undefined,
        officialPrice: Number.parseInt(officialPrice, 10) > 0 ? Number.parseInt(officialPrice, 10) : undefined,
        lowStock: Number.parseInt(lowStock, 10) || 0,
        active,
      };
      if (product) {
        await saveProduct(values, product.id!);
        show('Produit modifié.');
      } else {
        await saveProduct(values);
        show('Produit ajouté.');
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
      title={product ? 'Modifier le produit' : 'Nouveau produit'}
      onClose={onClose}
      width="md"
      footer={
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose}>
            Annuler
          </Button>
          <Button className="flex-1" onClick={save} disabled={saving}>
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label={labels.brand}>
          <select
            className={selectCls}
            value={brandId}
            onChange={(event) => setBrandId(Number(event.target.value))}
          >
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Modèle / taille">
          <input
            className={inputCls}
            placeholder="6 kg, 12,5 kg, 25 kg…"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {accessoriesEnabled || isAccessory ? (
          <Field label="Nature de l’article" hint="Un accessoire n’a ni consigne ni vide à rapporter.">
            <select
              className={inputCls}
              value={kind}
              onChange={(event) => setKind(event.target.value as 'gas' | 'accessory')}
            >
              <option value="gas">{labels.bottle} de gaz</option>
              <option value="accessory">Accessoire</option>
            </select>
          </Field>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${labels.purchasePrice} (FCFA)`}>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="5000"
              value={purchasePrice}
              onChange={(event) => setPurchasePrice(event.target.value)}
            />
          </Field>
          <Field label={`Prix de ${labels.sale.toLowerCase()} (FCFA)`}>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="6000"
              value={salePrice}
              onChange={(event) => setSalePrice(event.target.value)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field
            label="Prix de gros (FCFA)"
            hint="Vide ou 0 = pas de tarif de gros."
          >
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="Ex. 21 000"
              value={wholesalePrice}
              onChange={(event) => setWholesalePrice(event.target.value)}
            />
          </Field>
          <Field
            label="Seuil du prix de gros"
            hint={`Quantité minimum ; 0 = ${labels.customers.toLowerCase()} grossistes seulement.`}
          >
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="Ex. 5"
              value={wholesaleMinQty}
              onChange={(event) => setWholesaleMinQty(event.target.value)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {isAccessory ? (
            <div />
          ) : (
          <Field label={`${labels.deposit} ${labels.bottle.toLowerCase()} (FCFA)`} hint="0 si aucun montant remboursable">
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              placeholder="6000"
              value={depositPrice}
              onChange={(event) => setDepositPrice(event.target.value)}
            />
          </Field>
          )}
          <Field label="Seuil d’alerte" hint={`${labels.fullBottles} minimum`}>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              className={inputCls}
              value={lowStock}
              onChange={(event) => setLowStock(event.target.value)}
            />
          </Field>
        </div>
        <Field
          label="Prix officiel (FCFA, facultatif)"
          hint="Prix réglementé : une alerte s’affiche au comptoir si on le dépasse (option dans les paramètres)."
        >
          <input
            type="number"
            min={0}
            inputMode="numeric"
            className={inputCls}
            value={officialPrice}
            onChange={(event) => setOfficialPrice(event.target.value)}
          />
        </Field>

        <div className="flex items-center justify-between rounded-md border-l-2 border-brand-600 bg-brand-50/70 px-3.5 py-2.5">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-brand-700/70">
              Marge unitaire
            </p>
            <p className="text-[17px] font-semibold leading-tight tabular-nums text-brand-800">
              {formatMoney(sale - purchase)}
            </p>
            {wholesale > 0 ? (
              <p className="mt-0.5 text-[12px] font-medium text-brand-700/70">
                Marge gros : {formatMoney(wholesale - purchase)}
              </p>
            ) : null}
          </div>
          <Badge tone="brand">{percent(sale - purchase, sale || 1)}</Badge>
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-slate-200 px-3.5 py-2.5">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
            className="size-4 rounded border-slate-300 text-brand-700 focus:ring-brand-500"
          />
          <span className="text-[12.5px] font-medium text-slate-700">
            Produit actif (proposé à la {labels.sale.toLowerCase()})
          </span>
        </label>
      </div>
    </Modal>
  );
}

type SectionId =
  | 'magasin'
  | 'options'
  | 'paiements'
  | 'marques'
  | 'produits'
  | 'fournisseurs'
  | 'equipe'
  | 'compte'
  | 'apparence'
  | 'vocabulaire'
  | 'voix'
  | 'sauvegarde'
  | 'application';

/* -------------------------------------------------------------------------- */
/*                                  Page                                      */
/* -------------------------------------------------------------------------- */

export function SettingsPage() {
  const settings = useLiveQuery(async () => getSettings(), []);
  if (!settings) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-400">
        Chargement des paramètres…
      </div>
    );
  }
  return <SettingsContent settings={settings} />;
}

function SettingsContent({ settings }: { settings: StoreSettings }) {
  const { show } = useToast();
  const { can, user: currentUser } = useAuth();
  const stock = useStock();
  const suppliers = useLiveQuery(async () => db.suppliers.toArray(), [], []);
  const brands = useLiveQuery(async () => db.brands.toArray(), [], []);
  const products = useLiveQuery(async () => db.products.toArray(), [], []);
  const users = useLiveQuery(
    async () => (await db.users.toArray()).sort((a, b) => a.name.localeCompare(b.name)),
    [],
    [] as User[],
  );
  const install = useInstallPrompt();
  const update = usePwaUpdate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [section, setSection] = useState<string | null>(null);

  // Lien direct (?section=…) : la rubrique s'ouvre, puis l'adresse redevient simple.
  useEffect(() => {
    const wanted = searchParams.get('section');
    if (!wanted) return;
    setSection(wanted);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  const [storeName, setStoreName] = useState(settings.storeName);
  const [ownerName, setOwnerName] = useState(settings.ownerName);
  const [phone, setPhone] = useState(settings.phone);
  const [phonePrefix, setPhonePrefix] = useState(settings.phonePrefix);
  const [address, setAddress] = useState(settings.address);
  const [idleLock, setIdleLock] = useState(String(settings.idleLockMinutes));
  const [expenseCategories, setExpenseCategories] = useState(
    settings.expenseCategories.join(', '),
  );
  const [adjustmentReasons, setAdjustmentReasons] = useState(
    settings.adjustmentReasons.join(', '),
  );
  const [savingShop, setSavingShop] = useState(false);

  const [labels, setLabels] = useState<StoreLabels>(settings.labels);
  const [savingLabels, setSavingLabels] = useState(false);

  const [supplierModal, setSupplierModal] = useState<Supplier | null | undefined>(undefined);
  const [productModal, setProductModal] = useState<Product | null | undefined>(undefined);
  const [userModal, setUserModal] = useState<User | null | undefined>(undefined);
  const access = useLiveQuery(() => loadAccessConfig(), [], EMPTY_ACCESS);
  const [newBrandName, setNewBrandName] = useState('');
  const [lookBrand, setLookBrand] = useState<Brand | null>(null);
  const [methods, setMethods] = useState<PaymentMethod[]>(settings.paymentMethods);
  const [newMethod, setNewMethod] = useState('');
  const [nif, setNif] = useState(settings.nif);
  const [rccm, setRccm] = useState(settings.rccm);
  const [backupDays, setBackupDays] = useState(String(settings.backupReminderDays));
  const [periodDays, setPeriodDays] = useState(String(settings.cashPeriodDays));
  const [bankName, setBankName] = useState(settings.bankAccountName);
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');
  const [busy, setBusy] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  const isAdmin = currentUser?.role === 'admin';
  const stockById = new Map(stock.map((row) => [row.id!, row]));

  async function saveShop() {
    if (!storeName.trim()) {
      show(`Le nom du ${settings.labels.warehouse.toLowerCase()} est obligatoire.`, 'error');
      return;
    }
    const categories = splitList(expenseCategories);
    const reasons = splitList(adjustmentReasons);
    if (categories.length === 0) {
      show('Indiquez au moins une catégorie de dépense.', 'error');
      return;
    }
    if (reasons.length === 0) {
      show('Indiquez au moins un motif d’ajustement.', 'error');
      return;
    }
    setSavingShop(true);
    try {
      await saveSettings({
        storeName: storeName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        phonePrefix: phonePrefix.replace(/[^\d]/g, '') || '225',
        idleLockMinutes: Math.min(240, Number.parseInt(idleLock, 10) || 0),
        address: address.trim(),
        expenseCategories: categories,
        adjustmentReasons: reasons,
      });
      setStoreName(storeName.trim());
      setOwnerName(ownerName.trim());
      setPhone(phone.trim());
      setPhonePrefix(phonePrefix.replace(/[^\d]/g, '') || '225');
      setIdleLock(String(Math.min(240, Number.parseInt(idleLock, 10) || 0)));
      setAddress(address.trim());
      setExpenseCategories(categories.join(', '));
      setAdjustmentReasons(reasons.join(', '));
      show(`Informations du ${settings.labels.warehouse.toLowerCase()} enregistrées.`);
    } finally {
      setSavingShop(false);
    }
  }

  async function saveLabels() {
    const cleaned = Object.fromEntries(
      Object.entries(labels).map(([key, value]) => [
        key,
        value.trim() || DEFAULT_LABELS[key as keyof StoreLabels],
      ]),
    ) as StoreLabels;
    setSavingLabels(true);
    try {
      await saveSettings({ labels: cleaned });
      setLabels(cleaned);
      show('Vocabulaire des opérations enregistré.');
    } finally {
      setSavingLabels(false);
    }
  }

  async function changeOwnPin() {
    if (!currentUser) return;
    if (!isValidPin(newPin)) {
      show('Le nouveau code PIN doit contenir de 4 à 8 chiffres.', 'error');
      return;
    }
    if (isTrivialPin(newPin)) {
      show(TRIVIAL_PIN_MESSAGE, 'error');
      return;
    }
    if (newPin !== confirmPin) {
      show('Les deux nouveaux codes PIN ne correspondent pas.', 'error');
      return;
    }
    setSavingPin(true);
    try {
      await updateOwnPin(currentUser.id!, currentPin, newPin);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      show('Votre code PIN a été modifié.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Modification impossible.', 'error');
    } finally {
      setSavingPin(false);
    }
  }

  async function addSupplier() {
    if (!newSupplierName.trim()) {
      show('Indiquez le nom du fournisseur.', 'error');
      return;
    }
    await saveSupplier({ name: newSupplierName, phone: newSupplierPhone });
    setNewSupplierName('');
    setNewSupplierPhone('');
    show(`${settings.labels.supplier} ajouté.`);
  }

  async function saveMethods(next: PaymentMethod[]) {
    setMethods(next);
    await saveSettings({ paymentMethods: next });
    show('Modes de paiement enregistrés.');
  }

  async function saveOption(values: Partial<StoreSettings>) {
    await saveSettings(values);
    show('Option enregistrée.');
  }

  async function addMethod() {
    const label = newMethod.trim();
    if (!label) return;
    if (methods.some((method) => method.label.toLowerCase() === label.toLowerCase())) {
      show('Ce mode existe déjà.', 'error');
      return;
    }
    const code = `custom_${Date.now().toString(36)}`;
    setNewMethod('');
    await saveMethods([...methods, { code, label, enabled: true, requireRef: false }]);
  }

  async function addBrand() {
    const name = newBrandName.trim();
    if (!name) {
      show(`Indiquez le nom de la ${settings.labels.brand.toLowerCase()}.`, 'error');
      return;
    }
    if (brands.some((brand) => brand.name.trim().toLowerCase() === name.toLowerCase())) {
      show(`Cette ${settings.labels.brand.toLowerCase()} existe déjà.`, 'error');
      return;
    }
    await addBrandRow(name);
    setNewBrandName('');
    show(`${settings.labels.brand} ajoutée.`);
  }

  async function renameBrand(brand: Brand) {
    const name = await askDialog({
      title: `Renommer la ${settings.labels.brand.toLowerCase()}`,
      label: 'Nom',
      initialValue: brand.name,
      minLength: 1,
      confirmLabel: 'Renommer',
    });
    if (name === null || name === brand.name) return;
    if (brands.some((row) => row.id !== brand.id && row.name.trim().toLowerCase() === name.toLowerCase())) {
      show(`Cette ${settings.labels.brand.toLowerCase()} existe déjà.`, 'error');
      return;
    }
    await updateBrand(brand.id!, { name });
    show(`${settings.labels.brand} renommée.`);
  }

  async function removeBrand(brand: Brand) {
    const references = await findBrandReferences(brand.id!);
    if (references.length > 0) {
      show(
        `Cette ${settings.labels.brand.toLowerCase()} est utilisée (${references.join(', ')}). Déplacez ou supprimez ces éléments d’abord.`,
        'error',
      );
      return;
    }
    const ok = await confirmDialog({
      title: `Supprimer la ${settings.labels.brand.toLowerCase()} ?`,
      message: `« ${brand.name} » sera supprimée.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    await deleteBrand(brand.id!);
    show(`${settings.labels.brand} supprimée.`);
  }

  async function removeSupplier(supplier: Supplier) {
    const references = await findSupplierReferences(supplier.id!);
    if (references.length > 0) {
      show(
        `Ce ${settings.labels.supplier.toLowerCase()} est utilisé (${references.join(', ')}). Supprimez ou déplacez ces éléments d’abord.`,
        'error',
      );
      return;
    }
    const ok = await confirmDialog({
      title: `Supprimer le ${settings.labels.supplier.toLowerCase()} ?`,
      message: `« ${supplier.name} » sera supprimé.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    await deleteSupplier(supplier.id!);
    show(`${settings.labels.supplier} supprimé.`);
  }

  async function toggleProduct(product: Product) {
    await saveProduct({ active: !product.active }, product.id!);
    show(product.active ? `${settings.labels.product} désactivé.` : `${settings.labels.product} réactivé.`);
  }

  async function removeProduct(product: Product) {
    const references = await findProductReferences(product.id!);
    if (references.length > 0) {
      show(
        `Ce ${settings.labels.product.toLowerCase()} a un historique (${references.join(', ')}) : désactivez-le plutôt que de le supprimer.`,
        'error',
      );
      return;
    }
    const ok = await confirmDialog({
      title: `Supprimer le ${settings.labels.product.toLowerCase()} ?`,
      message: `« ${product.name} » sera supprimé.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    await deleteProduct(product.id!);
    show(`${settings.labels.product} supprimé.`);
  }

  /** S4/S5 : copie de sécurité téléchargée avant toute opération qui remplace ou efface les données. */
  async function safetyExport(prefix: string): Promise<boolean> {
    try {
      await downloadBackup({ prefix });
      return true;
    } catch {
      show('Copie de sécurité impossible : opération annulée, rien n’a été modifié.', 'error');
      return false;
    }
  }

  async function onExport(share = false) {
    const first = await askDialog({
      title: share ? 'Envoyer la sauvegarde' : 'Exporter la sauvegarde',
      message:
        'Un mot de passe chiffre le fichier (clients, ventes, comptes et codes PIN). Sans mot de passe, le fichier est en clair et ne contient pas les codes PIN.',
      label: 'Mot de passe (facultatif)',
      hint: '8 caractères minimum. Impossible à retrouver s’il est perdu.',
      type: 'password',
      confirmLabel: 'Exporter',
    });
    if (first === null) return;
    let passphrase: string | undefined;
    if (first !== '') {
      if (first.length < MIN_PASSPHRASE_LENGTH) {
        show(`Le mot de passe doit contenir au moins ${MIN_PASSPHRASE_LENGTH} caractères.`, 'error');
        return;
      }
      const again = await askDialog({
        title: 'Confirmer le mot de passe',
        label: 'Saisissez-le une seconde fois',
        type: 'password',
        confirmLabel: 'Confirmer',
      });
      if (again === null) return;
      if (again !== first) {
        show('Les deux mots de passe ne correspondent pas.', 'error');
        return;
      }
      passphrase = first;
    }
    try {
      if (share) {
        try {
          const sent = await shareBackup({ passphrase });
          if (sent) show('Sauvegarde envoyée.');
          return;
        } catch (error) {
          // Délai de geste dépassé : le fichier est alors simplement téléchargé.
          if (!(error instanceof ShareNotAllowedError)) throw error;
          show('Partage refusé par le navigateur : le fichier est téléchargé à la place.', 'error');
        }
      }
      await downloadBackup({ passphrase });
      show(passphrase ? 'Sauvegarde chiffrée exportée.' : 'Sauvegarde exportée (sans codes PIN).');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Export impossible.', 'error');
    }
  }

  /** Restauration commune au fichier choisi et à la copie Google Drive. */
  async function onImport(load: () => Promise<string>): Promise<boolean> {
    const ok = await confirmDialog({
      title: 'Importer cette sauvegarde ?',
      message:
        'Les données actuelles seront remplacées. Une copie de sécurité de l’état actuel est téléchargée d’abord, et le journal d’audit local est conservé.',
      confirmLabel: 'Importer',
      danger: true,
    });
    if (!ok) return false;
    try {
      const text = await load();
      let passphrase: string | undefined;
      if (isEncryptedBackup(text)) {
        const given = await askDialog({
          title: 'Sauvegarde chiffrée',
          label: 'Mot de passe de la sauvegarde',
          type: 'password',
          confirmLabel: 'Déchiffrer',
        });
        if (given === null) return false;
        passphrase = given;
      }
      // Valide le fichier et le mot de passe avant toute copie ou écriture.
      await readBackup(text, passphrase);
      if (!(await promptWipeAuthorization('import'))) return false;
      if (!(await safetyExport('gazpro-avant-import'))) return false;
      await importBackup(text, passphrase);
      show('Sauvegarde importée.');
      window.setTimeout(() => window.location.reload(), 800);
      return true;
    } catch (error) {
      show(error instanceof Error ? error.message : 'Import impossible.', 'error');
      return false;
    }
  }

  async function runDemo() {
    const ok = await confirmDialog({
      title: 'Ajouter des données de démonstration ?',
      message: `${settings.labels.purchases}, ${settings.labels.sales.toLowerCase()} et ${settings.labels.expenses.toLowerCase()} sur 7 jours. Vos données actuelles sont conservées. Sur un dépôt neuf, deux bouteilles « (démo) » sont créées.`,
      confirmLabel: 'Ajouter',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await loadDemoData(currentUser?.name);
      show('Données de démonstration ajoutées.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Impossible de charger la démonstration.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function resetHistory() {
    const ok = await confirmDialog({
      title: 'Effacer tout l’historique ?',
      message: `${settings.labels.sales}, ${settings.labels.purchases.toLowerCase()}, ${settings.labels.expenses.toLowerCase()}, stock et caisse seront effacés. Les fournisseurs, produits et le journal d’audit sont conservés. Une copie de sécurité est téléchargée d’abord.`,
      confirmLabel: 'Effacer',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      if (!(await promptWipeAuthorization('reset'))) return;
      if (!(await safetyExport('gazpro-avant-effacement'))) return;
      await clearHistory();
      show('Historique effacé.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Suppression impossible.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function setWipePassword() {
    try {
      if (await promptSetWipePassword()) show('Mot de passe de suppression enregistré.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Enregistrement impossible.', 'error');
    }
  }

  async function removeAccount(account: User) {
    const ok = await confirmDialog({
      title: 'Supprimer ce compte ?',
      message: `Le compte de « ${account.name} » sera supprimé.`,
      confirmLabel: 'Supprimer',
      danger: true,
    });
    if (!ok) return;
    try {
      await removeUser(account.id!, currentUser?.id, currentUser?.role);
      show('Compte supprimé.');
    } catch (error) {
      show(error instanceof Error ? error.message : 'Suppression impossible.', 'error');
    }
  }

  const groups = brands.map((brand) => ({
    brand,
    products: products.filter((product) => product.brandId === brand.id),
  }));
  const orphans = products.filter(
    (product) => !brands.some((brand) => brand.id === product.brandId),
  );
  if (orphans.length > 0) {
    groups.push({
      brand: { name: `Sans ${settings.labels.brand.toLowerCase()}`, active: true, createdAt: '' },
      products: orphans,
    });
  }

  const labelsL = settings.labels;
  const sections: {
    id: SectionId;
    title: string;
    hint: string;
    icon: typeof Store;
    wide?: boolean;
    visible?: boolean;
    badge?: string;
  }[] = [
    { id: 'magasin', title: `Informations du ${labelsL.warehouse.toLowerCase()}`, hint: 'Nom, téléphone, adresse, verrouillage automatique', icon: Store },
    { id: 'options', title: 'Options du magasin', hint: 'Logo, mode simple, billets, caisse, banque', icon: Settings2 },
    { id: 'paiements', title: 'Modes de paiement', hint: `${labelsL.cash}, mobile money et autres`, icon: Wallet },
    { id: 'marques', title: labelsL.brands, hint: `Vos ${labelsL.brands.toLowerCase()} de ${labelsL.bottles.toLowerCase()}`, icon: Tag },
    { id: 'produits', title: `${labelsL.products} & prix`, hint: `Modèles, prix et ${labelsL.deposit.toLowerCase()}`, icon: Package },
    { id: 'fournisseurs', title: labelsL.suppliers, hint: 'Noms et téléphones', icon: Truck },
    { id: 'equipe', title: 'Utilisateurs & droits', hint: 'Comptes, codes PIN, profils', icon: Users, wide: true, visible: can('users.manage') },
    { id: 'compte', title: 'Mon compte', hint: 'Mon code PIN', icon: KeyRound },
    { id: 'apparence', title: 'Apparence', hint: 'Le thème de votre compte', icon: Palette },
    { id: 'vocabulaire', title: 'Vocabulaire des opérations', hint: 'Les mots utilisés dans l’application', icon: Pencil, wide: true },
    { id: 'voix', title: 'Messages dans votre langue', hint: 'Enregistrer les messages lus à voix haute', icon: Mic, visible: settings.voiceEnabled && can('settings.store') },
    {
      id: 'sauvegarde',
      title: 'Sauvegarde & données',
      hint: 'Exporter, restaurer, Google Drive',
      icon: Database,
      visible: can('backup.export') || can('backup.import') || can('demo.load') || can('data.reset'),
    },
    { id: 'application', title: 'Application', hint: 'Installation et mises à jour', icon: Smartphone, badge: update.needRefresh ? 'Nouvelle version' : undefined },
  ];
  const current = sections.find((row) => row.id === section && row.visible !== false);

  /** Repart des réglages enregistrés : une saisie abandonnée ne doit pas réapparaître. */
  function resetDrafts() {
    setStoreName(settings.storeName);
    setOwnerName(settings.ownerName);
    setPhone(settings.phone);
    setPhonePrefix(settings.phonePrefix);
    setAddress(settings.address);
    setIdleLock(String(settings.idleLockMinutes));
    setExpenseCategories(settings.expenseCategories.join(', '));
    setAdjustmentReasons(settings.adjustmentReasons.join(', '));
    setLabels(settings.labels);
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
  }

  /** Les sous-fenêtres à bouton « Enregistrer » ; les autres enregistrent au fil de la saisie. */
  function hasDraft(id: SectionId): boolean {
    if (id === 'magasin') {
      return (
        storeName !== settings.storeName ||
        ownerName !== settings.ownerName ||
        phone !== settings.phone ||
        phonePrefix !== settings.phonePrefix ||
        address !== settings.address ||
        idleLock !== String(settings.idleLockMinutes) ||
        expenseCategories !== settings.expenseCategories.join(', ') ||
        adjustmentReasons !== settings.adjustmentReasons.join(', ')
      );
    }
    if (id === 'vocabulaire') {
      return (Object.keys(labels) as (keyof StoreLabels)[]).some((key) => labels[key] !== settings.labels[key]);
    }
    if (id === 'compte') return Boolean(currentPin || newPin || confirmPin);
    return false;
  }

  function openSection(id: SectionId) {
    resetDrafts();
    setSection(id);
  }

  async function closeSection(id: SectionId) {
    // Les champs qui enregistrent en les quittant doivent le faire avant de disparaître (touche Échap).
    (document.activeElement as HTMLElement | null)?.blur();
    if (hasDraft(id)) {
      const ok = await confirmDialog({
        title: 'Fermer sans enregistrer ?',
        message: 'Ce que vous avez saisi dans cette fenêtre sera perdu.',
        confirmLabel: 'Fermer',
      });
      if (!ok) return;
    }
    setSection(null);
  }

  const footer =
    current?.id === 'magasin' ? (
      <Button className="w-full" onClick={saveShop} disabled={savingShop}>
        <Save className="size-4" /> {savingShop ? 'Enregistrement…' : 'Enregistrer'}
      </Button>
    ) : current?.id === 'vocabulaire' ? (
      <div className="flex flex-wrap gap-2">
        <Button className="flex-1" onClick={saveLabels} disabled={savingLabels}>
          <Save className="size-4" />
          {savingLabels ? 'Enregistrement…' : 'Enregistrer le vocabulaire'}
        </Button>
        <Button variant="outline" onClick={() => setLabels(DEFAULT_LABELS)} disabled={savingLabels}>
          Rétablir les termes par défaut
        </Button>
      </div>
    ) : current?.id === 'compte' ? (
      <Button className="w-full" onClick={changeOwnPin} disabled={savingPin || !currentPin || !newPin || !confirmPin}>
        <Save className="size-4" /> {savingPin ? 'Modification…' : 'Modifier mon PIN'}
      </Button>
    ) : undefined;

  return (
    <div>
      <PageHeader
        title="Paramètres"
        subtitle="Touchez une rubrique pour l’ouvrir."
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sections
          .filter((section) => section.visible !== false)
          .map((section) => (
            <button
              key={section.id}
              type="button"
              aria-haspopup="dialog"
              onClick={() => openSection(section.id)}
              className="flex items-center gap-3 rounded-md border border-slate-200 bg-surface p-4 text-left transition hover:border-slate-400"
            >
              <section.icon className="size-5 shrink-0 text-brand-700" />
              <span className="min-w-0 flex-1">
                <span className="block font-serif text-[17px] font-medium leading-tight text-slate-900">
                  {section.title}
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-slate-500">{section.hint}</span>
                {section.badge ? (
                  <span className="mt-1.5 block">
                    <Badge tone="amber">{section.badge}</Badge>
                  </span>
                ) : null}
              </span>
              <ChevronRight className="size-4 shrink-0 text-slate-400" />
            </button>
          ))}
      </div>

      {current ? (
        <Modal
          key={current.id}
          open
          title={current.title}
          subtitle={current.hint}
          width={current.wide ? 'xl' : 'lg'}
          guardClose={false}
          autoFocusField={false}
          onClose={() => void closeSection(current.id)}
          footer={footer}
        >
          {current.id === 'magasin' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={`Nom du ${settings.labels.warehouse.toLowerCase()}`} className="sm:col-span-2">
                <input
                  className={inputCls}
                  value={storeName}
                  onChange={(event) => setStoreName(event.target.value)}
                />
              </Field>
              <Field label="Nom du gérant">
                <input
                  className={inputCls}
                  placeholder="Facultatif"
                  value={ownerName}
                  onChange={(event) => setOwnerName(event.target.value)}
                />
              </Field>
              <Field label="Téléphone">
                <input
                  className={inputCls}
                  placeholder="+225 …"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                />
              </Field>
              <Field
                label="Indicatif pays (WhatsApp)"
                hint="Chiffres uniquement, ex. 225"
              >
                <input
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="225"
                  value={phonePrefix}
                  onChange={(event) => setPhonePrefix(event.target.value)}
                />
              </Field>
              <Field
                label="Verrouillage automatique"
                hint="Délai sans activité, application ouverte ou fermée. Le PIN est alors redemandé, la saisie en cours est conservée."
              >
                <select
                  className={inputCls}
                  value={idleLock}
                  onChange={(event) => setIdleLock(event.target.value)}
                >
                  {idleLockChoices(settings.idleLockMinutes).map((minutes) => (
                    <option key={minutes} value={String(minutes)}>
                      {minutes === 0 ? 'Jamais' : `Après ${minutes} min`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Adresse / quartier" className="sm:col-span-2">
                <input
                  className={inputCls}
                  placeholder="Ex. Abidjan, Yopougon…"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                />
              </Field>
              <Field
                label={`Catégories de ${settings.labels.expense.toLowerCase()}`}
                hint={`Séparées par des virgules. Elles alimentent le formulaire de comptabilité.`}
                className="sm:col-span-2"
              >
                <input
                  className={inputCls}
                  value={expenseCategories}
                  onChange={(event) => setExpenseCategories(event.target.value)}
                />
              </Field>
              <Field
                label="Motifs d’ajustement de stock"
                hint="Séparés par des virgules. Ils alimentent le formulaire d’ajustement."
                className="sm:col-span-2"
              >
                <input
                  className={inputCls}
                  value={adjustmentReasons}
                  onChange={(event) => setAdjustmentReasons(event.target.value)}
                />
              </Field>
            </div>
          ) : null}
          {current.id === 'application' ? (
            <div className="flex flex-col gap-3">
              {install.installed ? (
                <div className="flex items-center gap-2 rounded-md border-l-2 border-brand-600 bg-brand-50 px-3 py-2.5 text-[12px] font-medium text-brand-800">
                  <CheckCircle2 className="size-4" /> Application installée
                </div>
              ) : install.canInstall ? (
                <Button onClick={() => install.install()}>
                  <Download className="size-4" /> Installer l’application
                </Button>
              ) : (
                <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-[12px] leading-snug text-slate-500">
                  Pour installer : ouvrez le menu du navigateur puis{' '}
                  <span className="font-semibold">« Installer l’application »</span> ou{' '}
                  <span className="font-semibold">« Ajouter à l’écran d’accueil »</span>.
                </div>
              )}
              <div className="rounded-md border border-slate-200 bg-slate-50/50 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-slate-800">Mises à jour</p>
                    <p className="mt-0.5 text-[12px] leading-snug text-slate-500" aria-live="polite">
                      {updateMessageFor(update.status, update.needRefresh)}
                    </p>
                    {update.needRefresh ? (
                      <p className="mt-0.5 text-[12px] leading-snug text-slate-600">
                        Une copie de sécurité est téléchargée avant l’installation.
                      </p>
                    ) : null}
                    {update.updateError ? (
                      <p role="alert" className="mt-1 text-[12px] font-medium leading-snug text-red-700">
                        {update.updateError}{' '}
                        <button
                          type="button"
                          className="underline"
                          onClick={() => void update.applyUpdate({ skipBackup: true })}
                        >
                          Installer sans copie
                        </button>
                      </p>
                    ) : null}
                  </div>
                  {update.needRefresh ? (
                    <Button size="sm" onClick={() => void update.applyUpdate()} disabled={update.applying}>
                      <RefreshCw className="size-3.5" /> Recharger
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void update.checkForUpdates()}
                      disabled={update.status === 'checking'}
                    >
                      <RefreshCw
                        className={cx('size-3.5', update.status === 'checking' && 'animate-spin')}
                      />
                      {update.status === 'checking' ? 'Vérification…' : 'Vérifier les mises à jour'}
                    </Button>
                  )}
                </div>
              </div>
              <div className="space-y-1.5 text-[12px] text-slate-500">
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-brand-600" />
                  Fonctionne sans internet une fois chargée.
                </p>
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-brand-600" />
                  Données enregistrées sur cet appareil (IndexedDB).
                </p>
                <p className="flex items-start gap-2">
                  <Info className="mt-0.5 size-3.5 shrink-0 text-clay-700" />
                  Exportez une sauvegarde régulièrement.
                </p>
              </div>
              <p className="border-t border-slate-100 pt-2 text-[12px] text-slate-400">
                {settings.storeName} · stockage local
              </p>
            </div>
          ) : null}
          {current.id === 'apparence' ? (
            <ThemePicker />
          ) : null}
          {current.id === 'vocabulaire' ? (
            <div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    ['sale', 'Vente (opération)'],
                    ['sales', 'Ventes (pluriel)'],
                    ['purchase', 'Approvisionnement'],
                    ['purchases', 'Approvisionnements (pluriel)'],
                    ['delivery', 'Livraison (opération)'],
                    ['deliveries', 'Livraisons (pluriel)'],
                    ['emptyReturn', 'Reprise de vide'],
                    ['emptyReturns', 'Reprises de vide (pluriel)'],
                    ['expense', 'Dépense'],
                    ['expenses', 'Dépenses (pluriel)'],
                    ['creditPayment', 'Règlement de crédit'],
                    ['creditPayments', 'Règlements de crédit (pluriel)'],
                    ['reminder', 'Relance de crédit'],
                    ['reminders', 'Relances de crédit (pluriel)'],
                    ['commission', 'Commission (équipe)'],
                    ['commissions', 'Commissions (pluriel)'],
                    ['salesTarget', 'Objectif de ventes'],
                    ['cashIn', 'Entrée de caisse'],
                    ['cashOut', 'Sortie de caisse'],
                    ['driverShortfall', 'Manquant de caisse livreur'],
                    ['adjustment', 'Ajustement de stock'],
                    ['exchange', 'Mode « échange »'],
                    ['withBottle', 'Mode « avec consigne »'],
                    ['deposit', 'Terme de consigne'],
                    ['cash', 'Paiement espèces'],
                    ['credit', 'Paiement crédit'],
                    ['purchasePrice', 'Prix d’achat'],
                    ['costPrice', 'Coût d’achat'],
                    ['warehouse', 'Dépôt (lieu)'],
                    ['warehouseDefault', 'Dépôt principal'],
                    ['inventory', 'Inventaire'],
                    ['transfer', 'Transfert'],
                    ['product', 'Produit'],
                    ['supplier', 'Fournisseur'],
                    ['brand', 'Marque'],
                    ['customer', 'Client'],
                    ['walkInCustomer', 'Client de passage'],
                    ['bottle', 'Bouteille'],
                    ['fullBottle', 'Bouteille pleine'],
                    ['emptyBottle', 'Bouteille vide'],
                    ['outOfStock', 'Produit épuisé'],
                    ['reserved', 'Produit réservé'],
                    ['deliveryFee', 'Frais de livraison'],
                    ['unassigned', 'Sans livreur'],
                    ['simpleSell', 'Mode simple : vendre'],
                    ['simpleReceive', 'Mode simple : réception'],
                    ['simpleCollect', 'Mode simple : encaisser une dette'],
                    ['simpleClose', 'Mode simple : fermer'],
                    ['owedToMe', 'Mode simple : créances'],
                    ['moneyAvailable', 'Mode simple : trésorerie'],
                    ['moneyOut', 'Mode simple : dépenses'],
                    ['salesGain', 'Mode simple : marge brute'],
                    ['realGain', 'Mode simple : résultat net'],
                  ] as [keyof StoreLabels, string][]
                ).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <input
                      className={inputCls}
                      value={labels[key]}
                      onChange={(event) =>
                        setLabels((current) => ({ ...current, [key]: event.target.value }))
                      }
                    />
                  </Field>
                ))}
              </div>
              <p className="mt-4 text-[12px] leading-snug text-slate-500">
                Les codes internes et l’historique déjà enregistré ne changent pas. Seuls les libellés
                affichés sont personnalisés.
              </p>
            </div>
          ) : null}
          {current.id === 'compte' ? (
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-full tone-solid bg-brand-800 text-[12px] font-semibold text-white">
                  {currentUser ? initials(currentUser.name) : '—'}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-800">
                    {currentUser?.name ?? 'Utilisateur'}
                  </p>
                  <p className="text-[12px] text-slate-400">
                    {currentUser ? accessLabel(currentUser, access) : ''} · connecté sur cet appareil
                  </p>
                </div>
                {currentUser ? <RoleBadge role={currentUser.role} /> : null}
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Field label="PIN actuel">
                  <input
                    className={inputCls}
                    type="password"
                    inputMode="numeric"
                    autoComplete="current-password"
                    maxLength={8}
                    value={currentPin}
                    onChange={(event) => setCurrentPin(event.target.value.replace(/\D/g, ''))}
                  />
                </Field>
                <Field label="Nouveau PIN" hint="4 à 8 chiffres">
                  <input
                    className={inputCls}
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={8}
                    value={newPin}
                    onChange={(event) => setNewPin(event.target.value.replace(/\D/g, ''))}
                  />
                </Field>
                <Field label="Confirmer le nouveau PIN">
                  <input
                    className={inputCls}
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, ''))}
                  />
                </Field>
              </div>
            </div>
          ) : null}
          {current.id === 'options' ? (
            <div className="space-y-3.5">
              <Field
                label="Logo"
                hint="Apparaît dans la barre latérale, à la connexion et sur les reçus. L’icône d’installation de l’application ne change pas."
              >
                <div className="grid grid-cols-3 gap-2.5">
                  {LOGO_STYLES.map((style) => {
                    const active = settings.logoStyle === style;
                    return (
                      <button
                        key={style}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          if (!active) void saveOption({ logoStyle: style });
                        }}
                        className={cx(
                          'flex flex-col items-center gap-2 rounded-[4px] border p-2.5 text-center transition',
                          active
                            ? 'border-brand-600 bg-brand-50 ring-1 ring-brand-600'
                            : 'border-slate-300 bg-surface hover:border-slate-400',
                        )}
                      >
                        <LogoGlyph style={style} className="size-12" />
                        <span className="text-[12px] font-medium leading-tight text-slate-700">
                          {LOGO_STYLE_LABELS[style]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </Field>
              {can('catalog.manage') ? (
                <a href="#/demarrage" className="block text-[12.5px] font-semibold text-brand-800 underline">
                  Préparer mon magasin : marques, prix et stock, question par question
                </a>
              ) : null}
              {(
                [
                  ['simpleMode', 'Mode simple', 'Accueil à quatre grandes tuiles, mots de tous les jours, billets reçus et monnaie à rendre. Pour tous les comptes sauf le livreur.'],
                  ['voiceEnabled', 'Lire les montants à voix haute', 'Avec la voix française du téléphone. Sans elle, ou hors ligne sur certains appareils, rien n’est lu.'],
                  ['accessoriesEnabled', 'Vendre des accessoires', 'Détendeurs, tuyaux… : articles sans consigne ni vide à rapporter.'],
                  ['officialPriceAlert', 'Alerte prix officiel', 'Avertit au comptoir quand un prix dépasse le prix officiel du produit (la vente reste possible).'],
                  ['dailySummaryEnabled', 'Résumé du jour par WhatsApp', 'Ajoute un bouton sur le tableau de bord, vers le téléphone du magasin.'],
                  ['showLegalIds', 'Afficher le NIF / RCCM sur les reçus', 'Imprimés sur les reçus, factures et relevés.'],
                ] as const
              ).map(([key, title, hint]) => (
                <label key={key} className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={settings[key]}
                    onChange={(event) => saveOption({ [key]: event.target.checked })}
                  />
                  <span>
                    <span className="block text-[12.5px] font-semibold text-slate-800">{title}</span>
                    <span className="block text-[12px] text-slate-500">{hint}</span>
                  </span>
                </label>
              ))}
              {settings.showLegalIds ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="NIF">
                    <input
                      className={inputCls}
                      value={nif}
                      maxLength={40}
                      onChange={(event) => setNif(event.target.value)}
                      onBlur={() => saveOption({ nif: nif.trim() })}
                    />
                  </Field>
                  <Field label="RCCM">
                    <input
                      className={inputCls}
                      value={rccm}
                      maxLength={40}
                      onChange={(event) => setRccm(event.target.value)}
                      onBlur={() => saveOption({ rccm: rccm.trim() })}
                    />
                  </Field>
                </div>
              ) : null}
              <Field
                label="Billets et pièces"
                hint="Séparés par des virgules. Utilisés par le mode simple au comptoir et au comptage de la caisse."
              >
                <input
                  className={inputCls}
                  inputMode="numeric"
                  defaultValue={settings.cashDenominations}
                  key={settings.cashDenominations}
                  onBlur={(event) => {
                    const list = parseDenominations(event.target.value);
                    if (list.length > 0) void saveOption({ cashDenominations: list.join(',') });
                  }}
                />
              </Field>
              <Field
                label={`Plafond des nouveaux ${settings.labels.customers.toLowerCase()} créés par un vendeur (FCFA)`}
                hint={`0 = pas de ${settings.labels.credit.toLowerCase()} tant qu’un gérant ne l’a pas autorisé.`}
              >
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  className={inputCls}
                  defaultValue={settings.newCustomerCreditLimit}
                  key={settings.newCustomerCreditLimit}
                  onBlur={(event) =>
                    void saveOption({ newCustomerCreditLimit: Math.max(0, Number.parseInt(event.target.value, 10) || 0) })
                  }
                />
              </Field>
              <Field
                label="Rappel de sauvegarde (jours)"
                hint="Un bandeau apparaît sur le tableau de bord après ce délai sans export. 0 = pas de rappel."
              >
                <input
                  type="number"
                  min={0}
                  max={365}
                  inputMode="numeric"
                  className={cx(inputCls, 'max-w-[140px]')}
                  value={backupDays}
                  onChange={(event) => setBackupDays(event.target.value)}
                  onBlur={() =>
                    saveOption({
                      backupReminderDays: Math.min(365, Math.max(0, Number.parseInt(backupDays, 10) || 0)),
                    })
                  }
                />
              </Field>
              <Field
                label="Période comptable de caisse"
                hint="Durée entre deux clôtures de trésorerie : la caisse est comptée, puis versée en banque. Le comptage est reporté sur la période suivante."
              >
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className={cx(inputCls, 'max-w-[200px]')}
                    value={settings.cashPeriodMode}
                    onChange={(event) =>
                      saveOption({ cashPeriodMode: event.target.value as StoreSettings['cashPeriodMode'] })
                    }
                  >
                    {CASH_PERIOD_MODES.map((mode) => (
                      <option key={mode.key} value={mode.key}>
                        {mode.label}
                      </option>
                    ))}
                  </select>
                  {settings.cashPeriodMode === 'custom' ? (
                    <>
                      <input
                        type="number"
                        min={1}
                        max={366}
                        inputMode="numeric"
                        className={cx(inputCls, 'max-w-[100px]')}
                        value={periodDays}
                        onChange={(event) => setPeriodDays(event.target.value)}
                        onBlur={() =>
                          saveOption({
                            cashPeriodDays: Math.min(366, Math.max(1, Number.parseInt(periodDays, 10) || 7)),
                          })
                        }
                      />
                      <span className="text-[12px] text-slate-500">jours</span>
                    </>
                  ) : null}
                </div>
              </Field>
              <Field label="Compte bancaire par défaut" hint="Proposé lors des versements en banque.">
                <input
                  className={cx(inputCls, 'max-w-[320px]')}
                  value={bankName}
                  onChange={(event) => setBankName(event.target.value)}
                  onBlur={() => saveOption({ bankAccountName: bankName.trim() })}
                  placeholder="Ex. Compte courant Ecobank"
                />
              </Field>
            </div>
          ) : null}
          {current.id === 'paiements' ? (
            <div>
              <ul className="divide-y divide-slate-100">
                {methods.map((method) => {
                  const isCash = method.code === 'cash';
                  return (
                    <li key={method.code} className="flex flex-wrap items-center gap-3 py-2.5">
                      <label className="flex min-w-0 flex-1 items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={method.enabled}
                          disabled={isCash}
                          onChange={(event) =>
                            saveMethods(
                              methods.map((row) =>
                                row.code === method.code ? { ...row, enabled: event.target.checked } : row,
                              ),
                            )
                          }
                        />
                        <input
                          className={cx(inputCls, 'flex-1')}
                          value={method.label}
                          maxLength={30}
                          onChange={(event) =>
                            setMethods(
                              methods.map((row) =>
                                row.code === method.code ? { ...row, label: event.target.value } : row,
                              ),
                            )
                          }
                          onBlur={() => {
                            if (method.label.trim()) saveMethods(methods);
                          }}
                        />
                      </label>
                      {isCash ? (
                        <span className="text-[12px] text-slate-400">Toujours actif</span>
                      ) : (
                        <label className="flex items-center gap-1.5 text-[12px] text-slate-500">
                          <input
                            type="checkbox"
                            checked={Boolean(method.requireRef)}
                            onChange={(event) =>
                              saveMethods(
                                methods.map((row) =>
                                  row.code === method.code ? { ...row, requireRef: event.target.checked } : row,
                                ),
                              )
                            }
                          />
                          Référence obligatoire
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  className={cx(inputCls, 'flex-1')}
                  placeholder="Autre mode (chèque, virement…)"
                  value={newMethod}
                  maxLength={30}
                  onChange={(event) => setNewMethod(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') addMethod();
                  }}
                />
                <Button onClick={addMethod}>
                  <Plus className="size-4" /> Ajouter
                </Button>
              </div>
            </div>
          ) : null}
          {current.id === 'marques' ? (
            <div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  className={cx(inputCls, 'flex-1')}
                  placeholder={`Nom de la ${settings.labels.brand.toLowerCase()}`}
                  value={newBrandName}
                  onChange={(event) => setNewBrandName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') addBrand();
                  }}
                />
                <Button onClick={addBrand}>
                  <Plus className="size-4" /> Ajouter
                </Button>
              </div>
              <ul className="mt-3 divide-y divide-slate-100">
                {brands.map((brand) => {
                  const count = products.filter((product) => product.brandId === brand.id).length;
                  return (
                    <li key={brand.id} className="flex items-center gap-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => setLookBrand(brand)}
                        aria-label={`Couleur ou photo de ${brand.name}`}
                        title="Couleur ou photo"
                        className="flex shrink-0 flex-col items-center gap-0.5 text-[12px] font-semibold text-brand-800 underline"
                      >
                        <BrandMark color={brand.color} photo={brand.photo} />
                        Photo
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-slate-800">{brand.name}</p>
                        <p className="text-[12px] text-slate-400">{count} produit(s)</p>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => renameBrand(brand)} aria-label="Renommer">
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeBrand(brand)}
                        aria-label="Supprimer"
                        className="text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
              {brands.length === 0 ? (
                <p className="py-4 text-center text-[12px] text-slate-400">
                  Aucune {settings.labels.brand.toLowerCase()} pour le moment.
                </p>
              ) : null}
            </div>
          ) : null}
          {current.id === 'fournisseurs' ? (
            <div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  className={cx(inputCls, 'flex-1')}
                  placeholder={`Nom du ${settings.labels.supplier.toLowerCase()}`}
                  value={newSupplierName}
                  onChange={(event) => setNewSupplierName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') addSupplier();
                  }}
                />
                <input
                  className={cx(inputCls, 'sm:w-44')}
                  placeholder="Téléphone (facultatif)"
                  value={newSupplierPhone}
                  onChange={(event) => setNewSupplierPhone(event.target.value)}
                />
                <Button onClick={addSupplier}>
                  <Plus className="size-4" /> Ajouter
                </Button>
              </div>

              <ul className="mt-3 divide-y divide-slate-100">
                {suppliers.map((supplier) => {
                  return (
                    <li key={supplier.id} className="flex items-center gap-3 py-2.5">
                      <span className="grid size-9 shrink-0 place-items-center rounded-md border border-slate-200 bg-slate-50 text-slate-500">
                        <Store className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-semibold text-slate-800">
                          {supplier.name}
                        </p>
                        <p className="text-[12px] text-slate-400">
                          {supplier.phone || 'Sans téléphone'}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSupplierModal(supplier)}
                        aria-label="Modifier"
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeSupplier(supplier)}
                        aria-label="Supprimer"
                        className="text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </li>
                  );
                })}
              </ul>
              {suppliers.length === 0 ? (
                <p className="py-4 text-center text-[12px] text-slate-400">
                  Aucun {settings.labels.supplier.toLowerCase()} pour le moment.
                </p>
              ) : null}
            </div>
          ) : null}
          {current.id === 'produits' ? (
            <div className="space-y-3">
              <div className="flex justify-end">
                <Button size="sm" onClick={() => setProductModal(null)} disabled={brands.length === 0}>
                  <Plus className="size-3.5" /> Nouveau {settings.labels.product.toLowerCase()}
                </Button>
              </div>
              {products.length === 0 ? (
                <EmptyState
                  icon={<Package className="size-5" />}
                  title={`Aucun ${settings.labels.product.toLowerCase()}`}
                  description={`Ajoutez vos modèles de ${settings.labels.bottles.toLowerCase()} (6 kg, 12,5 kg, 25 kg…).`}
                  action={
                    brands.length > 0 ? (
                      <Button size="sm" onClick={() => setProductModal(null)}>
                        <Plus className="size-4" /> Ajouter un {settings.labels.product.toLowerCase()}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                groups.map(({ brand, products: groupProducts }) =>
                  groupProducts.length === 0 ? null : (
                    <div key={brand.id ?? brand.name}>
                      <p className="mb-1.5 text-[12px] font-semibold text-slate-500">
                        {brand.name}
                      </p>
                      <div className="space-y-2">
                        {groupProducts.map((product) => {
                          const row = stockById.get(product.id!);
                          const margin = product.salePrice - product.purchasePrice;
                          return (
                            <div
                              key={product.id}
                              className={cx(
                                'rounded-md border p-3 transition',
                                product.active
                                  ? 'border-slate-200/80'
                                  : 'border-dashed border-slate-200 bg-slate-50/60',
                              )}
                            >
                              <div className="flex items-start gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-[13px] font-bold text-slate-800">
                                      {product.name}
                                    </p>
                                    {!product.active ? <Badge tone="slate">Inactif</Badge> : null}
                                    <Badge tone={margin >= 0 ? 'brand' : 'rose'}>
                                      Marge {formatMoney(margin)}
                                    </Badge>
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-slate-500">
                                    <span>{settings.labels.purchase} : {formatMoney(product.purchasePrice)}</span>
                                    <span>{settings.labels.sale} : {formatMoney(product.salePrice)}</span>
                                    {product.wholesalePrice ? (
                                      <span>
                                        Gros : {formatMoney(product.wholesalePrice)}
                                        {product.wholesaleMinQty
                                          ? ` dès ${product.wholesaleMinQty}`
                                          : ''}
                                      </span>
                                    ) : null}
                                    <span>{settings.labels.deposit} : {formatMoney(product.depositPrice)}</span>
                                  </div>
                                  <p className="mt-1 text-[12px] text-slate-400">
                                    Stock : {row?.full ?? 0} {settings.labels.fullBottles.toLowerCase()} · {row?.empty ?? 0} {settings.labels.emptyBottles.toLowerCase()} ·
                                    seuil {product.lowStock}
                                  </p>
                                </div>
                                <div className="flex shrink-0 flex-col items-end gap-1">
                                  <div className="flex gap-1">
                                    <button
                                      type="button"
                                      onClick={() => setProductModal(product)}
                                      className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                      aria-label="Modifier"
                                    >
                                      <Pencil className="size-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => removeProduct(product)}
                                      className="grid size-8 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                                      aria-label="Supprimer"
                                    >
                                      <Trash2 className="size-3.5" />
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => toggleProduct(product)}
                                    className={cx(
                                      'text-[12px] font-semibold underline-offset-2 hover:underline',
                                      product.active ? 'text-slate-400' : 'text-brand-700',
                                    )}
                                  >
                                    {product.active ? 'Désactiver' : 'Réactiver'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ),
                )
              )}
            </div>
          ) : null}
          {current.id === 'voix' ? (
            <VoiceMessagesCard />
          ) : null}
          {current.id === 'equipe' ? (
            <>
              <div>
              <div className="mb-3 flex justify-end">
                <Button size="sm" onClick={() => setUserModal(null)}>
                  <UserPlus className="size-3.5" /> Nouvel utilisateur
                </Button>
              </div>
                <div className="mb-3 flex items-start gap-2 rounded-md border-l-2 border-brand-600 bg-brand-50/70 px-3.5 py-2.5 text-[12px] leading-snug text-brand-900">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-700" />
                  <span>
                    Administrateur : accès total. Les droits des autres niveaux se modifient dans « Droits et
                    profils » ci-dessous ; ceux d’une seule personne, sur sa fiche.
                  </span>
                </div>

                <ul className="divide-y divide-slate-100">
                  {users.map((account) => {
                    const lockedAdmin = account.role === 'admin' && !isAdmin;
                    const isSelf = account.id === currentUser?.id;
                    return (
                      <li key={account.id} className="flex items-start gap-3 py-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full tone-solid bg-brand-800 text-[12px] font-semibold text-white">
                          {initials(account.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-[12.5px] font-semibold text-slate-800">
                              {account.name}
                            </p>
                            {isSelf ? <Badge tone="blue">Vous</Badge> : null}
                            <RoleBadge role={account.role} label={accessLabel(account, access)} />
                            {account.grants?.length || account.revokes?.length ? (
                              <Badge tone="amber">Droits sur mesure</Badge>
                            ) : null}
                            {!account.active ? <Badge tone="slate">Désactivé</Badge> : null}
                          </div>
                          <p className="mt-0.5 text-[12px] text-slate-400">
                            {account.lastLoginAt
                              ? `Dernière ouverture : ${formatDateTime(account.lastLoginAt)}`
                              : 'Ne s’est pas encore connecté'}
                          </p>
                          {account.salesTarget || account.commissionRate ? (
                            <p className="mt-0.5 flex flex-wrap gap-x-3 text-[12px] text-slate-500">
                              {account.salesTarget ? (
                                <span>
                                  {settings.labels.salesTarget} : {formatMoney(account.salesTarget)}
                                </span>
                              ) : null}
                              {account.commissionRate ? (
                                <span>
                                  {settings.labels.commission} : {account.commissionRate} %
                                </span>
                              ) : null}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setUserModal(account)}
                            disabled={lockedAdmin}
                            className="grid size-8 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-30"
                            aria-label="Modifier"
                            title={lockedAdmin ? 'Réservé à un administrateur' : 'Modifier'}
                          >
                            <Pencil className="size-3.5" />
                          </button>
                          {!isSelf && !lockedAdmin ? (
                            <button
                              type="button"
                              onClick={() => removeAccount(account)}
                              className="grid size-8 place-items-center rounded-md text-slate-300 transition hover:bg-red-50 hover:text-red-600"
                              aria-label="Supprimer"
                              title="Supprimer"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {users.length === 0 ? (
                  <p className="py-4 text-center text-[12px] text-slate-400">
                    Aucun utilisateur enregistré.
                  </p>
                ) : null}
              </div>
              <AccessCard />
            </>
          ) : null}
          {current.id === 'sauvegarde' ? (
            <>
              {can('backup.export') || can('backup.import') || can('demo.load') || can('data.reset') ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {can('backup.export') ? (
                    <button
                      type="button"
                      onClick={() => void onExport(false)}
                      className="flex items-start gap-3 rounded-md border border-slate-200 p-3.5 text-left transition hover:border-slate-400 hover:bg-slate-50/70"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-md border border-slate-200 bg-slate-50 text-slate-500">
                        <Download className="size-4" />
                      </span>
                      <span>
                        <span className="block text-[12.5px] font-semibold text-slate-800">
                          Exporter la sauvegarde
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-slate-400">
                          Fichier JSON à conserver (clé USB, e-mail…).
                        </span>
                      </span>
                    </button>
                  ) : null}

                  {can('backup.export') && canShareBackup() ? (
                    <button
                      type="button"
                      onClick={() => void onExport(true)}
                      className="flex items-start gap-3 rounded-md border border-clay-300 bg-clay-50/60 p-3.5 text-left transition hover:border-clay-500"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-md border border-clay-200 bg-surface text-clay-700">
                        <Share2 className="size-4" />
                      </span>
                      <span>
                        <span className="block text-[12.5px] font-semibold text-slate-800">
                          Envoyer la sauvegarde…
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-slate-600">
                          Vers Drive, WhatsApp, e-mail : une copie à garder hors de cet appareil.
                        </span>
                      </span>
                    </button>
                  ) : null}

                  {can('backup.import') ? (
                    <>
                      <button
                        type="button"
                        onClick={() => fileInput.current?.click()}
                        className="flex items-start gap-3 rounded-md border border-slate-200 p-3.5 text-left transition hover:border-slate-400 hover:bg-slate-50/70"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-md border border-slate-200 bg-slate-50 text-slate-500">
                          <Upload className="size-4" />
                        </span>
                        <span>
                          <span className="block text-[12.5px] font-semibold text-slate-800">
                            Importer une sauvegarde
                          </span>
                          <span className="mt-0.5 block text-[12px] leading-snug text-slate-400">
                            Remplace toutes les données actuelles.
                          </span>
                        </span>
                      </button>
                      <input
                        ref={fileInput}
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void onImport(() => file.text());
                          event.target.value = '';
                        }}
                      />
                    </>
                  ) : null}

                  {can('demo.load') ? (
                    <button
                      type="button"
                      onClick={runDemo}
                      disabled={busy}
                      className="flex items-start gap-3 rounded-md border border-slate-200 p-3.5 text-left transition hover:border-clay-400 hover:bg-clay-50/50 disabled:opacity-50"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-md border border-clay-200 bg-clay-50 text-clay-600">
                        <Sparkles className="size-4" />
                      </span>
                      <span>
                        <span className="block text-[12.5px] font-semibold text-slate-800">
                          Données de démonstration
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-slate-400">
                          Ajoute 7 jours de {settings.labels.sales.toLowerCase()} et {settings.labels.expenses.toLowerCase()} fictives.
                        </span>
                      </span>
                    </button>
                  ) : null}

                  {can('data.reset') ? (
                    <button
                      type="button"
                      onClick={resetHistory}
                      disabled={busy}
                      className="flex items-start gap-3 rounded-md border border-red-200 p-3.5 text-left transition hover:border-red-300 hover:bg-red-50 disabled:opacity-50"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-red-50 text-red-600">
                        <Trash2 className="size-4" />
                      </span>
                      <span>
                        <span className="block text-[12.5px] font-semibold text-red-800">
                          Effacer l’historique
                        </span>
                        <span className="mt-0.5 block text-[12px] leading-snug text-slate-400">
                          Vide {settings.labels.sales.toLowerCase()}, stock et caisse. Produits conservés.
                        </span>
                      </span>
                    </button>
                  ) : null}
                </div>
              ) : null}
              {can('data.reset') ? (
                <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 p-3.5">
                  <p className="min-w-0 flex-1 text-[12px] leading-snug text-slate-600">
                    Effacer l’historique ou importer une sauvegarde exige votre PIN et un mot de passe de
                    suppression.
                  </p>
                  <Button size="sm" variant="outline" onClick={() => void setWipePassword()}>
                    Mot de passe de suppression
                  </Button>
                </div>
              ) : null}
              <DriveBackupCard onRestore={onImport} />
            </>
          ) : null}
        </Modal>
      ) : null}

      {supplierModal !== undefined ? (
        <SupplierModal supplier={supplierModal} onClose={() => setSupplierModal(undefined)} />
      ) : null}
      {productModal !== undefined ? (
        <ProductModal
          product={productModal}
          brands={brands}
          labels={settings.labels}
          accessoriesEnabled={settings.accessoriesEnabled}
          onClose={() => setProductModal(undefined)}
        />
      ) : null}
      {lookBrand ? <BrandLookModal brand={lookBrand} onClose={() => setLookBrand(null)} /> : null}
      {userModal !== undefined ? (
        <UserModal user={userModal} onClose={() => setUserModal(undefined)} />
      ) : null}
    </div>
  );
}
