import type {
  Member,
  PaymentMethod,
  PaymentStatus,
  Transaction,
  TripState,
} from '../types';

export interface PoolMemberSummary {
  member: Member;
  required: number;
  paid: number;
  remaining: number;
  overpaid: number;
  method: PaymentMethod | 'Mixed' | null;
  lastDate: string | null;
  status: PaymentStatus;
  txCount: number;
}

export interface IndividualMemberSummary {
  member: Member;
  hotelPaid: number;
  hotelDue: number;
  hotelOverpaid: number;
  hotelStatus: PaymentStatus;
  carPaid: number;
  carDue: number;
  carOverpaid: number;
  carStatus: PaymentStatus;
  totalPaid: number;
  totalDue: number;
  totalRequired: number;
  overallStatus: PaymentStatus;
  expensesPaidOutOfPocket: number;
  otherSent: number;
  otherReceived: number;
}

export interface SettlementTransfer {
  fromId: string;
  toId: string;
  amount: number;
}

export interface MemberSettlementRow {
  member: Member;
  netContributed: number;
  equalShare: number;
  actualBalance: number; // + means should receive refund, - means owes money
  budgetExpected: number;
  budgetPaid: number; // hotelPaid + carPaid
  budgetRemaining: number; // positive = owes to pools
  budgetOverpaid: number; // positive = refund due
  outOfPocketExpenses: number;
}

export interface SaptarsiOnlySummary {
  member: Member;
  hotelPaid: number;
  hotelDue: number;
  carPaid: number;
  carDue: number;
  groupPoolPaid: number;
  groupEqualShare: number;
  groupOutOfPocket: number;
  groupActualNetBalance: number;
  personalTotal: number;
  personalCash: number;
  personalOnline: number;
  personalCount: number;
  overallPlannedCost: number;
  overallActualCost: number;
  totalSaptarsiPaidSoFar: number;
}

export interface TripSummary {
  memberCount: number;
  hotelManager: Member;
  carManager: Member;

  // Budgets
  hotelPerPerson: number;
  carPerPerson: number;
  totalPerPerson: number;
  totalHotelBudget: number;
  totalCarBudget: number;
  totalTripBudget: number;

  // Collections (Hotel & Car strictly separate)
  hotelCollectionRows: PoolMemberSummary[];
  carCollectionRows: PoolMemberSummary[];
  individualRows: IndividualMemberSummary[];

  totalHotelCollected: number;
  totalHotelPending: number;
  totalHotelOverpaid: number;
  isHotelCollectionComplete: boolean;

  totalCarCollected: number;
  totalCarPending: number;
  totalCarOverpaid: number;
  isCarCollectionComplete: boolean;

  totalAmountCollected: number;
  totalPendingAmount: number;

  // Cash & Online Tracker
  cashReceivedByKrisanu: number;
  onlineReceivedByKrisanu: number;
  cashReceivedBySaptarsi: number;
  onlineReceivedBySaptarsi: number;
  totalCashCollected: number;
  totalOnlineCollected: number;

  // Actual Expenses
  totalHotelExpenses: number;
  totalCarExpenses: number;
  totalActualExpenses: number;
  cashExpensesTotal: number;
  onlineExpensesTotal: number;

  // Cash & Remaining Balances
  cashExpensesByKrisanu: number;
  onlineExpensesByKrisanu: number;
  cashExpensesBySaptarsi: number;
  onlineExpensesBySaptarsi: number;
  krisanuPaidHotelExpenses: number;
  saptarsiPaidCarExpenses: number;

  krisanuCashBalance: number;
  krisanuOnlineBalance: number;
  krisanuRemainingBalance: number;

  saptarsiCashBalance: number;
  saptarsiOnlineBalance: number;
  saptarsiRemainingBalance: number;

  totalCashAvailable: number;
  totalOnlineAvailable: number;
  remainingPoolBalance: number;

  // Misrouted pool transfers (e.g. purpose Hotel sent to non-manager)
  misroutedTransfers: Transaction[];

  // Settlement
  equalSharePerPerson: number;
  memberSettlements: MemberSettlementRow[];
  minimizedActualTransfers: SettlementTransfer[];
  minimizedBudgetTransfers: SettlementTransfer[];
  allExpensesSettled: boolean;
  saptarsiOnly: SaptarsiOnlySummary;
}

