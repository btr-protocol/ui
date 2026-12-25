# @btr-protocol/ui

The btr.markets UI kit: Preact components, the fixed-shell layout (Header, Footer, TabBar), theme tokens and a Tailwind 3 preset, extracted from the BTR front so every BTR app looks and behaves the same. TypeScript source only, no build step. MIT.

## Install

```sh
bun add @btr-protocol/ui @btr-protocol/sdk   # npm; JSR: bunx jsr add @btr-protocol/ui
```

Peers: `@btr-protocol/sdk` 1.x, `tailwindcss` 3 (preset; npm only). Runtime deps (`preact`, `@preact/signals`, `lucide-preact`, `@noble/hashes` for `checksumAddress` only) ship with the kit. Fonts (Mozilla Text, Geist Mono; SIL OFL 1.1, licences in `src/assets/fonts/`) ship with the kit.

## Setup

`tailwind.config.js`

```js
import preset from '@btr-protocol/ui/tailwind.preset';
export default {
  presets: [preset],
  content: ['./index.html', './src/**/*.{ts,tsx}', './node_modules/@btr-protocol/ui/src/**/*.{ts,tsx}'],
};
```

PostCSS: `tailwindcss` + `autoprefixer` (the stylesheet carries the `@tailwind` directives). Entry:

```ts
import '@btr-protocol/ui/styles'; // fonts + tokens + base rules + @tailwind
```

## Usage

```tsx
import { Shell, Header, Footer, TabBar, PageShell, WalletButton, ConnectModalHost, ThemeProvider, SOCIAL_ICONS } from '@btr-protocol/ui';

const items = [{ path: '/safety', title: 'Safety', icon: 'shield' }];

<ThemeProvider>
  <Shell
    header={<Header items={items} activePath={path} onNavigate={navigate} brandLabel="Home" right={<WalletButton />} />}
    footer={<Footer social={[{ title: 'GitHub', href: 'https://github.com/btr-protocol', icon: SOCIAL_ICONS.github }]} />}
    tabBar={<TabBar tabs={items} activePath={path} onNavigate={navigate} />}
  >
    <PageShell title="Safety">...</PageShell>
  </Shell>
  <ConnectModalHost />
</ThemeProvider>;
```

Strings are props; the kit is English by default. Routing is the host's: pass `onNavigate`, and call `configureNav({ navigate, openExternal })` once for in-kit links.

## Layout

```
src/styles    tokens.css  fonts.css  index.css  tailwind.preset.js
src/layout    Shell Header Footer TabBar PageShell PageToolbar Notifications
src/ui        Button Badge Input Select(Dropdown, SelectionModal) Table BaseModal ConfirmSheet Feedback Tooltip ...
src/wallet    connect modal (injected + WalletConnect), account guard + signal store, WalletButton (accounts + chains)
src/lib       cn, notifications (toasts), theme, nav seam, address helpers
src/assets    brand/logo.svg, icons/, fonts/
```

Exports: `.`, `./ui`, `./layout`, `./wallet`, `./styles`, `./styles/tokens.css`, `./styles/fonts.css`, `./tailwind.preset`, `./lib/*`, `./assets/*`.

## 0.3 additions

Needs peer `@btr-protocol/sdk` (formatters).

- Formatters (`lib/format`, from the index): `formatUsd`/`formatQty` (auto by magnitude, the one implementation), SDK `formatCompact/Number/Price/Currency/CurrencyCompact/Percent/PercentSig/Yield/Units`, `parseUnits`; metrics `DASH num fmtUsd fmtSignedPct fmtCount fmtRatio fmtApr fmtAge fmtFixed fmtWindowMs feeSplit weightedRate`; amounts `formatBalance formatAmount parseAmountInput formatAmountDisplay parseAmountToBig useAmountInput`. Numbers font: `className="font-numeric"`.
- Chains: `chainIcon(idOrSlug, {mono?})`, `chainSlug`, `ChainGlyph`, `ChainSelect`, `ChainSelectModal`, `chainSelectItems` (mainnets, planned last; `includeTestnets`; props: `{id,name,icon?,explorer?,testnet?,planned?}[]`).
- Forms: `MultiInput`, `SettingRow`, `Slider`, `PercentLadderSlider`, `Field` (label, hint, error, `maxW`).

