(async () => {
  // ---------- config ----------
  const SPENT_FROM     = "AmazonPay ICICI";
  const SUBJECT_FILTER = /Transaction Alert/i; // set to null to process every mail
  const DATE_FROM_BODY = false;  // false = date from mail header (as in your example), true = date written in the mail body
  const LOAD_TIMEOUT   = 25000;  // max wait (ms) per mail for the body to load
  const STABLE_POLLS   = 3;      // body text must be unchanged this many polls in a row
  const POLL_MS        = 300;
  const MAX_ATTEMPTS   = 3;      // click retries per mail
  // ----------------------------

  const MONTHS = ["January","February","March","April","May","June","July",
                  "August","September","October","November","December"];

  // "...used for a transaction of INR 149.24 on Dec 08, 2026 at 09:13:44. Info: ZOMATO CYBS. The Available Credit Limit..."
  const TXN_RE = /transaction of\s+(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d+)?)\s+on\s+([A-Za-z]{3,9})\s+(\d{1,2}),\s*(\d{4})\s+at\s+[\d:]+\.\s*Info:\s*(.+?)\.\s+The Available/i;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const normalize = s => (s || '').replace(/\s+/g, ' ').trim();
  const allArticles = () => [...document.querySelectorAll('article.message-container')];
  const findArticle = id => allArticles().find(a => a.dataset.messageId === id);
  const isOpen = a => a.dataset.expanded === 'true' || a.classList.contains('is-opened');

  // "Wednesday, 2 September 2026 at 8:53 PM" -> { date: "2 September 2026", time: "8:53 PM" }
  const parseHeaderDateTime = s => {
    const m = (s || '').match(/,\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s+at\s+(\d{1,2}:\d{2}\s*[AP]M)/i);
    return m ? { date: normalize(m[1]), time: normalize(m[2]).toUpperCase() }
             : { date: null, time: null };
  };

  const parseBody = txt => {
    const m = normalize(txt).match(TXN_RE);
    if (!m) return null;
    const mon = MONTHS.find(x => x.toLowerCase().startsWith(m[2].toLowerCase().slice(0, 3)));
    return {
      amount: parseFloat(m[1].replace(/,/g, '')).toFixed(2),
      paidTo: m[5].trim(),
      bodyDate: `${parseInt(m[3], 10)} ${mon || m[2]} ${m[4]}`
    };
  };

  // Waits until the mail is expanded and its body text is non-empty, stable,
  // and (if it is a transaction mail) contains the transaction sentence.
  // Returns null if no body ever appeared; otherwise the last body seen.
  const waitForBody = async id => {
    const t0 = Date.now();
    let last = null, same = 0, lastSnap = null;
    while (Date.now() - t0 < LOAD_TIMEOUT) {
      const a = findArticle(id);
      const f = a?.querySelector('iframe[data-testid="content-iframe"]');
      let txt = '';
      try { txt = f?.contentDocument?.body?.innerText?.trim() || ''; } catch (e) {}
      if (a && a.dataset.expanded === 'true' && txt) {
        const snap = { txt, subject: f.dataset.subject || '' };
        lastSnap = snap;
        same = (txt === last) ? same + 1 : 1;
        last = txt;
        if (same >= STABLE_POLLS) {
          const subjectRejected = SUBJECT_FILTER && !SUBJECT_FILTER.test(snap.subject);
          if (subjectRejected || TXN_RE.test(normalize(txt))) return snap;
        }
      } else {
        same = 0; last = null;
      }
      await sleep(POLL_MS);
    }
    return lastSnap;
  };

  // ---------- decide where to start ----------
  const articles = allArticles();
  if (!articles.length) { console.error('No mails found on the page.'); return; }

  let startIdx = articles.findIndex(isOpen); // first open mail in list order
  if (startIdx === -1) startIdx = 0;         // none open -> start from the first mail
  const ids = articles.slice(startIdx).map(a => a.dataset.messageId);

  console.log(`Total mails: ${articles.length}. Starting from mail #${startIdx + 1}. To process: ${ids.length}.`);

  const results = [], skipped = [], problems = [];
  window.__expenses = results; // filled as we go, so partial data survives if the run is interrupted

  try {
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const num = startIdx + i + 1;
      let a = findArticle(id);
      if (!a) { problems.push({ mail: num, reason: 'mail not found in DOM' }); continue; }

      const { date: headerDate, time } = parseHeaderDateTime(
        a.querySelector('time[data-testid="item-date-simple"]')?.getAttribute('datetime')
      );

      a.scrollIntoView({ block: 'center' });

      let snap = null;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && !snap; attempt++) {
        a = findArticle(id);
        if (a && a.dataset.expanded !== 'true') {
          a.querySelector('[data-testid^="message-header-collapsed"]')?.click();
        }
        snap = await waitForBody(id);
        if (!snap) console.warn(`Mail #${num}: attempt ${attempt} - body did not load`);
      }

      if (!snap) {
        problems.push({ mail: num, date: headerDate, time, reason: 'body did not load' });
      } else if (SUBJECT_FILTER && !SUBJECT_FILTER.test(snap.subject)) {
        skipped.push({ mail: num, date: headerDate, time, subject: snap.subject });
      } else {
        const parsed = parseBody(snap.txt);
        if (!parsed) {
          problems.push({ mail: num, date: headerDate, time, reason: 'transaction sentence not found', preview: normalize(snap.txt).slice(0, 300) });
        } else {
          const date = (DATE_FROM_BODY ? parsed.bodyDate : headerDate);
          if (!date || !time) console.warn(`Mail #${num}: could not read date/time`);
          results.push({
            date,
            time,
            spentFrom: SPENT_FROM,
            paidTo: parsed.paidTo,
            amount: parsed.amount,
            transaction_type: 'debit'
          });
        }
      }

      // close the mail again
      for (let c = 1; c <= 3; c++) {
        a = findArticle(id);
        if (!a || a.dataset.expanded !== 'true') break;
        a.querySelector('.message-header-from-container')?.click();
        await sleep(400);
      }

      console.log(`${num}/${articles.length} done`);
      await sleep(300);
    }
  } catch (err) {
    console.error('Script stopped by an error. Partial results are still saved in window.__expenses', err);
  }

  console.log(`Finished. Extracted: ${results.length}, skipped (subject): ${skipped.length}, problems: ${problems.length}.`);
  if (skipped.length)  console.warn('Skipped:', skipped);
  if (problems.length) console.warn('Problems:', problems);
  console.table(results);

  const json = JSON.stringify(results, null, 2);
  if (typeof copy === 'function') { copy(json); console.log('JSON copied to clipboard.'); }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'amazonpay-expenses.json' });
  document.body.appendChild(link); link.click(); link.remove();
})();
