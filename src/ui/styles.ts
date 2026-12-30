/** Dark and light local-first stylesheet for sst ui. System fonts only; no CDN. */
import { SOVEREIGN_DARK_TOKENS as d } from './brand.ts';

const THEME = `:root{--bg:${d.bgCanvas};--surface:${d.bgSurface};--subtle:${d.bgSubtle};--nav:${d.bgNav};--border:${d.border};--strong:${d.borderStrong};--ink:${d.inkPrimary};--ink2:${d.inkSecondary};--muted:${d.inkMuted};--accent:${d.accent};--gold:${d.gold};--ok:${d.emerald};--danger:${d.danger};--link:#9ecbff;--link-hover:#d6e9ff;--focus:#e8c872;}`;

const LIGHT = `:root[data-theme="light"]{--bg:#f4f1ea;--surface:#ffffff;--subtle:#ece7dc;--nav:#efeae0;--border:#d5cfc3;--strong:#b7aa96;--ink:#1c1915;--ink2:#3d3830;--muted:#5c564c;--accent:#8a6a1f;--gold:#7a5b12;--ok:#1f7a4d;--danger:#b42318;--link:#0b4f9c;--link-hover:#08386f;--focus:#0b4f9c;}`;

const BASE = [
  '*{box-sizing:border-box}',
  'body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--ink);font-variant-numeric:tabular-nums;line-height:1.5}',
  'header{background:var(--nav);border-bottom:1px solid var(--strong);padding:12px 20px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center}',
  '.brand{display:flex;align-items:center;gap:10px;font-weight:700}',
  '.muted{color:var(--muted);font-size:.8rem}',
  'nav{display:flex;gap:8px;flex-wrap:wrap}',
  'button,input,select,textarea{font-family:inherit}',
  'button{background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:6px 12px;cursor:pointer}',
  'button.active,button:hover{border-color:var(--accent)}',
  'button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--focus);outline-offset:2px}',
  '.btn-accent{background:var(--accent);color:var(--bg);border-color:var(--accent);font-weight:600}',
  ':root[data-theme="light"] .btn-accent{color:#fff}',
  'a{color:var(--link);text-decoration:underline}',
  'a:hover,a:focus{color:var(--link-hover)}',
  'main{max-width:1180px;margin:20px auto;padding:0 16px 40px}',
  '.panel{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:16px;margin-bottom:16px}',
  'h2{margin:0 0 12px;font-size:.95rem;border-left:3px solid var(--accent);padding-left:10px;text-transform:uppercase;letter-spacing:.04em}',
  'label{display:block;font-size:.78rem;color:var(--muted);margin:8px 0 4px}',
  'input,select,textarea{width:100%;background:var(--bg);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:8px}',
  'textarea{min-height:90px}',
  '.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}',
  'html,body{max-width:100%;overflow-x:hidden}',
  '.table-wrap{overflow-x:auto;max-width:100%;-webkit-overflow-scrolling:touch}',
  'table{width:100%;border-collapse:collapse;font-size:.86rem}',
  'th,td{padding:7px 8px;border-bottom:1px solid var(--border);text-align:left;vertical-align:top}',
  'th{color:var(--muted);background:var(--subtle)}',
  'th.num,td.num{text-align:right;font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1;white-space:nowrap}',
  'tr.selected td{background:var(--subtle)}',
  'pre{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%}',
  '.ok{color:var(--ok)}.danger{color:var(--danger)}.gold{color:var(--gold)}',
  '.hidden{display:none}',
  '.form-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}',
  '.panel form{margin-bottom:20px}',
  '.panel form:last-child{margin-bottom:0}',
  '.panel form > button{margin-top:16px}',
  '.panel-subheading{margin-top:24px;padding-top:20px;border-top:1px solid var(--border)}',
  '.table-wrap{margin:12px 0 20px}',
  '.journal-table{table-layout:fixed}',
  '.journal-table th:nth-child(2),.journal-table td:nth-child(2),.journal-table th:nth-child(3),.journal-table td:nth-child(3){width:8.5rem}',
  'input[type=file]{padding:6px 8px}',
  'input[type=file]::file-selector-button{background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:6px;padding:6px 12px;margin-right:10px;cursor:pointer}',
  '.grid>*{min-width:0}',
  '.hint{color:var(--muted);font-size:.8rem}',
  '.rate-result{margin-top:12px}',
  '.location-choice{margin-top:12px}',
  '.tax-id-editor{margin-top:20px}',
  '.tax-id-editor h3{font-size:.9rem;margin:0 0 10px}',
  '.tax-id-table{table-layout:fixed}',
  '.tax-id-jurisdiction{width:43%}.tax-id-number{width:43%}.tax-id-action{width:14%}',
  '.tax-id-table td{vertical-align:middle}',
  '.tax-id-table button{width:100%;padding:8px 4px}',
  '.tax-id-add{margin-top:10px}',
  '.tax-id-editor [hidden]{display:none}',
  '@media (max-width:1024px){header{padding:10px 12px}main{margin:12px auto;padding:0 12px 24px}.panel{padding:12px}nav button{padding:6px 8px}}',
  '@media (max-height:768px){main{margin-top:8px}h2{margin-bottom:8px}}',
].join('\n');

/** Full CSS served at /app.css. */
export function renderStylesheet(): string {
  return `${THEME}\n${LIGHT}\n${BASE}\n`;
}
