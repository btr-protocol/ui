// Page for test/a11y.browser.test.tsx: touch table rows, linked-row dimming, forced-colour controls.
import { render } from 'preact';
import { Swatch } from '../../src/charts/ChartShell';
import { AddressDisplay } from '../../src/ui/AddrActions';
import { SearchInput } from '../../src/ui/SearchInput';
import { Slider } from '../../src/ui/Slider';
import { Switch } from '../../src/ui/Switch';
import { Table } from '../../src/ui/Table';

const rows = ['a', 'b', 'c'].map((id) => ({ id }));
// The front's AddressLabel trigger: a 24px button in a cell.
const cell = (r: { id: string }) => <button type="button" aria-label={`addr ${r.id}`} className="inline-flex min-h-6 min-w-6 items-center">0x{r.id}</button>;
const columns = [{ key: 'id', label: 'Address', render: cell }];
const addrCols = [{ key: 'id', label: 'Address', render: (r: { id: string }) => <AddressDisplay value={`0x${r.id.repeat(40)}`} explorerHref="https://example.com" /> }];

const wideCols = Array.from({ length: 8 }, (_, i) => ({ key: `c${i}`, label: `Column ${i}`, render: (r: { id: string }) => (i === 1 ? <a href="#x" className="relative block h-8 w-40">link {r.id}</a> : `cell ${i} ${r.id}`) }));

render(
  <div style={{ padding: 16, width: 600 }}>
    <div id="plain"><Table columns={columns} data={rows} rowKey={(r) => r.id} searchable={false} title="Plain" /></div>
    <div id="virt"><Table columns={columns} data={rows} rowKey={(r) => r.id} searchable={false} title="Virtual" virtual={{ maxHeight: 300 }} /></div>
    <div id="wide"><Table columns={wideCols} data={rows} rowKey={(r) => r.id} searchable={false} title="Wide" /></div>
    <div id="addr"><Table columns={addrCols} data={rows} rowKey={(r) => r.id} searchable={false} title="Addresses" /></div>
    <table id="linked"><tbody>
      <tr data-key="one" data-dim className="text-sm text-fg-1"><td><span className="inline-flex items-center gap-1"><Swatch color="#2f6bd9" />Dimmed row</span></td><td>1.00</td></tr>
      <tr data-key="two" data-hidden className="text-sm text-fg-1"><td><span className="inline-flex items-center gap-1"><Swatch color="#a85a00" />Hidden row</span></td><td>2.00</td></tr>
      <tr data-key="three" className="text-sm text-fg-1"><td><span className="inline-flex items-center gap-1"><Swatch color="#a85a00" />Plain row</span></td><td>3.00</td></tr>
    </tbody></table>
    <table id="nest"><tbody>
      <tr data-key="outer" data-dim><td><Swatch color="#2f6bd9" /><table><tbody><tr data-key="inner" data-emph><td><Swatch color="#a85a00" /></td></tr></tbody></table></td></tr>
    </tbody></table>
    <table id="sel"><tbody><tr data-row aria-selected="true"><td><span id="sel-text" className="text-fg-3">selected</span></td></tr></tbody></table>
    <button type="button" id="tb-active" className="toolbar-btn toolbar-btn-active">Active</button>
    <div id="search"><SearchInput variant="header" value="" onChange={() => {}} /></div>
    <div id="fc" style={{ display: 'flex', gap: 24, alignItems: 'center', padding: 16 }}>
      <Switch id="sw-off" aria-label="off" checked={false} onCheckedChange={() => {}} />
      <Switch id="sw-on" aria-label="on" checked onCheckedChange={() => {}} />
      <div style={{ width: 200 }}><Slider defaultValue={[40]} /></div>
    </div>
  </div>,
  document.body.appendChild(document.createElement('div')),
);
