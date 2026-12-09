// Page for test/dropdown-label.browser.test.tsx: kit Dropdowns pinned to the right edge (their panels must be pulled
// back inside the viewport), one with short captions, one with a caption too long to fit, one with a label too long
// to fit, and one pinned to the bottom edge so its panel opens upward.
import { Dropdown } from '../../src/ui/Select';
import { render } from 'preact';

const SHORT = [
  { value: 'excl', label: 'Excluding revenue', detail: 'Drops LP fee, hook yield' },
  { value: 'incl', label: 'Including revenue', detail: 'Adds LP fee, hook yield' },
];
const LONG = [
  { value: 'a', label: 'Including revenue', detail: 'Plus the LP fee and hook yield paid to LPs and every other long caption' },
  { value: 'b', label: 'Beta' },
];
const WIDE = [
  { value: 'w', label: 'A label far wider than the twenty two rem panel can hold at all', detail: 'Tail' },
  { value: 'x', label: 'Short' },
];
const LOW = [
  { value: 'a', label: 'Including revenue', detail: 'Adds LP fee, hook yield' },
  { value: 'b', label: 'Beta' },
];

function App() {
  return (
    <div id="page" style={{ padding: 8, display: 'flex', justifyContent: 'flex-end', gap: 16 }}>
      <Dropdown variant="toolbar" label="Revenue" value="excl" onChange={() => {}} items={SHORT} />
      <Dropdown label="Long" value="a" onChange={() => {}} items={LONG} />
      <Dropdown label="Wide" value="x" onChange={() => {}} items={WIDE} />
      <div style={{ position: 'fixed', bottom: 8, left: 8 }}>
        <Dropdown label="Drop" value="a" onChange={() => {}} items={LOW} />
      </div>
    </div>
  );
}

const root = document.createElement('div');
document.body.append(root);
render(<App />, root);
