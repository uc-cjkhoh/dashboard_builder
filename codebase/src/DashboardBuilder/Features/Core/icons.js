// Self-hosted inline-SVG icons: 20px grid, 1.5px round stroke, currentColor. No icon font, no CDN.
export const PATHS = Object.freeze({
  connection: "M6 8V4M14 8V4M4 8h12v3a6 6 0 0 1-12 0zM10 17v-2",
  database: "M4 5c0-1.1 2.7-2 6-2s6 .9 6 2-2.7 2-6 2-6-.9-6-2zM4 5v10c0 1.1 2.7 2 6 2s6-.9 6-2V5M4 10c0 1.1 2.7 2 6 2s6-.9 6-2",
  table: "M3 4h14v12H3zM3 8h14M8 8v8",
  key: "M12.5 3.5a4 4 0 1 1-3.2 6.4L3.5 15.7V17H6v-1.5h1.5V14l1.8-1.8M13.5 6.5h.01",
  link: "M8.5 11.5l3-3M7 9.5L5.5 11a2.5 2.5 0 0 0 3.5 3.5l1.5-1.5M13 10.5l1.5-1.5A2.5 2.5 0 0 0 11 5.5L9.5 7",
  filter: "M3 4h14l-5.5 6.5V16l-3-1.5v-4z",
  param: "M7 4C5 4 5 6 5 8s-1 2-2 2c1 0 2 0 2 2s0 4 2 4M13 4c2 0 2 2 2 4s1 2 2 2c-1 0-2 0-2 2s0 4-2 4",
  insights: "M3.5 16.5h13M6 16v-3M10 16V9.5M14 16v-5M4 8l4-3.5 3 2L16 3.5",
  analytics: "M3 16.5h14M4.5 13l3.5-4 3 2.5 4.5-6M4 9.5h12",
  profile: "M4.5 16V11M8.5 16V4.5M12.5 16V8M16.5 16V12.5",
  "ref-line": "M3 10h3M8.5 10h3M14 10h3M3 6v8M17 6v8",
  band: "M3 6h14M3 14h14M5 9h10v2H5z",
  trend: "M3 15l4-4 3 2 7-8M13 5h4v4",
  forecast: "M3 14l4-4 3 2 2-2.5M14 8.5h.01M17 6h.01",
  "show-me": "M10 2.5l1.6 4.4 4.4 1.6-4.4 1.6L10 14.5l-1.6-4.4L4 8.5l4.4-1.6zM15.5 13.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z",
  calc: "M4 4h12M4 16l5-6-5-6M12 10.5h5M14.5 8v5M12 15.5h5",
  swap: "M4 7h11l-3-3M16 13H5l3 3",
  expand: "M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4",
  collapse: "M8 4v4H4M16 8h-4V4M12 16v-4h4M4 12h4v4",
  print: "M6 8V3.5h8V8M5 14H3.5V8h13v6H15M6 11.5h8V17H6z",
  calendar: "M4 5.5h12v11H4zM4 8.5h12M7 3.5v3M13 3.5v3",
  color: "M10 3s5 5.2 5 8.5a5 5 0 0 1-10 0C5 8.2 10 3 10 3z",
  size: "M4 10a6 6 0 1 0 12 0 6 6 0 1 0-12 0M7.5 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
  label: "M4.5 16L9.5 4h1l5 12M6.3 12h7.4",
  tooltip: "M4 4h12v9H9l-3 3v-3H4z",
  "clear-format": "M3.5 5h9M8 5v10M12.5 11l4 4.5M16.5 11l-4 4.5",
  detail: "M4 6h12M4 10h12M4 14h8",
  shape: "M3 8a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M12 5.5h5v5h-5zM7.5 17l3-5 3 5z",
  path: "M3 15c3 0 3-10 7-10s4 10 7 10",
  angle: "M4 16h12M4 16l9-10M8.5 16a4.5 4.5 0 0 0-1.4-3.3",
  hierarchy: "M8 3h4v4H8zM10 7v3M5 10h10M5 10v3M15 10v3M3 13h4v4H3zM13 13h4v4h-4z",
  drill: "M5 4v6a3 3 0 0 0 3 3h7M12 10l3 3-3 3",
  pages: "M6 3h8v14H6zM3 5v10M17 5v10",
  sort: "M6 4v12M3 13l3 3 3-3M14 16V4M11 7l3-3 3 3",
  "paint-bucket": "M15.8 9.2L9.2 2.5 2 9.7a1.7 1.7 0 0 0 0 2.3l4.3 4.4c.6.6 1.7.6 2.3 0l7.2-7.2M4.2 1.7l4.2 4.2M1.7 10.8h12.5M18.3 16.7a1.7 1.7 0 1 1-3.3 0c0-1.3 1.4-2 1.7-3.3.2 1.3 1.6 2 1.6 3.3z", // a bucket pouring: the tooltip text colour (D177)
  paint: "M14.5 3.5l2 2-7.5 7.5-3-1 1-3zM6 12.5c-1.5 0-2.5 1-2.5 2.5 0 1.2-.5 2-.5 2s3.5.5 4.5-1c.7-1 .7-2.5-1.5-3.5",
  format: "M4 6h8M15 6h1M4 14h2M9 14h7M12 4v4M7 12v4",
  export: "M10 3v9M6 8.5l4 4 4-4M4 15v2h12v-2",
  import: "M10 13V4M6 7.5l4-4 4 4M4 15v2h12v-2",
  eye: "M2.5 10S5 5 10 5s7.5 5 7.5 5-2.5 5-7.5 5-7.5-5-7.5-5zM10 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  settings: "M3 5h6M13 5h4M11 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM3 10h2M9 10h8M7 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM3 15h8M15 15h2M13 13a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  more: "M5 10h.01M10 10h.01M15 10h.01",
  menu: "M4 6h12M4 10h12M4 14h12", // ☰: a card's actions (Canvas, D129)
  grip: "M7.5 5h.01M12.5 5h.01M7.5 10h.01M12.5 10h.01M7.5 15h.01M12.5 15h.01",
  search: "M9 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM16 16l-3.5-3.5",
  close: "M5 5l10 10M15 5L5 15",
  duplicate: "M7 7h9v9H7zM13 7V4H4v9h3",
  sidebar: "M3 4h14v12H3zM8 4v12",
  dashboard: "M3 3.5h6.5v6H3zM11.5 3.5H17v3.5h-5.5zM11.5 9H17v7.5h-5.5zM3 11.5h6.5v5H3z", // a board of tiles (the dashboard tab)
  chevron: "M7 8l3 3 3-3",
  "align-left": "M3 5h14M3 8.5h9M3 12h14M3 15.5h9",
  "align-center": "M3 5h14M5.5 8.5h9M3 12h14M5.5 15.5h9",
  "align-right": "M3 5h14M8 8.5h9M3 12h14M8 15.5h9",
  "chevron-up": "M7 12l3-3 3 3",
  "chevron-left": "M12 6l-4 4 4 4",
  "chevron-right": "M8 6l4 4-4 4",
  "arrow-right": "M4 10h12M11 5l5 5-5 5",
  "arrow-left": "M16 10H4M9 5l-5 5 5 5",
  story: "M3.5 5h5.5v11H3.5zM11 5h5.5v11H11zM5 8h2.5M5 11h2.5M12.5 8H15M12.5 11H15", // two facing pages (the story tab)
  check: "M4 10.5l4 4 8-9",
  warning: "M10 3l8 14H2zM10 8v4M10 14.5h.01",
  error: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM7.5 7.5l5 5M12.5 7.5l-5 5",
  info: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM10 9v5M10 6.5h.01",
  refresh: "M16 10a6 6 0 1 1-1.8-4.3M16 4v3.5h-3.5",
  edit: "M4 16l1-4 8-8 3 3-8 8zM11.5 5.5l3 3",
  power: "M10 3v6M6.2 5.4a5.2 5.2 0 1 0 7.6 0",
  plus: "M10 4v12M4 10h12",
  minus: "M4 10h12",
  // Appearance mode (Shell/appearance.js).
  sun: "M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 2.5V4M10 16v1.5M2.5 10H4M16 10h1.5M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M4.7 15.3l1.1-1.1M14.2 5.8l1.1-1.1",
  moon: "M16 12.5A6.5 6.5 0 0 1 7.5 4a6.5 6.5 0 1 0 8.5 8.5z",
  "type-number": "M7.5 4L6 16M14 4l-1.5 12M4 8h13M3.5 12h13",
  "type-text": "M5 5h10M10 5v11",
  "type-date": "M4 5h12v11H4zM4 8.5h12M7 3v3M13 3v3",
  "type-bool": "M3 10a4 4 0 0 1 4-4h6a4 4 0 0 1 0 8H7a4 4 0 0 1-4-4zM13 10h.01",
  "type-other": "M5 10h10",
  "sort-bars-asc": "M6 16V4M3 7l3-3 3 3M10 7h3M10 11h5M10 15h7", // arrow up + bars growing: smallest first (the view bar's Sort)
  "sort-bars-desc": "M6 4v12M3 13l3 3 3-3M10 5h7M10 9h5M10 13h3", // arrow down + bars shrinking: largest first
  "sort-asc": "M10 16V4M5.5 8.5L10 4l4.5 4.5",
  "sort-desc": "M10 4v12M5.5 11.5L10 16l4.5-4.5",
  // Chart-type glyphs (the worksheet's chart picker); Table reuses `table`.
  "chart-bar": "M3.5 16.5h13M5 16v-6h2.5v6M9 16V5h2.5v11M13 16V8h2.5v8",
  "chart-stacked": "M3.5 16.5h13M5 16V7h3v9M5 11.5h3M12 16V4h3v12M12 9.5h3",
  "chart-line": "M3.5 16.5h13M4 13l4-4 3 3 5-6",
  "chart-area": "M3.5 16.5h13M4 14l4-5 3 3 5-6v10H4z",
  "chart-pie": "M10 3a7 7 0 1 0 7 7h-7z",
  "chart-donut": "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 3v3.5",
  "chart-scatter": "M3.5 3.5v13h13M7 12h.01M10 8h.01M13 11h.01M15 5h.01M8 6h.01",
  "chart-combo": "M3.5 16.5h13M5 16v-5h2.5v5M10.5 16V9H13v7M4 8l4-3 4 2 5-4",
  "chart-square": "M4 4h4v4H4zM12 9h4v4h-4zM5.5 12h3v3h-3z",
  "chart-circle": "M4 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 10a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M5 14a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0",
  "chart-heatmap": "M3 3h14v14H3zM3 7.7h14M3 12.3h14M7.7 3v14M12.3 3v14",
  "chart-treemap": "M3 3h14v14H3zM10 3v14M10 9h7M3 12h7M13.5 9v8",
  "chart-histogram": "M3.5 16.5h13M4 16v-5h3v5M7 16V6h3v10M10 16V9h3v7M13 16v-3h3v3",
  "chart-boxplot": "M10 3v3M10 14v3M8 3h4M8 17h4M6 6h8v8H6zM6 10h8",
  "chart-waterfall": "M3 16.5h14M4 10h3v6H4zM8.5 6h3v4h-3zM13 6h3v6h-3z",
  "chart-funnel": "M3 4h14l-3.5 4h-7zM7 9.5h6l-1.8 3.5H8.8zM9 14.5h2v2H9z",
  "chart-gauge": "M3.5 14.5a6.5 6.5 0 0 1 13 0M10 14.5l3-4M3.5 14.5h2M14.5 14.5h2",
  "chart-gantt": "M3 5h6v3H3zM7 10h7v3H7zM11 15h6v3h-6z",
  "chart-bullet": "M3 6h14v8H3zM3 10h8M13.5 7v6",
  "chart-sankey": "M3 4h2.5v5H3zM14.5 3.5H17v5h-2.5zM14.5 11.5H17v5h-2.5zM5.5 6c4.5 0 4.5-.5 9-.5M5.5 8c4.5 0 4.5 6 9 6",
  "chart-multiples": "M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6zM4.5 7.5l1.5-2 1.5 1M12.5 7.5l1.5-1 1.5-1",
  "chart-kpi": "M3 4h14v12H3zM6 12l2.5-3 2.5 2 3-4",
  "chart-text": "M5 5h10M10 5v10M8 15h4",
});
export const ICON_NAMES = Object.freeze(Object.keys(PATHS));
const NS = "http://www.w3.org/2000/svg";
export function icon(name, { size = 16, label } = {}) {
  const d = PATHS[name];
  if (!d) throw new Error(`Unknown icon: ${name}`);
  const svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 20 20", width: size, height: size, fill: "none", stroke: "currentColor",
    "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" })) svg.setAttribute(k, String(v));
  svg.classList.add("icon");
  if (label) { svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label); } else svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", d);
  svg.append(p);
  return svg;
}
