const COLUMN_LABELS = ["date", "description", "debit", "credit", "balance"];
const DATE_PATTERN = /^\d{2}\/\d{2}\/\d{4}$/;
const MONEY_PATTERN = /^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/;

function normalizeDate(value) {
  if (!DATE_PATTERN.test(value)) return null;

  const [day, month, year] = value.split("/");
  const date = `${year}-${month}-${day}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return null;
  }
  return date;
}

function normalizeMoney(value) {
  return MONEY_PATTERN.test(value) ? value.replaceAll(",", "") : null;
}

function lineText(line) {
  return line.map(({ text }) => text).join(" ");
}

function getColumns(line) {
  if (line.length !== COLUMN_LABELS.length) return null;
  if (!line.every(({ text }, index) => text.toLowerCase() === COLUMN_LABELS[index])) {
    return null;
  }
  return line.map(({ x }) => x - 5);
}

function readCells(line, columns) {
  const cells = columns.map(() => []);
  for (const { x, text } of line) {
    const index = columns.findLastIndex((start) => x >= start);
    cells[Math.max(0, index)].push(text);
  }
  return cells.map((parts) => parts.join(" "));
}

function parseTransaction(cells) {
  const [rawDate, description, rawDebit, rawCredit, rawBalance] = cells;
  const date = normalizeDate(rawDate);
  const amount = normalizeMoney(rawDebit || rawCredit);
  const balance = normalizeMoney(rawBalance);

  if (!date || !description || !amount || !balance || (rawDebit && rawCredit)) {
    return null;
  }

  return { date, description, amount, direction: rawDebit ? "debit" : "credit", balance };
}

export function parseStatement(pages) {
  const firstPage = pages[0] ?? [];
  const heading = firstPage.map(lineText);
  if (!heading.includes("Ledger Sample Bank") || !heading.includes("Account statement")) {
    return null;
  }

  const periodLine = heading.find((line) => line.startsWith("Statement period:"));
  const periodMatch = periodLine?.match(/^Statement period: (\S+) to (\S+)$/);
  const from = normalizeDate(periodMatch?.[1] ?? "");
  const to = normalizeDate(periodMatch?.[2] ?? "");
  const issues = [];
  const transactions = [];

  if (!from || !to || from > to) {
    issues.push("The statement period is missing or invalid.");
  }

  for (const [pageIndex, lines] of pages.entries()) {
    const page = pageIndex + 1;
    const tableStart = lines.findIndex((line) => getColumns(line));
    if (tableStart === -1) {
      issues.push(`Page ${page}: the transaction table could not be found.`);
      continue;
    }

    const columns = getColumns(lines[tableStart]);
    for (const [index, line] of lines.slice(tableStart + 1).entries()) {
      if (/^(?:Closing balance:|Page \d+ of \d+$)/.test(lineText(line))) break;

      const transaction = parseTransaction(readCells(line, columns));
      if (!transaction) {
        issues.push(`Page ${page}, table row ${index + 1}: the transaction could not be read.`);
        continue;
      }
      if (from && to && (transaction.date < from || transaction.date > to)) {
        issues.push(`Page ${page}, table row ${index + 1}: the date is outside the statement period.`);
      }
      transactions.push(transaction);
    }
  }

  if (!transactions.length) issues.push("No transactions were found in the statement.");

  return {
    issuer: "Ledger Sample Bank",
    statementType: "bank_account",
    currency: "INR",
    period: { from, to },
    transactions,
    issues,
  };
}
