import { dayKey } from '../lib/dates';
import {
  assertRoleCan,
  closeInventory,
  createInventory,
  db,
  getSettings,
  loadCustomersWithBalance,
  loadStock,
  loadSupplierBalances,
  loadSellerPerformance,
  loadWarehouses,
  monthKeyOf,
  recordCreditPayment,
  recordSupplierPayment,
  saveCashEntry,
  saveCommissionPayment,
  saveCustomer,
  saveEmptyReturn,
  saveDelivery,
  saveExpense,
  savePurchase,
  saveSale,
  saveCreditReminder,
  saveTransfer,
  saveWarehouse,
  setCustomerPrice,
  updateCustomer,
  validateDelivery,
} from '../db/db';
import { addUser } from '../lib/auth';
import type { DeliverySlot, Product } from '../db/types';

const CUSTOMERS = ['Awa', 'Koffi', 'Adjoua', 'Yao', 'Mariam', 'Ibrahim', 'Grace', 'Serge', 'Fatou', 'Bakary'];
const AREAS = ['Cocody Angré', 'Yopougon Niangon', 'Marcory Zone 4', 'Abobo Baoulé', 'Koumassi Remblais'];
const LANDMARKS = [
  'En face de la pharmacie du carrefour',
  'Portail bleu, après la boulangerie',
  'Immeuble Les Palmiers, 2e étage',
  'À côté de l’école primaire',
  'Derrière la station-service',
];