export function isOnlineMethod(method: PaymentMethod): boolean {
  return method === 'UPI' || method === 'Bank';
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? round2(amount) : 0;
  const isNeg = safe < -0.005;
  const abs = Math.abs(safe);
  const useDecimals = showDecimals || !Number.isInteger(abs);
  const fixed = useDecimals ? abs.toFixed(2) : String(Math.round(abs));
  const [intPart, decPart] = fixed.split('.');

  let grouped = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const rest = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${rest},${lastThree}`;
  }

  const body = decPart !== undefined ? `${grouped}.${decPart}` : grouped;
  return isNeg ? `-₹${body}` : `₹${body}`;
}

export function computeStatus(paid: number, required: number): PaymentStatus {
  if (paid >= required && required > 0) return 'Paid';
  if (paid > 0) return 'Partially Paid';
  return 'Pending';
}

function summarizePoolMethod(txs: Transaction[]): PaymentMethod | 'Mixed' | null {
  if (txs.length === 0) return null;
  const methods = new Set(txs.map((t) => t.method));
  if (methods.size === 1) return txs[0].method;
  return 'Mixed';
}

function latestTxDate(txs: Transaction[]): string | null {
  if (txs.length === 0) return null;
  return txs
    .map((t) => t.date)
    .sort((a, b) => (a > b ? -1 : a < b ? 1 : 0))[0];
}

export function minimizeCashFlow(
  balances: Array<{ memberId: string; balance: number }>,
): SettlementTransfer[] {
  const creditors = balances
    .filter((b) => b.balance > 0.5)
    .map((b) => ({ memberId: b.memberId, amount: round2(b.balance) }))
    .sort((a, b) => b.amount - a.amount);

  const debtors = balances
    .filter((b) => b.balance < -0.5)
    .map((b) => ({ memberId: b.memberId, amount: round2(-b.balance) }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleAmt = round2(Math.min(debtor.amount, creditor.amount));

    if (settleAmt >= 1) {
      transfers.push({
        fromId: debtor.memberId,
        toId: creditor.memberId,
        amount: settleAmt,
      });
    }

    debtor.amount = round2(debtor.amount - settleAmt);
    creditor.amount = round2(creditor.amount - settleAmt);

    if (debtor.amount <= 0.5) i++;
    if (creditor.amount <= 0.5) j++;
  }

  return transfers;
}

export function calculateTripSummary(state: TripState): TripSummary {
  const members = [...state.members].sort((a, b) => a.sortOrder - b.sortOrder);
  const memberCount = members.length || 7;
  const hotelManager =
    members.find((m) => m.id === state.config.hotelManagerId) ?? members[2];
  const carManager =
    members.find((m) => m.id === state.config.carManagerId) ?? members[0];

  const hotelPerPerson = state.config.hotelPerPerson;
  const carPerPerson = state.config.carPerPerson;
  const totalPerPerson = hotelPerPerson + carPerPerson;
  const totalHotelBudget = hotelPerPerson * memberCount;
  const totalCarBudget = carPerPerson * memberCount;
  const totalTripBudget = totalHotelBudget + totalCarBudget;

  const hotelTxsAll = state.transactions.filter(
    (t) => t.purpose === 'Hotel' && t.receiverId === hotelManager.id,
  );
  const carTxsAll = state.transactions.filter(
    (t) => t.purpose === 'Car' && t.receiverId === carManager.id,
  );
  const misroutedTransfers = state.transactions.filter(
    (t) =>
      (t.purpose === 'Hotel' && t.receiverId !== hotelManager.id) ||
      (t.purpose === 'Car' && t.receiverId !== carManager.id),
  );

  const hotelCollectionRows: PoolMemberSummary[] = members.map((member) => {
    const txs = hotelTxsAll.filter((t) => t.senderId === member.id);
    const paid = round2(txs.reduce((sum, t) => sum + t.amount, 0));
    const remaining = round2(Math.max(0, hotelPerPerson - paid));
    const overpaid = round2(Math.max(0, paid - hotelPerPerson));
    return {
      member,
      required: hotelPerPerson,
      paid,
      remaining,
      overpaid,
      method: summarizePoolMethod(txs),
      lastDate: latestTxDate(txs),
      status: computeStatus(paid, hotelPerPerson),
      txCount: txs.length,
    };
  });

  const carCollectionRows: PoolMemberSummary[] = members.map((member) => {
    const txs = carTxsAll.filter((t) => t.senderId === member.id);
    const paid = round2(txs.reduce((sum, t) => sum + t.amount, 0));
    const remaining = round2(Math.max(0, carPerPerson - paid));
    const overpaid = round2(Math.max(0, paid - carPerPerson));
    return {
      member,
      required: carPerPerson,
      paid,
      remaining,
      overpaid,
      method: summarizePoolMethod(txs),
      lastDate: latestTxDate(txs),
      status: computeStatus(paid, carPerPerson),
      txCount: txs.length,
    };
  });

  const individualRows: IndividualMemberSummary[] = members.map((member, idx) => {
    const h = hotelCollectionRows[idx];
    const c = carCollectionRows[idx];
    const totalPaid = round2(h.paid + c.paid);
    const totalDue = round2(h.remaining + c.remaining);
    const expensesPaidOutOfPocket = round2(
      state.expenses
        .filter((e) => e.paidById === member.id)
        .reduce((sum, e) => sum + e.amount, 0),
    );
    const otherSent = round2(
      state.transactions
        .filter((t) => t.purpose === 'Other' && t.senderId === member.id)
        .reduce((sum, t) => sum + t.amount, 0),
    );
    const otherReceived = round2(
      state.transactions
        .filter((t) => t.purpose === 'Other' && t.receiverId === member.id)
        .reduce((sum, t) => sum + t.amount, 0),
    );
    const overallStatus: PaymentStatus =
      h.status === 'Paid' && c.status === 'Paid'
        ? 'Paid'
        : totalPaid > 0
          ? 'Partially Paid'
          : 'Pending';

    return {
      member,
      hotelPaid: h.paid,
      hotelDue: h.remaining,
      hotelOverpaid: h.overpaid,
      hotelStatus: h.status,
      carPaid: c.paid,
      carDue: c.remaining,
      carOverpaid: c.overpaid,
      carStatus: c.status,
      totalPaid,
      totalDue,
      totalRequired: totalPerPerson,
      overallStatus,
      expensesPaidOutOfPocket,
      otherSent,
      otherReceived,
    };
  });

  const totalHotelCollected = round2(
    hotelCollectionRows.reduce((s, r) => s + r.paid, 0),
  );
  const totalHotelPending = round2(
    hotelCollectionRows.reduce((s, r) => s + r.remaining, 0),
  );
  const totalHotelOverpaid = round2(
    hotelCollectionRows.reduce((s, r) => s + r.overpaid, 0),
  );

  const totalCarCollected = round2(
    carCollectionRows.reduce((s, r) => s + r.paid, 0),
  );
  const totalCarPending = round2(
    carCollectionRows.reduce((s, r) => s + r.remaining, 0),
  );
  const totalCarOverpaid = round2(
    carCollectionRows.reduce((s, r) => s + r.overpaid, 0),
  );

  const totalAmountCollected = round2(totalHotelCollected + totalCarCollected);
  const totalPendingAmount = round2(totalHotelPending + totalCarPending);

  // Cash & Online Tracker
  const cashReceivedByKrisanu = round2(
    hotelTxsAll
      .filter((t) => t.method === 'Cash')
      .reduce((s, t) => s + t.amount, 0),
  );
  const onlineReceivedByKrisanu = round2(
    hotelTxsAll
      .filter((t) => isOnlineMethod(t.method))
      .reduce((s, t) => s + t.amount, 0),
  );
  const cashReceivedBySaptarsi = round2(
    carTxsAll
      .filter((t) => t.method === 'Cash')
      .reduce((s, t) => s + t.amount, 0),
  );
  const onlineReceivedBySaptarsi = round2(
    carTxsAll
      .filter((t) => isOnlineMethod(t.method))
      .reduce((s, t) => s + t.amount, 0),
  );

  const totalCashCollected = round2(cashReceivedByKrisanu + cashReceivedBySaptarsi);
  const totalOnlineCollected = round2(
    onlineReceivedByKrisanu + onlineReceivedBySaptarsi,
  );

  // Expenses
  const hotelExpensesList = state.expenses.filter((e) => e.pool === 'Hotel');
  const carExpensesList = state.expenses.filter((e) => e.pool === 'Car');

  const totalHotelExpenses = round2(
    hotelExpensesList.reduce((s, e) => s + e.amount, 0),
  );
  const totalCarExpenses = round2(
    carExpensesList.reduce((s, e) => s + e.amount, 0),
  );
  const totalActualExpenses = round2(totalHotelExpenses + totalCarExpenses);

  const cashExpensesTotal = round2(
    state.expenses
      .filter((e) => e.method === 'Cash')
      .reduce((s, e) => s + e.amount, 0),
  );
  const onlineExpensesTotal = round2(
    state.expenses
      .filter((e) => isOnlineMethod(e.method))
      .reduce((s, e) => s + e.amount, 0),
  );

  const krisanuHotelExp = hotelExpensesList.filter(
    (e) => e.paidById === hotelManager.id,
  );
  const cashExpensesByKrisanu = round2(
    krisanuHotelExp
      .filter((e) => e.method === 'Cash')
      .reduce((s, e) => s + e.amount, 0),
  );
  const onlineExpensesByKrisanu = round2(
    krisanuHotelExp
      .filter((e) => isOnlineMethod(e.method))
      .reduce((s, e) => s + e.amount, 0),
  );
  const krisanuPaidHotelExpenses = round2(
    krisanuHotelExp.reduce((s, e) => s + e.amount, 0),
  );

  const saptarsiCarExp = carExpensesList.filter(
    (e) => e.paidById === carManager.id,
  );
  const cashExpensesBySaptarsi = round2(
    saptarsiCarExp
      .filter((e) => e.method === 'Cash')
      .reduce((s, e) => s + e.amount, 0),
  );
  const onlineExpensesBySaptarsi = round2(
    saptarsiCarExp
      .filter((e) => isOnlineMethod(e.method))
      .reduce((s, e) => s + e.amount, 0),
  );
  const saptarsiPaidCarExpenses = round2(
    saptarsiCarExp.reduce((s, e) => s + e.amount, 0),
  );

  const krisanuCashBalance = round2(cashReceivedByKrisanu - cashExpensesByKrisanu);
  const krisanuOnlineBalance = round2(
    onlineReceivedByKrisanu - onlineExpensesByKrisanu,
  );
  const krisanuRemainingBalance = round2(
    totalHotelCollected - krisanuPaidHotelExpenses,
  );

  const saptarsiCashBalance = round2(cashReceivedBySaptarsi - cashExpensesBySaptarsi);
  const saptarsiOnlineBalance = round2(
    onlineReceivedBySaptarsi - onlineExpensesBySaptarsi,
  );
  const saptarsiRemainingBalance = round2(
    totalCarCollected - saptarsiPaidCarExpenses,
  );

  const totalCashAvailable = round2(
    totalCashCollected - cashExpensesByKrisanu - cashExpensesBySaptarsi,
  );
  const totalOnlineAvailable = round2(
    totalOnlineCollected - onlineExpensesByKrisanu - onlineExpensesBySaptarsi,
  );
  const remainingPoolBalance = round2(totalAmountCollected - totalActualExpenses);

  // Settlement Math
  const equalSharePerPerson = round2(totalActualExpenses / memberCount);

  const memberSettlements: MemberSettlementRow[] = members.map((member, idx) => {
    const sent = state.transactions
      .filter((t) => t.senderId === member.id)
      .reduce((s, t) => s + t.amount, 0);
    const received = state.transactions
      .filter((t) => t.receiverId === member.id)
      .reduce((s, t) => s + t.amount, 0);
    const outOfPocketExpenses = state.expenses
      .filter((e) => e.paidById === member.id)
      .reduce((s, e) => s + e.amount, 0);

    const netContributed = round2(sent - received + outOfPocketExpenses);
    const actualBalance = round2(netContributed - equalSharePerPerson);

    const ind = individualRows[idx];
    return {
      member,
      netContributed,
      equalShare: equalSharePerPerson,
      actualBalance,
      budgetExpected: totalPerPerson,
      budgetPaid: ind.totalPaid,
      budgetRemaining: ind.totalDue,
      budgetOverpaid: round2(ind.hotelOverpaid + ind.carOverpaid),
      outOfPocketExpenses: round2(outOfPocketExpenses),
    };
  });

  const minimizedActualTransfers = minimizeCashFlow(
    memberSettlements.map((row) => ({
      memberId: row.member.id,
      balance: row.actualBalance,
    })),
  );

  // Budget collection settlement: who owes Krisanu/Saptarsi or needs refund/reimbursement
  const budgetTransfers: SettlementTransfer[] = [];
  for (const row of hotelCollectionRows) {
    if (row.member.id === hotelManager.id) continue;
    if (row.remaining > 0) {
      budgetTransfers.push({
        fromId: row.member.id,
        toId: hotelManager.id,
        amount: row.remaining,
      });
    } else if (row.overpaid > 0) {
      budgetTransfers.push({
        fromId: hotelManager.id,
        toId: row.member.id,
        amount: row.overpaid,
      });
    }
  }
  for (const row of carCollectionRows) {
    if (row.member.id === carManager.id) continue;
    if (row.remaining > 0) {
      budgetTransfers.push({
        fromId: row.member.id,
        toId: carManager.id,
        amount: row.remaining,
      });
    } else if (row.overpaid > 0) {
      budgetTransfers.push({
        fromId: carManager.id,
        toId: row.member.id,
        amount: row.overpaid,
      });
    }
  }
  // Out-of-pocket expenses paid by non-managers in Hotel/Car pools
  for (const exp of state.expenses) {
    if (exp.pool === 'Hotel' && exp.paidById !== hotelManager.id) {
      budgetTransfers.push({
        fromId: hotelManager.id,
        toId: exp.paidById,
        amount: exp.amount,
      });
    } else if (exp.pool === 'Car' && exp.paidById !== carManager.id) {
      budgetTransfers.push({
        fromId: carManager.id,
        toId: exp.paidById,
        amount: exp.amount,
      });
    }
  }
  // Combine net edges per pair for minimized budget transfers
  const netByMember = new Map<string, number>();
  for (const m of members) netByMember.set(m.id, 0);
  for (const tr of budgetTransfers) {
    netByMember.set(tr.fromId, (netByMember.get(tr.fromId) ?? 0) - tr.amount);
    netByMember.set(tr.toId, (netByMember.get(tr.toId) ?? 0) + tr.amount);
  }
  const minimizedBudgetTransfers = minimizeCashFlow(
    members.map((m) => ({
      memberId: m.id,
      balance: round2(netByMember.get(m.id) ?? 0),
    })),
  );

  const isHotelCollectionComplete =
    totalHotelPending === 0 && totalHotelCollected >= totalHotelBudget;
  const isCarCollectionComplete =
    totalCarPending === 0 && totalCarCollected >= totalCarBudget;
  const allExpensesSettled =
    totalActualExpenses > 0 && minimizedActualTransfers.length === 0;

  // Only Saptarsi — Overall Trip Expenses Summary
  const saptarsiPersonal = state.personalExpenses ?? [];
  const personalTotal = round2(saptarsiPersonal.reduce((s, e) => s + e.amount, 0));
  const personalCash = round2(
    saptarsiPersonal.filter((e) => e.method === 'Cash').reduce((s, e) => s + e.amount, 0),
  );
  const personalOnline = round2(
    saptarsiPersonal
      .filter((e) => isOnlineMethod(e.method))
      .reduce((s, e) => s + e.amount, 0),
  );
  const saptarsiInd = individualRows.find((r) => r.member.id === carManager.id)!;
  const saptarsiSettle = memberSettlements.find((s) => s.member.id === carManager.id)!;

  const saptarsiOnly: SaptarsiOnlySummary = {
    member: carManager,
    hotelPaid: saptarsiInd.hotelPaid,
    hotelDue: saptarsiInd.hotelDue,
    carPaid: saptarsiInd.carPaid,
    carDue: saptarsiInd.carDue,
    groupPoolPaid: saptarsiInd.totalPaid,
    groupEqualShare: equalSharePerPerson,
    groupOutOfPocket: saptarsiInd.expensesPaidOutOfPocket,
    groupActualNetBalance: saptarsiSettle.actualBalance,
    personalTotal,
    personalCash,
    personalOnline,
    personalCount: saptarsiPersonal.length,
    overallPlannedCost: round2(totalPerPerson + personalTotal),
    overallActualCost: round2(
      (totalActualExpenses > 0 ? equalSharePerPerson : totalPerPerson) + personalTotal,
    ),
    totalSaptarsiPaidSoFar: round2(saptarsiInd.totalPaid + personalTotal),
  };

  return {
    memberCount,
    hotelManager,
    carManager,
    hotelPerPerson,
    carPerPerson,
    totalPerPerson,
    totalHotelBudget,
    totalCarBudget,
    totalTripBudget,
    hotelCollectionRows,
    carCollectionRows,
    individualRows,
    totalHotelCollected,
    totalHotelPending,
    totalHotelOverpaid,
    isHotelCollectionComplete,
    totalCarCollected,
    totalCarPending,
    totalCarOverpaid,
    isCarCollectionComplete,
    totalAmountCollected,
    totalPendingAmount,
    cashReceivedByKrisanu,
    onlineReceivedByKrisanu,
    cashReceivedBySaptarsi,
    onlineReceivedBySaptarsi,
    totalCashCollected,
    totalOnlineCollected,
    totalHotelExpenses,
    totalCarExpenses,
    totalActualExpenses,
    cashExpensesTotal,
    onlineExpensesTotal,
    cashExpensesByKrisanu,
    onlineExpensesByKrisanu,
    cashExpensesBySaptarsi,
    onlineExpensesBySaptarsi,
    krisanuPaidHotelExpenses,
    saptarsiPaidCarExpenses,
    krisanuCashBalance,
    krisanuOnlineBalance,
    krisanuRemainingBalance,
    saptarsiCashBalance,
    saptarsiOnlineBalance,
    saptarsiRemainingBalance,
    totalCashAvailable,
    totalOnlineAvailable,
    remainingPoolBalance,
    misroutedTransfers,
    equalSharePerPerson,
    memberSettlements,
    minimizedActualTransfers,
    minimizedBudgetTransfers,
    allExpensesSettled,
    saptarsiOnly,
  };
}

/**
 * Adjusts a member's Hotel or Car pool payments to match a target amount edited
 * inline in the Individual Payment Tracking table without double-counting.
 */
export function applyPoolPaymentOverride(
  transactions: Transaction[],
  memberId: string,
  managerId: string,
  pool: 'Hotel' | 'Car',
  targetAmount: number,
  today: string,
  preferredMethod: PaymentMethod = 'Cash',
): Transaction[] {
  const sanitizedTarget = Math.max(0, round2(targetAmount));
  const matching = transactions.filter(
    (t) => t.purpose === pool && t.senderId === memberId && t.receiverId === managerId,
  );
  const currentTotal = round2(matching.reduce((s, t) => s + t.amount, 0));
  const diff = round2(sanitizedTarget - currentTotal);

  if (Math.abs(diff) < 0.01) {
    return transactions;
  }

  if (diff > 0) {
    const newTx: Transaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: memberId,
      receiverId: managerId,
      amount: diff,
      method: matching[matching.length - 1]?.method ?? preferredMethod,
      date: today,
      purpose: pool,
      transactionId: '',
      notes: `${pool} collection update`,
      createdAt: new Date().toISOString(),
    };
    return [...transactions, newTx];
  }

  // Reduce from most recent matching transactions
  let toDeduct = round2(-diff);
  const updatedIds = new Map<string, number | 'delete'>();
  const sortedMatching = [...matching].sort((a, b) =>
    a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0,
  );

  for (const tx of sortedMatching) {
    if (toDeduct <= 0) break;
    if (tx.amount <= toDeduct + 0.005) {
      toDeduct = round2(toDeduct - tx.amount);
      updatedIds.set(tx.id, 'delete');
    } else {
      updatedIds.set(tx.id, round2(tx.amount - toDeduct));
      toDeduct = 0;
    }
  }

  return transactions.flatMap((tx) => {
    const action = updatedIds.get(tx.id);
    if (action === 'delete') return [];
    if (typeof action === 'number') return [{ ...tx, amount: action }];
    return [tx];
  });
}
