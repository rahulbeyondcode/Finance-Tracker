# Ledger

Ledger is a local finance workspace for importing statement PDFs, reviewing and exporting transactions, and browsing expenses and merchants by parser.

```bash
npm ci
npm start
```

Open [http://localhost:5173](http://localhost:5173/). In **Parser Library → Add parser**, paste an existing JavaScript function or use the Claude prompt with one statement PDF attached. Name and save the function. Then upload a PDF in **Statement imports** and preview the transactions. Ledger uses a single matching parser automatically or asks you to choose if multiple parsers match.

- [Project wiki](wiki/Home.md): features, design decisions, data format, and maintenance reference.
- [Run and test the app](wiki/Development-and-Testing.md): setup, commands, and troubleshooting.
- [Test case matrix](tests/README.md): scenarios and expected results.
