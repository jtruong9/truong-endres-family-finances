// UI part 2: paycheck distribution, summary, bills, import, settings. Loaded after app.js.
"use strict";

const ACCT_TYPES = ["Checking", "Savings", Model.POT, "Credit Card", "Investment", "Cash"];
// Drag handle cell for a reorderable table row (the new order is saved with the table's Save button)
const moveBtns = `<td class="mv">${dragHandle()}</td>`;

// --------------------------------------------------------------------------------- paycheck
const dlgPay = $("#dlg-pay"), formPay = $("#form-pay");
// Both paychecks land in the Hub together; the split is taken once from the total
const payAmounts = () => ({ p1: Model.r2(parseFloat(formPay.p1.value) || 0), p2: Model.r2(parseFloat(formPay.p2.value) || 0) });
function payPreview() {
  const a = payAmounts(), amt = Model.r2(a.p1 + a.p2);
  $("#pay-total-h").textContent = `Split of ${money(amt, false)} in ${formPay.account.value || "the Hub"}`;
  const { transfers, leftover } = Model.distribute(CFG.split, amt);
  $("#pay-preview").innerHTML = CFG.split.length
    ? `<table><tbody>${transfers.map((t) => `<tr><td>${esc(formPay.account.value)} &rarr; ${esc(t.toAccount)}</td><td class="num">${money(t.amount, false)}</td></tr>`).join("")}
       <tr class="total"><td>Left in ${esc(formPay.account.value)}</td><td class="num ${leftover < 0 ? "neg" : ""}">${money(leftover, false)}</td></tr></tbody></table>`
    : `<p class="muted">No split set up yet: only the paycheck will be logged. Set one up under Settings &rsaquo; Paycheck split.</p>`;
  const fixed = CFG.split.filter((s) => s.mode === "fixed").reduce((t, s) => t + (+s.value || 0), 0);
  $("#pay-error").textContent = leftover < -0.005 ? (fixed > amt + 0.005 ? `The fixed amounts (${money(fixed, false)}) are more than the ${money(amt, false)} coming in.` : "The percentages in the split add up to more than 100%.") : "";
  return { transfers, leftover };
}
$("#btn-paycheck").onclick = () => {
  formPay.date.value = todayIso();
  formPay.p1.value = ""; formPay.p2.value = "";
  $("#pay-p1-label").textContent = `${CFG.people.p1}'s net pay`;
  $("#pay-p2-label").textContent = `${CFG.people.p2}'s net pay`;
  const hub = CFG.accounts.find((a) => /hub/i.test(a.name)) || CFG.accounts[0];
  formPay.account.innerHTML = opts(az(Model.openAccounts(CFG).map((a) => a.name)), hub && hub.name);
  payPreview();
  dlgPay.showModal();
  formPay.p1.focus();
};
formPay.p1.oninput = payPreview;
formPay.p2.oninput = payPreview;
formPay.account.onchange = payPreview;
$("#pay-cancel").onclick = () => dlgPay.close();
formPay.onsubmit = async (e) => {
  e.preventDefault();
  const a = payAmounts();
  if (!(a.p1 > 0 || a.p2 > 0)) { $("#pay-error").textContent = "Enter at least one net pay."; return; }
  const { transfers, leftover } = payPreview();
  if (leftover < -0.005) return;
  const paid = ["p1", "p2"].filter((p) => a[p] > 0);
  const who = paid.map((p) => CFG.people[p]).join(" + ");
  const date = formPay.date.value, from = formPay.account.value;
  const transferCat = (CFG.categories.find((c) => c.kind === "Transfer") || { name: "Transfer" }).name;
  const payCat = (CFG.categories.find((c) => c.name === "Paychecks") || CFG.categories.find((c) => c.kind === "Income")).name;
  // The share that goes into a savings account is logged as savings (shared, from the Hub), so it counts in Saved
  const saveCat = (CFG.categories.find((c) => c.kind === "Savings") || { name: transferCat }).name;
  const isSavingsAcct = (name) => (CFG.accountByName.get(name) || {}).type === "Savings";
  // One income row per person (so each paycheck still counts as that person's income), then one split
  const batch = [...paid.map((p) => ({ date, desc: `Paycheck – ${CFG.people[p]}`, amount: a[p], category: payCat, account: from, toAccount: "", notes: "", tags: "" })),
    ...transfers.filter((t) => t.toAccount !== from).map((t) => ({ date, desc: `Paycheck split → ${t.toAccount}`, amount: t.amount,
      category: isSavingsAcct(t.toAccount) ? saveCat : transferCat, account: from, toAccount: t.toAccount, notes: `from ${who} paycheck${paid.length > 1 ? "s" : ""}`, tags: "" }))];
  await Store.saveTxs(batch);
  dlgPay.close();
  toast(`Logged ${paid.length} paycheck${paid.length > 1 ? "s" : ""} + ${batch.length - paid.length} split line(s).`);
};

// Summary page lives in js/summary.js

