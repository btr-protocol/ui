// Page for test/popover-gap.browser.test.tsx: an InfoTip glyph and a plain Tooltip in one HeaderBar meta row (a stretching flex row).
import { Tooltip } from '../../src/ui/FloatingPanel';
import { InfoTip } from '../../src/ui/InfoBox';
import { HeaderBar } from '../../src/ui/Panel';
import { render } from 'preact';

function App() {
  return (
    <div id="page" style={{ padding: 40 }}>
      <HeaderBar
        title="Metric views"
        meta={
          <>
            <InfoTip label="About metric views" content="Explains the views." />
            <Tooltip content="plain">
              <button type="button" aria-label="Plain">
                p
              </button>
            </Tooltip>
          </>
        }
      />
    </div>
  );
}

const root = document.createElement('div');
document.body.append(root);
render(<App />, root);
