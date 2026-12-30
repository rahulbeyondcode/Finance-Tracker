import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine, ArrowLeft, ChartColumn, ChevronRight, CircleAlert, FileUp, HardDrive, Layers3, LockKeyhole,
  ReceiptText, Store, Tags,
} from "lucide-react";
import Analytics from "./Analytics.jsx";
import CloudSync, { SyncBadge, SyncBanner, useCloudSync } from "./CloudSync.jsx";
import Labels from "./Labels.jsx";
import LocalData from "./LocalData.jsx";
import ParserLibrary from "./ParserLibrary.jsx";
import Mascot from "./Mascot.jsx";
import Merchants from "./Merchants.jsx";
import MergeMerchants from "./MergeMerchants.jsx";
import { Expenses } from "./Spending.jsx";
import StatementImport from "./StatementImport.jsx";
import { getHistoryRows } from "./statementHistory.js";
import { TransactionArchive } from "./Transactions.jsx";
import Backups from "./WorkspaceBackup.jsx";
import { EMPTY_WORKSPACE, STORAGE_KEY, getWorkspaceStatements, loadWorkspace } from "./workspace.js";

const pages = {
  expenses: {
    title: "Expenses",
    description: "See debit transactions reconciled across your saved statements.",
    Icon: ReceiptText,
  },
  credits: {
    title: "Credits",
    description: "See credit transactions reconciled across your saved statements.",
    Icon: ArrowDownToLine,
  },
  analytics: {
    title: "Analytics",
    description: "See where your money goes, what repeats and what changed.",
    Icon: ChartColumn,
  },
  merchants: {
    title: "Merchants",
    description: "Manage merchant aliases and default transaction details.",
    Icon: Store,
  },
  labels: {
    title: "Categories & Tags",
    shortTitle: "Labels",
    description: "Manage categories and coloured tags for merchants and transactions.",
    Icon: Tags,
  },
  import: {
    title: "Statement imports",
    shortTitle: "Imports",
    description: "Add statements to one review and save the batch when it’s ready.",
    Icon: FileUp,
  },
  parsers: {
    title: "Parser Library",
    navTitle: "Parsers",
    description: "Manage the parsers and tags used for your statements.",
    Icon: Layers3,
  },
  "export-workspace": {
    title: "Backups",
    description: "Save everything in Ledger as one file, or bring a saved file back.",
    Icon: HardDrive,
  },
};

const archivePage = {
  title: "Transaction archive",
  description: "Browse all rows from your saved statements.",
};
const mergePage = { title: "Merge Merchants", description: "Keep one merchant and move the other merchants’ transaction links to it." };
const dataPage = { title: "Local data", description: "See what Ledger keeps in this browser and remove individual records." };

const syncPage = { title: "Cloud sync", description: "Keep Ledger the same on all your devices." };

const navGroups = [
  { id: "nav-transactions", title: "Transactions", links: ["expenses", "credits", "analytics"] },
  { id: "nav-library", title: "Library", links: ["merchants", "labels", "parsers"] },
];

