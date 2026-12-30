/* The season of the landscape. It follows Atlanta (see _includes/head/custom.html), until the visitor
   chooses another one in the menu bar. */
(() => {
  const html = document.documentElement;
  const home = html.dataset.home;
  const buttons = [...document.querySelectorAll('.season button')];
  const say = document.querySelector('.season__say span');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let wanted = html.dataset.season;
  let busy = false;
  let fade = null;

  function mark() {
    buttons.forEach((button) => {
      const chosen = button.value === wanted;
      button.setAttribute('aria-pressed', String(chosen));
      button.classList.toggle('is-loading', chosen && wanted !== html.dataset.season);
    });
    const words = wanted === home ? 'The season matches' : `It is ${home} in`;
    if (say.textContent !== words) say.textContent = words;
  }

  // The still pictures behind the page: the same files as now, for another season.
  function stills(season) {
    const now = getComputedStyle(document.body, '::before').backgroundImage;
    const files = [...now.matchAll(/url\("(.+?)"\)/g)].map(([, file]) => file.replace(html.dataset.season, season));
    return Promise.all(files.map((src) => Object.assign(new Image(), { src }).decode()));
  }

  // No answer for a long time is a lost connection, too.
  const inTime = (loading) => Promise.race([loading, new Promise((done, fail) => { setTimeout(fail, 40000, new Error('no answer')); })]);

  // The choice stays for this visit, on every page. Atlanta's own season needs no note.
  function remember(season) {
    try {
      if (season === home) sessionStorage.removeItem('season');
      else sessionStorage.setItem('season', season);
    } catch (err) { /* this browser keeps nothing: the choice ends with the page */ }
  }

  // ?season=... at the end of the address would bring the old season back.
  function cleanAddress() {
    const address = new URL(window.location);
    if (!address.searchParams.has('season')) return;
    address.searchParams.delete('season');
    window.history.replaceState(window.history.state, '', address);
  }

  // Everything is loaded while the old season goes on; then the new one fades in.
  async function change(season) {
    const parts = [];                    // the 3D road adds itself here (see paper-road.js)
    document.dispatchEvent(new CustomEvent('season', { detail: { season, parts } }));
    try {
      const [, ...ready] = await inTime(Promise.all([stills(season), ...parts]));
      if (season !== wanted) {           // another wish came in between
        ready.forEach((part) => part.drop());
        return;
      }
      const show = () => {
        html.dataset.season = season;
        ready.forEach((part) => part.show());
      };
      if (calm.matches || !document.startViewTransition) show();
      else {
        fade = document.startViewTransition(show);
        fade.ready.catch(() => { /* no soft change, for example in a hidden tab */ });
        await fade.updateCallbackDone;
      }
      cleanAddress();
    } catch (err) {
      console.warn('The season stays as it is:', err);
      parts.forEach((part) => part.then(({ drop }) => drop(), () => {}));
      if (season === wanted) {
        wanted = html.dataset.season;
        remember(wanted);
      }
    }
  }

  async function choose(season) {
    wanted = season;
    remember(season);
    mark();
    if (busy) return;                    // the loop below takes the new wish
    busy = true;
    while (wanted !== html.dataset.season) await change(wanted);
    busy = false;
    mark();
  }

  mark();
  remember(wanted);
  buttons.forEach((button) => button.addEventListener('click', () => choose(button.value)));
  // While a season fades in, browsers give every click to the page as a whole. Then the fade ends at once,
  // and the click goes on to the link or button it was meant for.
  document.addEventListener('click', ({ target, clientX, clientY }) => {
    if (target !== html || !fade) return;
    fade.skipTransition();
    document.elementFromPoint(clientX, clientY)?.closest('a, button')?.click();
  });
  // Back from another page, where the visitor may have chosen a different season.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    let kept = null;
    try { kept = sessionStorage.getItem('season'); } catch (err) { /* nothing kept */ }
    choose(kept || home);
  });
})();
