import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { runCustomParser, validateCustomStatement } from "./customParser.js";

GlobalWorkerOptions.workerSrc = workerUrl;

function groupLines(items) {
  const positioned = items
    .filter((item) => item.str?.trim())
    .map(({ str, transform }) => ({
      text: str.normalize("NFKC").trim().replace(/\s+/g, " "),
      x: transform[4],
      y: transform[5],
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];

  for (const item of positioned) {
    const current = lines.at(-1);
    if (!current || current.y - item.y > 2) {
      lines.push({ y: item.y, items: [item] });
    } else {
      current.items.push(item);
    }
  }

  return lines.map(({ items }) => items.sort((a, b) => a.x - b.x));
}

function isPaymentActivityReport(lines) {
  const text = lines.flat().map(({ text }) => text).join(" ");
  return /\btransaction history\b/i.test(text) &&
    /\bpayment id\s*\/\s*reference number\b/i.test(text) &&
    /\bpay\s*\/\s*collect\b/i.test(text) &&
    /\bdr\s*\/\s*cr\b/i.test(text);
}

export async function readStatementMatches(file, parsers, knownStatements) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Open this app on localhost or over HTTPS to import a PDF.");
  }

  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  if (knownStatements.some((statement) => statement.fingerprint === fingerprint)) {
    return [{ statement: { fingerprint } }];
  }
  if (!parsers.length) throw new Error("Add a parser function in Parser Library before importing a PDF.");
  const task = getDocument({ data: bytes, isEvalSupported: false });
  const pages = [];

  try {
    const pdf = await task.promise;
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      pages.push(groupLines(content.items));
      page.cleanup();
    }
  } catch (error) {
    if (error.name === "PasswordException") {
      throw new Error("This PDF is password-protected. Choose an unlocked copy.");
    }
    throw new Error("This PDF could not be opened. Check the file and try again.");
  } finally {
    await task.destroy();
  }

  if (!pages.some((lines) => lines.length)) {
    throw new Error("No selectable text was found. Scanned statements are not supported yet.");
  }
  if (pages.some(isPaymentActivityReport)) {
    throw new Error("This is a payment activity report. Convert it to helper JSON and use the helper uploader.");
  }

  const matches = [];
  const failures = [];
  let validationError;

  for (const parser of parsers) {
    let result;
    try {
      result = await runCustomParser(parser.code, pages);
    } catch (error) {
      failures.push(`“${parser.name}”: ${error.message}`);
      continue;
    }
    if (result == null) continue;

    try {
      const statement = validateCustomStatement(result);
      const originalParsedData = snapshotParsedData(result);
      matches.push({
        parser,
        statement: { ...statement, fingerprint, sourceFile: file.name, originalParsedData },
      });
    } catch (error) {
      validationError ??= error;
    }
  }

  if (matches.length) return matches;
  if (validationError) throw validationError;
  const detail = failures.length ? ` Some parsers could not run: ${failures.join("; ")}` : "";
  throw new Error(`No saved parser matched this PDF.${detail}`);
}

function snapshotParsedData(result) {
  try {
    return JSON.parse(JSON.stringify(result));
  } catch {
    throw new Error("The parser output must be JSON-compatible so the original data can be kept.");
  }
}
