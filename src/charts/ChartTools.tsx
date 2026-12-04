/** The metrics chart header tools: the scale picker (linear, log, % change) and the export menu (CSV, JSON, PNG). */
import type { DropdownItem } from '../lib/uiTypes';
import { downloadText } from '../lib/download';
import { Button } from '../ui/Button';
import { Tooltip } from '../ui/FloatingPanel';
import { Icon } from '../ui/Icon';
import { ClickMenu } from '../ui/ClickMenu';
import { Dropdown } from '../ui/Select';
import type { ScaleMode } from './paneX';
import { colors } from './uplot';

export const SCALE_OPTIONS: DropdownItem<ScaleMode>[] = [
  { value: 0, label: 'Linear' },
  { value: 1, label: 'Log' },
  { value: 2, label: '% change', tooltip: 'Change from the first visible point' },
];

export function ScalePick({ value, onChange }: { value: ScaleMode; onChange: (m: ScaleMode) => void }) {
  return (
    <Dropdown
      items={SCALE_OPTIONS}
      value={value}
      onChange={(v) => onChange(v as ScaleMode)}
      size="sm"
      side="bottom"
      ariaLabel="Scale"
      trigger={
        <Tooltip content="Scale" side="bottom">
          <Button type="button" size="sm" variant="ghost">
            {SCALE_OPTIONS.find((o) => o.value === value)?.label}
          </Button>
        </Tooltip>
      }
    />
  );
}

export type ExportFormat = 'csv' | 'json' | 'png';

const EXPORT_ITEMS: { format: ExportFormat; label: string; icon: string }[] = [
  { format: 'csv', label: 'CSV', icon: 'file-text' },
  { format: 'json', label: 'JSON', icon: 'code' },
  { format: 'png', label: 'PNG', icon: 'image' },
];

/** One PNG of the plots stacked top to bottom, each its whole canvas (plot and axes, no DOM chrome). */
function savePng(filename: string, canvases: HTMLCanvasElement[]): void {
  if (canvases.length === 0) return;
  const out = document.createElement('canvas');
  out.width = Math.max(...canvases.map((c) => c.width));
  out.height = canvases.reduce((h, c) => h + c.height, 0);
  const g = out.getContext('2d');
  if (!g) return;
  g.fillStyle = colors().bg1;
  g.fillRect(0, 0, out.width, out.height);
  let y = 0;
  for (const c of canvases) {
    g.drawImage(c, 0, y);
    y += c.height;
  }
  const a = document.createElement('a');
  a.href = out.toDataURL('image/png');
  a.download = filename;
  a.click();
}

export interface ExportPickProps {
  /** Download name without extension. */
  filename: string;
  csv: () => string;
  json: () => string;
  /** The plots' canvases, top pane first. */
  canvases: () => HTMLCanvasElement[];
}

/** An action menu: each row downloads now, and no row is a selected value. */
export function ExportPick({ filename, csv, json, canvases }: ExportPickProps) {
  const run = (format: ExportFormat) => {
    if (format === 'csv') downloadText(`${filename}.csv`, csv(), 'text/csv');
    else if (format === 'json') downloadText(`${filename}.json`, json(), 'application/json');
    else savePng(`${filename}.png`, canvases());
  };
  return (
    <ClickMenu
      side="bottom"
      items={EXPORT_ITEMS.map((it) => ({
        id: it.format,
        label: (
          <>
            <Icon name={it.icon} className="h-3.5 w-3.5" />
            {it.label}
          </>
        ),
        onSelect: () => run(it.format),
      }))}
      trigger={
        <Tooltip content="Export" side="bottom">
          <Button type="button" size="sm" variant="ghost" title="Export" aria-label="Export" leftIcon={<Icon name="download" className="h-3.5 w-3.5" />} />
        </Tooltip>
      }
    />
  );
}
