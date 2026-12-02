import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { TripState } from '../types';
import { formatINR, round2, type TripSummary } from './calculations';

export type ReportKind =
  | 'hotel-collection'
  | 'car-collection'
  | 'member-wise'
  | 'cash-online'
  | 'pending'
  | 'settlement'
  | 'saptarsi-only'
  | 'all';

export interface ReportTableData {
  key: Exclude<ReportKind, 'all'>;
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  summaryLines?: string[];
}

export function buildReportData(
  kind: Exclude<ReportKind, 'all'>,
  state: TripState,
  summary: TripSummary,
): ReportTableData {
  const memberMap = new Map(state.members.map((m) => [m.id, m.name]));

  switch (kind) {
    case 'hotel-collection':
      return {
        key: 'hotel-collection',
        title: `Hotel Collection Report (${summary.hotelManager.name})`,
        subtitle: `Budget: ${formatINR(summary.totalHotelBudget)} (${summary.hotelPerPerson ? formatINR(summary.hotelPerPerson) : '₹3,000'}/person × ${summary.memberCount})`,
        headers: ['Member', 'Required (₹)', 'Paid (₹)', 'Remaining (₹)', 'Method', 'Date', 'Status'],
        rows: [
          ...summary.hotelCollectionRows.map((r) => [
            r.member.name,
            formatINR(r.required),
            formatINR(r.paid),
            formatINR(r.remaining),
            r.method ?? '—',
            r.lastDate ?? '—',
            r.status,
          ]),
          [
            'TOTAL',
            formatINR(summary.totalHotelBudget),
            formatINR(summary.totalHotelCollected),
            formatINR(summary.totalHotelPending),
            `Cash ${formatINR(summary.cashReceivedByKrisanu)} / Online ${formatINR(summary.onlineReceivedByKrisanu)}`,
            '',
            summary.isHotelCollectionComplete ? 'Complete' : 'Pending',
          ],
        ],
      };

    case 'car-collection':
      return {
        key: 'car-collection',
        title: `Car Collection Report (${summary.carManager.name})`,
        subtitle: `Budget: ${formatINR(summary.totalCarBudget)} (${formatINR(summary.carPerPerson)}/person × ${summary.memberCount})`,
        headers: ['Member', 'Required (₹)', 'Paid (₹)', 'Remaining (₹)', 'Method', 'Date', 'Status'],
        rows: [
          ...summary.carCollectionRows.map((r) => [
            r.member.name,
            formatINR(r.required),
            formatINR(r.paid),
            formatINR(r.remaining),
            r.method ?? '—',
            r.lastDate ?? '—',
            r.status,
          ]),
          [
            'TOTAL',
            formatINR(summary.totalCarBudget),
            formatINR(summary.totalCarCollected),
            formatINR(summary.totalCarPending),
            `Cash ${formatINR(summary.cashReceivedBySaptarsi)} / Online ${formatINR(summary.onlineReceivedBySaptarsi)}`,
            '',
            summary.isCarCollectionComplete ? 'Complete' : 'Pending',
          ],
        ],
      };

    case 'member-wise':
      return {
        key: 'member-wise',
        title: 'Member-wise Payment Report',
        subtitle: `Expected Per Person: ${formatINR(summary.totalPerPerson)} | Total Trip Budget: ${formatINR(summary.totalTripBudget)}`,
        headers: [
          'Member',
          'Hotel Paid',
          'Hotel Due',
          'Car Paid',
          'Car Due',
          'Total Paid',
          'Total Due',
          'Status',
        ],
        rows: [
          ...summary.individualRows.map((r) => [
            r.member.name,
            formatINR(r.hotelPaid),
            formatINR(r.hotelDue),
            formatINR(r.carPaid),
            formatINR(r.carDue),
            formatINR(r.totalPaid),
            formatINR(r.totalDue),
            r.overallStatus,
          ]),
          [
            'GROUP TOTAL',
            formatINR(summary.totalHotelCollected),
            formatINR(summary.totalHotelPending),
            formatINR(summary.totalCarCollected),
            formatINR(summary.totalCarPending),
            formatINR(summary.totalAmountCollected),
            formatINR(summary.totalPendingAmount),
            '',
          ],
        ],
      };

    case 'cash-online':
      return {
        key: 'cash-online',
        title: 'Cash and Online Payment Report',
        subtitle: 'Breakdown of Cash vs Online (UPI + Bank) collections, expenses, and balances',
        headers: ['Metric', 'Amount (₹)', 'Notes'],
        rows: [
          [
            `Total Cash Received by ${summary.hotelManager.name} (Hotel)`,
            formatINR(summary.cashReceivedByKrisanu),
            `Remaining cash with ${summary.hotelManager.name}: ${formatINR(summary.krisanuCashBalance)}`,
          ],
          [
            `Total Online Received by ${summary.hotelManager.name} (Hotel)`,
            formatINR(summary.onlineReceivedByKrisanu),
            `Remaining online with ${summary.hotelManager.name}: ${formatINR(summary.krisanuOnlineBalance)}`,
          ],
          [
            `Total Cash Received by ${summary.carManager.name} (Car)`,
            formatINR(summary.cashReceivedBySaptarsi),
            `Remaining cash with ${summary.carManager.name}: ${formatINR(summary.saptarsiCashBalance)}`,
          ],
          [
            `Total Online Received by ${summary.carManager.name} (Car)`,
            formatINR(summary.onlineReceivedBySaptarsi),
            `Remaining online with ${summary.carManager.name}: ${formatINR(summary.saptarsiOnlineBalance)}`,
          ],
          [
            'Total Cash Collected',
            formatINR(summary.totalCashCollected),
            `Cash spent by managers: ${formatINR(summary.cashExpensesByKrisanu + summary.cashExpensesBySaptarsi)}`,
          ],
          [
            'Total Cash Available',
            formatINR(summary.totalCashAvailable),
            'Cash in hand across managers',
          ],
          [
            'Total Online Payments Collected',
            formatINR(summary.totalOnlineCollected),
            `Remaining online balance: ${formatINR(summary.totalOnlineAvailable)}`,
          ],
          [
            'Total Pending Collections',
            formatINR(summary.totalPendingAmount),
            `Hotel ${formatINR(summary.totalHotelPending)} + Car ${formatINR(summary.totalCarPending)}`,
          ],
        ],
      };

    case 'pending':
      return {
        key: 'pending',
        title: 'Pending Payment Report',
        subtitle: `Total Pending Group Collections: ${formatINR(summary.totalPendingAmount)}`,
        headers: ['Member', 'Hotel Due', 'Car Due', 'Total Due', 'Hotel Status', 'Car Status'],
        rows: summary.individualRows
          .filter((r) => r.totalDue > 0)
          .map((r) => [
            r.member.name,
            formatINR(r.hotelDue),
            formatINR(r.carDue),
            formatINR(r.totalDue),
            r.hotelStatus,
            r.carStatus,
          ]),
        summaryLines:
          summary.totalPendingAmount === 0
            ? [`All ${summary.memberCount} members have paid their full ${formatINR(summary.totalPerPerson)} contributions!`]
            : undefined,
      };

    case 'settlement': {
      const rows: (string | number)[][] = summary.memberSettlements.map((s) => [
        s.member.name,
        formatINR(s.budgetPaid),
        formatINR(s.outOfPocketExpenses),
        formatINR(s.netContributed, true),
        formatINR(s.equalShare, true),
        s.actualBalance > 0.5
          ? `Receive ${formatINR(s.actualBalance, true)}`
          : s.actualBalance < -0.5
            ? `Pay ${formatINR(-s.actualBalance, true)}`
            : 'Settled',
      ]);

      if (summary.minimizedActualTransfers.length > 0) {
        rows.push(['---', '---', '---', '---', '---', '---']);
        rows.push(['MINIMUM SETTLEMENT TRANSFERS', 'From', 'To', 'Amount', '', '']);
        for (const tr of summary.minimizedActualTransfers) {
          rows.push([
            'Transfer',
            memberMap.get(tr.fromId) ?? tr.fromId,
            memberMap.get(tr.toId) ?? tr.toId,
            formatINR(round2(tr.amount), true),
            '',
            'Action Required',
          ]);
        }
      }

      return {
        key: 'settlement',
        title: 'Final Trip Settlement Report',
        subtitle: `Actual Expenses: ${formatINR(summary.totalActualExpenses)} | Equal Share/Person: ${formatINR(summary.equalSharePerPerson, true)}`,
        headers: [
          'Member',
          'Pool Paid',
          'Out-of-Pocket Exp',
          'Net Contributed',
          'Equal Share (÷7)',
          'Settlement Status',
        ],
        rows,
      };
    }

    case 'saptarsi-only': {
      const s = summary.saptarsiOnly;
      const personal = state.personalExpenses ?? [];
      const rows: (string | number)[][] = [
        ['Hotel Paid (to ' + summary.hotelManager.name + ')', formatINR(s.hotelPaid), `Required ${formatINR(summary.hotelPerPerson)} • Due ${formatINR(s.hotelDue)}`],
        ['Car Paid (to ' + summary.carManager.name + ')', formatINR(s.carPaid), `Required ${formatINR(summary.carPerPerson)} • Due ${formatINR(s.carDue)}`],
        ['Personal-Only Expenses Total', formatINR(s.personalTotal), `Cash ${formatINR(s.personalCash)} • Online ${formatINR(s.personalOnline)}`],
        [`${s.member.name} Paid So Far (Pool + Personal)`, formatINR(s.totalSaptarsiPaidSoFar), ''],
        [`Planned Overall Cost (${formatINR(summary.totalPerPerson)} + Personal)`, formatINR(s.overallPlannedCost), ''],
        [`Actual Split Overall Cost (${formatINR(s.groupEqualShare, true)} + Personal)`, formatINR(s.overallActualCost, true), ''],
      ];
      if (personal.length > 0) {
        rows.push(['---', '---', '---']);
        rows.push(['PERSONAL EXPENSE ITEM', 'Amount (₹)', 'Category / Method / Date']);
        for (const p of personal) {
          rows.push([p.name, formatINR(p.amount), `${p.category} • ${p.method} • ${p.date}`]);
        }
      }
      return {
        key: 'saptarsi-only',
        title: `Only ${s.member.name} — Overall Trip Expenses Report`,
        subtitle: `Covers ${s.member.name}'s Hotel + Car share and Personal-only trip spend`,
        headers: ['Item', 'Amount (₹)', 'Details'],
        rows,
      };
    }
  }
}

