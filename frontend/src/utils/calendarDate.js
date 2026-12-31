const calendarDateFormat = new Intl.DateTimeFormat("sr-Latn", {
  dateStyle: "long",
  timeZone: "UTC",
});

export function calendarDateKey(value) {
  const dateText = value instanceof Date ? value.toISOString() : String(value || "");
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateText);
  if (!match) return "";
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return "";
  return `${yearText}-${monthText}-${dayText}`;
}

export function formatCalendarDate(value) {
  const key = calendarDateKey(value);
  return key ? calendarDateFormat.format(new Date(`${key}T00:00:00.000Z`)) : "Datum nije dostupan";
}
