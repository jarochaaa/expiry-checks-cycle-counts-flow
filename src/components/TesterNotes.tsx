import { LOCS, LOC_BY_ID, PRODUCTS, batchTotal, productLocs, weightTotal } from '../data';
import { allDone } from '../state';
import type { State } from '../state';

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

/** How to recreate the edge cases on purpose (for the facilitator). */
const EDGE_CASES: { title: string; steps: string[] }[] = [
  {
    title: '1 · Add an expiry date that is not listed',
    steps: ['Open any product (tap the scan icon).', 'Tap “Add Expiry Date”, pick a date that is not in the list in the calendar and Apply.', 'Type the units for that new date. The total now includes a third date.', 'To change a card’s date, tap its pencil icon, pick the new date and Apply (units are kept).', 'To remove an expiry date, see edge case 7.'],
  },
  {
    title: '2 · Force a recount (Stock Discrepancy)',
    steps: ['Count a product with a total different from its expected units (e.g. Sita: 6 + 3 = 9 instead of 10).', 'Confirm. The product goes back to Recount: pills on its cards, a banner on the list and every location restarts from 0.', 'Count it again with the right numbers (or wrong ones) to finish the recount.'],
  },
  {
    title: '3 · Out of Stock on a location',
    steps: ['On the list, slide a card to the left and tap the red area (or swipe all the way).', 'On Chao Tuoi, marking location 2 Out of Stock also triggers a Recount, because the total no longer matches 24.'],
  },
  {
    title: '8 · Same product in several locations',
    steps: ['Chao Tuoi is listed twice from the start: a22-154-112 and a22-155-114 (Product on Multiple Locations).', 'Each location is counted on its own; the expected total is split: location 1 + location 2 = 24 units.'],
  },
  {
    title: '4 · Errors you cannot trigger by tapping',
    steps: ['Scan failed (no connection), wrong product scanned and send/complete failures: use the “Edge cases” group in the left panel.'],
  },
  {
    title: '5 · Weighable product (units + kg)',
    steps: ['Open task 67892 from Cycle Counts and scan Hass Avocado.', 'Each expiry card has Quantity and Weight. Tap either field: the sheet shows both, Enter moves from units to kg.', 'Match: 18.12.2026 → 5 units, 1.2 kg · 02.01.2027 → 4 units, 0.9 kg (expected 9 units).', 'Any other total of units triggers the Stock Discrepancy and a Recount.'],
  },
  {
    title: '6 · Weight-only product (kg)',
    steps: ['In task 67892, scan Fresh Ginger Root: only Weight (kg) is captured.', 'Match: 30.11.2026 → 2.5 kg · 14.12.2026 → 1.5 kg (expected 4 kg).', 'Decimals accept a dot or a comma, up to 3 decimals.'],
  },
  {
    title: '7 · Delete an expiry date',
    steps: ['On any product page, slide an expiry card to the left and tap the dark red area.', 'The card disappears and its units / kg no longer count.'],
  },
];