// --------------------------------------------------------------------------------- bills
function renderBills() {
  const y = new Date().getFullYear();
  const st = Model.recurringStatus(CFG, Store.transactions(), y, ui.billMonth);
  const rec = CFG.recurring;
  const tot = Model.billTotals(rec);
  // Checking bills come out of a bank account (normally Joint Bills); a card bill sits on the spending
  // account its card statement is filed under (whose card), so it can show Paid from that statement.
  const billAccts = (pay, cur) => opts(az(new Set([...(pay === "card" ? Model.spendingAccounts(CFG)
    : Model.openAccounts(CFG).filter((a) => !Model.isPot(a))).map((a) => a.name), cur].filter(Boolean))), cur, "");
  const box = (t, label, k) => `<div class="stat"><div class="label">${label}</div><div class="value">${money(t[k], false)}</div>
    <div class="sub">a month · ${t.n[k]} bill${t.n[k] === 1 ? "" : "s"}${t.varies[k] ? ` (${t.varies[k]} vary)` : ""}</div></div>`;
  const boxes = (t) => `${box(t, "All bills", "all")}${box(t, "By checking", "checking")}${box(t, "By credit card", "card")}`;
  $("#tab-bills").innerHTML = `
    ${pageHead("Bills", `${money(tot.all, false)} a month in fixed bills`,
      `<select id="bl-month">${opts(Model.MONTHS.map((m, i) => [String(i), `${m} ${y}`]), String(ui.billMonth))}</select>${rec.length ? `<button id="bl-log" class="primary">Log ${Model.MONTHS[ui.billMonth]} bills</button>` : ""}`)}
    ${rec.length ? `<div class="cards" id="bl-totals">${boxes(tot)}</div>` : ""}
    <div class="card">
      <div class="table-wrap"><table class="edit-table" id="bl-table"><thead><tr><th></th><th>Bill</th><th>Category</th><th>Paid by</th><th>Paid from</th><th class="num">Amount</th><th>Due day</th><th>Match text (optional)</th><th>Status</th><th></th></tr></thead><tbody>
        ${st.map((b, i) => `<tr data-i="${i}">${moveBtns}
          <td><input data-k="name" value="${esc(b.name)}"></td>
          <td><select data-k="category">${catOptions(b.category, "")}</select></td>
          <td><select data-k="pay" title="Checking: paid from a bank account. Credit card: on a card statement">${opts([["checking", "Checking"], ["card", "Credit card"]], Model.billPay(b))}</select></td>
          <td><select data-k="account" title="${Model.billPay(b) === "card" ? "Whose card: the account its card statement is filed under" : "The bank account it's paid from"}">${billAccts(Model.billPay(b), b.account)}</select></td>
          <td><input data-k="amount" type="number" step="0.01" value="${b.amount ?? ""}" placeholder="varies"></td>
          <td><input data-k="day" type="number" min="1" max="31" value="${b.day}"></td>
          <td><input data-k="match" value="${esc(b.match || "")}" placeholder="e.g. Spotify"></td>
          <td><span class="pill ${b.status.split(" ")[0]}">${b.status}</span>${b.paidAmount ? ` <span class="muted">${money(b.paidAmount, false)}</span>` : ""}</td>
          <td><button class="small ghost" data-del="${i}" title="Remove">Remove</button></td></tr>`).join("")}
      </tbody></table></div>
      <p class="hint" id="bl-moved" hidden>Order changed. Click <b>Save bills</b> to keep it.</p>
      <div class="row" style="margin-top:10px"><button id="bl-add">${icon("plus")}Add bill</button><button id="bl-save" class="primary">Save bills</button>
        ${rec.length ? "" : `<button id="bl-seed">Start with a basic bill list</button>`}</div>
    </div>`;
  $("#bl-month").onchange = (e) => { ui.billMonth = +e.target.value; renderBills(); };
  catPickerWire($("#tab-bills"), 'select[data-k="category"]');
  makeSortable($("#bl-table tbody"), "tr", () => ($("#bl-moved").hidden = false));
  const collect = () => $$("#tab-bills tbody tr").map((tr) => {
    const g = (k) => tr.querySelector(`[data-k="${k}"]`).value;
    return { name: g("name").trim(), category: g("category"), pay: g("pay"), account: g("account"), amount: g("amount") === "" ? null : +g("amount"), day: Math.min(31, Math.max(1, +g("day") || 1)), match: g("match").trim() };
  });
  // Switching Checking / Credit card swaps the Paid from list (bank accounts vs whose card)
  $("#bl-table tbody").addEventListener("change", (e) => {
    if (e.target.dataset.k !== "pay") return;
    const acct = e.target.closest("tr").querySelector('[data-k="account"]');
    const card = e.target.value === "card";
    acct.innerHTML = billAccts(e.target.value, "");
    acct.value = card ? "" : (CFG.accountByName.has("Joint Bills") ? "Joint Bills" : "");
    acct.title = card ? "Whose card: the account its card statement is filed under" : "The bank account it's paid from";
    if (card) acct.focus();
  });
  // The boxes follow the table as you type (saved with Save bills)
  $("#bl-table tbody").addEventListener("input", () => { const el = $("#bl-totals"); if (el) el.innerHTML = boxes(Model.billTotals(collect())); });
  const lg = $("#bl-log");
  if (lg) lg.onclick = () => openLogBills(y, ui.billMonth);
  $("#bl-add").onclick = () => Store.setCfg("recurring", [...collect(), { name: "New bill", category: "", pay: "checking", account: "Joint Bills", amount: null, day: 1, match: "" }]);
  $("#bl-save").onclick = async () => { await Store.setCfg("recurring", collect().filter((b) => b.name)); toast("Bills saved."); };
  $("#tab-bills tbody").onclick = (e) => {
    const i = e.target.dataset.del;
    if (i !== undefined) Store.setCfg("recurring", collect().filter((_, k) => k !== +e.target.closest("tr").sectionRowIndex));
  };
  const seed = $("#bl-seed");
  // Starter list only: no amounts here, since this code is public. Fill them in on the page.
  if (seed) seed.onclick = () => Store.setCfg("recurring", [
    ["Rent / Mortgage", "Rent / Mortgage"], ["Utilities", "Electricity / Gas Bill"], ["Water", "Water Bill"],
    ["Internet", "Internet Bill"], ["Phone", "Phone Bill"], ["Auto Insurance", "Auto Insurance"], ["Subscriptions", "Subscriptions"],
  ].map(([name, category]) => ({ name, category, pay: "checking", account: "Joint Bills", amount: null, day: 1, match: "" })));
}

