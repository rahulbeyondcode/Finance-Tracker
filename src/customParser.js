import sandboxHtml from "./parserSandbox.html?raw";
import workerSource from "./parserWorker.js?raw";

export const CUSTOM_PARSER_ENTRY = "parseStatement(pages)";

export function cleanParserCode(input) {
  return input.trim().replace(/^```(?:javascript|js)?[ \t]*\r?\n/i, "").replace(/\n```\s*$/, "").trim();
}

export function runCustomParser(code, pages) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement("iframe");
    const { port1, port2 } = new MessageChannel();
    // An opaque origin isolates browser storage; the frame's CSP also applies to its blob worker.
    frame.setAttribute("sandbox", "allow-scripts");
    frame.hidden = true;
    frame.srcdoc = sandboxHtml;

    function finish({ result, error }) {
      window.clearTimeout(timeout);
      port1.close();
      frame.remove();
      if (error) reject(new Error(error));
      else resolve(result);
    }

    const timeout = window.setTimeout(() => finish({ error: "The parser timed out." }), 5_000);
    port1.onmessage = ({ data }) => finish(data);
    port1.onmessageerror = () => finish({ error: "The parser returned unreadable data." });
    frame.addEventListener("load", () => {
      frame.contentWindow.postMessage({ workerSource, code, pages }, "*", [port2]);
    }, { once: true });
    document.body.append(frame);
  });
}

function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isAmount(value, pattern) {
  return typeof value === "string" && pattern.test(value) && Number.isFinite(Number(value));
}

function isOptionalText(value) {
  return value == null || (typeof value === "string" && Boolean(value.trim()));
}

export function validateCustomStatement(statement) {
  const { issuer, accountId, statementType, currency, period, transactions, issues = [] } = statement ?? {};
  if (!Array.isArray(transactions) || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) {
    throw new Error("The parser must return a currency code and a transactions array.");
  }
  if (!Array.isArray(issues) || !issues.every((issue) => typeof issue === "string" && issue.trim())) {
    throw new Error("Parser issues must be an array of messages.");
  }
  if (!isOptionalText(accountId)) {
    throw new Error("The parser account ID must be non-empty text when provided.");
  }

  const rows = transactions.map((row, index) => {
    const { date, description, direction, amount, balance = null, time, reference } = row ?? {};
    if (!isDate(date) || typeof description !== "string" || !description.trim() ||
        !["debit", "credit"].includes(direction) || !isAmount(amount, /^\d+\.\d{2}$/) ||
        (balance !== null && !isAmount(balance, /^-?\d+\.\d{2}$/))) {
      throw new Error(`Parser transaction ${index + 1} has an invalid date, description, direction, amount, or balance.`);
    }
    if (!isOptionalText(time) || !isOptionalText(reference)) {
      throw new Error(`Parser transaction ${index + 1} has an invalid time or transaction reference.`);
    }
    return {
      date, description, direction, amount, balance,
      ...(time != null && { time }),
      ...(reference != null && { reference }),
    };
  });

  if (period != null && (!isDate(period.from) || !isDate(period.to) || period.from > period.to)) {
    throw new Error("The parser returned an invalid statement period.");
  }
  return {
    currency,
    transactions: rows,
    issues: [...new Set(rows.length ? issues : [...issues, "No transactions were found in the statement."])],
    ...(typeof issuer === "string" && { issuer }),
    ...(accountId != null && { accountId }),
    ...(typeof statementType === "string" && { statementType }),
    ...(period != null && { period: { from: period.from, to: period.to } }),
  };
}
