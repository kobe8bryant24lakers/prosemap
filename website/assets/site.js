// Everything on the page works without this file: it adds the comparison slider, the picture viewer and a mark on the visitor's own system.
document.documentElement.classList.add('js');

const range = document.getElementById('day-night');
const band = range.closest('.compare');
const slide = () => band.style.setProperty('--at', range.value);
range.addEventListener('input', slide);
slide();

// Chrome says "macOS", Safari and Firefox say "Macintosh"; an iPad calls itself a Mac but has a touch screen.
const system = navigator.userAgentData?.platform || navigator.userAgent;
const handheld = /iPhone|iPad|Android/.test(navigator.userAgent) || (/mac/i.test(system) && navigator.maxTouchPoints > 1);
const own = handheld ? '' : /mac/i.test(system) ? 'mac' : /win/i.test(system) ? 'windows' : /linux/i.test(system) ? 'linux' : '';
if (own) document.querySelector(`[data-platform="${own}"] .yours`).hidden = false;

const viewer = document.querySelector('.viewer');
if (typeof viewer.showModal === 'function') {
  const large = viewer.querySelector('img');
  let opener;
  const close = () => {
    viewer.close();
    opener?.focus({ preventScroll: true });
  };
  // The files hold two pixels for each point, so half their size is sharp.
  large.addEventListener('load', () => { large.width = large.naturalWidth / 2; });
  for (const link of document.querySelectorAll('a.window')) {
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      large.removeAttribute('width');
      large.src = link.href;
      large.alt = link.querySelector('img').alt;
      viewer.showModal();
      viewer.querySelector('.viewer-scroll').scrollTo(0, 0);
    });
  }
  viewer.querySelector('[data-close]').addEventListener('click', close);
  viewer.addEventListener('cancel', event => {
    event.preventDefault();
    close();
  });
}