/** Desktop-only side box: what to do on the current screen and which numbers to type (a hint for the facilitator). */
export function TesterNotes({ s, code }: { s: State; code: string }) {
  let title = 'Tester notes';
  const lines: string[] = [];
  let match: { date: string; qty: number }[] | null = null;

  if (s.pdp) {
    const loc = LOC_BY_ID[s.pdp.loc];
    const p = PRODUCTS[loc.product];
    const all = productLocs(loc.product);
    const idx = all.indexOf(loc.id) + 1;
    title = p.name;
    lines.push(`Expected total: ${p.expected} ${p.kind === 'weight' ? 'kg' : 'units'}${all.length > 1 ? ` across ${all.length} locations` : ''}.`);
    lines.push(`This location (${loc.code}) has ${loc.dates.length} expiry date${loc.dates.length > 1 ? 's' : ''}: ${loc.dates.join(', ')}.`);
    if (all.length > 1) {
      const others = all.filter((l) => l !== loc.id).map((l) => `${LOC_BY_ID[l].code} (location ${LOC_BY_ID[l].num})`);
      lines.push(`Location ${idx} of ${all.length}. Other location: ${others.join(', ')}${all.some((l) => LOC_BY_ID[l].unlockedBy) ? ', created after the first one is counted' : ''}.`);
      const counted = all.filter((l) => l !== loc.id && s.locs[l].done).reduce((n, l) => n + s.locs[l].count, 0);
      if (counted) lines.push(`Already counted elsewhere: ${counted}. This location needs ${p.expected - counted} to match.`);
    }
    if (p.kind === 'unit') {
      match = loc.dates.map((date, i) => ({ date, qty: loc.pass[i] }));
      lines.push(`Those quantities add up to ${sum(loc.pass)} units at this location.`);
    } else {
      lines.push(p.kind === 'weight' ? 'Weight-only product: type the kg per date, e.g. ' + loc.dates.map((d, i) => `${d} → ${loc.passW![i]} kg`).join(', ') + ` (total ${sum(loc.passW!)} kg).` : 'Weighable product: type units AND kg per date, e.g. ' + loc.dates.map((d, i) => `${d} → ${loc.pass[i]} units, ${loc.passW![i]} kg`).join(', ') + ` (total ${sum(loc.pass)} units).`);
      lines.push('Decimals use a dot or comma (up to 3 decimals). Enter moves from units to kg.');
    }
    if (idx === all.length) {
      const others = all.filter((l) => l !== loc.id).reduce((n, l) => n + s.locs[l].count, 0);
      lines.push(`To see a Stock Discrepancy: type a total other than ${p.expected - others}, then Confirm.`);
    }
    lines.push(`Typed so far: ${p.kind === 'weight' ? weightTotal(s.pdp.batches) + ' kg' : batchTotal(s.pdp.batches)}. Swipe a card to the left to delete that expiry date. “Add Expiry Date” adds an expiry date that is not listed.`);
    if (s.recount[loc.product]) lines.unshift('RECOUNT: all locations of this product start again from 0.');
  } else if (s.screen === 'audits') {
    title = 'Cycle Counts';
    lines.push('Task 67891 is a built-in test task (3 unit products) so you can try Pelican without Inventory Management (IM). Task 67892 has the weighable products: Avocado (units + kg) and Ginger (kg only).');
    lines.push('Tasks sent from IM (Create Count Task → Expiry Checks → Expiry Sample → Create) land above it in To do, with the same ID as in IM and only their own SKUs.');
    lines.push('Removal Tasks is a view only.');
  } else if (s.screen === 'skus') {
    title = 'Product list';
    lines.push('Products: ' + Object.values(PRODUCTS).map((p) => `${p.name} (${p.expected})`).join(' · ') + '.');
    lines.push('Tap the scan icon on a card: it simulates a successful scan and opens the product page.');
    lines.push('Slide a card to the left to mark it Out of Stock.');
    if (LOCS.some((l) => l.unlockedBy && !s.unlocked[l.id])) lines.push('Chao Tuoi’s second location appears after its first location is counted.');
    if (allDone(s)) lines.push('Everything is checked: Complete is enabled.');
  } else if (s.screen === 'language') {
    title = 'Language';
    lines.push('Opened from the ? icon on Cycle Counts (A1). English is the default; Spanish and Arabic (RTL) are available.');
    lines.push('Picking one applies it and returns to Cycle Counts. The EN / ES / AR buttons in the left panel switch it anywhere.');
    lines.push('The orange task banner and this box stay in English.');
  } else if (s.screen === 'summary') {
    title = 'Summary';
    lines.push('“Got it!” or the back arrow restarts the prototype.');
    lines.push('The Android Back button (bottom bar) closes the top layer: alert, sheet, product page, list.');
  }

  return (
    <aside className="tester-notes" aria-label="Tester notes">
      <div className="tester-notes__tag">Facilitator hints · view {code}</div>
      <h2>{title}</h2>
      {match && (
        <div className="expect">
          <p className="expect__title">Type these quantities to match</p>
          {match.map((m) => (
            <div key={m.date} className="expect__row">
              <span className="expect__date">{m.date}</span>
              <span className="expect__qty">{m.qty}</span>
            </div>
          ))}
        </div>
      )}
      <ul>
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      <details className="edge" open={!!s.pdp || s.screen === 'skus'}>
        <summary>Edge cases · how to recreate them</summary>
        {EDGE_CASES.map((e) => (
          <div key={e.title} className="edge__case">
            <h3>{e.title}</h3>
            <ol>
              {e.steps.map((st, i) => (
                <li key={i}>{st}</li>
              ))}
            </ol>
          </div>
        ))}
      </details>
    </aside>
  );
}