## 0.4 additions (master-detail kit)

```tsx
import { MasterDetail, Table, StackedIcons, Timeline, ChainMultiSelect } from '@btr-protocol/ui';

// Master list + detail. >= lg: clamp(280px, 22%, 360px) | 1fr. < lg: list -> detail drill-down by `selected`.
<MasterDetail
  selected={!!safeId}            // derive from your route; URL-agnostic
  onBack={() => setSafeId(null)} // Back row and Esc on phones; focus moves to detail, then back to the row
  placeholder={<Empty>Select a Safe</Empty>}
  master={
    <Table noHeader searchable={false} columns={cols} data={safes} rowKey={(s) => s.addr}
      selectedKey={safeId} onSelect={(_, key) => setSafeId(key)} />
  }
  detail={<SafeDetail id={safeId} />}
/>
```

- `Table` `onSelect` + `selectedKey` make rows selectable: `aria-selected`, roving tabindex, ArrowUp/Down/Home/End move focus, Enter/Space/click select. Selected row = detail-pane surface + left primary bar + bold (`SELECTED_ROW`). `noHeader` hides the column header visually (screen readers keep it); every table keeps its frame (outer border, nested radius, row dividers).
- `NavItem.badge` / `badgeLabel` (Header + TabBar): `{ path, title, badge: 3, badgeLabel: '3 transactions awaiting your signature' }`. Hidden at 0, `99+` cap, count is visual, the sentence is read. TabBar labels now ellipsise (no crowding at 360px).
- `<StackedIcons items={[{ id, label, icon }]} max={3} size="sm|md" shape="circle|square" />`: first N icons, `+N` chip, full list as accessible name.
- `<Timeline items={[{ id, icon: 'check', title, meta, href, linkLabel, group: 'Today' }]} empty="No activity yet" />`.
- `<ChainMultiSelect chains={chains} value={ids} onChange={setIds} />`: trigger with stacked chain icons ("All" when full), modal with search, sort and Select All, at least one stays selected.

## 0.5 rules (type scale, icon shapes, one multi picker)

- **Type scale** (`lib/design.ts` `TYPE_SIZES` / `TYPE_WEIGHTS`, enforced by `test/ui-lint.test.ts`): `text-2xs` 11px micro (counters, badges) · `text-xs` 12px meta (captions, heads, helper text) · `text-sm` 14px body · `text-base` 16px emphasis / touch inputs · `text-xl` 20px headings (modal, panel) · `text-2xl` 24px display values · `text-3xl` 30px page title. Weights: `font-normal` (reset), `font-medium`, `font-semibold`. No `lg`, `4xl`, `3xs`, bold, light or arbitrary `text-[…]` sizes. Apps copy `typeViolations` into their own lint.
- **Icon shapes**: chains are rounded squares (`ChainGlyph`, no shape option; chain sets = `<ChainStack chains={[{id,name}]} />`), tokens and protocols circles (`TokenGlyph`, `ProtocolGlyph`). `StackedIcons shape="square"` is the chain stack; the lint fails on chain marks in a round stack.
- **One multi picker**: `MultiSelectModal` (and `SelectionModal`) take `groups` (`[{id,label,icon?,note?}]`, rows carry `group`: pools under their chain; a section with no rows shows its `note`, e.g. "DEX not deployed"; a heading toggles its rows) and `presets` (`[{id,label,ids}]`: "Whole DEX", a pool, an asset; pressed when all picked). `triggerContent` replaces the trigger body.
- Accordions (`Expandable`) carry the chevron at the far right only.

## Checks

`bun install && bunx tsc --noEmit && bun test`

## Light theme

