import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  db,
  DEFAULT_SETTINGS,
  getSettings,
  loadCashBalance,
  loadCustomersWithBalance,
  loadStock,
  loadWarehouses,
  resolveActiveWarehouseId,
} from '../db/db';
import type { CashMovement, CustomerRow, StockRow, StoreSettings, Warehouse } from '../db/types';
import { computeReport, type Report } from './report';
import type { PeriodKey } from './dates';

export function useStock(): StockRow[] {
  return useLiveQuery(async () => loadStock(), [], [] as StockRow[]);
}

export function useWarehouses(): Warehouse[] {
  return useLiveQuery(async () => loadWarehouses(), [], [] as Warehouse[]);
}

export function useActiveWarehouseId(): number | undefined {
  return useLiveQuery(async () => resolveActiveWarehouseId(), [], undefined);
}

export function useCashBalance(): number {
  return useLiveQuery(async () => loadCashBalance(), [], 0);
}

export function useSettings(): StoreSettings {
  return useLiveQuery(async () => getSettings(), [], DEFAULT_SETTINGS);
}

export function useCustomers(): CustomerRow[] {
  return useLiveQuery(async () => loadCustomersWithBalance(), [], [] as CustomerRow[]);
}

export function useReport(period: PeriodKey): Report | undefined {
  return useLiveQuery(async () => computeReport(period), [period]);
}

export function useRecentCashMovements(limit = 20): CashMovement[] {
  return useLiveQuery(
    async () =>
      (await db.cashMovements.orderBy('date').reverse().limit(limit).toArray()) as CashMovement[],
    [limit],
    [] as CashMovement[],
  );
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
