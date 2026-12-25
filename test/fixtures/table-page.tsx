// Page for test/table-header.browser.test.tsx: a Table header with title + freshness + segments + search.
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { SegmentedControl } from '../../src/ui/SegmentedControl';
import { ScrollPane } from '../../src/ui/ScrollPane';
import { Table } from '../../src/ui/Table';

const KINDS = ['All', 'Swap', 'Deposit', 'Withdraw'].map((l) => ({ value: l.toLowerCase(), label: l }));
const WIDE = Array.from({ length: 8 }, (_, i) => ({ key: `c${i}`, label: `Column ${i}` }));
const wideRows = Array.from({ length: 3 }, (_, i) => ({ id: `w${i}`, ...Object.fromEntries(WIDE.map((c) => [c.key, `cell ${i}`])) }));
const rows = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, name: `Row ${i}`, v: i }));

function Page() {
  const [k, setK] = useState('all');
  return (
    <>
      <div id="t" style={{ padding: 16 }}>
        <Table
          title="Recent activity"
          resetKey={k}
          meta={
            <div className="flex items-center gap-2 flex-wrap">
              <span id="fresh" className="text-xs">1s ago</span>
              <SegmentedControl size="xs" aria-label="Action kind" options={KINDS} value={k} onChange={setK} />
            </div>
          }
          columns={[{ key: 'name', label: 'Name' }, { key: 'v', label: 'Value', align: 'right' }]}
          data={rows}
          rowKey={(r) => r.id}
          searchPlaceholder="Filter tx, action, payer, receiver, token"
        />
      </div>
      <div id="x" style={{ padding: 16 }}>
        <Table
          title="Expandable"
          columns={[{ key: 'name', label: 'Name' }]}
          data={rows}
          rowKey={(r) => r.id}
          searchable={false}
          expand={{ href: 'https://example.test/activity' }}
        />
      </div>
      <div id="g" style={{ padding: 16, width: 420 }}>
        <Table
          title="Overflowing"
          searchable={false}
          columns={[{ key: 'name', label: 'Name' }, { key: 'v', label: 'Value', align: 'right', sortable: true }]}
          data={Array.from({ length: 60 }, (_, i) => ({ id: `g${i}`, name: `Gut ${i}`, v: i }))}
          rowKey={(r) => r.id}
          virtual={{ rowHeight: 28, maxHeight: 200 }}
        />
      </div>
      <div id="mp" style={{ width: 300, height: 120, display: 'flex', flexDirection: 'column' }}>
        <ScrollPane header={<div id="mh" style={{ width: 900 }}><button type="button">Sort</button></div>}>
          <div id="mb" style={{ width: 900, height: 80 }}>rows</div>
        </ScrollPane>
      </div>
      {/* Touch-scroll scenario: an outer vertical scroller holding a phone table and a ScrollPane-wrapped one. */}
      <div id="outer" style={{ height: 500, overflowY: 'auto' }}>
        <div style={{ height: 200 }} />
        <div id="tt"><Table searchable={false} columns={WIDE} data={wideRows} rowKey={(r) => r.id as string} /></div>
        <div style={{ height: 100 }} />
        <div id="sp">
          <ScrollPane horizontal>
            <Table searchable={false} columns={WIDE} data={wideRows} rowKey={(r) => r.id as string} />
          </ScrollPane>
        </div>
        <div style={{ height: 1500 }} />
      </div>
    </>
  );
}
render(<Page />, document.body.appendChild(document.createElement('div')));
