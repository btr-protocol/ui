// Page for test/infobox-keys.browser.test.tsx: a modal that closes on Escape (`useDismiss`, as the real ones do)
// holding one InfoTip with a focusable body, a text-only one, two stacked 20px apart and an address copy/explorer pair.
import { CopyAddressButton, ExplorerButton } from '../../src/ui/AddrActions';
import { InfoTip } from '../../src/ui/InfoBox';
import { useDismiss } from '../../src/ui/useDismiss';
import { render } from 'preact';
import { useRef, useState } from 'preact/hooks';

function App() {
  const [open, setOpen] = useState(true);
  const [clicks, setClicks] = useState(0);
  const modal = useRef<HTMLDivElement>(null);
  useDismiss(
    open,
    () => setOpen(false),
    (t) => !!modal.current?.contains(t),
  );
  return (
    <div>
      <output id="state">{open ? 'open' : 'closed'}</output>
      <output id="clicks">{clicks}</output>
      {open && (
        <div id="modal" ref={modal} style={{ display: 'flex', gap: 40, padding: 24 }}>
          <InfoTip
            label="Linked"
            content={
              <button type="button" id="inner" onClick={() => setClicks((c) => c + 1)}>
                copy
              </button>
            }
          />
          <InfoTip label="Plain" content="just words" />
          <InfoTip label="Tall" content="x">
            <span style={{ display: 'block', height: 40, width: 60 }}>two lines</span>
          </InfoTip>
          <div id="stack" style={{ display: 'flex', flexDirection: 'column' }}>
            {['A', 'B'].map((l) => (
              <div key={l} style={{ height: 20, display: 'flex', alignItems: 'center' }}>
                <InfoTip label={`Stack ${l}`} content="x" />
              </div>
            ))}
          </div>
          <div id="addr" class="flex items-center gap-1">
            <CopyAddressButton value="0xabc" />
            <ExplorerButton href="https://example.com" />
          </div>
        </div>
      )}
    </div>
  );
}

const root = document.createElement('div');
document.body.append(root);
render(<App />, root);