Designed, not mirrored from dark (Linear / Stripe / Mercury family). Dark separates surfaces by lightness; light keeps one warm off-white canvas and lifts content onto white-ish raised surfaces with quiet 1px borders, so nothing glares and nothing reads as a grey block. Text is near-black (never `#000`), every text token is WCAG AAA (>= 7:1) on bg-0..bg-4 and the tints in both themes, the orange accent is darkened for text and used as a tinted background for chips and banners, and the series palette drops yellow/cyan (they vanish on white). Control borders (`--line-ui`), the focus ring (`--focus`) and series are >= 3:1; `--border-color` is a decorative divider only. Everything is a token in `src/styles/tokens.css` (`.light` block); components use no raw colours. `test/contrast.test.ts` computes unrounded WCAG ratios from the tokens for both themes (table-driven matrix).

| Token | Light | Role |
|---|---|---|
| `--bg-0` (`--paper`) | `#f1f0eb` | canvas |
| `--bg-1` (`--raised`) | `#f9f8f5` | panels, header, modals |
| `--bg-2` / `--bg-3` / `--bg-4` | `#ebeae4` / `#e4e3dc` / `#dad9d1` | inset, hover, active |
| `--border-color` / `--bg-5` | `#d9d8d0` / `#c9c8bf` | decorative divider / strong line |
| `--fg-0` / `--fg-1` / `--fg-2` | `#1f1f1c` / `#2d2d29` / `#41413b` | text, secondary, muted (>= 7:1 on bg-0..4) |
| `--fg-3` = `--line-ui` | `#73726b` | control borders, chrome (>= 3:1), never text |
| `--focus` = `--border-color-primary` | `#a85a00` | focus ring and resting primary border (>= 3.5:1 on bg-0..4 and tints) |
| `--fg-primary` (orange text) | `#683300` | AAA on canvas and on `--bg-orange` |
| `--fg-success/error/warning/info/secondary/violet` | `#064831 #791925 #643300 #104851 #173c89 #482481` | tone text, AAA on surfaces and its `--bg-*` tint |
| `--series-1..16` | see tokens.css | chart series, >= 3:1 on bg-0/bg-1 |
| `--brand-safe` | `#0a7a43` (dark: `#12ff80`) | Safe mark |
| `--shadow-sm` / `--shadow-float` | `0 2px 8px` / `0 1px 2px, 0 6px 16px` at 6-8% warm ink | panels / popovers |

## 0.6 wallet

```ts
import { configureWalletConnect, ConnectModalHost, WalletButton, assertActiveAccount, labelsFrom, WALLET_MODAL_LABELS } from '@btr-protocol/ui';

configureWalletConnect({
  projectId: import.meta.env.VITE_WC_PROJECT_ID ?? '', // public Reown client id; '' = installed wallets only
  metadata: { name: 'BTR', description: '…', url: 'https://btr.markets', icons: ['https://btr.markets/pwa/apple-icon-180.png'] },
  chains: () => [143, 1, 56],
  reader: (chainId, method) => readProviderFor(chainId), // every non-signing method; the wallet only signs
  loadSignClient: () => import('@walletconnect/sign-client'),
});

// Lazy: the modal chunk loads on first open. Labels by key, never a hand-mirrored list.
<ConnectModalHost onConnect={async (provider, wallet) => adopt(provider, wallet)} footer={<Terms />} labels={labelsFrom(WALLET_MODAL_LABELS, (k) => t(`wallet.${k}`))} />
<WalletButton chains={chains} address={session} sessionAddress={session} signers={owners} onSwitchAccount={reauthAs} />
await assertActiveAccount(provider, session); // before eth_signTypedData_v4 / eth_sendTransaction
// The barrel never carries the modals: an app with its own state imports `@btr-protocol/ui/wallet/WalletModal` / `.../AccountModal` lazily.
```

One WalletConnect session per origin: connect / restore end every other session in the (origin-wide) sign-client store, other tabs' included. The wallet signs with its ACTIVE account whatever `from` says (Rabby, Ledger Live, most WalletConnect peers), so the kit re-reads `eth_accounts` right before a signature and refuses a mismatch; switching happens in the wallet (`wallet_requestPermissions` picker) and the store follows `accountsChanged`. CSP: WalletConnect needs `connect-src wss://relay.walletconnect.org https://verify.walletconnect.org` and `frame-src https://verify.walletconnect.org` (the set a headless pairing needs with zero violations; sign-client 2.23 never contacts pulse or verify.walletconnect.com).
