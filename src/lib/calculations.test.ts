import { describe, expect, it } from 'vitest';
import {
  applyPoolPaymentOverride,
  calculateTripSummary,
  formatINR,
  minimizeCashFlow,
} from './calculations';
import { createDemoState, createInitialState } from './defaults';

describe('Friends Trip Expense Manager - Calculation Engine', () => {
  it('initializes with 7 members, ₹2,000 Car (Saptarsi), ₹3,000 Hotel (Krisanu), and ₹35,000 total budget', () => {
    const state = createInitialState();
    const summary = calculateTripSummary(state);

    expect(summary.memberCount).toBe(7);
    expect(summary.hotelManager.name).toBe('Krisanu');
    expect(summary.carManager.name).toBe('Saptarsi (Me)');
    expect(summary.hotelPerPerson).toBe(3000);
    expect(summary.carPerPerson).toBe(2000);
    expect(summary.totalHotelBudget).toBe(21000);
    expect(summary.totalCarBudget).toBe(14000);
    expect(summary.totalTripBudget).toBe(35000);
    expect(summary.totalPerPerson).toBe(5000);
    expect(summary.totalAmountCollected).toBe(0);
    expect(summary.totalPendingAmount).toBe(35000);
    expect(summary.totalActualExpenses).toBe(0);
  });

  it('tracks Ankan paying ₹3,000 hotel + ₹1,000 car => ₹4,000 paid, ₹1,000 remaining', () => {
    const state = createInitialState();
    state.transactions = [
      {
        id: 't1',
        senderId: 'm2', // Ankan
        receiverId: 'm3', // Krisanu
        amount: 3000,
        method: 'UPI',
        date: '2026-12-01',
        purpose: 'Hotel',
        createdAt: '2026-12-01T10:00:00Z',
      },
      {
        id: 't2',
        senderId: 'm2', // Ankan
        receiverId: 'm1', // Saptarsi
        amount: 1000,
        method: 'Cash',
        date: '2026-12-01',
        purpose: 'Car',
        createdAt: '2026-12-01T11:00:00Z',
      },
    ];

    const summary = calculateTripSummary(state);
    const ankan = summary.individualRows.find((r) => r.member.id === 'm2')!;

    expect(ankan.hotelPaid).toBe(3000);
    expect(ankan.hotelDue).toBe(0);
    expect(ankan.hotelStatus).toBe('Paid');
    expect(ankan.carPaid).toBe(1000);
    expect(ankan.carDue).toBe(1000);
    expect(ankan.carStatus).toBe('Partially Paid');
    expect(ankan.totalPaid).toBe(4000);
    expect(ankan.totalDue).toBe(1000);
  });

  it('keeps hotel, car, and Saptarsi personal-only expenses strictly separated', () => {
    const state = createDemoState();
    const summary = calculateTripSummary(state);

    // Hotel in demo: Ankan 2000 (Cash), Arnab 3000 (Bank), Krisanu 3000 (Cash) = 8000
    expect(summary.totalHotelCollected).toBe(8000);
    expect(summary.totalHotelPending).toBe(13000);
    expect(summary.cashReceivedByKrisanu).toBe(5000);
    expect(summary.onlineReceivedByKrisanu).toBe(3000);

    // Car in demo: Aman 1500 (UPI), Sagnik 1000 (Cash), Saptarsi 2000 (UPI) = 4500
    expect(summary.totalCarCollected).toBe(4500);
    expect(summary.totalCarPending).toBe(9500);
    expect(summary.cashReceivedBySaptarsi).toBe(1000);
    expect(summary.onlineReceivedBySaptarsi).toBe(3500);

    // Totals
    expect(summary.totalAmountCollected).toBe(12500);
    expect(summary.totalPendingAmount).toBe(22500);

    // Actual group expenses in demo: Hotel 6000 + Car 3000 + Car 1500 = 10500 (personal 850 NOT included in group split)
    expect(summary.totalHotelExpenses).toBe(6000);
    expect(summary.totalCarExpenses).toBe(4500);
    expect(summary.totalActualExpenses).toBe(10500);

    // Remaining manager balances
    expect(summary.krisanuRemainingBalance).toBe(2000); // 8000 - 6000
    expect(summary.saptarsiRemainingBalance).toBe(0); // 4500 - 4500
    expect(summary.totalCashAvailable).toBe(4500); // (5000 + 1000) - 1500

    // Only Saptarsi overall expenses
    expect(summary.saptarsiOnly.personalTotal).toBe(850);
    expect(summary.saptarsiOnly.carPaid).toBe(2000);
    expect(summary.saptarsiOnly.hotelPaid).toBe(0);
    expect(summary.saptarsiOnly.overallPlannedCost).toBe(5850); // 5000 + 850
    expect(summary.saptarsiOnly.totalSaptarsiPaidSoFar).toBe(2850); // 2000 + 850
  });

  it('calculates refunds and minimum transactions accurately when actual expenses are lower than budget', () => {
    const state = createInitialState();
    // All 7 members pay full 3000 Hotel to Krisanu and 2000 Car to Saptarsi
    for (const m of state.members) {
      state.transactions.push(
        {
          id: `h-${m.id}`,
          senderId: m.id,
          receiverId: 'm3',
          amount: 3000,
          method: 'UPI',
          date: '2026-12-01',
          purpose: 'Hotel',
          createdAt: '2026-12-01T10:00:00Z',
        },
        {
          id: `c-${m.id}`,
          senderId: m.id,
          receiverId: 'm1',
          amount: 2000,
          method: 'Cash',
          date: '2026-12-01',
          purpose: 'Car',
          createdAt: '2026-12-01T10:05:00Z',
        },
      );
    }

    // Krisanu spends only 14,000 on hotel (7,000 surplus); Saptarsi spends all 14,000 on car
    state.expenses.push(
      {
        id: 'e1',
        name: 'Hotel Stay',
        amount: 14000,
        paidById: 'm3',
        pool: 'Hotel',
        category: 'Room charges',
        date: '2026-12-02',
        method: 'UPI',
        createdAt: '2026-12-02T10:00:00Z',
      },
      {
        id: 'e2',
        name: 'Car Rental',
        amount: 14000,
        paidById: 'm1',
        pool: 'Car',
        category: 'Vehicle booking',
        date: '2026-12-02',
        method: 'Cash',
        createdAt: '2026-12-02T10:05:00Z',
      },
    );

    const summary = calculateTripSummary(state);
    expect(summary.isHotelCollectionComplete).toBe(true);
    expect(summary.isCarCollectionComplete).toBe(true);
    expect(summary.totalActualExpenses).toBe(28000);
    expect(summary.equalSharePerPerson).toBe(4000);

    // Krisanu holds ₹7,000 surplus, of which ₹1,000 is his own refund => owes ₹6,000 across the other 6 friends
    expect(summary.minimizedActualTransfers).toHaveLength(6);
    const totalSettled = summary.minimizedActualTransfers.reduce((s, t) => s + t.amount, 0);
    expect(totalSettled).toBe(6000);
    for (const tr of summary.minimizedActualTransfers) {
      expect(tr.fromId).toBe('m3');
      expect(tr.amount).toBe(1000);
    }
  });

  it('supports inline pool overrides without double counting', () => {
    const state = createInitialState();
    let txs = applyPoolPaymentOverride(
      state.transactions,
      'm2',
      'm3',
      'Hotel',
      2000,
      '2026-12-02',
      'Cash',
    );
    expect(txs).toHaveLength(1);
    expect(txs[0].amount).toBe(2000);

    // Increase to 3000 adds +1000
    txs = applyPoolPaymentOverride(txs, 'm2', 'm3', 'Hotel', 3000, '2026-12-02', 'Cash');
    const sum1 = txs.reduce((s, t) => s + t.amount, 0);
    expect(sum1).toBe(3000);

    // Decrease to 1500 deducts 1500 cleanly
    txs = applyPoolPaymentOverride(txs, 'm2', 'm3', 'Hotel', 1500, '2026-12-02', 'Cash');
    const sum2 = txs.reduce((s, t) => s + t.amount, 0);
    expect(sum2).toBe(1500);

    // Zero removes all
    txs = applyPoolPaymentOverride(txs, 'm2', 'm3', 'Hotel', 0, '2026-12-02', 'Cash');
    expect(txs).toHaveLength(0);
  });

  it('minimizes cash flow transfers cleanly', () => {
    const transfers = minimizeCashFlow([
      { memberId: 'a', balance: 5000 },
      { memberId: 'b', balance: -3000 },
      { memberId: 'c', balance: -2000 },
    ]);
    expect(transfers).toEqual([
      { fromId: 'b', toId: 'a', amount: 3000 },
      { fromId: 'c', toId: 'a', amount: 2000 },
    ]);
  });

  it('formats Indian Rupees deterministically without relying on device Intl locale', () => {
    expect(formatINR(0)).toBe('₹0');
    expect(formatINR(500)).toBe('₹500');
    expect(formatINR(2000)).toBe('₹2,000');
    expect(formatINR(3000)).toBe('₹3,000');
    expect(formatINR(14000)).toBe('₹14,000');
    expect(formatINR(21000)).toBe('₹21,000');
    expect(formatINR(35000)).toBe('₹35,000');
    expect(formatINR(56000)).toBe('₹56,000');
    expect(formatINR(123456)).toBe('₹1,23,456');
    expect(formatINR(1234567.5)).toBe('₹12,34,567.50');
    expect(formatINR(-2500)).toBe('-₹2,500');
    expect(formatINR(4000, true)).toBe('₹4,000.00');
    expect(formatINR(Number.NaN)).toBe('₹0');
  });
});
