// Page for test/row-blur.browser.test.tsx: a linked table row (`rowProps` + `useLinkedRows`) holding a plain button that
// takes the row's bindings, and the link on `window` so the test reads the hover channel and the row's emphasis mark.
import { render } from 'preact';
import { useRef } from 'preact/hooks';
import { createSeriesLink, useLinkedRows } from '../../src/charts/SeriesHover';

const link = createSeriesLink();
(window as unknown as { hover: () => string | null }).hover = () => link.hover.peek()?.key ?? null;

function Page() {
  const root = useRef<HTMLDivElement>(null);
  useLinkedRows(root, link);
  return (
    <div ref={root}>
      <table style={{ width: '400px', borderCollapse: 'collapse' }}>
        <tbody>
          <tr {...link.rowProps('a')} id="row" style={{ height: '24px' }}>
            <td style={{ padding: 0 }}>
              <button type="button" id="cell" style={{ margin: 0, font: '12px sans-serif' }} {...link.bindings({ key: 'a' }, 'row')}>
                a
              </button>
            </td>
          </tr>
          <tr {...link.rowProps('b')} id="other" style={{ height: '24px' }}>
            <td style={{ padding: 0 }}>b</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

document.body.style.margin = '0';
render(<Page />, document.body);