function SidebarLink({ id, currentPage, className }) {
  const { title, navTitle = title, shortTitle, Icon } = pages[id];
  return (
    <a className={className} href={`#${id}`} aria-label={navTitle} aria-current={currentPage === id ? "page" : undefined}>
      <Icon size={18} aria-hidden="true" />
      {shortTitle ? (
        <>
          <span className="nav-full-title">{navTitle}</span>
          <span className="nav-short-title">{shortTitle}</span>
        </>
      ) : <span>{navTitle}</span>}
    </a>
  );
}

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
  const [restoreCount, setRestoreCount] = useState(0);
  const main = useRef(null);
  const [view, query] = hash.slice(1).split("?");
  const archive = view === "transactions";
  const merge = view === "merge-merchants";
  const localData = view === "local-data";
  const syncing = view === "sync";
  const restoring = view === "import-workspace";
  const pageId = merge ? "merchants" : restoring ? "export-workspace"
    : archive || localData || syncing || Object.hasOwn(pages, view) ? view : "import";
  const { title, description } = merge ? mergePage : archive ? archivePage : localData ? dataPage : syncing ? syncPage : pages[pageId];
  const params = new URLSearchParams(query);
  const helperSection = params.get("section") === "helpers";
  const archiveParserId = archive ? params.get("parser") ?? "" : "";
  const archiveStatementId = archive ? params.get("statement") ?? "" : "";
  const { parsers, imports, merchants, transactionHistory, categories, tags } = saved.data;
  const archiveStatement = imports.find(({ id }) => id === archiveStatementId);
  const taxonomy = { categories, tags };
  const statements = useMemo(() => getWorkspaceStatements({ imports, parsers }), [imports, parsers]);
  const history = useMemo(() => getHistoryRows({ imports, parsers, transactionHistory }), [imports, parsers, transactionHistory]);
  const expensePage = pageId === "expenses";
  const creditPage = pageId === "credits";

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
    const focusedReview = view === "import" && new URLSearchParams(window.location.hash.split("?")[1]).has("review");
    if (archive) {
      const section = document.getElementById("transactions");
      section?.focus({ preventScroll: true });
      section?.scrollIntoView();
    } else if (view === "import" && helperSection) {
      const link = document.getElementById("view-saved-helpers");
      link?.focus({ preventScroll: true });
      link?.scrollIntoView({ block: "center" });
    } else if (view && !focusedReview) {
      main.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [view, title, archive, archiveParserId, archiveStatementId, helperSection]);

  function updatePageParams(nextParams) {
    const query = nextParams.toString();
    const nextHash = query ? `#${pageId}?${query}` : `#${pageId}`;
    window.history.replaceState(window.history.state, "", nextHash);
    setHash(nextHash);
  }

  function updateSavedWorkspace(data) {
    setSaved({ data, error: "" });
  }

  function restoreSavedWorkspace(data) {
    updateSavedWorkspace(data);
    setRestoreCount((count) => count + 1);
  }

  const sync = useCloudSync(saved.data, restoreSavedWorkspace);

  return (
    <div className="layout">
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault();
        main.current?.focus();
      }}>Skip to main content</a>
      <aside className="sidebar">
        <div className="sidebar-header">
          <a href="#import" className="brand" aria-label="Ledger home">
            <span className="brand-mark"><Mascot /></span>
            <span>Ledger <small>FINANCE WORKSPACE</small></span>
          </a>
          <SyncBadge sync={sync} className="sidebar-badge" />
          {/* Small screens keep the navigation bar for everyday pages. */}
          <a href="#export-workspace" className="icon-button header-backups" aria-label="Backups" title="Backups"
            aria-current={pageId === "export-workspace" ? "page" : undefined}><HardDrive size={20} aria-hidden="true" /></a>
        </div>
        <nav aria-label="Workspace">
          <SidebarLink id="import" currentPage={pageId} className="nav-primary" />
          {navGroups.map(({ id, title, links }) => (
            <div className="nav-group" role="group" aria-labelledby={id} key={id}>
              <p className="nav-label" id={id}>{title}</p>
              {links.map((link) => <SidebarLink key={link} id={link} currentPage={pageId} />)}
            </div>
          ))}
          <SidebarLink id="export-workspace" currentPage={pageId} className="nav-backups" />
        </nav>
        <div className="sidebar-note">
          <LockKeyhole size={17} />
          <div><strong>Private PDFs</strong><p>PDFs are processed on this device.</p></div>
        </div>
      </aside>

      <div className="workspace">
        <SyncBanner sync={sync} />
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /> {title}</div>
          <SyncBadge sync={sync} />
        </header>

        <main className="main-content" id="main-content" ref={main} tabIndex={-1}>
          <div className="page-intro">
            <Mascot className="intro-mascot" />
            <div className="intro-copy">
              <h1>{title}</h1>
              <p>{description}</p>
            </div>
            {!merge && (expensePage || creditPage || pageId === "merchants") && (
              <a className="button secondary intro-import" href="#import"><FileUp size={17} /> Import a statement</a>
            )}
            {pageId === "import" && imports.length > 0 && (
              <a className="button secondary" href="#transactions"><ReceiptText size={17} /> Manage saved statements</a>
            )}
            {localData && helperSection && (
              <a className="button secondary" href={`#import?${params}`}><ArrowLeft size={17} aria-hidden="true" /> Back to statement imports</a>
            )}
          </div>

          {saved.error && <p className="notice error" role="alert"><CircleAlert size={18} /> {saved.error}</p>}
          <div hidden={pageId !== "import"}>
            <StatementImport
              key={restoreCount}
              workspace={saved.data}
              savedTransactions={history}
              onSave={updateSavedWorkspace}
              params={pageId === "import" ? params : new URLSearchParams()}
              onParamsChange={updatePageParams}
            />
          </div>
          {archive && (
            <TransactionArchive
              key={`${archiveParserId}:${archiveStatementId}`}
              parsers={parsers}
              taxonomy={taxonomy}
              transactions={statements.filter(({ id }) => !archiveStatementId || id === archiveStatementId).flatMap(({ rows }) => rows)}
              statementFilter={archiveStatementId ? archiveStatement?.sourceFile ?? "Unavailable statement" : ""}
              initialParserId={archiveParserId}
              hasStatements={imports.length > 0}
              onDelete={updateSavedWorkspace}
            />
          )}
          {localData && <LocalData workspace={saved.data} onSave={updateSavedWorkspace} />}
          {syncing && <CloudSync sync={sync} />}
          {pageId === "export-workspace" && (
            <Backups workspace={saved.data} restoring={restoring} onRestore={restoreSavedWorkspace} />
          )}
          {(expensePage || creditPage) && (
            <Expenses key={pageId} direction={creditPage ? "credit" : "debit"}
              rows={history.filter(({ direction }) => direction === (creditPage ? "credit" : "debit"))}
              merchants={merchants} taxonomy={taxonomy} parserTagIds={new Set(parsers.flatMap(({ tagIds }) => tagIds))}
              savedFilters={saved.data.savedFilters ?? []} params={params}
              onParamsChange={updatePageParams} onMerchantSave={updateSavedWorkspace} />
          )}
          {pageId === "analytics" && (
            <Analytics history={history} workspace={saved.data} params={params}
              onParamsChange={updatePageParams} onSave={updateSavedWorkspace} />
          )}
          {pageId === "merchants" && (merge
            ? <MergeMerchants merchants={merchants} transactions={transactionHistory} taxonomy={taxonomy} onSave={updateSavedWorkspace} />
            : <Merchants rows={history.filter(({ direction }) => direction === "debit")}
              merchants={merchants} taxonomy={taxonomy} onSave={updateSavedWorkspace} />)}
          {pageId === "labels" && <Labels taxonomy={taxonomy} parsers={parsers} onSave={updateSavedWorkspace} />}
          {pageId === "parsers" && (
            <ParserLibrary parsers={parsers} imports={imports} taxonomy={taxonomy} onSave={updateSavedWorkspace} />
          )}
          <footer className="footer"><HardDrive size={15} /> <a className="text-link" href="#local-data">Manage local data</a></footer>
        </main>
      </div>
    </div>
  );
}
