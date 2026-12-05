// =====================================================================
// Visitor stats with GoatCounter (free, no cookies, no personal data).
//
// Setup:
//   1. Make a free account at https://www.goatcounter.com
//   2. Pick a "code" when signing up (for example: categriddies).
//      Your dashboard will be at https://YOURCODE.goatcounter.com
//   3. Put that code between the quotes below and upload this file.
//
// What gets counted: page visits, plus these events:
//   host-screen / host-play   a room was opened
//   join                      a player joined a room
//   start-classic-4p          a game started (type and player count)
//   finish-classic            a game was played to the end
// Names, clues and answers are never sent.
// Nothing is counted when the game runs on your own computer (only on https).
// =====================================================================

const STATS_CODE = "";   // e.g. "categriddies"

(function loadStats(){
  if (!STATS_CODE || location.protocol !== "https:") return;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.dataset.goatcounter = `https://${STATS_CODE}.goatcounter.com/count`;
  document.head.appendChild(s);
})();

// Count one event. Safe to call even when stats are off or still loading.
function stat(name){
  try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path:name, title:name, event:true }); } catch(e){}
}
