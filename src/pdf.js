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

export async function readStatement(file, parsers) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Open this app on localhost or over HTTPS to import a PDF.");
  }

  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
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

  const matches = [];
  const failures = [];
  for (const parser of parsers) {
    try {
      const result = await runCustomParser(parser.code, pages);
      if (result != null) matches.push({ parser, result });
    } catch (error) {
      failures.push(`“${parser.name}”: ${error.message}`);
    }
  }
  if (matches.length > 1) {
    const names = matches.map(({ parser }) => `“${parser.name}”`).join(", ");
    throw new Error(`More than one parser matched this PDF: ${names}. Edit the matching rules in Parser Library and try again.`);
  }
  if (!matches.length) {
    const detail = failures.length ? ` Some parsers could not run: ${failures.join("; ")}` : "";
    throw new Error(`No saved parser matched this PDF.${detail}`);
  }

  const [{ parser, result }] = matches;
  const statement = validateCustomStatement(result);
  return { parser, statement: { ...statement, fingerprint, sourceFile: file.name } };
}