const ALL_KINDS: Exclude<ReportKind, 'all'>[] = [
  'hotel-collection',
  'car-collection',
  'member-wise',
  'cash-online',
  'pending',
  'settlement',
  'saptarsi-only',
];

let cachedFontBase64: string | null = null;

async function loadUnicodeFontBase64(): Promise<string | null> {
  if (cachedFontBase64) return cachedFontBase64;
  try {
    const res = await fetch('/fonts/NotoSans-Regular.ttf');
    if (!res.ok) return null;
    const buffer = await res.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    cachedFontBase64 = btoa(binary);
    return cachedFontBase64;
  } catch {
    return null;
  }
}

export async function exportReportToPDF(
  kind: ReportKind,
  state: TripState,
  summary: TripSummary,
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const fontBase64 = await loadUnicodeFontBase64();
  let fontName = 'helvetica';

  if (fontBase64) {
    doc.addFileToVFS('NotoSans-Regular.ttf', fontBase64);
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal');
    doc.setFont('NotoSans', 'normal');
    fontName = 'NotoSans';
  }

  const sanitize = (val: string | number) => {
    const s = String(val);
    return fontName === 'NotoSans' ? s : s.replace(/₹/g, 'Rs. ');
  };

  const kinds = kind === 'all' ? ALL_KINDS : [kind];
  const dateStr = new Date().toLocaleDateString('en-IN');

  kinds.forEach((k, index) => {
    if (index > 0) doc.addPage();
    const report = buildReportData(k, state, summary);

    doc.setFont(fontName, 'normal');
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text(sanitize(`${state.config.tripName} — ${report.title}`), 40, 44);

    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(sanitize(`${report.subtitle} • Generated on ${dateStr}`), 40, 62);

    const bodyRows =
      report.rows.length > 0
        ? report.rows.map((r) => r.map(sanitize))
        : [[sanitize(report.summaryLines?.[0] ?? 'No records available')]];

    autoTable(doc, {
      startY: 78,
      head: [report.headers.map(sanitize)],
      body: bodyRows,
      styles: {
        font: fontName,
        fontSize: 8.5,
        cellPadding: 5,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        font: fontName,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      margin: { left: 40, right: 40 },
    });
  });

  const filename =
    kind === 'all'
      ? `friends-trip-complete-reports-${new Date().toISOString().slice(0, 10)}.pdf`
      : `friends-trip-${kind}-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
}

export function exportReportToExcel(
  kind: ReportKind,
  state: TripState,
  summary: TripSummary,
): void {
  const wb = XLSX.utils.book_new();
  const kinds = kind === 'all' ? ALL_KINDS : [kind];

  const sheetNames: Record<Exclude<ReportKind, 'all'>, string> = {
    'hotel-collection': 'Hotel Collection',
    'car-collection': 'Car Collection',
    'member-wise': 'Member Payments',
    'cash-online': 'Cash & Online',
    pending: 'Pending Payments',
    settlement: 'Final Settlement',
    'saptarsi-only': 'Only Saptarsi',
  };

  for (const k of kinds) {
    const report = buildReportData(k, state, summary);
    const aoa: (string | number)[][] = [
      [report.title],
      [report.subtitle],
      [],
      report.headers,
      ...(report.rows.length > 0
        ? report.rows
        : [[report.summaryLines?.[0] ?? 'No pending payments']]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = report.headers.map(() => ({ wch: 20 }));
    XLSX.utils.book_append_sheet(wb, ws, sheetNames[k]);
  }

  const filename =
    kind === 'all'
      ? `friends-trip-complete-reports-${new Date().toISOString().slice(0, 10)}.xlsx`
      : `friends-trip-${kind}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, filename);
}
