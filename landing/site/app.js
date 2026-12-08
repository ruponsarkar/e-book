(() => {
  const DATA = JSON.parse(document.getElementById('site-data').textContent);
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---- Sample questions (exactly as in the books) ----------------------------------------
  const SAMPLES = [
    {
      tab: 'Assam GK',
      meta: 'Assam General Knowledge · Chapter 1',
      q: 'In the Mahabharata and the Ramayana, the region of ancient Assam is called:',
      as: 'মহাভাৰত আৰু ৰামায়ণত প্ৰাচীন অসমৰ অঞ্চলটোক কি বুলি কোৱা হৈছে?',
      opts: [['Kalinga', 'কলিংগ'], ['Pragjyotisha', 'প্ৰাগজ্যোতিষ'], ['Magadha', 'মগধ'], ['Vanga', 'বংগ']],
      answer: 1,
      en: 'The epics call the land Pragjyotisha; its capital Pragjyotishpura was in the Guwahati area.',
      bn: 'মহাকাব্য দুখনত এই দেশক প্ৰাগজ্যোতিষ বোলা হৈছে; ইয়াৰ ৰাজধানী প্ৰাগজ্যোতিষপুৰ আছিল গুৱাহাটী অঞ্চলত।',
      tags: 'ADRE-III, ADRE-IV, APC, APSI',
    },
    {
      tab: 'Maths',
      meta: 'General Mathematics · Simplification (BODMAS)',
      q: 'Simplify: 18 + 6 ÷ 3 × 2 − 4',
      as: 'সৰল কৰা: ১৮ + ৬ ÷ ৩ × ২ − ৪',
      opts: [['10', '১০'], ['18', '১৮'], ['14', '১৪'], ['22', '২২']],
      answer: 1,
      en: 'Division and multiplication first, left to right: 6 ÷ 3 = 2, 2 × 2 = 4; then 18 + 4 − 4 = 18.',
      bn: 'আগতে হৰণ আৰু পূৰণ, বাওঁফালৰ পৰা: ৬ ÷ ৩ = ২, ২ × ২ = ৪; তাৰ পিছত ১৮ + ৪ − ৪ = ১৮।',
      tags: 'ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P3, ADRE-III-P5, APC, SSC',
    },
    {
      tab: 'English',
      meta: 'General English · Articles and determiners',
      q: 'Choose the correct option to fill in the blank: He is ___ honest man.',
      as: 'খালী ঠাইত বহুৱাবলৈ শুদ্ধ বিকল্পটো বাছি উলিওৱা:',
      opts: [['a', ''], ['an', ''], ['the', ''], ['no article', '']],
      answer: 1,
      en: "Rule: 'Honest' begins with a vowel sound (the 'h' is silent).",
      bn: "'Honest'-ৰ 'h' নিমাত, সেয়ে আৰম্ভণি স্বৰধ্বনিৰে।",
      tags: 'ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P3, ADRE-III-P5, APC, SSC',
    },
    {
      tab: 'Reasoning',
      meta: 'Logical Reasoning · Classification',
      q: 'Choose the odd one out:',
      as: 'বেলেগটো (খাপ নোখোৱা) বাছি উলিওৱা:',
      opts: [['Rose', 'গোলাপ'], ['Lotus', 'পদুম'], ['Mango', 'আম'], ['Jasmine', 'যূতি ফুল']],
      answer: 2,
      en: 'Odd one: Mango — the others are flowers; mango is a fruit.',
      bn: 'বেলেগটো: আম — বাকীকেইটা ফুল; আম এবিধ ফল।',
      tags: 'ADRE-IV-P1, ADRE-IV-P2, ADRE-III-P3, ADRE-III-P5, APC, SSC',
    },
  ];
  const L = 'ABCD';
  let current = 0;

  function renderSample() {
    const s = SAMPLES[current];
    $('#sample').innerHTML = `
      <div class="s-meta">${esc(s.meta)}</div>
      <p class="s-q">${esc(s.q)}</p>
      <p class="s-as">${esc(s.as)}</p>
      ${s.opts
        .map(
          ([en, as], i) =>
            `<button class="s-opt" data-i="${i}"><span class="s-letter">${L[i]}</span><span>${esc(en)}${as ? ` <span class="s-asopt">/ ${esc(as)}</span>` : ''}</span></button>`
        )
        .join('')}
      <div id="s-after"></div>`;
    $('#sample').querySelectorAll('.s-opt').forEach((b) => b.addEventListener('click', () => pick(Number(b.dataset.i))));
  }

  function pick(i) {
    const s = SAMPLES[current];
    const right = i === s.answer;
    $('#sample').querySelectorAll('.s-opt').forEach((b) => {
      const n = Number(b.dataset.i);
      b.disabled = true;
      if (n === s.answer) b.classList.add('ok');
      else if (n === i) b.classList.add('bad');
    });
    $('#s-after').innerHTML = `
      <div class="s-result">
        <b>${right ? 'Correct!' : 'Not quite.'} Answer (${L[s.answer]}) ${esc(s.opts[s.answer][0])}</b>
        <p>${esc(s.en)}</p>
        <p class="bn">${esc(s.bn)}</p>
      </div>
      <div class="s-tags">Important for: ${esc(s.tags)}</div>
      <div class="s-cta">
        <button class="btn btn-ghost btn-sm" id="s-next">Next question →</button>
        <span>${Number(DATA.questions).toLocaleString('en-IN')}+ more like this in the app.</span>
      </div>`;
    $('#s-next').addEventListener('click', () => selectTab((current + 1) % SAMPLES.length));
  }

  function selectTab(i) {
    current = i;
    document.querySelectorAll('#sample-tabs .tab').forEach((t, n) => t.setAttribute('aria-selected', String(n === i)));
    renderSample();
  }

  $('#sample-tabs').innerHTML = SAMPLES.map((s, i) => `<button class="tab" role="tab" aria-selected="${i === 0}">${esc(s.tab)}</button>`).join('');
  document.querySelectorAll('#sample-tabs .tab').forEach((t, i) => t.addEventListener('click', () => selectTab(i)));
  renderSample();

  // Registration now happens in the app (free sign-up); this page links to the Play Store.

  // ---- Hide the floating mobile button while the plans are on screen -------------------------
  const cta = $('#mobile-cta');
  const plans = $('#plans');
  if ('IntersectionObserver' in window && cta && plans) {
    new IntersectionObserver((entries) => cta.classList.toggle('hide', entries.some((e) => e.isIntersecting)), { threshold: 0.15 }).observe(plans);
  }
})();
