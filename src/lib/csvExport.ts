import { maskPhoneNumber } from './roleDefinitions';

export interface CsvComplaintRow {
  ticket_number: string;
  status: string;
  description: string;
  citizen_name?: string | null;
  citizen_phone?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  deadline_at?: string | null;
  sla_paused?: boolean | null;
  rework_count?: number | null;
  closed_at?: string | null;
  department?: { name?: string | null } | null;
  ward?: { ward_number?: number | null; name?: string | null } | null;
  assignee?: { full_name?: string | null } | null;
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Escapes one CSV cell per RFC-4180 and neutralizes spreadsheet formula injection.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (FORMULA_PREFIX_RE.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildComplaintsCsv(
  rows: CsvComplaintRow[],
  options: { maskPhones?: boolean } = {},
): string {
  const headers = [
    'Ticket Number',
    'Status',
    'Department',
    'Ward',
    'Citizen Name',
    'Citizen Phone',
    'Assigned Officer',
    'Address',
    'Latitude',
    'Longitude',
    'Description',
    'SLA Deadline',
    'SLA Paused',
    'Rework Count',
    'Created At',
    'Closed At',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const wardLabel = row.ward?.ward_number
      ? `Ward ${row.ward.ward_number}${row.ward.name ? ` · ${row.ward.name}` : ''}`
      : '';
    const phone = options.maskPhones
      ? maskPhoneNumber(row.citizen_phone ?? null)
      : row.citizen_phone ?? '';

    const cells = [
      row.ticket_number,
      row.status,
      row.department?.name ?? '',
      wardLabel,
      row.citizen_name ?? '',
      phone,
      row.assignee?.full_name ?? '',
      row.address ?? '',
      row.latitude ?? '',
      row.longitude ?? '',
      row.description ?? '',
      row.deadline_at ?? '',
      row.sla_paused ? 'Paused' : 'Active',
      row.rework_count ?? 0,
      row.created_at ?? '',
      row.closed_at ?? '',
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
