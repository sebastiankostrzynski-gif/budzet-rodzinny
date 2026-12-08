function incomeReceiptActive(command) {
  return Boolean(command && !/^Błąd/i.test(command.result || ''));
}

// The phone publication may predate a verified external credit in the mail register.
function mergeMailIncome(income, sources, commands, day) {
  const {notices, movements, receipts, months, technical, salaryMarkers} = sources;
  const bankKey = key => String(key || '').replace(/^bank-n26\|/, '');
  const byId = new Map(notices.map(notice => [notice[0], notice]));
  const rows = income.rows.map(row => ({...row}));
  for (const [id, bookedDay, direction, cents, apiId, mailMarker, bankMarker] of movements) {
    const n = byId.get(id);
    if (!n || direction !== 'CRDT' || n[3] !== 'RACHUNEK' || n[4] !== direction || n[5] !== 'R2' ||
        n[7] !== 'PLN' || n[6] !== cents || !Number.isSafeInteger(cents) || cents <= 0 ||
        !/^[a-f0-9]{16}$/.test(id) || !day(bookedDay) || day(n[2]) !== day(bookedDay)) continue;
    const date = day(bookedDay), mail = 'external-mail|' + id;
    const proof = n[13] === 'POTWIERDZONE W API' && n[14] && bankKey(n[14]);
    const bank = bankKey(apiId) || proof;
    if (bank && (!/\|\d{4}-\d{2}-\d{2}\/[^/]+\/[^/]+$/.test(bank) ||
        (proof && bank !== proof) || movements.some(m => m[0] !== id && bankKey(m[4]) === bank))) continue;
    const aliases = bank ? [mail, bank, 'bank-n26|' + bank] : [mail];
    const linked = rows.filter(row => aliases.includes(row.key));
    if (linked.some(row => row.account !== 'R2' || (row.currency || 'PLN') !== 'PLN' ||
        row.amountCents !== cents || (!bank && row.date !== date))) continue;
    const entries = receipts.filter(r => aliases.includes(r[0]));
    const receipt = entries[0];
    if (entries.length > 1 || (receipt && (receipt[3] !== cents || day(receipt[4]) !== date ||
        !receipt[1] || !receipt[2] || !receipt[5]))) continue;
    if (!receipt && (salaryMarkers?.has(mailMarker) || salaryMarkers?.has(bankMarker))) {
      for (const row of linked) rows.splice(rows.indexOf(row), 1);
      continue;
    }
    if (!linked.length) {
      if (!months.has(date.slice(0,7)) || (!receipt && (n[15] !== id || !n[11] || salaryMarkers === null)) ||
          technical.has(id) || (bank && technical.has(bank))) continue;
    }
    const active = linked.find(row => row.decision || incomeReceiptActive(commands.get(row.key)));
    const commandKey = aliases.find(key => incomeReceiptActive(commands.get(key)));
    const chosen = active || linked.find(row => row.key === mail) || linked[0];
    const row = {...chosen, key:commandKey || chosen?.key || mail, account:'R2', currency:'PLN',
      amountCents:cents, date, merchant:chosen?.merchant || n[11], incomeAliases:aliases};
    if (receipt) {
      row.decision = {sheetName:receipt[1], description:receipt[2]};
      row.incomeLedgerReceipt = true;
    } else if ((!chosen || /^Błąd/i.test(commands.get(mail)?.result || '')) && !active && n[15] === id && row.key === mail) {
      row.freshMailIncome = true;
    }
    for (const old of linked) rows.splice(rows.indexOf(old), 1);
    rows.push(row);
  }
  // An API row can arrive before an explicit alias. Keep the verified mail actionable.
  // A different payout reference is a separate transaction, even on the same day.
  const payoutRef = row => String(row.merchant || '').match(/\bPAYOUT[-\s]+(\d+)\b/i)?.[1];
  const sender = row => String(row.merchant || '').replace(/^Wpływ z maila:\s*/i, '').split(' · ')[0]
    .toLocaleUpperCase('pl').replace(/[^\p{L}\d]+/gu, ' ').trim();
  const pendingLink = rows.filter(r => r.incomeAliases?.length === 1 && r.key === r.incomeAliases[0] && payoutRef(r));
  for (const row of rows) {
    if (row.account !== 'R2' || (row.currency || 'PLN') !== 'PLN' || row.incomeAliases ||
        !/\|\d{4}-\d{2}-\d{2}\/[^/]+\/[^/]+$/.test(row.key)) continue;
    const matches = pendingLink.filter(mail => mail.date === row.date && mail.amountCents === row.amountCents &&
      (!payoutRef(row) || payoutRef(row) === payoutRef(mail)) && (sender(row) + ' ').startsWith(sender(mail) + ' '));
    if (row.decision || incomeReceiptActive(commands.get(row.key))) {
      for (const mail of matches) if (!mail.decision && !incomeReceiptActive(commands.get(mail.key))) mail.incomeLinkPending = true;
    } else if (matches.length) row.incomeLinkPending = true;
  }
  return rows;
}

// A receipt can reach the R2 income queue before its bank confirmation.
function reconcileIncomeRows(rows, commands = new Map()) {
  const sender = row => String(row.merchant || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/Ł/g, 'L')
    .replace(/^WPLYW Z MAILA:\s*/, '').replace(/[^A-Z0-9]+/g, ' ').trim();
  const mails = rows.filter(r => /^external-mail\|[0-9a-f]{16}$/.test(r.key));
  const bankRows = rows.filter(r => /\|\d{4}-\d{2}-\d{2}\/[^/]+\/[^/]+$/.test(r.key));
  const pairs = new Map(), counts = new Map();
  for (const bank of bankRows) {
    const name = sender(bank);
    if (bank.account !== 'R2' || !Number.isSafeInteger(bank.amountCents) || bank.amountCents <= 0 || !bank.date || !name) continue;
    const candidates = mails.filter(mail => {
      if (mail.account !== bank.account || mail.date !== bank.date || mail.amountCents !== bank.amountCents ||
          (mail.currency || 'PLN') !== (bank.currency || 'PLN')) return false;
      const full = sender(mail);
      return full === name || (name.length >= 16 && name.split(' ').length >= 3 && full.startsWith(name + ' '));
    });
    pairs.set(bank, candidates);
    for (const mail of candidates) counts.set(mail, (counts.get(mail) || 0) + 1);
  }
  const hidden = new Set();
  for (const [bank, candidates] of pairs) {
    if (candidates.length !== 1 || counts.get(candidates[0]) !== 1) continue;
    const mail = candidates[0];
    const hasState = row => row.tradeTransfer || row.settledRedemption || row.decision || incomeReceiptActive(commands.get(row.key));
    if (hasState(bank) && hasState(mail)) continue;
    if (hasState(bank) || hasState(mail)) hidden.add(hasState(bank) ? mail : bank);
    else hidden.add(bank);
  }
  return rows.filter(row => !hidden.has(row));
}
