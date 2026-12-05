// More content for Categriddies Online: extra icons and the player characters.
// The topics themselves live in topics.js.

Object.assign(ICONS, {
  cake:'<path d="M4 21h16v-8H4zM4 16.5c2 1.3 4 1.3 6 0s4-1.3 6 0 4 1.3 4 0M12 13v-3M12 7.5a1.5 1.5 0 0 0 1.5-1.5C13.5 4.5 12 3 12 3s-1.5 1.5-1.5 3A1.5 1.5 0 0 0 12 7.5z"/>',
  bowl:'<path d="M3 11h18a9 9 0 0 1-18 0zM8 21h8M7 8c1-2 3-2 4 0M13 7c1-2 3-2 4 0"/>',
  icecream:'<path d="M7 10a5 5 0 0 1 10 0zM7 10l5 12 5-12"/>',
  camera:'<rect x="2" y="7" width="13" height="10" rx="2"/><path d="m15 11 7-4v10l-7-4"/>',
  ferris:'<circle cx="12" cy="10" r="7"/><path d="M12 3v14M5 10h14M7 5l10 10M17 5 7 15M8 21l4-4 4 4"/>',
  blocks:'<rect x="3" y="12" width="8" height="8" rx="1"/><rect x="13" y="12" width="8" height="8" rx="1"/><rect x="8" y="3" width="8" height="8" rx="1"/>',
  heart:'<path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 6a4.5 4.5 0 0 1 8 3.5C20 15.4 12 20 12 20z"/>',
  rings:'<circle cx="9" cy="14" r="6"/><circle cx="15" cy="14" r="6"/><path d="m10 4 2-2 2 2-2 2z"/>',
  flame:'<path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-3-2 2-2 4-2 7 0 4 3 7 7 7z"/>',
  rocket:'<path d="M12 2c3.5 2.5 5 6 5 10l-2 5H9l-2-5c0-4 1.5-7.5 5-10z"/><circle cx="12" cy="10" r="2"/><path d="m9 17-2 4M15 17l2 4"/>',
  shirt:'<path d="M8 3 3 6l2 5 3-1v11h8V10l3 1 2-5-5-3a4 4 0 0 1-8 0z"/>',
  chat:'<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.3A8 8 0 1 1 21 12z"/>',
  pencil:'<path d="M17 3l4 4L8 20H4v-4zM14 6l4 4"/>',
  star2:'<path d="m12 2.5 2.9 6 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.2 1.3-6.6-4.9-4.6 6.6-.8z"/>',
  award:'<circle cx="12" cy="9" r="6"/><path d="M8.5 14 7 22l5-3 5 3-1.5-8"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
});

