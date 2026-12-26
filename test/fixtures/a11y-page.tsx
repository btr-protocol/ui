// Page for test/a11y.browser.test.tsx: touch table rows, linked-row dimming, forced-colour controls.
import { render } from 'preact';
import { Swatch } from '../../src/charts/ChartShell';
import { AddressDisplay } from '../../src/ui/AddrActions';
import { Slider } from '../../src/ui/Slider';
import { Switch } from '../../src/ui/Switch';
import { Table } from '../../src/ui/Table';

const rows = ['a', 'b', 'c'].map((id) => ({ id }));
// The front's AddressLabel trigger: a 24px button in a cell.
const cell = (r: { id: string }) => <button type="button" aria-label={`addr ${r.id}`} className="inline-flex min-h-6 min-w-6 items-center">0x{r.id}</button>;
const columns = [{ key: 'id', label: 'Address', render: cell }];
const addrCols = [{ key: 'id', label: 'Address', render: (r: { id: string }) => <AddressDisplay value={`0x${r.id.repeat(40)}`} explorerHref="https://example.com" /> }];

render(
  <div style={{ padding: 16, width: 600 }}>
    <div id="plain"><Table columns={columns} data={rows} rowKey={(r) => r.id} searchable={false} title="Plain" /></div>
    <div id="virt"><Table columns={columns} data={rows} rowKey={(r) => r.id} searchable={false} title="Virtual" virtual={{ maxHeight: 300 }} /></div>
    <div id="addr"><Table columns={addrCols} data={rows} rowKey={(r) => r.id} searchable={false} title="Addresses" /></div>
    <div id="linked">
      <p data-key="one" data-dim className="text-sm text-fg-1"><Swatch color="#2f6bd9" />Dimmed row 1.00</p>
      <p data-key="two" data-hidden className="text-sm text-fg-1"><Swatch color="#a85a00" />Hidden row 2.00</p>
      <p data-key="three" className="text-sm text-fg-1"><Swatch color="#a85a00" />Plain row 3.00</p>
    </div>
    <div id="fc" style={{ display: 'flex', gap: 24, alignItems: 'center', padding: 16 }}>
      <Switch id="sw-off" aria-label="off" checked={false} onCheckedChange={() => {}} />
      <Switch id="sw-on" aria-label="on" checked onCheckedChange={() => {}} />
      <div style={{ width: 200 }}><Slider defaultValue={[40]} /></div>
    </div>
  </div>,
  document.body.appendChild(document.createElement('div')),
);