// --------------------------------------------------------------------------------- import
let pending = null;   // { rows, source }
function renderImport() {
  // Statements (bank or credit card) are filed under one of the spending accounts: Joint / Justin / Kelly
  const accts = opts(az(Model.spendingAccounts(CFG).map((a) => a.name)), "", "Choose account…");
  $("#tab-import").innerHTML = `
    ${pageHead("Import", "Bring in bank statements or your old spreadsheet")}
    <div class="two">
      <div class="card"><h2>Bank statement</h2>
        <p class="hint">A CSV from your bank or credit card. Pick whose spending it is. Rows go to Transactions to be sorted; anything imported before, and credit card payments, are skipped.</p>
        <div class="row"><select id="im-csv-acct">${accts}</select><input type="file" id="im-csv" accept=".csv,text/csv"></div>
        <div id="im-map"></div></div>
      <div class="card"><h2>Old database</h2>
        <p class="hint">Your old .xlsm expense spreadsheet. Imports its Expense History into the account you pick.</p>
        <div class="row"><select id="im-old-acct">${accts}</select><input type="file" id="im-old" accept=".xlsm,.xlsx"></div></div>
    </div>
    <div id="im-preview"></div>`;
  const need = (sel) => { const v = $(sel).value; if (!v) toast("Choose the account first."); return v; };
  $("#im-old").onchange = async (e) => {
    const acct = need("#im-old-acct"); if (!acct) { e.target.value = ""; return; }
    try { preview(Importers.fromOldTemplate(await Importers.readWorkbook(e.target.files[0]), acct), e.target.files[0].name); }
    catch (err) { toast(err.message, 6000); }
  };
  $("#im-csv").onchange = async (e) => {
    const acct = need("#im-csv-acct"); if (!acct) { e.target.value = ""; return; }
    const parsed = Importers.parseCsv(await e.target.files[0].text());
    const map = Importers.guessMapping(parsed.header);
    const colOpts = (sel) => opts(parsed.header.map((h, i) => [String(i), h || `Column ${i + 1}`]), String(sel), "(none)");
    $("#im-map").innerHTML = `<div class="grid2" style="margin-top:10px">
        <label>Date column<select id="mp-date">${colOpts(map.date)}</select></label>
        <label>Description column<select id="mp-desc">${colOpts(map.desc)}</select></label>
        <label>Amount column<select id="mp-amount">${colOpts(map.amount)}</select></label>
        <label>…or Debit / Credit columns<span class="row"><select id="mp-debit">${colOpts(map.debit)}</select><select id="mp-credit">${colOpts(map.credit)}</select></span></label>
        <label class="span2"><span><input type="checkbox" id="mp-neg" checked> Purchases show as negative numbers in this file (most checking accounts; many credit cards are the opposite)</span></label>
      </div><button id="mp-go" class="primary">Preview</button>`;
    $("#mp-go").onclick = () => {
      const n = (id) => ($(id).value === "" ? -1 : +$(id).value);
      const m = { date: n("#mp-date"), desc: n("#mp-desc"), amount: n("#mp-amount"), debit: n("#mp-debit"), credit: n("#mp-credit"), purchasesAreNegative: $("#mp-neg").checked };
      const rows = Importers.fromCsv(parsed, m, acct);
      if (!rows.length) { toast("No rows with a date and amount were found. Check the column choices.", 6000); return; }
      // Card payments ("PAYMENT - THANK YOU") are left out: the purchases already count as spending
      const payments = rows.filter((r) => Model.isCardPayment(r));
      const fresh = Importers.markDuplicates(rows.filter((r) => !Model.isCardPayment(r)), Store.transactions());
      // Rows that look like something already in the app (re-dated or reworded by the bank), and whether
      // this statement covers days already imported for this account
      const { possible, overlap } = Model.statementCheck(Store.transactions(), fresh);
      const exactCount = fresh.filter((r) => r._dup).length;
      const ins = rows.filter((r) => r.dir === "in").length;
      const sendable = () => fresh.filter((r, i) => !r._dup && (!possible.has(i) || $(`#mp-pd-${i}`)?.checked));
      const pdList = [...possible].sort((a, b) => (fresh[a[0]].date < fresh[b[0]].date ? -1 : 1));
      $("#im-map").insertAdjacentHTML("beforeend", `<div class="card" style="margin-top:10px" id="mp-sum">
        ${overlap ? `<div class="banner warn">${icon("alert")}<span><b>This statement overlaps what's already here.</b> ${overlap.count} transaction(s) for ${esc(acct)} are already saved between ${fmtDate(overlap.from)} and ${fmtDate(overlap.to)} (this statement: ${fmtDate(overlap.statementFrom)} – ${fmtDate(overlap.statementTo)}). Check the possible duplicates below.</span></div>` : ""}
        <p><b>${rows.length}</b> rows read: ${rows.length - ins} money out, ${ins} money in. <b>${fresh.length - exactCount - possible.size} new</b> · ${exactCount} already imported before (skipped)${payments.length ? ` · ${payments.length} card payment(s) (skipped)` : ""}${possible.size ? ` · <b class="warn-text">${possible.size} possible duplicate(s)</b> (left out unless you tick them)` : ""}.</p>
        ${possible.size ? `<div class="table-wrap pd-list"><table><thead><tr><th>Send anyway</th><th>On this statement</th><th class="num">Amount</th><th>Already in the app</th></tr></thead><tbody>
          ${pdList.map(([i, t]) => { const r = fresh[i]; return `<tr><td><input type="checkbox" class="mp-pd" id="mp-pd-${i}" title="Tick if this is a different transaction and should be imported"></td>
            <td><span class="nowrap">${fmtDate(r.date)}</span> · ${esc(r.desc)}</td><td class="num">${money(r.amount, false)}</td>
            <td class="muted"><span class="nowrap">${fmtDate(t.date)}</span> · ${esc(t.desc)}${t.review ? " (in To review)" : ""}${t.category ? ` · ${esc(t.category)}` : ""}</td></tr>`; }).join("")}
          </tbody></table></div>
          <p class="hint">Same account and amount within 4 days of something already saved. Tick a row only if it's really a separate transaction (e.g. two $5 coffees).</p>` : ""}
        ${payments.length ? `<details class="pay-skip"><summary class="muted">Card payments left out (${payments.length})</summary><ul>${payments.map((r) => `<li>${fmtDate(r.date)} · ${esc(r.desc)} · ${money(r.amount, false)}</li>`).join("")}</ul></details>` : ""}
        <p class="hint">Sanity check: purchases should be "money out". If it's backwards, flip the checkbox above and click Preview again.</p>
        <button id="mp-send" class="primary">Send ${sendable().length} rows to review</button></div>`);
      $("#mp-go").disabled = true;
      const sendBtn = () => { const n = sendable().length; $("#mp-send").textContent = `Send ${n} row${n === 1 ? "" : "s"} to review`; $("#mp-send").disabled = !n; };
      sendBtn();
      $$("#mp-sum .mp-pd").forEach((cb) => (cb.onchange = sendBtn));
      $("#mp-send").onclick = async () => {
        $("#mp-send").disabled = true;
        const idx = Model.buildGuessIndex(CFG, Store.transactions());
        const save = sendable().map(({ _dup, ...r }) => {
          const g = Model.guessCategory(CFG, idx, r);
          return { ...r, bankDesc: r.desc, category: g, guess: !!g };
        });
        await Store.saveTxs(save);
        toast(`${save.length} rows are waiting in Transactions › To review.`, 4000);
        $('#tabs [data-tab="transactions"]').click();
      };
    };
    $("#im-map").onchange = (ev) => {   // changing a mapping choice invalidates the summary
      if (ev.target.closest(".grid2")) { const s = $("#mp-sum"); if (s) s.remove(); $("#mp-go").disabled = false; }
    };
  };
  if (pending) drawPreview();
}
function preview(rows, source) {
  pending = { rows: Importers.markDuplicates(rows, Store.transactions()), source };
  drawPreview();
}
function drawPreview() {
  const { rows, source } = pending;
  const fresh = rows.filter((r) => !r._dup);
  const unknown = [...new Set(fresh.map((r) => r.category).filter((c) => c && !CFG.categoryByName.has(c)))];
  $("#im-preview").innerHTML = `<div class="card"><div class="row"><h2>Preview · ${esc(source)}</h2>
      <span class="muted">${rows.length} rows · <b>${fresh.length} new</b> · ${rows.length - fresh.length} already saved (skipped)</span>
      <span class="spacer"></span><button id="pv-cancel">Cancel</button><button id="pv-save" class="primary" ${fresh.length ? "" : "disabled"}>Import ${fresh.length} rows</button></div>
    ${unknown.length ? `<p class="error">Categories not in your list: ${unknown.map(esc).join(", ")}. They'll import as-is and show under "Unknown"; add them in Settings or edit the rows later.</p>` : ""}
    <p class="hint">You can fix categories here before importing. Blank categories can be filled in later from Transactions › Needs attention.</p>
    <div class="table-wrap" style="max-height:480px"><table class="edit-table"><thead><tr><th>Date</th><th>Description</th><th class="num">Amount</th><th>Category</th><th>Account</th><th></th></tr></thead><tbody>
      ${rows.slice(0, 500).map((r, i) => `<tr${r._dup ? ' class="muted"' : ""}><td>${r.date}</td><td>${esc(r.desc)}</td><td class="num">${money(r.amount, false)}</td>
        <td>${r._dup ? esc(r.category) : `<select data-i="${i}">${catOptions(r.category, r.category && !CFG.categoryByName.has(r.category) ? r.category : "(blank)")}</select>`}</td>
        <td>${esc(r.account)}</td><td>${r._dup ? "already saved" : ""}</td></tr>`).join("")}
      ${rows.length > 500 ? `<tr><td colspan="6" class="muted">…and ${rows.length - 500} more (all will import).</td></tr>` : ""}
    </tbody></table></div></div>`;
  catPickerWire($("#im-preview"), "select[data-i]");
  $("#im-preview tbody").onchange = (e) => { const i = e.target.dataset.i; if (i !== undefined && e.target.value) pending.rows[+i].category = e.target.value; };
  $("#pv-cancel").onclick = () => { pending = null; $("#im-preview").innerHTML = ""; };
  $("#pv-save").onclick = async () => {
    const save = pending.rows.filter((r) => !r._dup).map(({ _dup, ...r }) => r);
    $("#pv-save").disabled = true;
    await Store.saveTxs(save);
    pending = null;
    toast(`Imported ${save.length} transactions.`);
    $("#im-preview").innerHTML = "";
  };
}

// --------------------------------------------------------------------------------- settings
function renderSettings() {
  const ownerOpts = (sel) => opts([["joint", CFG.people.joint], ["p1", CFG.people.p1], ["p2", CFG.people.p2]], sel);
  const acctOpts = (sel) => opts(az(new Set([...Model.openAccounts(CFG).map((a) => a.name), sel].filter(Boolean))), sel, "");
  const catOpts = (sel) => opts(az(CFG.categories.map((c) => c.name)), sel, "");
  const del = `<td><button class="small ghost" data-del title="Remove">Remove</button></td>`;
  // Categories & budgets shows one year's categories (this year by default) or all of them
  const thisYear = new Date().getFullYear();
  const catYear = ui.catYear || String(thisYear);
  const txs = Store.transactions();
  // This year: used this year + not used yet. A past year: only what that year used.
  const shownCats = catYear === "all" ? CFG.categories : Model.currentCategories(CFG, txs, +catYear)
    .filter((c) => catYear === String(thisYear) || (Model.categoriesByYear(txs).get(+catYear) || new Set()).has(c.name));
  const catUses = new Map();
  for (const t of txs) if (Model.isPosted(t) && (catYear === "all" || t.date.startsWith(catYear))) catUses.set(t.category, (catUses.get(t.category) || 0) + 1);
  $("#tab-settings").innerHTML = `
    ${pageHead("Settings")}
    ${reorgCard()}
    <div class="card"><h2>People</h2><div class="row">
      <label>Person 1 (short) <input id="st-p1" value="${esc(CFG.people.p1)}" size="10"></label>
      <label>Full name <input id="st-p1f" value="${esc(CFG.people.p1Full || "")}"></label>
      <label>Person 2 (short) <input id="st-p2" value="${esc(CFG.people.p2)}" size="10"></label>
      <label>Full name <input id="st-p2f" value="${esc(CFG.people.p2Full || "")}"></label>
      <label>Shared label <input id="st-joint" value="${esc(CFG.people.joint)}" size="10"></label>
      <button id="st-people" class="primary">Save names</button></div>
</div>

    ${(() => {
      // One-time: move rows off the old personal accounts onto the matching spending account
      const mv = Model.personalMoves(CFG, Store.transactions());
      return mv.length ? `<div class="banner warn" id="st-move-card">${icon("alert")}<span><b>Move your history to the spending accounts?</b>
        ${mv.map((m) => `${m.txs.length.toLocaleString()} transaction(s) on ${esc(m.from)} → ${esc(m.to)}`).join(", ")}. Totals don't change.</span>
        <span class="spacer"></span><button class="small" id="st-move-backup">Download backup first</button><button class="small primary" id="st-move-go">Move them</button></div>` : "";
    })()}
    <div class="card"><h2>Balances today</h2>${balancesTable(todayIso(), false)}</div>

    <div class="card"><h2>Accounts</h2>
      <p class="hint">Starting balance is the bank balance at the start of that date. Enter a credit card balance as a negative number. <b>${esc(Model.POT)}</b> = a spending pot whose money sits in that bank account (it has no bank balance of its own). <b>Closed</b> accounts keep their history but aren't offered for new entries.</p>
      <table class="edit-table" id="st-accts"><thead><tr><th></th><th>Name</th><th>Owner</th><th>Type</th><th>In account</th><th>Starting balance</th><th>…as of date</th><th>Closed</th><th>Note</th><th></th></tr></thead><tbody>
      ${CFG.accounts.map((a) => `<tr data-orig="${esc(a.name)}">${moveBtns}<td><input data-k="name" value="${esc(a.name)}"></td><td><select data-k="owner">${ownerOpts(a.owner)}</select></td>
        <td><select data-k="type">${opts(ACCT_TYPES, a.type)}</select></td>
        <td><select data-k="in">${opts(az(CFG.accounts.filter((x) => !Model.isPot(x) && x.name !== a.name).map((x) => x.name)), a.in || "", "—")}</select></td>
        <td><input data-k="openingBalance" type="number" step="0.01" value="${a.openingBalance ?? ""}" placeholder="balance" style="width:110px"></td>
        <td><input data-k="openingDate" type="date" value="${esc(a.openingDate || "")}"></td><td><input data-k="closed" type="checkbox" ${a.closed ? "checked" : ""}></td><td><input data-k="note" value="${esc(a.note || "")}"></td>${del}</tr>`).join("")}
      </tbody></table><div class="row" style="margin-top:8px"><button data-add="st-accts">${icon("plus")}Add account</button><button id="st-accts-save" class="primary">Save accounts</button><span class="hint" id="st-accts-moved" hidden>Order changed. Click Save accounts to keep it.</span></div></div>

    <div class="card"><h2>Paycheck split</h2>
      <p class="hint">Fixed $ amounts come out first. Each percent is a percent of what's left after the fixed amounts. Rest lines share whatever remains.</p>
      <table class="edit-table" id="st-split"><thead><tr><th>To account</th><th>How</th><th>Value</th><th></th></tr></thead><tbody>
      ${CFG.split.map((s) => `<tr><td><select data-k="toAccount">${acctOpts(s.toAccount)}</select></td><td><select data-k="mode">${opts([["fixed", "Fixed $"], ["percent", "Percent %"], ["rest", "Rest"]], s.mode)}</select></td>
        <td><input data-k="value" type="number" step="0.01" value="${s.value ?? ""}"></td>${del}</tr>`).join("")}
      </tbody></table><div class="row" style="margin-top:8px"><button data-add="st-split">${icon("plus")}Add line</button><button id="st-split-save" class="primary">Save split</button></div></div>

    <div class="card"><div class="row"><h2>Categories &amp; budgets</h2><span class="spacer"></span>
        <label class="muted row">Show <select id="st-cat-year">${opts([...years().map((y) => [String(y), y === new Date().getFullYear() ? `${y} (this year)` : String(y)]), ["all", "All years"]], catYear)}</select></label></div>
      <p class="hint">${catYear === "all" ? "Every category, from every year." : `Categories used in ${catYear}${+catYear === new Date().getFullYear() ? ", plus new ones not used yet" : ""}. The number is how many ${catYear} transactions use it.`} Drag ${icon("grip", "inline")} to change the order (within a group it's the order on the Summary and in every list).</p>
      <div class="table-wrap" style="max-height:520px"><table class="edit-table" id="st-cats"><thead><tr><th></th><th>Name</th><th>Group</th><th>Kind</th><th>Monthly budget</th><th class="num">${catYear === "all" ? "Uses" : catYear}</th><th></th></tr></thead><tbody>
      ${shownCats.map((c) => `<tr data-orig="${esc(c.name)}">${moveBtns}<td><input data-k="name" value="${esc(c.name)}"></td><td><input data-k="group" value="${esc(c.group)}" list="group-list"></td>
        <td><select data-k="kind">${opts(["Income", "Savings", "Expense", "Transfer"], c.kind)}</select></td><td><input data-k="budget" type="number" step="0.01" value="${c.budget ?? ""}"></td>
        <td class="num muted">${(catUses.get(c.name) || 0).toLocaleString()}</td>${del}</tr>`).join("") || `<tr><td colspan="7" class="muted">No categories used in ${catYear}.</td></tr>`}
      </tbody></table></div><datalist id="group-list">${CFG.groups.map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
      <div class="row" style="margin-top:8px"><button data-add="st-cats">${icon("plus")}Add category</button><button id="st-cats-save" class="primary">Save categories</button><span class="hint" id="st-cats-moved" hidden>Order changed. Click Save categories to keep it.</span></div></div>

    <div class="card"><h2>Import rules</h2>
      <p class="hint">If an imported description contains this text, it gets this category.</p>
      <table class="edit-table" id="st-rules"><thead><tr><th>Description contains</th><th>Category</th><th></th></tr></thead><tbody>
      ${CFG.rules.map((r) => `<tr><td><input data-k="match" value="${esc(r.match)}"></td><td><select data-k="category">${catOpts(r.category)}</select></td>${del}</tr>`).join("")}
      </tbody></table><div class="row" style="margin-top:8px"><button data-add="st-rules">${icon("plus")}Add rule</button><button id="st-rules-save" class="primary">Save rules</button><button id="st-rules-learn">Suggest rules from my history</button></div></div>

    <div class="card"><h2>Data</h2>
      <p class="hint">Stored in <b>${esc(Store.folderName())}</b>, one file per computer.</p>
      <div class="row"><button id="st-backup">Download backup</button><label class="row muted">Restore <input type="file" id="st-restore" accept=".json"></label>
        <button id="st-export">Export to Excel</button><button id="st-folder">Change folder</button></div></div>`;

  const rowsOf = (id) => $$(`#${id} tbody tr`).map((tr) => {
    const o = { _orig: tr.dataset.orig };
    for (const el of tr.querySelectorAll("[data-k]")) o[el.dataset.k] = el.type === "checkbox" ? el.checked : el.value;
    return o;
  });
  const templates = {
    "st-accts": `<tr>${moveBtns}<td><input data-k="name" value=""></td><td><select data-k="owner">${ownerOpts("joint")}</select></td><td><select data-k="type">${opts(ACCT_TYPES, "Checking")}</select></td><td><select data-k="in">${opts(az(CFG.accounts.filter((x) => !Model.isPot(x)).map((x) => x.name)), "", "—")}</select></td><td><input data-k="openingBalance" type="number" step="0.01" style="width:110px"></td><td><input data-k="openingDate" type="date"></td><td><input data-k="closed" type="checkbox"></td><td><input data-k="note"></td>${del}</tr>`,
    "st-split": `<tr><td><select data-k="toAccount">${acctOpts("")}</select></td><td><select data-k="mode">${opts([["fixed", "Fixed $"], ["percent", "Percent %"], ["rest", "Rest"]], "fixed")}</select></td><td><input data-k="value" type="number" step="0.01"></td>${del}</tr>`,
    "st-cats": `<tr>${moveBtns}<td><input data-k="name"></td><td><input data-k="group" list="group-list"></td><td><select data-k="kind">${opts(["Income", "Savings", "Expense", "Transfer"], "Expense")}</select></td><td><input data-k="budget" type="number" step="0.01"></td><td class="num muted">new</td>${del}</tr>`,
    "st-rules": `<tr><td><input data-k="match"></td><td><select data-k="category">${catOpts("")}</select></td>${del}</tr>`,
  };
  wireReorg();
  const mvGo = $("#st-move-go");
  if (mvGo) {
    $("#st-move-backup").onclick = () => $("#st-backup").click();
    mvGo.onclick = async () => {
      const mv = Model.personalMoves(CFG, Store.transactions()), n = mv.reduce((s, m) => s + m.txs.length, 0);
      const list = mv.map((m) => `${m.from} → ${m.to}: ${m.txs.length.toLocaleString()}`).join("\n");
      if (!confirm(`Move ${n.toLocaleString()} transaction(s)?\n\n${list}\n\nThe old accounts stay (closed). Summary totals don't change.`)) return;
      mvGo.disabled = true;
      const all = mv.flatMap((m) => m.txs);
      for (let i = 0; i < all.length; i += 500) await Store.saveTxs(all.slice(i, i + 500));
      toast(`Moved ${n.toLocaleString()} transaction(s) to the spending accounts.`, 5000);
    };
  }
  const tab = $("#tab-settings");
  tab.onclick = (e) => {
    if (e.target.dataset.add) $(`#${e.target.dataset.add} tbody`).insertAdjacentHTML("beforeend", templates[e.target.dataset.add]);
    if (e.target.hasAttribute("data-del")) e.target.closest("tr").remove();
  };
  const movedHint = (id) => () => { const h = $(`#${id}`); if (h) h.hidden = false; };
  makeSortable($("#st-accts tbody"), "tr", movedHint("st-accts-moved"));
  makeSortable($("#st-cats tbody"), "tr", movedHint("st-cats-moved"));
  $("#st-cat-year").onchange = (e) => { ui.catYear = e.target.value; const y = window.scrollY; renderSettings(); window.scrollTo(0, y); };

  $("#st-people").onclick = async () => { await Store.setCfg("people", { p1: $("#st-p1").value.trim() || "Person 1", p1Full: $("#st-p1f").value.trim(), p2: $("#st-p2").value.trim() || "Person 2", p2Full: $("#st-p2f").value.trim(), joint: $("#st-joint").value.trim() || "Joint" }); toast("Names saved."); };

  // Rename-aware save: when a name changes, rewrite the transactions that used the old name
  async function saveRenamable(key, rows, clean, fields) {
    const list = rows.map(clean).filter((x) => x.name);
    const names = list.map((x) => x.name);
    if (new Set(names).size !== names.length) { toast("Two rows have the same name (one may be in another year: pick All years to see it)."); return; }
    const renames = new Map(rows.filter((r) => !r._keep && r._orig && r.name.trim() && r._orig !== r.name.trim()).map((r) => [r._orig, r.name.trim()]));
    if (renames.size) {
      const changed = Store.transactions().filter((t) => fields.some((f) => renames.has(t[f])))
        .map((t) => { const u = { ...t }; for (const f of fields) if (renames.has(u[f])) u[f] = renames.get(u[f]); return u; });
      if (changed.length && !confirm(`Rename ${[...renames].map(([a, b]) => `"${a}" → "${b}"`).join(", ")}? This updates ${changed.length} transaction(s).`)) return;
      if (changed.length) await Store.saveTxs(changed);
    }
    await Store.setCfg(key, list);
    toast("Saved.");
  }
  $("#st-accts-save").onclick = () => saveRenamable("accounts", rowsOf("st-accts"), (r) => ({ name: r.name.trim(), owner: r.owner, type: r.type, note: r.note.trim(),
    ...(r.type === Model.POT ? { in: r.in || Model.hubName(CFG) } : {}), ...(r.closed ? { closed: true } : {}),
    openingBalance: r.type === Model.POT || r.openingBalance === "" ? null : Model.r2(+r.openingBalance), openingDate: r.type === Model.POT ? "" : r.openingDate || "" }), ["account", "toAccount"]);
  $("#st-cats-save").onclick = () => {
    // The table may show only one year's categories. Hidden ones keep their exact spots; the shown spots
    // are refilled, in order, with the table's rows (so dragging reorders among them). Extra rows go at the end.
    const shown = new Set(shownCats.map((c) => c.name));
    const rows = rowsOf("st-cats").filter((r) => r.name !== undefined);   // skips the "no categories" row
    const queue = rows.slice(), merged = [];
    for (const c of CFG.categories) {
      if (!shown.has(c.name)) merged.push({ _keep: c });
      else if (queue.length) merged.push(queue.shift());
    }
    merged.push(...queue);
    return saveRenamable("categories", merged,
      (r) => (r._keep ? r._keep : { name: r.name.trim(), group: r.group.trim() || "Other", kind: r.kind, budget: r.budget === "" ? null : +r.budget }), ["category"]);
  };
  $("#st-split-save").onclick = async () => { await Store.setCfg("split", rowsOf("st-split").filter((s) => s.toAccount).map((s) => ({ toAccount: s.toAccount, mode: s.mode, value: s.value === "" ? 0 : +s.value }))); toast("Split saved."); };
  $("#st-rules-save").onclick = async () => { await Store.setCfg("rules", rowsOf("st-rules").filter((r) => r.match.trim() && r.category).map((r) => ({ match: r.match.trim(), category: r.category }))); toast("Rules saved."); };
  $("#st-rules-learn").onclick = () => {
    // Merchants seen 3+ times that always got the same category
    const by = new Map();
    for (const t of Store.transactions()) {
      const key = (t.desc || "").replace(/[#*\d].*$/, "").trim();
      if (key.length < 4) continue;
      if (!by.has(key)) by.set(key, new Map());
      const m = by.get(key); m.set(t.category, (m.get(t.category) || 0) + 1);
    }
    const have = new Set(CFG.rules.map((r) => r.match.toLowerCase()));
    const sugg = [...by].filter(([k, m]) => m.size === 1 && [...m.values()][0] >= 3 && !have.has(k.toLowerCase()) && CFG.categoryByName.has([...m.keys()][0]))
      .map(([k, m]) => ({ match: k, category: [...m.keys()][0] })).slice(0, 60);
    if (!sugg.length) { toast("No new suggestions."); return; }
    for (const s of sugg) $("#st-rules tbody").insertAdjacentHTML("beforeend", `<tr><td><input data-k="match" value="${esc(s.match)}"></td><td><select data-k="category">${catOpts(s.category)}</select></td>${del}</tr>`);
    toast(`Added ${sugg.length} suggested rules. Review them, then Save rules.`);
  };
  $("#st-backup").onclick = () => Importers.download(`truong-endres-finances-backup-${todayIso()}.json`, new Blob([JSON.stringify(Store.snapshot(), null, 1)], { type: "application/json" }));
  $("#st-export").onclick = () => Importers.exportXlsx(CFG, Store.transactions(), `Truong_Endres_Family_Finances_${todayIso()}.xlsx`);
  $("#st-restore").onchange = async (e) => {
    const snap = JSON.parse(await e.target.files[0].text());
    const n = (snap.transactions || []).length;
    if (!confirm(`Restore ${n} transactions and settings from this backup? Existing items with the same id are overwritten; nothing else is deleted.`)) return;
    await Store.restore(snap); toast("Backup restored.");
  };
  $("#st-folder").onclick = () => openApp(() => Store.pickFolder());
}

start();
