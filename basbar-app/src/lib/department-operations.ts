import { isValidIsoDate } from "./tcmb-fx.ts";

export type DepartmentCode = "STE" | "IK" | "HUK" | "BT";

export const DEPARTMENTS: Readonly<Record<DepartmentCode, {
  label: string;
  kinds: Readonly<Record<string, string>>;
}>> = {
  STE: {
    label: "Site Yönetimi",
    kinds: { maintenance: "Bakım", inspection: "Denetim", resident_request: "Sakin talebi" },
  },
  IK: {
    label: "Personel Yönetimi",
    kinds: { onboarding: "İşe giriş", leave: "İzin", training: "Eğitim" },
  },
  HUK: {
    label: "Hukuk ve Sözleşmeler",
    kinds: { contract: "Sözleşme", litigation: "Dava", compliance: "Mevzuat takibi" },
  },
  BT: {
    label: "Bilgi Teknolojileri",
    kinds: { incident: "Olay", access_review: "Erişim incelemesi", maintenance: "Bakım" },
  },
};

export const STATUS_LABELS = {
  open: "Açık",
  in_progress: "Devam ediyor",
  closed: "Kapalı",
  cancelled: "İptal edildi",
} as const;

export type OperationStatus = keyof typeof STATUS_LABELS;

const STATUS_TRANSITIONS: Readonly<Record<OperationStatus, readonly OperationStatus[]>> = {
  open: ["in_progress", "closed", "cancelled"],
  in_progress: ["closed", "cancelled"],
  closed: [],
  cancelled: [],
};

export type OperationAgendaItem = {
  id: string;
  company_id: string;
  department_code: DepartmentCode;
  kind: string;
  title: string;
  reference: string;
  due_date: string | null;
  status: OperationStatus;
};

export type DepartmentOperation = OperationAgendaItem & {
  details: string;
  version: number;
  created_at: string;
  updated_at: string;
  created_by: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const MAX_ROWS_PER_PAGE = 500;

export function isOperationsDepartment(value: unknown): value is DepartmentCode {
  return typeof value === "string" && Object.hasOwn(DEPARTMENTS, value);
}

function isOperationStatus(value: unknown): value is OperationStatus {
  return typeof value === "string" && Object.hasOwn(STATUS_LABELS, value);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && !value.startsWith("0000-") && isValidIsoDate(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && TIMESTAMP.test(value) && isDate(value.slice(0, 10)) &&
    Number.isFinite(Date.parse(value));
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isText(value: unknown, maxLength: number, required = true): value is string {
  return typeof value === "string" && (!required || value.trim().length > 0) &&
    [...value].length <= maxLength;
}

function readAgendaItem(row: Record<string, unknown>, companyId: string): OperationAgendaItem | null {
  const { id, company_id, department_code, kind, title, reference, due_date, status } = row;
  if (!isUuid(id) || company_id !== companyId || !isOperationsDepartment(department_code) ||
      typeof kind !== "string" || !Object.hasOwn(DEPARTMENTS[department_code].kinds, kind) ||
      !isText(title, 160) || !isText(reference, 120) || (due_date !== null && !isDate(due_date)) ||
      !isOperationStatus(status)) return null;

  return { id, company_id, department_code, kind, title, reference, due_date, status };
}

function parsePage<T extends OperationAgendaItem>(
  value: unknown,
  companyId: string,
  read: (row: Record<string, unknown>) => T | null,
): T[] | null {
  if (!isUuid(companyId) || !Array.isArray(value) || value.length > MAX_ROWS_PER_PAGE) return null;

  const rows: T[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    if (row === null || typeof row !== "object" || Array.isArray(row)) return null;
    const parsed = read(row);
    if (!parsed || seen.has(parsed.id.toLowerCase())) return null;
    seen.add(parsed.id.toLowerCase());
    rows.push(parsed);
  }
  return rows;
}

/** Reject an entire page if it contains an invalid or foreign row. RLS still authorizes reads. */
export function parseDepartmentOperations(
  value: unknown,
  companyId: string,
  departmentCode?: DepartmentCode,
): DepartmentOperation[] | null {
  if (departmentCode !== undefined && !isOperationsDepartment(departmentCode)) return null;

  return parsePage(value, companyId, (row) => {
    const agendaItem = readAgendaItem(row, companyId);
    const { details, version, created_at, updated_at, created_by } = row;
    if (!agendaItem || (departmentCode !== undefined && agendaItem.department_code !== departmentCode) ||
        !isText(details, 1200, false) || typeof version !== "number" ||
        !Number.isSafeInteger(version) || version < 1 || !isTimestamp(created_at) ||
        !isTimestamp(updated_at) || (created_by !== null && !isUuid(created_by))) return null;

    return { ...agendaItem, details, version, created_at, updated_at, created_by };
  });
}

export function parseOperationAgendaItems(value: unknown, companyId: string): OperationAgendaItem[] | null {
  return parsePage(value, companyId, (row) => readAgendaItem(row, companyId));
}

export function nextOperationStatuses(status: OperationStatus): readonly OperationStatus[] {
  return STATUS_TRANSITIONS[status];
}

const istanbulCalendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayIstanbul(now = new Date()): string {
  return istanbulCalendar.format(now);
}

export function addOperationDays(date: string, days: number): string {
  if (!isDate(date) || !Number.isSafeInteger(days)) throw new RangeError("Geçersiz takvim aralığı.");
  const time = Date.parse(date + "T00:00:00Z") + days * 86_400_000;
  const result = new Date(time).toISOString().slice(0, 10);
  if (!isDate(result)) throw new RangeError("Takvim aralığı desteklenen yılların dışında.");
  return result;
}

export function operationDeadline(
  { due_date, status }: Pick<OperationAgendaItem, "due_date" | "status">,
  today: string,
  horizonDays = 30,
): "overdue" | "today" | "upcoming" | null {
  if ((status !== "open" && status !== "in_progress") || !isDate(due_date) || !isDate(today) ||
      !Number.isSafeInteger(horizonDays) || horizonDays < 0) return null;
  if (due_date < today) return "overdue";
  if (due_date === today) return "today";
  const daysUntilDue = (Date.parse(due_date) - Date.parse(today)) / 86_400_000;
  return daysUntilDue <= horizonDays ? "upcoming" : null;
}
