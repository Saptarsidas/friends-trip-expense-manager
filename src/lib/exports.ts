import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import type { TripState } from '../types';
import type { TripSummary } from './calculations';
import {
  ALL_REPORT_KINDS,
  buildReportData,
  type ReportKind,
} from './reportData';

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

  const kinds = kind === 'all' ? ALL_REPORT_KINDS : [kind];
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
  const kinds = kind === 'all' ? ALL_REPORT_KINDS : [kind];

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
