import type {
  CarExpenseCategory,
  HotelExpenseCategory,
  PersonalExpenseCategory,
  TripState,
} from '../types';

export const HOTEL_CATEGORIES: HotelExpenseCategory[] = [
  'Hotel booking',
  'Room charges',
  'Additional hotel charges',
];

export const CAR_CATEGORIES: CarExpenseCategory[] = [
  'Vehicle booking',
  'Driver charges',
  'Fuel',
  'Parking',
  'Toll charges',
  'Other transport expenses',
];

export const PERSONAL_CATEGORIES: PersonalExpenseCategory[] = [
  'Food & Drinks',
  'Shopping',
  'Sightseeing & Tickets',
  'Local Transport',
  'Other Personal',
];

export function getTodayISO(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function createInitialState(): TripState {
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    config: {
      tripName: 'FRIENDS TRIP EXPENSE MANAGER',
      hotelManagerId: 'm3', // Krisanu
      carManagerId: 'm1',   // Saptarsi
      hotelDurationDays: 3,
      hotelPerPerson: 3000,
      carDurationDays: 4,
      carPerPerson: 2000,
    },
    members: [
      { id: 'm1', name: 'Saptarsi (Me)', sortOrder: 1 },
      { id: 'm2', name: 'Ankan', sortOrder: 2 },
      { id: 'm3', name: 'Krisanu', sortOrder: 3 },
      { id: 'm4', name: 'Aman', sortOrder: 4 },
      { id: 'm5', name: 'Sagnik', sortOrder: 5 },
      { id: 'm6', name: 'Arnab', sortOrder: 6 },
      { id: 'm7', name: 'Akash', sortOrder: 7 },
    ],
    transactions: [],
    expenses: [],
    personalExpenses: [],
  };
}

export function createDemoState(): TripState {
  const base = createInitialState();
  const today = getTodayISO();
  return {
    ...base,
    updatedAt: new Date().toISOString(),
    transactions: [
      {
        id: 'tx-demo-1',
        senderId: 'm2', // Ankan
        receiverId: 'm3', // Krisanu
        amount: 2000,
        method: 'Cash',
        date: today,
        purpose: 'Hotel',
        transactionId: '',
        notes: 'Ankan gives ₹2,000 cash to Krisanu',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'tx-demo-2',
        senderId: 'm4', // Aman
        receiverId: 'm1', // Saptarsi
        amount: 1500,
        method: 'UPI',
        date: today,
        purpose: 'Car',
        transactionId: 'UPI409821773',
        notes: 'Aman sends ₹1,500 through UPI to Saptarsi',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'tx-demo-3',
        senderId: 'm5', // Sagnik
        receiverId: 'm1', // Saptarsi
        amount: 1000,
        method: 'Cash',
        date: today,
        purpose: 'Car',
        transactionId: '',
        notes: 'Sagnik gives ₹1,000 cash to Saptarsi',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'tx-demo-4',
        senderId: 'm6', // Arnab
        receiverId: 'm3', // Krisanu
        amount: 3000,
        method: 'Bank',
        date: today,
        purpose: 'Hotel',
        transactionId: 'NEFT88219044',
        notes: 'Arnab sends ₹3,000 online to Krisanu (Hotel full paid)',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'tx-demo-5',
        senderId: 'm3', // Krisanu
        receiverId: 'm3', // Krisanu
        amount: 3000,
        method: 'Cash',
        date: today,
        purpose: 'Hotel',
        transactionId: '',
        notes: 'Krisanu self-contribution to Hotel pool',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'tx-demo-6',
        senderId: 'm1', // Saptarsi
        receiverId: 'm1', // Saptarsi
        amount: 2000,
        method: 'UPI',
        date: today,
        purpose: 'Car',
        transactionId: 'SELF-CAR-01',
        notes: 'Saptarsi self-contribution to Car pool',
        createdAt: new Date().toISOString(),
      },
    ],
    expenses: [
      {
        id: 'exp-demo-1',
        name: 'Resort Advance Booking',
        amount: 6000,
        paidById: 'm3', // Krisanu
        pool: 'Hotel',
        category: 'Hotel booking',
        date: today,
        method: 'UPI',
        description: 'Advance paid for 3 days hotel stay',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'exp-demo-2',
        name: 'Innova Crysta Advance',
        amount: 3000,
        paidById: 'm1', // Saptarsi
        pool: 'Car',
        category: 'Vehicle booking',
        date: today,
        method: 'UPI',
        description: '4-day trip vehicle reservation advance',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'exp-demo-3',
        name: 'Highway Fuel Refill',
        amount: 1500,
        paidById: 'm1', // Saptarsi
        pool: 'Car',
        category: 'Fuel',
        date: today,
        method: 'Cash',
        description: 'Diesel tank fill-up',
        createdAt: new Date().toISOString(),
      },
    ],
    personalExpenses: [
      {
        id: 'pexp-demo-1',
        name: 'Personal Meals & Coffee',
        amount: 850,
        category: 'Food & Drinks',
        date: today,
        method: 'UPI',
        notes: 'Only Saptarsi personal food spend',
        createdAt: new Date().toISOString(),
      },
    ],
  };
}