// Player characters: bold filled silhouettes with cut-out faces, so they still read at the size of a grid square.
// Each is drawn in the text color on top of the player's color; the holes (eyes, mouths) show the player's color.
const E = (x, y, r=1.25) => `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;   // a round hole
const H_ = d => `<path fill-rule="evenodd" d="${d}"/>`;                                           // a shape with holes
const S_ = (d, w=2.2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const AVATARS = {
  // angular face with cheek tufts and a pointed snout (the cat is the round one)
  fox: H_(`M3 2.5 8.4 7.6h7.2L21 2.5l.4 8.6 2.1 2.6-5.3 1.9L12 21.5l-6.2-5.9-5.3-1.9 2.1-2.6Z${E(8.7,12)}${E(15.3,12)}M10.5 15.6h3L12 17.6Z`),
  cat: H_(`M3.6 10.4 4.4 3l5 4a10 10 0 0 1 5.2 0l5-4 .8 7.4C21.4 16 17.6 20.5 12 20.5S2.6 16 3.6 10.4Z${E(8.9,12.8)}${E(15.1,12.8)}M10.8 15.6h2.4L12 17Z`),
  bear: `<circle cx="6" cy="6.2" r="3.2"/><circle cx="18" cy="6.2" r="3.2"/>` + H_(`M12 5a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z${E(8.8,11.6,1.2)}${E(15.2,11.6,1.2)}${E(12,15.6,2.7)}`) + `<circle cx="12" cy="14.9" r="1.1"/>`,
  bunny: `<rect x="6.6" y="1.5" width="4" height="11" rx="2"/><rect x="13.4" y="1.5" width="4" height="11" rx="2"/>` + H_(`M12 8.5a6.8 6.8 0 1 1 0 13.6 6.8 6.8 0 0 1 0-13.6Z${E(9.4,14.4,1.15)}${E(14.6,14.4,1.15)}M10.9 17.2h2.2L12 18.4Z`),
  owl: H_(`M5 9.5C5 5.2 6.6 3.6 8.2 2.8l1.6 2.7a12 12 0 0 1 4.4 0l1.6-2.7C17.4 3.6 19 5.2 19 9.5v5.5c0 4-3 6.5-7 6.5s-7-2.5-7-6.5Z${E(9,11,2.9)}${E(15,11,2.9)}M10.9 14.6h2.2L12 16.4Z`) + `<circle cx="9" cy="11" r="1.3"/><circle cx="15" cy="11" r="1.3"/>`,
  frog: H_(`${E(7.6,8.4,3.3)}${E(16.4,8.4,3.3)}${E(7.6,8.2,1.3)}${E(16.4,8.2,1.3)}`) + H_(`M2.4 15c0-3.4 3.8-5.6 9.6-5.6s9.6 2.2 9.6 5.6-3.8 5.8-9.6 5.8-9.6-2.4-9.6-5.8ZM7.6 15.4q4.4 3.2 8.8 0-4.4 1.8-8.8 0Z`),
  ghost: H_(`M5 21.2V10a7 7 0 0 1 14 0v11.2l-2.3-1.9-2.4 1.9-2.3-1.9-2.3 1.9-2.4-1.9Z${E(9.4,10.4,1.4)}${E(14.6,10.4,1.4)}${E(12,14.6,1.05)}`),
  robot: `<rect x="11.1" y="2.8" width="1.8" height="4.6" rx=".9"/><circle cx="12" cy="2.6" r="1.7"/><rect x="2.4" y="10.6" width="2.8" height="5" rx="1.2"/><rect x="18.8" y="10.6" width="2.8" height="5" rx="1.2"/>`
    + H_(`M8 7h8a3 3 0 0 1 3 3v6.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3ZM8 10.8h3v3H8ZM13 10.8h3v3h-3ZM9 15.8h6v1.5H9Z`),
  alien: H_(`M12 2.8c5.6 0 8.6 3.6 8.6 7.8 0 5-4.4 10.6-8.6 10.6S3.4 15.6 3.4 10.6c0-4.2 3-7.8 8.6-7.8ZM6.2 10.8c1-2.4 4-2.3 4.9 1-2.2.9-4 .7-4.9-1ZM17.8 10.8c-1-2.4-4-2.3-4.9 1 2.2.9 4 .7 4.9-1ZM10.6 16.4q1.4.9 2.8 0-1.4 1.6-2.8 0Z`),
  octopus: H_(`M4.4 14.4v-2a7.6 7.6 0 0 1 15.2 0v2Z${E(9.2,10.8,1.3)}${E(14.8,10.8,1.3)}`) + S_("M6 14.4c0 3-2 4-2 6.2M10 14.4c0 3-.8 4-.8 6.2M14 14.4c0 3 .8 4 .8 6.2M18 14.4c0 3 2 4 2 6.2", 2.3),
  whale: H_(`M2 13.2C2 9.4 6 8.8 9.6 9.8c3.2.9 6 .5 8.2-1.7-.2-2 1-3.6 3.5-4.1-.6 2-.6 3.4 0 4.8 1.3.8 1 2.6.3 4.4-1.6 4.6-5.8 6.4-10.9 6.4C5.2 19.6 2 17.2 2 13.2Z${E(6.4,13.2,1.15)}M3.4 15.6q3.8 2.4 8 .6-4 1.1-8-.6Z`) + S_("M8.6 7c0-1.6 1-2.6 2.1-3.1M8.6 7c0-1.6-1-2.6-2.1-3.1", 1.8),
  mushroom: H_(`M2.4 12C2.4 6.6 6.9 3 12 3s9.6 3.6 9.6 9Z${E(7.8,7.6,1.5)}${E(15.6,6.8,1.7)}${E(12,9.9,1.05)}`) + H_(`M8 13h8v4.4a4 4 0 0 1-8 0Z${E(10.4,15.8,.95)}${E(13.6,15.8,.95)}`),
  cactus: `<path d="M9.6 15.4H7.2a2.6 2.6 0 0 1-2.6-2.6V9.4a1.3 1.3 0 0 1 2.6 0v3.4h2.4ZM14.4 13.2h2.4a2.6 2.6 0 0 0 2.6-2.6V7.4a1.3 1.3 0 0 0-2.6 0v3.2h-2.4Z"/><rect x="6.4" y="19" width="11.2" height="3" rx="1.2"/>`
    + H_(`M9.4 20V6a2.6 2.6 0 0 1 5.2 0v14Z${E(11,9.6,.75)}${E(13,9.6,.75)}M10.8 12.2q1.2.8 2.4 0-1.2 1.3-2.4 0Z`),
  chick: S_("M10.6 5.6Q10.4 3.2 8.8 2.6M12 5.2V2M13.4 5.6q.2-2.4 1.8-3", 1.7) + H_(`M12 5a8 8 0 1 1 0 16 8 8 0 0 1 0-16Z${E(9.3,11.4,1.2)}${E(14.7,11.4,1.2)}M10.4 13.8h3.2L12 16Z`),
  toast: H_(`M5 21V10.6A4 4 0 0 1 6.2 3h11.6A4 4 0 0 1 19 10.6V21Z${E(9.4,12.4,1.2)}${E(14.6,12.4,1.2)}M9.8 15.4q2.2 2.2 4.4 0-2.2 1.2-4.4 0Z`),
  cyclops: `<path d="M6.6 8.2 4.8 2.6l4.6 3.6ZM17.4 8.2l1.8-5.6-4.6 3.6Z"/>` + H_(`M4 12.4C4 7.8 7.6 5.2 12 5.2s8 2.6 8 7.2V20a1.4 1.4 0 0 1-1.4 1.4H5.4A1.4 1.4 0 0 1 4 20Z${E(12,11.6,3.3)}M8.6 16.4h6.8l-1 1.8H9.6Z`) + `<circle cx="12" cy="11.6" r="1.5"/>`,
};
const AV_KEYS = Object.keys(AVATARS);
const AV_OLD = { penguin:"chick", dino:"cyclops", bee:"bunny" };   // characters that were renamed
const avSvg = (k, cls="av") => `<svg class="${cls}" viewBox="0 0 24 24">${AVATARS[k] || AVATARS[AV_OLD[k]] || AVATARS.fox}</svg>`;
