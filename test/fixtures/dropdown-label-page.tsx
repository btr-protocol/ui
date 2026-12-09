// Page for test/dropdown-label.browser.test.tsx: two kit Dropdowns pinned to the right edge (their panels must be pulled
// back inside the viewport), one with short captions and one with a caption too long to fit.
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

function App() {
  return (
    <div id="page" style={{ padding: 8, display: 'flex', justifyContent: 'flex-end', gap: 16 }}>
      <Dropdown variant="toolbar" label="Revenue" value="excl" onChange={() => {}} items={SHORT} />
      <Dropdown label="Long" value="a" onChange={() => {}} items={LONG} />
    </div>
  );
}

const root = document.createElement('div');
document.body.append(root);
render(<App />, root);
