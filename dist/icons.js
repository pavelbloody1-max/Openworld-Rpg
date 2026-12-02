const paths={
  compass:'<circle cx="12" cy="12" r="8.5"/><path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1ZM12 1v2m0 18v2M1 12h2m18 0h2"/>',
  book:'<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0 0 4h13v-4M8 7h7m-7 4h7"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  settings:'<path d="M11 3h2l.7 2.5 2 .8 2.3-1.2 1.4 1.4-1.2 2.3.8 2L22 12v2l-2.5.7-.8 2 1.2 2.3-1.4 1.4-2.3-1.2-2 .8-.7 2.5h-2l-.7-2.5-2-.8-2.3 1.2L5 19l1.2-2.3-.8-2L3 14v-2l2.4-.7.8-2L5 7l1.4-1.4 2.3 1.2 2-.8L11 3Z" transform="translate(-.6 -.8)"/><circle cx="12" cy="12" r="2.8"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  feather:'<path d="M20 3c-6 0-10 2-12 9l-3 7 7-3c7-2 9-6 8-13ZM4 21l10-10"/>',
  spark:'<path d="M12 2c1 6 3.9 9 10 10-6.1 1-9 4-10 10-1-6-3.9-9-10-10 6.1-1 9-4 10-10Z"/>',
  send:'<path d="m4 5 17 7-17 7 2.6-7L4 5Zm3 7h13"/>',
  map:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/>',
  clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
  mist:'<path d="M5 13h13a3 3 0 0 0-.3-6 5.5 5.5 0 0 0-10.4.8A2.8 2.8 0 0 0 5 13Zm0 4h14M8 21h8"/>',
  person:'<circle cx="12" cy="7" r="3.3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  bag:'<path d="M7 7h10l3 13H4L7 7Zm2 0V6a3 3 0 1 1 6 0v1M8 12h8"/>',
  coin:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5 15 12l-3 4.5L9 12l3-4.5Z"/>',
  heart:'<path d="M12 20 4.2 12.2a4.6 4.6 0 0 1 6.6-6.4L12 7l1.2-1.2a4.6 4.6 0 0 1 6.6 6.4L12 20Z"/>',
  bolt:'<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>',
  eye:'<path d="M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.6"/>',
  bubble:'<path d="M20 11.5a8 7.5 0 0 1-8 7.5c-1.3 0-2.3-.3-3.5-.8L4 20l1.5-4A7.1 7.1 0 0 1 4 11.5a8 7.5 0 0 1 16 0ZM8 11h8"/>',
  arrow:'<path d="M4 12h15m-5-5 5 5-5 5"/>',
  'arrow-left':'<path d="M20 12H5m5 5-5-5 5-5"/>',
  chevron:'<path d="m9 6 6 6-6 6"/>',
  panorama:'<path d="m3 18 5-8 4 5 4-8 5 11H3Z"/><circle cx="7" cy="6" r="1.5"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  x:'<path d="m6 6 12 12M6 18 18 6"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  download:'<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  dice:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 8h.1m3.9 4h.1m3.9 4h.1M8 16h.1M16 8h.1"/>',
  sword:'<path d="m11 14 8-8 1-3-3 1-8 8m-3 1 5 5m-2-2-4 4-1-1 4-4"/>',
  food:'<path d="M4 12c0-4 4-6 8-6s8 2 8 6c0 4-3 5-8 5s-8-1-8-5Zm5-5 2 3m2-4 2 4m2-3 2 3"/>',
  water:'<path d="M12 3s-6 6.4-6 11a6 6 0 0 0 12 0c0-4.6-6-11-6-11Z"/>',
  activity:'<path d="M2 12h4l3-7 4 14 3-7h6"/>',
  flag:'<path d="M5 21V4m0 1h14l-3 4 3 4H5"/>',
  archive:'<path d="M4 6h16v4H4V6Zm2 4v10h12V10m-8 4h4"/>'
};
export function icon(name){
  const symbol=paths[name]??paths.spark;
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+symbol+'</svg>';
}
export function hydrateIcons(root=document){
  for(const node of root.querySelectorAll('[data-icon]'))node.innerHTML=icon(node.dataset.icon);
}