function isoAt(daysAgo: number, hour: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function startOfMonthAt(hour: number): string {
  const d = new Date();
  d.setDate(1);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function sample<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Ajoute un jeu de données de démonstration (livraisons, ventes, dépenses)
 * sur les derniers jours. Utile pour découvrir l'application.
 */
export async function loadDemoData(createdBy?: string): Promise<void> {
  assertRoleCan(undefined, 'demo.load');
  const settings = await getSettings();
  const labels = settings.labels;

  // B27 : la démonstration n'est réservée qu'à une base sans aucune opération réelle.
  const [salesCount, purchasesCount, movementsCount, cashCount, expensesCount, deliveriesCount] =
    await Promise.all([
      db.sales.count(),
      db.purchases.count(),
      db.stockMovements.count(),
      db.cashMovements.count(),
      db.expenses.count(),
      db.deliveries.count(),
    ]);
  if (salesCount + purchasesCount + movementsCount + cashCount + expensesCount + deliveriesCount > 0) {
    throw new Error(
      'La démonstration n’est disponible que sur une base sans opération. Vos données réelles ne sont jamais modifiées.',
    );
  }

  // Dépôt neuf : la démonstration apporte son propre catalogue, marqué « (démo) » et supprimable.
  const createdAt = new Date().toISOString();
  if ((await db.suppliers.count()) === 0) {
    await db.suppliers.add({ name: `${labels.supplier} (démo)`, createdAt });
  }
  const suppliers = await db.suppliers.toArray();
  if ((await db.products.count()) === 0) {
    const brandName = `${labels.brand} (démo)`;
    const brandId =
      (await db.brands.toArray()).find((brand) => brand.name === brandName)?.id ??
      (await db.brands.add({ name: brandName, active: true, createdAt }))!;
    for (const [name, purchasePrice, salePrice, depositPrice] of [
      ['B6', 1840, 2000, 6000],
      ['B12', 4900, 5200, 15000],
    ] as const) {
      await db.products.add({
        brandId,
        supplierId: suppliers[0].id!,
        name: `${name} (démo)`,
        purchasePrice,
        salePrice,
        depositPrice,
        lowStock: 5,
        active: true,
        createdAt,
      });
    }
  }
  const products = await db.products.toArray();
  const activeProducts = products.filter((p) => p.active);
  if (activeProducts.length === 0) {
    throw new Error('Activez au moins un produit pour charger la démonstration.');
  }

  const bySupplier = new Map<number, Product[]>();
  for (const product of activeProducts) {
    const supplierId = product.supplierId ?? suppliers[0].id!;
    const list = bySupplier.get(supplierId) ?? [];
    list.push(product);
    bySupplier.set(supplierId, list);
  }

  // Fiches clients de démonstration (créées une seule fois).
  const customersExisted = (await db.customers.count()) > 0;
  let customerPool = (await db.customers.toArray())
    .filter((customer) => customer.active)
    .map((customer) => ({ id: customer.id!, name: customer.name }));
  if (customerPool.length === 0) {
    const profiles = [
      { creditLimit: 250_000, creditDays: 30 },
      { creditLimit: 150_000, creditDays: 15 },
      { creditLimit: 0, creditDays: 0 },
      {},
      { creditLimit: 500_000, creditDays: 45 },
    ];
    for (const [index, name] of CUSTOMERS.slice(0, 5).entries()) {
      const profile = profiles[index] ?? {};
      const id = await saveCustomer({
        name,
        phone: `07 0${index + 1} 45 ${20 + index} 8${index}`,
        area: AREAS[index % AREAS.length],
        address: `Rue L ${12 + index}, villa ${8 + index * 3}`,
        landmark: LANDMARKS[index % LANDMARKS.length],
        ...profile,
      });
      customerPool.push({ id, name });
    }
  }

  // Tarifs de démonstration : uniquement sur les clients créés par la démonstration ;
  // le catalogue et les fiches existantes ne sont jamais modifiés (B27).
  if (!customersExisted) {
    const demoCustomers = (await db.customers.toArray()).filter((customer) => customer.active);
    const reseller = demoCustomers.find((customer) => customer.name === 'Mariam') ?? demoCustomers[0];
    if (reseller?.id) await updateCustomer(reseller.id, { priceLevel: 'wholesale' });
    const negotiated = demoCustomers.find((customer) => customer.name === 'Awa') ?? demoCustomers[1];
    if (negotiated?.id && activeProducts[0]?.id) {
      await setCustomerPrice({
        customerId: negotiated.id,
        productId: activeProducts[0].id,
        price: Math.max(0, activeProducts[0].salePrice - 500),
        updatedBy: createdBy,
      });
    }
  }

  // Livraison initiale en début de mois (une partie à crédit fournisseur).
  for (const [index, [supplierId, list]] of [...bySupplier.entries()].entries()) {
    await savePurchase({
      supplierId,
      paymentMode: 'credit', // pas de caisse fictive : tout l'approvisionnement initial est à crédit
      date: startOfMonthAt(9),
      notes: `${labels.purchase} initiale (démonstration)`,
      lines: list.map((p) => ({
        productId: p.id!,
        qty: 30,
        unitCost: p.purchasePrice,
        emptiesReturned: 0,
      })),
      createdBy,
      labels,
    });
  }

  // Consigne ancienne (démonstration) : bouteilles détenues depuis ~80 jours.
  const oldCustomer = (await db.customers.toArray()).find((customer) => customer.active);
  if (oldCustomer && activeProducts[0]) {
    try {
      await saveSale({
        mode: 'with_bottle',
        paymentMode: 'cash',
        customer: oldCustomer.name,
        customerId: oldCustomer.id!,
        date: isoAt(80, 11),
        lines: [{ productId: activeProducts[0].id!, qty: 2 }],
        createdBy,
        labels,
      });
    } catch {
      // Stock insuffisant : on ignore.
    }
  }

  for (let daysAgo = 7; daysAgo >= 0; daysAgo -= 1) {
    const salesCount = randomInt(6, 10);
    for (let index = 0; index < salesCount; index += 1) {
      const first = sample(activeProducts);
      const second = Math.random() < 0.3 ? sample(activeProducts) : undefined;
      const lines = [{ productId: first.id!, qty: 1 }];
      if (second && second.id !== first.id) lines.push({ productId: second.id!, qty: 1 });
      const mode = Math.random() < 0.72 ? 'exchange' : 'with_bottle';
      const customer = sample(customerPool);
      const isCredit = Math.random() < 0.16;
      try {
        await saveSale({
          mode,
          paymentMode: isCredit ? 'credit' : 'cash',
          customer: customer?.name,
          customerId: isCredit ? customer?.id : undefined,
          date: isoAt(daysAgo, randomInt(8, 19), randomInt(0, 59)),
          lines,
          createdBy,
          labels,
        });
      } catch {
        // Stock insuffisant pour cette ligne : on ignore la vente de démonstration.
      }
    }
  }

  // Quelques règlements partiels sur les crédits de démonstration.
  const balances = await loadCustomersWithBalance();
  for (const row of balances) {
    if (row.balance < 2000) continue;
    if (Math.random() > 0.65) continue;
    const raw = row.balance * (0.3 + Math.random() * 0.4);
    const amount = Math.min(row.balance, Math.max(500, Math.round(raw / 100) * 100));
    try {
      await recordCreditPayment({
        customerId: row.id!,
        amount,
        note: `${labels.creditPayment} (démonstration)`,
        date: isoAt(1, 16),
        createdBy,
        label: labels.creditPayment,
      });
    } catch {
      // Règlement impossible : on ignore.
    }
  }

  // Historique de relances de crédit (démonstration).
  const reminderTargets = (await loadCustomersWithBalance())
    .filter((row) => row.balance > 1500)
    .slice(0, 3);
  for (const [index, row] of reminderTargets.entries()) {
    const channel = (['whatsapp', 'call', 'visit'] as const)[index] ?? 'call';
    const promiseDate = new Date();
    promiseDate.setDate(promiseDate.getDate() + 2 + index);
    try {
      await saveCreditReminder({
        customerId: row.id!,
        amount: row.balance,
        channel,
        date: isoAt(index + 1, 10 + index),
        promisedDate: index === 0 ? dayKey(promiseDate) : null,
        note: 'Relance de démonstration',
        createdBy,
      });
    } catch {
      // Relance impossible (journée clôturée) : on ignore.
    }
  }

  // Réapprovisionnement récent, avec retour de bouteilles vides au fournisseur.
  for (const [supplierId, list] of bySupplier) {
    try {
      await savePurchase({
        supplierId,
        date: isoAt(2, 10),
        notes: 'Réassort (démonstration)',
        lines: list.map((p) => ({
          productId: p.id!,
          qty: 10,
          unitCost: p.purchasePrice,
          emptiesReturned: 5,
        })),
        createdBy,
        labels,
      });
    } catch {
      // Pas assez de vides pour ce fournisseur : on ignore ce réassort.
    }
  }

  // Règlements partiels de dettes fournisseurs de démonstration.
  const supplierBalances = (await loadSupplierBalances()).filter((row) => row.balance >= 5000);
  for (const [index, row] of supplierBalances.entries()) {
    if (index > 1) break;
    const amount = Math.min(
      row.balance,
      Math.max(1000, Math.round((row.balance * 0.4) / 100) * 100),
    );
    try {
      await recordSupplierPayment({
        supplierId: row.supplierId,
        amount,
        note: 'Règlement fournisseur (démonstration)',
        date: isoAt(1, 11),
        createdBy,
      });
    } catch {
      // Règlement impossible : on ignore.
    }
  }

  const expensePlan: { daysAgo: number; category: string; amount: number; note: string }[] = [
    { daysAgo: 4, category: 'Électricité / eau', amount: 6000, note: 'Facture CIE' },
    { daysAgo: 3, category: 'Salaires', amount: 20000, note: 'Prime journalière' },
    { daysAgo: 2, category: 'Loyer', amount: 12000, note: 'Loyer du mois' },
    { daysAgo: 1, category: 'Transport', amount: 4000, note: 'Taxi' },
    { daysAgo: 1, category: 'Entretien / réparation', amount: 3000, note: 'Réparation balance' },
  ];
  for (const expense of expensePlan) {
    try {
      await saveExpense({
        category: expense.category,
        amount: expense.amount,
        note: expense.note,
        date: isoAt(expense.daysAgo, 17),
        createdBy,
        labels,
      });
    } catch {
      // La caisse ne couvre pas cette dépense (liquidité jamais négative) : on l'ignore.
    }
  }

  for (const daysAgo of [3, 1]) {
    const product = sample(activeProducts);
    try {
      await saveEmptyReturn({
        productId: product.id!,
        qty: 1,
        depositRefund: product.depositPrice,
        customer: sample(CUSTOMERS),
        date: isoAt(daysAgo, 16),
        createdBy,
        labels,
      });
    } catch {
      // Remboursement de consigne non couvert par la caisse : on l'ignore.
    }
  }

  // Tournée de démonstration : commandes du jour, une livraison déjà effectuée
  // (espèces en poche du livreur) et une tournée de la veille à remettre en caisse.
  // Aucun compte n'est créé par la démonstration (S11) : un livreur existant est réutilisé s'il y en a un.
  const driver = await db.users.where('role').equals('driver').first();

  const deliverable = (await db.customers.toArray()).filter(
    (customer) => customer.active && customer.area && customer.phone,
  );
  const deliveryPlan: {
    clientIndex: number;
    productIndex: number;
    slot: DeliverySlot;
    daysAgo: number;
    hour: number;
    timing: 'delivery' | 'order';
    delivered: boolean;
    fee: number;
    note?: string;
  }[] = [
    {
      clientIndex: 0,
      productIndex: 0,
      slot: 'morning',
      daysAgo: 0,
      hour: 9,
      timing: 'delivery',
      delivered: false,
      fee: 1000,
      note: 'Appeler en arrivant au portail.',
    },
    {
      clientIndex: 1,
      productIndex: activeProducts.length > 1 ? 1 : 0,
      slot: 'afternoon',
      daysAgo: 0,
      hour: 14,
      timing: 'order',
      delivered: false,
      fee: 0,
      note: 'Payé d’avance au dépôt.',
    },
    {
      clientIndex: 2,
      productIndex: 0,
      slot: 'evening',
      daysAgo: 0,
      hour: 18,
      timing: 'delivery',
      delivered: false,
      fee: 1500,
      note: 'Deuxième étage, sans ascenseur.',
    },
    {
      clientIndex: 3,
      productIndex: activeProducts.length > 1 ? 1 : 0,
      slot: 'morning',
      daysAgo: 0,
      hour: 8,
      timing: 'delivery',
      delivered: true,
      fee: 1000,
    },
    {
      clientIndex: 4,
      productIndex: 0,
      slot: 'afternoon',
      daysAgo: 1,
      hour: 15,
      timing: 'delivery',
      delivered: true,
      fee: 0,
    },
  ];

  if (deliverable.length > 0) {
    for (const plan of deliveryPlan) {
      const customer = deliverable[plan.clientIndex % deliverable.length];
      const product = activeProducts[plan.productIndex % activeProducts.length];
      if (!customer || !product) continue;
      try {
        const date = isoAt(plan.daysAgo, plan.hour, 15);
        const deliveryId = await saveDelivery({
          date,
          slot: plan.slot,
          customerId: customer.id,
          customerName: customer.name,
          phone: customer.phone,
          area: customer.area,
          address: customer.address,
          landmark: customer.landmark,
          note: plan.note,
          mode: 'exchange',
          paymentMode: 'cash',
          paymentTiming: plan.timing,
          fee: plan.fee,
          driverId: driver?.id,
          items: [{ productId: product.id!, qty: 1 }],
          createdBy,
          labels,
        });
        if (plan.delivered) {
          await validateDelivery(deliveryId, {
            createdBy: driver?.name ?? createdBy,
            labels,
            date,
          });
        }
      } catch {
        // Stock insuffisant ou journée clôturée : on ignore cette étape de démo.
      }
    }
  }

  // Vendeuse de démonstration : objectif mensuel et commission sur le chiffre d'affaires.
  // Aucune vendeuse n'est créée (S11) : pas d'attribution de ventes ni d'acompte de commission fictif.
  const sellerCreated = false;
  const sellerId: number | undefined = undefined as number | undefined;
  const sellerName: string | undefined = undefined as string | undefined;

  // Attribue une partie des ventes du mois au nom de la vendeuse.
  if (sellerCreated && sellerId && sellerName) {
    const month = monthKeyOf();
    const monthSales = (await db.sales.toArray()).filter(
      (sale) => monthKeyOf(sale.date) === month && sale.createdBy !== sellerName,
    );
    const share = Math.round(monthSales.length * 0.4);
    const picked = monthSales.filter((_, index) => index % 2 === 0).slice(0, share);
    if (picked.length > 0) {
      await db.sales.bulkUpdate(
        picked.map((sale) => ({ key: sale.id!, changes: { createdBy: sellerName } })),
      );
    }
  }

  // Un acompte de commission déjà versé, pour illustrer le suivi des paiements.
  if (sellerId) {
    const month = monthKeyOf();
    const already = await db.commissionPayments
      .where('userId')
      .equals(sellerId)
      .filter((payment) => payment.period === month)
      .count();
    if (already === 0) {
      const row = (await loadSellerPerformance(month)).find((item) => item.userId === sellerId);
      const amount = row ? Math.round(row.remaining / 2 / 500) * 500 : 0;
      if (amount > 0) {
        try {
          await saveCommissionPayment({
            userId: sellerId,
            period: month,
            amount,
            date: isoAt(0, 10, 30),
            note: 'Acompte versé (démonstration)',
            createdBy,
            labels,
          });
        } catch {
          // Journée clôturée : on ignore ce versement de démonstration.
        }
      }
    }
  }

  // Second dépôt et transfert de démonstration : le stock total reste identique.
  try {
    const warehouses = await loadWarehouses();
    if (warehouses.length === 1) {
      const principal = warehouses[0];
      const annexeId = await saveWarehouse({
        name: 'Dépôt annexe',
        address: 'Yopougon · marché',
        phone: '+225 07 00 00 00 01',
        note: 'Réassort du dépôt principal le matin.',
        active: true,
      });
      const stock = (await loadStock(principal.id!)).filter((row) => row.active && row.full > 8);
      const first = stock[0];
      if (first?.id) {
        await saveTransfer({
          fromWarehouseId: principal.id!,
          toWarehouseId: annexeId,
          lines: [{ productId: first.id, qty: Math.min(6, Math.floor(first.full / 4)), emptyQty: 2 }],
          date: isoAt(2, 8, 30),
          note: 'Réassort hebdomadaire',
          createdBy,
        });
      }
    }
  } catch {
    // Dépôts déjà présents : on ignore le transfert de démonstration.
  }

  // Inventaire de démonstration : un écart constaté sur le premier produit.
  try {
    const stock = (await loadStock()).filter((row) => row.active);
    const first = stock[0];
    if (first?.id) {
      const inventoryId = await createInventory({
        date: isoAt(1, 18),
        note: 'Comptage de démonstration',
        lines: stock.map((row) => ({
          productId: row.id!,
          countedFull: row.id === first.id ? Math.max(0, row.full - 1) : row.full,
          countedEmpty: row.id === first.id ? row.empty + 1 : row.empty,
        })),
        createdBy,
      });
      await closeInventory(inventoryId, { createdBy });
    }
  } catch {
    // Stock vide ou journée clôturée : on ignore l'inventaire de démonstration.
  }
}
