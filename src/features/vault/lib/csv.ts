/** RFC 4180 reader: quotes, escaped quotes and line breaks inside quotes. Picks comma, semicolon or tab by itself. */
export function readCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const count = (c: string) => src.slice(0, 5000).split(c).length;
  const sep = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  // Spaces inside quotes are part of the value, which matters for passwords
  let keep = false;
  const push = () => {
    row.push(keep ? cell : cell.trim());
    cell = "";
    keep = false;
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      }
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = keep = true;
      cell = "";
    } else if (c === sep) push();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      push();
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += c;
  }
  push();
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

/** Quotes only where the format needs it, so other password managers read the values back exactly. */
export const writeCsv = (rows: string[][]) =>
  rows.map((r) => r.map((c) => (/[",\r\n]|^\s|\s$/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\r\n");
