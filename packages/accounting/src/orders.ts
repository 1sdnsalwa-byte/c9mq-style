import { type OrderReconcileMode } from './rules.ts';

export interface DeliveryMetricsInput {
  ordersReceived: number;
  ordersAssigned?: number;
  ordersDelivered: number;
  ordersAttempted?: number;
  ordersReturned: number;
  ordersCancelled?: number;
  ordersRescheduled?: number;
  ordersRejected?: number;
  ordersPending?: number;
  ordersDamaged?: number;
  cashOrders?: number;
  prepaidOrders?: number;
}

export interface OrderReconciliationResult {
  valid: boolean;
  accountedTotal: number;
  discrepancy: number;
  errors: string[];
  warnings: string[];
}

export function reconcileOrders(
  m: DeliveryMetricsInput,
  mode: OrderReconcileMode = 'strict',
): OrderReconciliationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const fields: Array<[string, number]> = [
    ['ordersReceived', m.ordersReceived],
    ['ordersAssigned', m.ordersAssigned ?? m.ordersReceived],
    ['ordersDelivered', m.ordersDelivered],
    ['ordersAttempted', m.ordersAttempted ?? 0],
    ['ordersReturned', m.ordersReturned],
    ['ordersCancelled', m.ordersCancelled ?? 0],
    ['ordersRescheduled', m.ordersRescheduled ?? 0],
    ['ordersRejected', m.ordersRejected ?? 0],
    ['ordersPending', m.ordersPending ?? 0],
    ['ordersDamaged', m.ordersDamaged ?? 0],
    ['cashOrders', m.cashOrders ?? 0],
    ['prepaidOrders', m.prepaidOrders ?? 0],
  ];

  for (const [name, value] of fields) {
    if (!Number.isSafeInteger(value) || value < 0) {
      errors.push(`${name} must be a non-negative integer (got ${value})`);
    }
  }

  const accountedTotal =
    m.ordersDelivered +
    m.ordersReturned +
    (m.ordersPending ?? 0) +
    (m.ordersCancelled ?? 0) +
    (m.ordersRescheduled ?? 0) +
    (m.ordersRejected ?? 0) +
    (m.ordersDamaged ?? 0);

  const discrepancy = m.ordersReceived - accountedTotal;

  if ((m.cashOrders ?? 0) + (m.prepaidOrders ?? 0) > m.ordersReceived) {
    errors.push('cashOrders + prepaidOrders cannot exceed ordersReceived');
  }

  if (discrepancy !== 0) {
    const msg =
      discrepancy > 0
        ? `Unaccounted orders: ${discrepancy} received shipment(s) have no final status`
        : `Over-accounted orders: terminal statuses exceed received shipments by ${Math.abs(discrepancy)}`;
    if (mode === 'strict') {
      errors.push(msg);
    } else {
      warnings.push(msg);
    }
  }

  return {
    valid: errors.length === 0,
    accountedTotal,
    discrepancy,
    errors,
    warnings,
  };
}
