// Aile finansı: ekstre yükleme dönemleri için saf, veri değiştirmeyen kurallar.
// Tarihler YYYY-MM-DD; takvim ayı ve takvim çeyreği esas alınır.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseDay(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw new Error("Tarih YYYY-MM-DD biçiminde olmalı.");
  }
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Geçersiz takvim tarihi.");
  }
  return date;
}

function monthEnd(year, monthIndex) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).toISOString().slice(0, 10);
}

export function statementPeriod(day, cadence) {
  const date = parseDay(day);
  if (cadence !== "monthly" && cadence !== "quarterly") {
    throw new Error("Ekstre sıklığı monthly veya quarterly olmalı.");
  }
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const firstMonth = cadence === "quarterly" ? Math.floor(month / 3) * 3 : month;
  const lastMonth = cadence === "quarterly" ? firstMonth + 2 : firstMonth;
  const start = `${year}-${String(firstMonth + 1).padStart(2, "0")}-01`;
  const end = monthEnd(year, lastMonth);
  return { cadence, start, end };
}

export function previousStatementPeriod(day, cadence) {
  const current = statementPeriod(day, cadence);
  const previousDay = new Date(parseDay(current.start).getTime() - 86400000);
  return statementPeriod(previousDay.toISOString().slice(0, 10), cadence);
}

// Yalnızca tam kapanmış son dönem istenir; henüz bitmemiş döneme uyarı verilmez.
// uploadedPeriods kullanıcı ve hesap kapsamından yetki kontrollü alınmış dönemler olmalı.
export function statementUploadStatus({ today, cadence, uploadedPeriods = [], graceDays = 0 }) {
  parseDay(today);
  if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 90) {
    throw new Error("Geçersiz tolerans günü.");
  }
  const expected = previousStatementPeriod(today, cadence);
  const due = new Date(parseDay(expected.end).getTime() + graceDays * 86400000);
  const dueDate = due.toISOString().slice(0, 10);
  const uploaded = uploadedPeriods.some(
    (p) => p?.start === expected.start && p?.end === expected.end
  );
  return {
    expected,
    dueDate,
    uploaded,
    overdue: !uploaded && today > dueDate,
  };
}
