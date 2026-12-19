import { formatMoney, formatTransactionDate, formatTransactionTime } from "./transactionData.js";

export function getExpenseExportRows(rows, merchantsByKey, taxonomy) {
  const categories = new Map(taxonomy.categories.map(({ id, title }) => [id, title]));
  return rows.map(({ categoryId, tagIds, ...row }) => {
    const merchant = merchantsByKey.get(row.merchantId);
    return {
      ...row,
      merchant: merchant?.details ? merchant.name : row.merchantAlias,
      category: categories.get(categoryId) ?? null,
      tags: taxonomy.tags
        .filter(({ id }) => tagIds.includes(id))
        .map(({ name, color }) => ({ name, color })),
    };
  });
}

function wrapText(context, text, width) {
  const lines = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (context.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const character of word) {
        if (line && context.measureText(line + character).width > width) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function downloadExpensePdf(rows, itemName = "expense") {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const margin = 40;
  const canvas = document.createElement("canvas");
  // The browser draws the text so the export can use the same Unicode font fallback as the workspace.
  canvas.width = Math.ceil(width * 2);
  canvas.height = Math.ceil(height * 2);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser could not prepare the PDF.");
  context.scale(canvas.width / width, canvas.height / height);

  let page = 1;
  let y;
  function startPage() {
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#212439";
    context.font = "bold 20px system-ui, sans-serif";
    context.fillText(`Ledger · Selected ${itemName}s`, margin, margin);
    context.font = "11px system-ui, sans-serif";
    context.fillText(`${rows.length} selected · Page ${page}`, margin, margin + 18);
    y = margin + 46;
  }

  function finishPage() {
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, width, height, undefined, "FAST");
  }

  function nextPage() {
    finishPage();
    pdf.addPage();
    page += 1;
    startPage();
  }

  function write(text, { bold = false, muted = false } = {}) {
    const font = `${bold ? "bold " : ""}${muted ? 10 : 12}px system-ui, sans-serif`;
    context.font = font;
    const lines = wrapText(context, text, width - margin * 2);
    for (const line of lines) {
      if (y > height - margin) nextPage();
      context.font = font;
      context.fillStyle = muted ? "#626a80" : "#212439";
      context.fillText(line, margin, y);
      y += muted ? 14 : 17;
    }
  }

  startPage();
  for (const row of rows) {
    if (y > height - margin - 65) nextPage();
    const sign = row.direction === "credit" ? "+" : "−";
    const time = formatTransactionTime(row.time);
    write(`${formatTransactionDate(row.date)}${time ? ` · ${time}` : ""}   ${sign}${formatMoney(row.amount, row.currency)}`, { bold: true });
    write(row.title || row.merchant);
    if (row.title) write(`Merchant: ${row.merchant}`, { muted: true });
    if (row.description) write(`Description: ${row.description}`, { muted: true });
    if (row.category) write(`Category: ${row.category}`, { muted: true });
    if (row.tags.length) write(`Tags: ${row.tags.map(({ name }) => name).join(", ")}`, { muted: true });
    write(`Statement: ${row.sourceFile}   ·   Parser: ${row.parserName}${row.reference ? `   ·   Ref: ${row.reference}` : ""}`, { muted: true });
    y += 12;
  }
  finishPage();
  pdf.save(`${itemName}s.pdf`);
}
