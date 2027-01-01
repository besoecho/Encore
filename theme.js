export const theme = `
:host { color-scheme:light; }
* { box-sizing:border-box; -webkit-tap-highlight-color:transparent; }
dialog {
    --ink:#293e42; --muted:#637679; --line:#dce7e6; --mint:#e5f3ef; --accent:#246e61;
    --paper:#fcfefd; --pale:#f3f7f6; --danger:#a74852;
    padding:0; margin:auto; color:var(--ink); background:var(--paper); border:1px solid var(--line);
    border-radius:15px; box-shadow:0 10px 42px #142b3830;
    width:min(316px,calc(100vw - 28px)); max-width:none;
    max-height:min(84dvh,var(--visual,84vh),610px); overflow:hidden;
    font:400 13px/1.45 var(--mainFontFamily,system-ui),sans-serif;
    text-align:left; text-shadow:none; letter-spacing:normal;
}
.config { display:grid; gap:6px; grid-template-columns:minmax(0,1fr); }
.config select { width:100%; font:inherit; border:1px solid var(--line); background:var(--pale); color:var(--ink); min-height:30px; }
.fixed { flex:none; }
.estimate { width:48px; flex:none; padding:4px; text-align:center; appearance:textfield; }
.hint { display:block; overflow-wrap:anywhere; line-height:1.5; margin:3px 0; }
.hint:empty { display:none; }
dialog[open] { display:flex; flex-direction:column; }
dialog::backdrop { background:#172b374d; }
header,footer,.row,.tools { display:flex; align-items:center; gap:6px; min-width:0; }
header,footer { flex:none; padding:6px 10px; }
header { border-bottom:1px solid var(--line); }
footer { border-top:1px solid var(--line); }
main { padding:8px 12px; overflow:auto; min-height:0; overscroll-behavior:contain; scrollbar-width:thin; }
h2 { margin:0; font-size:14px; letter-spacing:.03em; font-weight:650; }
.grow { flex:1; min-width:0; }
.cut { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
button,input,textarea { font:inherit; color:inherit; margin:0; background:none; border:0; border-radius:7px; }
button,summary { cursor:pointer; user-select:none; }
button { min-height:30px; padding:3px 8px; white-space:nowrap; }
button:active { background:var(--line); }
button:disabled { opacity:.45; cursor:default; }
button:focus-visible,summary:focus-visible { outline:2px solid var(--accent); outline-offset:-2px; }
button.icon { font:21px/1 system-ui; width:31px; padding:0; color:var(--muted); }
b { font-weight:600; }
.muted,small,.soft,.warn { font-size:12px; color:var(--muted); }
.soft { background:var(--mint); color:var(--accent); font-weight:550; }
.primary { background:var(--accent); color:white; padding-inline:17px; }
.warn,.error { color:var(--danger); }
.tools { justify-content:space-between; }
.card { padding:3px 0; border-bottom:1px solid var(--line); }
.card:last-child { border:0; }
.card>button:first-child { display:flex; align-items:center; gap:6px; text-align:left; padding:3px 0; min-height:34px; }
.card small { font-variant-numeric:tabular-nums; }
.switch { width:36px; min-height:32px; padding:0; display:grid; place-items:center; flex:none; }
.switch span { display:block; width:30px; height:17px; background:#bdc9cb; border-radius:12px; padding:2px; }
.switch span::before { content:""; display:block; border-radius:50%; width:13px; height:13px; background:white; }
.switch[aria-checked=true] span { background:var(--accent); }
.switch[aria-checked=true] span::before { margin-left:13px; }
input,textarea { display:block; width:100%; min-width:0; border:1px solid var(--line); background:var(--pale); padding:5px 8px; }
input { height:30px; }
textarea { resize:vertical; min-height:45px; line-height:1.5; }
input:focus,textarea:focus { outline:0; border-color:var(--accent); }
::placeholder { color:var(--muted); opacity:.9; }
details { margin:3px 0; }
summary { display:flex; align-items:center; gap:5px; min-height:32px; font-size:12px; color:var(--muted); }
summary::-webkit-details-marker { display:none; }
summary::before { content:""; width:5px; height:5px; border:solid currentColor; border-width:0 1.5px 1.5px 0; transform:rotate(-45deg); margin:0 4px 0 2px; flex:none; }
[open]>summary::before { transform:rotate(45deg); }
.stage { border-top:1px solid var(--line); margin:0; }
.stage summary { height:33px; color:var(--ink); }
.stage[open] summary { font-weight:600; }
.badge { font-size:11px; font-weight:500; padding:2px 7px; border-radius:5px; background:var(--mint); color:var(--accent); }
.stage textarea { margin:5px 0; }
.stage .tools { padding-bottom:4px; }
.add { width:100%; border:1px dashed #bfd4d0; color:var(--accent); font-size:12px; margin:3px 0; }
.empty { text-align:center; padding:18px 0 20px; line-height:1.8; }
.empty b { display:block; margin-bottom:2px; }
pre { font:inherit; white-space:pre-wrap; overflow-wrap:anywhere; margin:4px 0; }
.error { margin:0 12px 5px; font-size:12px; }
.error:empty { display:none; }
@media (max-height:440px) {
    dialog { max-height:min(94dvh,var(--visual,94vh)); }
    header,footer { padding-block:2px; }
}
`;
