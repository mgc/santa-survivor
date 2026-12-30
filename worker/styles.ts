export const styles = `
:root {
  --ink: #15362f; --muted: #60716b; --green: #168269; --deep: #103e35; --rule: #e0e6df;
  --sand: #c38c44; --red: #b65343;
  font: 15px/1.5 system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  background: #f5f5ef;
}
* { box-sizing: border-box }
body,h1,h2,p { margin: 0 }
.wrap { width: min(1160px, 94%); margin: auto }
header { background: var(--deep); color: white }
header .wrap, .title, .filters, nav, form, label, .result { display: flex; align-items: center }
header .wrap { padding: 1.7rem 0; justify-content: space-between }
.title { gap: 1rem }
svg, .brand { color: #f7d393 }
.brand { font-size: .78rem; font-weight: 750; text-transform: uppercase; letter-spacing: .16em }
h1, section h2 { font: bold 2.25rem/1.2 Georgia, serif; letter-spacing: -.03em }
.stamp { color: #b8d8cd; font-size: .84rem; text-align: right }
.stamp b { color: white }
.filters { gap: 1rem; flex-wrap: wrap; justify-content: space-between; margin: 1.4rem 0 }
nav { background: #e6eae2; border-radius: 9px; padding: 4px }
a, button, input, select { border-radius: 6px; font: 600 .89rem system-ui,sans-serif; color: inherit }
a { text-decoration: none; padding: .56rem .92rem }
a[aria-current] { background: white; box-shadow: 0 1px 3px #233d341c }
input, select, button { padding: 0 .65rem; height: 2.65rem; background: white; border: 1px solid #cbd4cc }
button, select { cursor: pointer }
button { background: var(--deep); color: white; padding: 0 1.3rem; border: none }
button:hover { background: #096451 }
a:hover { background: #fbfcf8 }
form { gap: .8rem; flex-wrap: wrap }
label { gap: .45rem; color: var(--muted); font-size: .85rem }
input { color: var(--ink) }
.metrics, .grid, .health { display:grid; gap: 1rem }
.metrics { grid-template-columns: repeat(5, 1fr); margin-bottom: 1rem }
article, section { background: white; border: 1px solid var(--rule); border-radius: 14px; box-shadow: 0 2px 4px #14393104 }
article { padding: 1.15rem 1.2rem }
article h2 { font: 650 .92rem/1.35 system-ui,sans-serif }
strong { display: block; font-size: 2.35rem; letter-spacing: -.05em; line-height: 1.4 }
small, p { display: block; color: var(--muted); font-size: .89rem }
article small { font-size: .81rem }
article:first-child { border-color: #b1d6c9; background: #e4f3eb }
.grid { grid-template-columns: 1.35fr 1fr }
section { min-width: 0; padding: 1.55rem }
section h2 { font-size: 1.45rem; margin-bottom: .75rem }
.wide { grid-column: 1 / -1 }
.scroll { overflow: auto }
table { border-collapse: collapse; width:100%; font-size: .92rem }
section p + table { margin-top: .7rem }
th,td { padding: .7rem .55rem; text-align: right; vertical-align: middle }
th { font-weight: 600 }
td:first-child, th:first-child { text-align:left; padding-left:0 }
td:last-child,th:last-child { padding-right: 0 }
.scroll th, .scroll td { white-space: nowrap }
thead th { font-size: .83rem; color: var(--muted) }
tr { border-bottom: 1px solid #edf0eb }
tbody tr:hover { background: #f9faf6 }
.meter { width: 36% }
.track { height: .54rem; border-radius: 2rem; background: #edf1ed; overflow: hidden }
.track i { display:block; height:100%; min-width:0; border-radius:inherit; background: var(--green) }
.track.sand i { background: var(--sand) }
.track.red i { background: var(--red) }
.lost { color: #ae5140; font-weight: 600 }
.compare { table-layout: fixed }
.compare td { white-space:nowrap }
.compare th:first-child { width: 33% }
.compare b { display:inline-block; width: 4.35rem; font-weight: 600 }
.compare .track { display:inline-block; vertical-align: middle; width: calc(100% - 4.35rem) }
.compare thead th:nth-child(2) { color: #097459 }
.compare thead th:nth-child(3) { color: #936023 }
.result { gap: 1rem; margin-bottom: 1.15rem; background: #f3f7f2; border-radius: 9px; padding: .7rem 1rem }
.result strong { font-size: 2rem }
.result span { font-size:.87rem; line-height:1.4; color: var(--muted) }
.item { display:grid; grid-template-columns: 1fr auto 4rem; gap:.3rem .7rem; font-size: .94rem; margin: 1rem 0 }
.item span:nth-child(3) { text-align: right; color: var(--muted) }
.item .track { grid-column:1/-1 }
section > small { margin-top: 1rem; font-size:.82rem }
table + p { margin-top: 1rem; font-weight:600; color:var(--ink) }
.health { grid-template-columns: repeat(4,1fr); margin: 1rem 0 }
.health b { font-size: 1.4rem }
.health .track { margin-top: .4rem }
.empty { background:#f6f7f3; padding: 1rem; margin-top: 1rem; border-radius: 8px }
footer { margin: 1.5rem 0 3rem; max-width: 92ch }
footer p { margin-top:.5rem }
@media(max-width:1000px) {
  .metrics { grid-template-columns: repeat(6,1fr) }
  article { grid-column: span 2 }
  article:nth-child(n+4) { grid-column:span 3 }
  .grid { grid-template-columns:1fr }
}
@media(max-width:660px) {
  :root { font-size:14px }
  header .wrap { padding:1.15rem 0 }
  .title { gap:.65rem }
  h1 { font-size:1.75rem }
  svg { width:2.25rem }
  .stamp { max-width:7rem; font-size:.72rem }
  .stamp b { display:none }
  form { display:grid; grid-template-columns: 1fr 1fr; width:100% }
  label { flex-direction:column; align-items:stretch; gap:.25rem; min-width:0 }
  input,select { min-width:0; width:100% }
  .filters { margin:1rem 0; gap:.6rem }
  nav { flex:1 }
  nav a { flex:1; text-align:center; padding:.56rem .3rem }
  .grid,.metrics { gap:.7rem }
  .metrics { grid-template-columns: 1fr 1fr }
  article, article:nth-child(n+4) { padding:.85rem; grid-column:auto }
  article:first-child { grid-column:1/-1 }
  section { padding:1rem }
  .health { grid-template-columns:repeat(2,1fr) }
  .meter { width:18% }
  .compare .track { display:block; width:100%; margin:.3rem 0 }
  .compare b { width:auto }
  th,td { padding:.55rem .35rem }
}
`
