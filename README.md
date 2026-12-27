# Ledger

Ledger is a personal finance app that runs in the browser. It imports bank and card statement PDFs, reconciles overlapping statements, and organises expenses, credits and merchants. Data stays in the browser, with a downloadable backup and optional sync between devices after signing in.

```bash
npm ci
npm start
```

Open [http://localhost:5173](http://localhost:5173/). In **Parsers → Add parser**, paste an existing JavaScript function or use the Claude prompt with one statement PDF attached. Name and save the function. Then upload a PDF in **Statement imports** and preview the transactions. Ledger uses a single matching parser automatically or asks you to choose if multiple parsers match.

- [Project wiki](wiki/Home.md): features, design decisions, data format, and maintenance reference.
- [Run and test the app](wiki/Development-and-Testing.md): setup, commands, and troubleshooting.
- [Test case matrix](tests/README.md): scenarios and expected results.
- [Developer handoff](FINANCIAL_TRACKER_HANDOFF.md) and [implementation tracker](FINANCIAL_TRACKER_TODO.md): agreed requirements, progress and decisions.
