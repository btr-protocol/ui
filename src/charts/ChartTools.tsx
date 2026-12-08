/** The metrics chart header tools: the scale picker (linear, log, % change) and the export menu (CSV, JSON, PNG). Both are the one Dropdown in its toolbar cell. */
import type { DropdownItem } from '../lib/uiTypes';
import { downloadText } from '../lib/download';
import { Dropdown } from '../ui/Select';
import { Icon } from '../ui/Icon';
import { TOOLBAR_ICON } from '../ui/toolbar';
import type { ScaleMode } from './paneX';
import { colors } from './uplot';

export const SCALE_OPTIONS: DropdownItem<ScaleMode>[] = [
  { value: 0, label: 'Linear' },
  { value: 1, label: 'Log' },
  { value: 2, label: '% change', tooltip: 'Change from the first visible bar' },
];

/** THE scale picker: the swap toolbar and every metrics chart header. */
export function ScalePick({ value, onChange }: { value: ScaleMode; onChange: (m: ScaleMode) => void }) {
  return (
    <Dropdown
      variant="toolbar"
      label="Price scale"
      items={SCALE_OPTIONS}
      value={value}
      onChange={(v) => onChange(v as ScaleMode)}
      side="bottom"
    />
  );
}

export type ExportFormat = 'csv' | 'json' | 'png';

const EXPORT_ITEMS: DropdownItem<ExportFormat>[] = [
  { value: 'csv', label: 'CSV', icon: 'file-text' },
  { value: 'json', label: 'JSON', icon: 'code' },
  { value: 'png', label: 'PNG', icon: 'image' },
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
  /** False when the chart has no rows: every format is a no-op. Default: always true. */
  hasRows?: () => boolean;
}

/** An action menu: each row downloads now, and no row is a selected value (the value stays empty). */
export function ExportPick({ filename, csv, json, canvases, hasRows = () => true }: ExportPickProps) {
  const run = (format: ExportFormat) => {
    if (!hasRows()) return;
    if (format === 'csv') downloadText(`${filename}.csv`, csv(), 'text/csv');
    else if (format === 'json') downloadText(`${filename}.json`, json(), 'application/json');
    else savePng(`${filename}.png`, canvases());
  };
  return (
    <Dropdown
      variant="toolbar"
      label="Export"
      items={EXPORT_ITEMS}
      value={'' as ExportFormat}
      onChange={(f) => run(f as ExportFormat)}
      side="bottom"
      className={TOOLBAR_ICON}
      trigger={<Icon name="download" className="h-4 w-4" />}
    />
  );
}
