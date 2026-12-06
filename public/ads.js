// Ad slots (Google AdSense). Ads only ever appear on screens where you are not playing: the main menu and the pause screen. Never over the game itself.
// HOW TO TURN THEM ON: in AdSense make a "Display ads" unit (responsive) for each place, copy its data-ad-slot number into AD_SLOTS below, and redeploy.
// A place with an empty slot shows nothing (no gap, no label). Each ad is asked for once, when its box first becomes visible (pushing it while hidden gives an empty ad).
export const AD_SLOTS = {
  menu: '',  // the bottom of the main menu
  pause: '', // the bottom of the pause screen
};
const CLIENT = 'ca-pub-2476893808269281';
const CSS = `.adbox{display:block;width:100%;max-width:728px;margin:18px auto 0;padding-top:16px;border-top:1px solid rgba(255,255,255,.12);text-align:center}
.adbox small{display:block;font:11px "Trebuchet MS",sans-serif;letter-spacing:1px;color:#7f93a4;text-transform:uppercase;margin-bottom:6px}
.adbox ins{display:block;min-height:90px;overflow:hidden}`;
const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);

function make(host, key) {
  const slot = AD_SLOTS[key]; if (!slot || !host || host.querySelector('.adbox')) return;
  const box = document.createElement('div'); box.className = 'adbox';
  box.innerHTML = '<small>Advertisement</small>';
  const ins = document.createElement('ins'); ins.className = 'adsbygoogle';
  ins.setAttribute('data-ad-client', CLIENT); ins.setAttribute('data-ad-slot', slot); ins.setAttribute('data-ad-format', 'horizontal'); ins.setAttribute('data-full-width-responsive', 'true');
  box.append(ins); host.append(box);
  const io = new IntersectionObserver((es) => { // the first time it is really on screen
    if (!es.some((e) => e.isIntersecting && e.target.offsetWidth > 0)) return;
    io.disconnect();
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* blocked or not approved yet: nothing to show */ }
  }, { threshold: 0.05 });
  io.observe(box);
}
make(document.querySelector('#menu .menuwrap'), 'menu');
make(document.querySelector('#pause .panel'), 'pause');
