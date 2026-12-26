// Presentation only. Loaded after the markup and before the application renderer.
const bridge = (() => {
  const find = selector => document.querySelector(selector);
  const helm = find('#helm');
  const drift = find('.helm-drift');
  const course = find('#helm-course');
  const nav = find('.nav');
  const buttons = [...nav.querySelectorAll('[data-tab]')];
  const indicator = find('.nav-current');
  const content = find('.main-content');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const moving = () => document.body.classList.contains('anim-enabled') && !reduced.matches;
  const directions = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');
  const effects = new Map();
  let angle = 0;
  let spin;

  function play(el, frames, duration, easing = 'ease-out') {
    if (!moving()) {
      if (effects.size || spin) motionChanged();
      return;
    }
    effects.get(el)?.cancel();
    const animation = el.animate(frames, { duration, easing });
    effects.set(el, animation);
    animation.onfinish = () => {
      if (effects.get(el) === animation) effects.delete(el);
    };
  }

  function turn(degrees) {
    angle += degrees;
    helm.style.setProperty('--course', angle + 'deg');
    play(find('.helm-pulse'), [
      { transform: 'scale(.22)', opacity: .95 },
      { transform: 'scale(1.35)', opacity: 0 }
    ], 800);
  }
  helm.addEventListener('click', () => {
    turn(360);
    if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('helmTurn');
  });

  function tide() {
    play(find('.tide'), [
      { transform: 'translateY(0)', opacity: .72 },
      { transform: 'translateY(-5px)', opacity: 1, offset: .35 },
      { transform: 'translateY(0)', opacity: .72 }
    ], 1200, 'ease-in-out');
  }

  // A second rotor keeps sync independent of the accumulating navigation angle.
  function syncMotion() {
    const busy = helm.classList.contains('syncing');
    if (spin && (!busy || !moving())) {
      const phase = spin.effect.getComputedTiming().progress || 0;
      spin.cancel();
      spin = null;
      if (moving()) {
        play(drift, [
          { transform: 'rotate(' + phase + 'turn)' },
          { transform: 'rotate(' + (phase < .13 ? 0 : 1) + 'turn)' }
        ], 640, 'cubic-bezier(.22,.72,.25,1.09)');
        play(helm.querySelector('svg'), [
          { filter: 'none' }, { filter: 'drop-shadow(0 0 5px var(--brass))' }, { filter: 'none' }
        ], 850);
      }
    } else if (!spin && busy && moving()) {
      effects.get(drift)?.cancel();
      effects.delete(drift);
      spin = drift.animate([{transform:'rotate(0turn)'}, {transform:'rotate(1turn)'}],
        { duration: 5400, iterations: Infinity });
    }
  }

  function syncing(on, initial = false) {
    helm.classList.toggle('syncing', on);
    find('#sync-btn').setAttribute('aria-busy', String(on));
    find('#first-sync').classList.toggle('hidden', !on || !initial);
    syncMotion();
    if (on) tide();
  }

  function motionChanged() {
    if (!moving()) {
      effects.forEach(animation => animation.cancel());
      effects.clear();
      find('#login-card-3d').style.transform = '';
    }
    syncMotion();
  }
  reduced.addEventListener('change', motionChanged);
  new MutationObserver(motionChanged).observe(document.body, {attributes:true, attributeFilter:['class']});

  function positionNav() {
    const button = nav.querySelector('.nav-item.active');
    if (!button?.offsetHeight) return;
    indicator.style.transform = 'translateY(' + button.offsetTop + 'px)';
    indicator.style.height = button.offsetHeight + 'px';
    indicator.style.width = button.offsetWidth + 'px';
  }
  // Let long semester and group names wrap while the original native control
  // remains the keyboard, pointer and accessibility target.
  document.querySelectorAll('.select-input').forEach(select => {
    const wrapper = document.createElement('div');
    const label = document.createElement('span');
    wrapper.className = 'select-face';
    label.setAttribute('aria-hidden', 'true');
    select.before(wrapper);
    wrapper.append(label, select);
    const update = () => { label.textContent = select.selectedOptions[0]?.textContent || ''; };
    new MutationObserver(update).observe(select, { childList: true });
    select.addEventListener('change', update);
    update();
  });

  const navResize = new ResizeObserver(positionNav);
  [nav, ...nav.children].filter(el => el !== indicator).forEach(el => navResize.observe(el));

  function sidebar(collapsed) {
    find('#app-sidebar').inert = collapsed;
    find('#sidebar-toggle-btn').setAttribute('aria-expanded', String(!collapsed));
    if (!collapsed) positionNav();
  }

  function navigate(tab, previous) {
    const index = buttons.findIndex(b => b.dataset.tab === tab);
    if (index < 0) return;
    const degree = Math.round(index * 360 / buttons.length);
    course.textContent = String(degree).padStart(3, '0') + '° ' + directions[Math.round(degree / 22.5) % 16];
    buttons.forEach((b, i) => b.setAttribute('aria-current', i === index ? 'page' : 'false'));
    positionNav();
    const behavior = moving() && previous ? 'smooth' : 'instant';
    const active = buttons[index];
    if (active.offsetTop < nav.scrollTop || active.offsetTop + active.offsetHeight > nav.scrollTop + nav.clientHeight) {
      nav.scrollTo({top: active.offsetTop - nav.clientHeight / 2, behavior});
    }
    content.scrollTo({top:0, behavior});
    if (!previous || tab === previous) return;
    if (typeof bsmaAudio !== 'undefined') bsmaAudio.play('helmTurn');
    turn(index > buttons.findIndex(b => b.dataset.tab === previous) ? 135 : -135);
    tide();
    play(find('.wake i'), [{transform:'translateX(-100%)'}, {transform:'translateX(300%)'}], 820, 'ease-in-out');
    for (const el of [course, find('#page-title')]) {
      play(el, [{transform:'translateY(7px)', opacity:.15}, {transform:'translateY(0)', opacity:1}], 370);
    }
  }

  function countUp(grid) {
    if (!moving()) return;
    // Only animate the first value, leaving totals, units and translated text intact.
    const values = [...grid.querySelectorAll('.kpi-value')].flatMap(el => {
      const node = el.firstChild;
      const value = node?.nodeValue;
      const match = value?.match(/\d+(?:\.\d+)?/);
      if (!match || !Number(match[0])) return [];
      return [{node, value, number: Number(match[0]), decimals: match[0].split('.')[1]?.length || 0}];
    });
    const panel = grid.closest('.tab-panel');
    const start = performance.now();
    function frame(now) {
      const p = moving() && !panel.classList.contains('hidden') ? Math.min(1, Math.max(0, (now - start) / 740)) : 1;
      for (const {node, value, number, decimals} of values) {
        if (!node.isConnected) continue;
        node.nodeValue = p === 1 ? value : value.replace(/\d+(?:\.\d+)?/, (number * (1 - (1-p) ** 3)).toFixed(decimals));
      }
      if (p < 1 && values[0]?.node.isConnected) requestAnimationFrame(frame);
    }
    frame(start);
  }

  // Portal renderers replace the buttons even on a single subtab click.
  // Keep the highlight on the persistent bar, independent of its children.
  const bars = document.querySelectorAll('.subtab-bar, .sem-pills');
  const alignSegments = () => {
    for (const bar of document.querySelectorAll('.subtab-bar, .sem-pills')) {
      const button = bar.querySelector('.active');
      if (!button?.offsetWidth) {
        bar.classList.remove('has-selection');
        continue;
      }
      bar.style.setProperty('--tab-x', button.offsetLeft + 'px');
      bar.style.setProperty('--tab-y', button.offsetTop + 'px');
      bar.style.setProperty('--tab-w', button.offsetWidth + 'px');
      bar.style.setProperty('--tab-h', button.offsetHeight + 'px');
      bar.classList.add('has-selection');
    }
  };
  const barResize = new ResizeObserver(alignSegments);
  const barChange = new MutationObserver(alignSegments);
  bars.forEach(bar => {
    barResize.observe(bar);
    barChange.observe(bar, {childList:true});
  });
  barChange.observe(find('#analytics-official-gpa'), {childList:true});
  return { moving, syncing, navigate, sidebar, countUp };
})();
