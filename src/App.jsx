import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronRight, CircleAlert, FileUp, HardDrive, Layers3, LockKeyhole,
  ReceiptText, Store, Tags,
} from "lucide-react";
import Labels from "./Labels.jsx";
import ParserLibrary from "./ParserLibrary.jsx";
import Merchants from "./Merchants.jsx";
import { Expenses } from "./Spending.jsx";
import StatementImport from "./StatementImport.jsx";
import { getDistinctExpenses } from "./transactionData.js";
import { TransactionArchive } from "./Transactions.jsx";
import { EMPTY_WORKSPACE, STORAGE_KEY, getWorkspaceStatements, loadWorkspace } from "./workspace.js";

const pages = {
  expenses: {
    title: "Expenses",
    description: "See debit transactions from your saved statements. Exact overlaps are counted once.",
    Icon: ReceiptText,
  },
  merchants: {
    title: "Merchants",
    description: "See where you spend, grouped by the descriptions in your statements.",
    Icon: Store,
  },
  labels: {
    title: "Categories & Tags",
    shortTitle: "Categories",
    description: "Organise merchants with categories and coloured tags.",
    Icon: Tags,
  },
  import: {
    title: "Statement imports",
    shortTitle: "Imports",
    description: "Upload a PDF statement and review the transactions before saving.",
    Icon: FileUp,
  },
  parsers: {
    title: "Parser Library",
    shortTitle: "Parsers",
    description: "Add, edit, and copy the functions that read your statements.",
    Icon: Layers3,
  },
};

const archivePage = {
  title: "Transaction archive",
  description: "Browse all rows from your saved statements.",
};

function readSavedWorkspace() {
  try {
    return { data: loadWorkspace(), error: "" };
  } catch (error) {
    return { data: EMPTY_WORKSPACE, error: error.message };
  }
}

export default function App() {
  const [saved, setSaved] = useState(readSavedWorkspace);
  const [hash, setHash] = useState(() => window.location.hash);
  const main = useRef(null);
  const [view, query] = hash.slice(1).split("?");
  const archive = view === "transactions";
  const pageId = archive || Object.hasOwn(pages, view) ? view : "import";
  const { title, description } = archive ? archivePage : pages[pageId];
  const params = new URLSearchParams(query);
  const archiveParserId = archive ? params.get("parser") ?? "" : "";
  const { parsers, imports, merchantDetails, hiddenExpenseKeys, hiddenMerchantKeys, expenseAssignments, categories = [], tags = [] } = saved.data;
  const taxonomy = { categories, tags };
  const { transactions, expenses } = useMemo(() => {
    const statements = getWorkspaceStatements({ imports, parsers });
    return {
      transactions: statements.flatMap(({ rows }) => rows),
      expenses: getDistinctExpenses(statements, hiddenExpenseKeys)
        .map((row) => ({ ...row, assignment: expenseAssignments?.[row.expenseKey] })),
    };
  }, [imports, parsers, hiddenExpenseKeys, expenseAssignments]);

  useEffect(() => {
    function refreshWorkspace(event) {
      if (event.key === STORAGE_KEY || event.key === null) setSaved(readSavedWorkspace());
    }
    function updateRoute() {
      setHash(window.location.hash);
    }
    window.addEventListener("storage", refreshWorkspace);
    window.addEventListener("hashchange", updateRoute);
    return () => {
      window.removeEventListener("storage", refreshWorkspace);
      window.removeEventListener("hashchange", updateRoute);
    };
  }, []);

  useEffect(() => {
    document.title = `Ledger | ${title}`;
    if (archive) {
      const section = document.getElementById("transactions");
      section?.focus({ preventScroll: true });
      section?.scrollIntoView();
    } else if (view) {
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [view, title, archive, archiveParserId]);

  function updateExpenseParams(nextParams) {
    const query = nextParams.toString();
    const nextHash = query ? `#expenses?${query}` : "#expenses";
    window.history.replaceState(window.history.state, "", nextHash);
    setHash(nextHash);
  }

  function updateSavedWorkspace(data) {
    setSaved({ data, error: "" });
  }

  return (
    <div className="layout">
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault();
        main.current?.focus();
      }}>Skip to main content</a>
      <aside className="sidebar">
        <div className="sidebar-header">
          <a href="#import" className="brand" aria-label="Ledger home">
            <span className="brand-mark"><Layers3 size={20} /></span>
            <span>Ledger <small>FINANCE WORKSPACE</small></span>
          </a>
          <span className="local-badge sidebar-badge"><span /> On this device</span>
        </div>
        <nav aria-label="Workspace">
          <div className="nav-label">WORKSPACE</div>
          {Object.entries(pages).map(([id, { title: label, shortTitle, Icon }]) => (
            <a key={id} href={`#${id}`} aria-label={label} aria-current={pageId === id ? "page" : undefined}>
              <Icon size={18} />
              {shortTitle ? (
                <>
                  <span className="nav-full-title">{label}</span>
                  <span className="nav-short-title">{shortTitle}</span>
                </>
              ) : <span>{label}</span>}
            </a>
          ))}
        </nav>
        <div className="sidebar-note">
          <LockKeyhole size={17} />
          <div><strong>Local workspace</strong><p>PDFs are processed on this device.</p></div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /> {title}</div>
          <span className="local-badge"><span /> On this device</span>
        </header>

        <main className="main-content" id="main-content" ref={main} tabIndex={-1}>
          <div className="page-intro">
            <div>
              <p className="eyebrow">FINANCE WORKSPACE</p>
              <h1>{title}</h1>
              <p>{description}</p>
            </div>
            {(pageId === "expenses" || pageId === "merchants") && (
              <a className="button secondary" href="#import"><FileUp size={17} /> Import a statement</a>
            )}
            {pageId === "import" && imports.length > 0 && (
              <a className="button secondary" href="#transactions"><ReceiptText size={17} /> Manage saved statements</a>
            )}
          </div>

          {saved.error && <p className="notice error" role="alert"><CircleAlert size={18} /> {saved.error}</p>}
          <div hidden={pageId !== "import"}>
            <StatementImport
              workspace={saved.data}
              onSave={updateSavedWorkspace}
            />
          </div>
          {archive && (
            <TransactionArchive
              key={archiveParserId}
              parsers={parsers}
              transactions={transactions}
              initialParserId={archiveParserId}
              hasStatements={imports.length > 0}
              onDelete={updateSavedWorkspace}
            />
          )}
          {pageId === "expenses" && (
            <Expenses rows={expenses} merchantDetails={merchantDetails} taxonomy={taxonomy} params={params}
              onParamsChange={updateExpenseParams} onMerchantSave={updateSavedWorkspace} />
          )}
          {pageId === "merchants" && (
            <Merchants rows={expenses} merchantDetails={merchantDetails} hiddenMerchantKeys={hiddenMerchantKeys}
              taxonomy={taxonomy} onSave={updateSavedWorkspace} />
          )}
          {pageId === "labels" && <Labels taxonomy={taxonomy} onSave={updateSavedWorkspace} />}
          {pageId === "parsers" && (
            <ParserLibrary parsers={parsers} imports={imports} onSave={updateSavedWorkspace} />
          )}
          <footer className="footer"><HardDrive size={15} /> Parser functions and transactions are saved in this browser.</footer>
        </main>
      </div>
    </div>
  );
}
