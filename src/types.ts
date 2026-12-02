export type PaymentMethod = 'Cash' | 'UPI' | 'Bank';
export type TransferPurpose = 'Hotel' | 'Car' | 'Other';
export type ExpensePool = 'Hotel' | 'Car';

export type HotelExpenseCategory =
  | 'Hotel booking'
  | 'Room charges'
  | 'Additional hotel charges';

export type CarExpenseCategory =
  | 'Vehicle booking'
  | 'Driver charges'
  | 'Fuel'
  | 'Parking'
  | 'Toll charges'
  | 'Other transport expenses';

export type ExpenseCategory = HotelExpenseCategory | CarExpenseCategory;

export type PersonalExpenseCategory =
  | 'Food & Drinks'
  | 'Shopping'
  | 'Sightseeing & Tickets'
  | 'Local Transport'
  | 'Other Personal';

export type PaymentStatus = 'Paid' | 'Partially Paid' | 'Pending';

export interface Member {
  id: string;
  name: string;
  sortOrder: number;
}

export interface TripConfig {
  tripName: string;
  hotelManagerId: string;
  carManagerId: string;
  hotelDurationDays: number;
  hotelPerPerson: number;
  carDurationDays: number;
  carPerPerson: number;
}

export interface Transaction {
  id: string;
  senderId: string;
  receiverId: string;
  amount: number;
  method: PaymentMethod;
  date: string; // YYYY-MM-DD
  purpose: TransferPurpose;
  transactionId?: string;
  notes?: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  name: string;
  amount: number;
  paidById: string;
  pool: ExpensePool;
  category: ExpenseCategory;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  description?: string;
  createdAt: string;
}

export interface PersonalExpense {
  id: string;
  name: string;
  amount: number;
  category: PersonalExpenseCategory;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  notes?: string;
  createdAt: string;
}

export interface TripState {
  version: number;
  updatedAt: string;
  lastEditedBy?: string;
  config: TripConfig;
  members: Member[];
  transactions: Transaction[];
  expenses: Expense[];
  personalExpenses?: PersonalExpense[];
}
