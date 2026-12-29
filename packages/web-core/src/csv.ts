export type CsvCell = string | number | null | undefined;

// A spreadsheet runs text that starts with one of these as a formula, and a listing's title is text someone typed.
const FORMULA = /^[=+\-@\t\r]/;

function cell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const text = FORMULA.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Saves a file the app already holds. */
export function downloadFile(name: string, file: Blob) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Some browsers start reading the file only after the click has returned.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Rows as CSV (RFC 4180). The byte order mark makes Excel read it as UTF-8. */
export const csv = (rows: CsvCell[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

export function downloadCsv(name: string, rows: CsvCell[][]) {
  downloadFile(name, new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }));
}
