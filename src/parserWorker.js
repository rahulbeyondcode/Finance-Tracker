self.addEventListener("message", async ({ data: { code, pages } }) => {
  try {
    const getParser = new Function(
      `"use strict";\n${code}\n;return typeof parseStatement === "function" ? parseStatement : null;`,
    );
    const parseStatement = getParser();
    if (typeof parseStatement !== "function") {
      throw new Error("Define a JavaScript function named parseStatement(pages).");
    }
    const result = pages === undefined ? null : await parseStatement(pages);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: `Parser error: ${error?.message || String(error)}` });
  }
}, { once: true });
