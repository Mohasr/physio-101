/* ==========================================================================
   Physio 101 — application
   ========================================================================== */

(function () {
  'use strict';

  var DATA = window.PHYSIO_DATA;
  if (!DATA || !Array.isArray(DATA.banks)) return;

  var EXPL_EN = window.PHYSIO_EXPLANATIONS || {};
  var EXPL_AR = window.PHYSIO_EXPLANATIONS_AR || {};
  var EXPL_ARZ = window.PHYSIO_EXPLANATIONS_ARZ || {};
  var I18N = window.PHYSIO_I18N || { en: {} };
  var APP = document.getElementById('app');
  var STORE_KEY = 'physio101.progress.v1';
  var QUIZ_KEY = 'physio101.quiz.v1';
  var THEME_KEY = 'physio101.theme';
  var LANG_KEY = 'physio101.lang';
  var SETUP_KEY = 'physio101.setup';
  var currentLang = loadLanguage();

  var BANKS = {};
  var Q = {};
  DATA.banks.forEach(function (bank) {
    BANKS[bank.id] = bank;
    bank.questions.forEach(function (q) { Q[q.id] = q; });
  });

  var state = {
    view: 'home',
    quiz: null,
    resultFilter: 'all',
    browseKey: null,
    browseBankId: null,
    browseChapterKey: null,
    search: '',
    hideAnswers: false,
    revealed: new Set(),
    explanationOpen: new Set(),
    setupLang: currentLang,
    setupTheme: 'dark',
    toastTimer: null
  };

  var progress = loadProgress();

  /* ======================================================================
     Storage
     ====================================================================== */

  function emptyProgress() {
    return { v: 1, questions: {}, chapters: {}, banks: {}, last: null };
  }

  function loadProgress() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return emptyProgress();
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return emptyProgress();
      return {
        v: 1,
        questions: parsed.questions || {},
        chapters: parsed.chapters || {},
        banks: parsed.banks || {},
        last: parsed.last || null
      };
    } catch (err) {
      return emptyProgress();
    }
  }

  function saveProgress() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(progress)); } catch (err) { /* storage unavailable */ }
  }

  function readQuizStore() {
    try {
      var raw = sessionStorage.getItem(QUIZ_KEY);
      if (!raw) return null;
      var quiz = JSON.parse(raw);
      if (!quiz || !BANKS[quiz.bankId] || !Array.isArray(quiz.ids) || !quiz.ids.length) return null;
      if (!quiz.ids.every(function (id) { return !!Q[id]; })) return null;
      return quiz;
    } catch (err) {
      return null;
    }
  }

  function saveQuizStore() {
    try {
      if (state.quiz) sessionStorage.setItem(QUIZ_KEY, JSON.stringify(state.quiz));
      else sessionStorage.removeItem(QUIZ_KEY);
    } catch (err) { /* storage unavailable */ }
  }

  function clearQuizStore() {
    try { sessionStorage.removeItem(QUIZ_KEY); } catch (err) { /* ignore */ }
  }

  /* ======================================================================
     Helpers
     ====================================================================== */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function pct(part, total) {
    return total ? Math.round(part / total * 100) : 0;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function shuffle(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i]; copy[i] = copy[j]; copy[j] = tmp;
    }
    return copy;
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many);
  }

  function brandAccent(bank) { return 'theme-' + bank.accent; }

  function chapterRecord(bankId, index) {
    return progress.chapters[bankId + ':' + index] || null;
  }

  function chapterBest(bankId, index) {
    var rec = chapterRecord(bankId, index);
    return rec && typeof rec.best === 'number' ? rec.best : null;
  }

  function chapterMastered(bank, index) {
    return bank.questions.filter(function (q) {
      return q.chapter === index && progress.questions[q.id] && progress.questions[q.id].correct;
    }).length;
  }

  function bankMastered(bank) {
    return bank.questions.filter(function (q) {
      return progress.questions[q.id] && progress.questions[q.id].correct;
    }).length;
  }

  function totalAttemptedQuestions() {
    return Object.keys(progress.questions).filter(function (id) {
      return Q[id] && (progress.questions[id].attempts || 0) > 0;
    }).length;
  }

  function totalChapters() {
    return DATA.banks.reduce(function (sum, bank) { return sum + bank.chapters.length; }, 0);
  }

  function chaptersAttempted() {
    return Object.keys(progress.chapters).filter(function (key) {
      return progress.chapters[key] && (progress.chapters[key].attempts || 0) > 0;
    }).length;
  }

  function averageBest() {
    var values = [];
    Object.keys(progress.chapters).forEach(function (key) {
      var rec = progress.chapters[key];
      if (rec && typeof rec.best === 'number') values.push(rec.best);
    });
    if (!values.length) return null;
    return Math.round(values.reduce(function (a, b) { return a + b; }, 0) / values.length);
  }

  function keyLetter(q) {
    return String(q.answer).toLowerCase();
  }

  function shownAnswer(q, answer) {
    var found = null;
    var wanted = String(answer).toLowerCase();
    q.options.forEach(function (o) { if (o.letter === wanted) found = o; });
    return found ? found.text : '';
  }

  function tagsFor(q) {
    var out = '';
    if (q.pastExam) out += '<span class="tag tag--exam">' + t('quiz.tagPast') + '</span>';
    if (q.cancelled) out += '<span class="tag tag--cancelled">' + t('quiz.tagCancelled') + '</span>';
    return out;
  }

  function setActiveNav(active) {
    document.querySelectorAll('.site-nav a[data-nav]').forEach(function (link) {
      link.classList.toggle('is-active', link.dataset.nav === active);
    });
  }

  function setTitle(title) {
    document.title = title + ' · Physio 101';
  }

  function loadLanguage() {
    try {
      var saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'ar' || saved === 'arz') return saved;
      return 'arz';
    } catch (err) {
      return 'arz';
    }
  }

  function lookup(dict, key) {
    return key.split('.').reduce(function (obj, part) {
      return obj && typeof obj === 'object' ? obj[part] : undefined;
    }, dict);
  }

  function t(key, vars) {
    var value = lookup(I18N[currentLang] || {}, key);
    if (typeof value !== 'string') value = lookup(I18N.en || {}, key);
    if (typeof value !== 'string') return key;
    if (vars) {
      Object.keys(vars).forEach(function (name) {
        value = value.split('{' + name + '}').join(String(vars[name]));
      });
    }
    return value;
  }

  function currentExplanations() {
    if (currentLang === 'ar') return EXPL_AR;
    if (currentLang === 'arz') return EXPL_ARZ;
    return EXPL_EN;
  }

  function keyNoteFor(q) {
    var notes = (I18N[currentLang] && I18N[currentLang].keyNotes) || {};
    return notes[q.id] || q.keyNote || '';
  }

  function qCount(n) {
    if (currentLang === 'en') return n + ' ' + (n === 1 ? 'question' : 'questions');
    if (currentLang === 'ar') return n + ' سؤالًا';
    return n + ' سؤال';
  }

  function chCount(n) {
    if (currentLang === 'en') return n + ' ' + (n === 1 ? 'chapter' : 'chapters');
    if (currentLang === 'ar') return n + ' فصول';
    return n + ' شباتر';
  }

  function bankText(bank, key) {
    var banks = (I18N[currentLang] && I18N[currentLang].banks) || {};
    var translated = banks[bank.id] || {};
    return translated[key] || bank[key] || '';
  }

  function chapterText(bank, chapter, key) {
    var chapters = (I18N[currentLang] && I18N[currentLang].chapters) || {};
    var translated = chapters[bank.id + ':' + chapter.index] || {};
    return translated[key] || chapter[key] || '';
  }

  function quizChapter(bank, quiz) {
    if (quiz.mode !== 'chapter') return null;
    return bank.chapters.filter(function (c) { return c.index === Number(quiz.chapterKey); })[0] || null;
  }

  function quizTitle(bank, quiz) {
    if (quiz.mode === 'chapter') {
      var chapter = quizChapter(bank, quiz);
      return chapter ? chapterText(bank, chapter, 'title') : t('quiz.full');
    }
    if (quiz.mode === 'mixed') return t('quiz.mixed');
    if (quiz.mode === 'all') return t('quiz.full');
    return t('quiz.retry');
  }

  function quizSubLabel(bank, quiz) {
    if (quiz.mode === 'chapter') {
      var chapter = quizChapter(bank, quiz);
      return t('quiz.chapterSub', {
        n: chapter ? chapter.index : '',
        total: bank.chapters.length,
        q: qCount(quiz.ids.length)
      });
    }
    if (quiz.mode === 'mixed') return t('quiz.mixedSub', { q: qCount(quiz.ids.length) });
    if (quiz.mode === 'all') return t('quiz.fullSub', { q: qCount(quiz.ids.length) });
    return t('quiz.retrySub', { q: qCount(quiz.ids.length) });
  }

  function lastLabel(last) {
    if (!last || !BANKS[last.bankId]) return '';
    var bank = BANKS[last.bankId];
    var key = String(last.chapterKey);
    if (key === 'mixed') return t('quiz.mixed');
    if (key === 'all') return t('quiz.full');
    if (key === 'retry') return t('quiz.retry');
    var chapter = bank.chapters.filter(function (c) { return c.index === Number(key); })[0];
    return chapter ? chapterText(bank, chapter, 'title') : bankText(bank, 'title');
  }

  function applyStaticTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-attr]').forEach(function (el) {
      el.getAttribute('data-i18n-attr').split(',').forEach(function (spec) {
        var parts = spec.split(':');
        if (parts.length === 2) el.setAttribute(parts[0], t(parts[1]));
      });
    });
    var select = document.getElementById('language-select');
    if (select) {
      select.value = currentLang;
      select.setAttribute('aria-label', t('a11y.language'));
    }
    var meta = document.getElementById('meta-description');
    if (meta) meta.setAttribute('content', t('meta.description'));
  }

  function setLanguage(lang) {
    if (lang !== 'en' && lang !== 'ar' && lang !== 'arz') lang = 'en';
    currentLang = lang;
    try { localStorage.setItem(LANG_KEY, lang); } catch (err) { /* storage unavailable */ }
    document.documentElement.lang = lang === 'en' ? 'en' : 'ar';
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    document.documentElement.setAttribute('data-language', lang);
    applyStaticTranslations();
    updateThemeUI();
    var y = window.scrollY;
    route();
    window.scrollTo(0, y);
  }

  function renderSetup() {
    var root = document.getElementById('setup-root');
    if (!root) return;
    var lang = state.setupLang || currentLang;
    var theme = state.setupTheme || currentTheme();
    function langChoice(code, native, sample) {
      var on = lang === code;
      return '<button type="button" class="setup-choice' + (on ? ' is-selected' : '') + '" data-action="setup-lang" data-lang="' + code + '" aria-pressed="' + on + '">' +
        '<span class="setup-choice__check">✓</span>' +
        '<span class="setup-choice__native">' + native + '</span>' +
        '<span class="setup-choice__sample">' + sample + '</span>' +
      '</button>';
    }
    function themeChoice(code) {
      var on = theme === code;
      return '<button type="button" class="setup-choice setup-choice--theme' + (on ? ' is-selected' : '') + '" data-action="setup-theme" data-theme="' + code + '" aria-pressed="' + on + '">' +
        '<span class="setup-choice__check">✓</span>' +
        '<span class="setup-swatch setup-swatch--' + code + '">Aa</span>' +
        '<span class="setup-choice__native">' + esc(t('setup.' + code)) + '</span>' +
      '</button>';
    }
    root.innerHTML = '<div class="setup-overlay" role="dialog" aria-modal="true" aria-labelledby="setup-title">' +
      '<div class="setup-card" dir="' + (lang === 'en' ? 'ltr' : 'rtl') + '" lang="' + (lang === 'en' ? 'en' : 'ar') + '">' +
        '<div class="setup-top">' +
          '<div><p class="setup-kicker">' + esc(t('setup.eyebrow')) + '</p></div>' +
          '<div class="setup-seal" aria-hidden="true">P·101</div>' +
        '</div>' +
        '<h2 class="setup-title" id="setup-title">' + esc(t('setup.title')) + '</h2>' +
        '<p class="setup-sub">' + esc(t('setup.subtitle')) + '</p>' +
        '<div class="setup-section">' +
          '<p class="setup-label">' + esc(t('setup.language')) + '</p>' +
          '<div class="setup-options setup-options--lang">' +
            langChoice('en', 'English', 'Question') +
            langChoice('ar', 'عربي فصحى', 'سؤال') +
            langChoice('arz', 'مصري', 'سؤال') +
          '</div>' +
        '</div>' +
        '<div class="setup-section">' +
          '<p class="setup-label">' + esc(t('setup.theme')) + '</p>' +
          '<div class="setup-options setup-options--theme">' +
            themeChoice('dark') +
            themeChoice('light') +
          '</div>' +
        '</div>' +
        '<div class="setup-footer">' +
          '<p class="setup-note">' + esc(t('setup.note')) + '</p>' +
          '<button type="button" class="btn btn--primary setup-start" data-action="setup-start">' + esc(t('setup.start')) + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function showSetup() {
    state.setupLang = currentLang;
    state.setupTheme = currentTheme();
    renderSetup();
    document.body.classList.add('is-setup-open');
    var first = document.querySelector('.setup-choice.is-selected[data-action="setup-lang"]') || document.querySelector('.setup-choice');
    if (first) first.focus();
  }

  function hideSetup() {
    var root = document.getElementById('setup-root');
    if (root) root.innerHTML = '';
    document.body.classList.remove('is-setup-open');
  }

  function previewSetupLang(lang) {
    if (lang !== 'en' && lang !== 'ar' && lang !== 'arz') return;
    state.setupLang = lang;
    currentLang = lang;
    document.documentElement.lang = lang === 'en' ? 'en' : 'ar';
    document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
    document.documentElement.setAttribute('data-language', lang);
    applyStaticTranslations();
    updateThemeUI();
    var y = window.scrollY;
    route();
    window.scrollTo(0, y);
    renderSetup();
  }

  function previewSetupTheme(theme) {
    if (theme !== 'dark' && theme !== 'light') return;
    state.setupTheme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    updateThemeUI();
    renderSetup();
  }

  function finishSetup() {
    setTheme(state.setupTheme);
    setLanguage(state.setupLang);
    try { localStorage.setItem(SETUP_KEY, 'done'); } catch (err) { /* storage unavailable */ }
    hideSetup();
  }

  function maybeShowSetup() {
    var done = false;
    try { done = localStorage.getItem(SETUP_KEY) === 'done'; } catch (err) { /* storage unavailable */ }
    if (!done) showSetup();
    else hideSetup();
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function updateThemeUI() {
    var dark = currentTheme() === 'dark';
    var meta = document.getElementById('meta-theme');
    if (meta) meta.setAttribute('content', dark ? '#131518' : '#f6f1e6');
    var button = document.querySelector('[data-action="toggle-theme"]');
    if (button) {
      var label = dark ? t('theme.switchLight') : t('theme.switchDark');
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    }
    var lightLabel = document.querySelector('.theme-label--light');
    var darkLabel = document.querySelector('.theme-label--dark');
    if (lightLabel) lightLabel.textContent = t('theme.light');
    if (darkLabel) darkLabel.textContent = t('theme.dark');
  }

  function setTheme(theme) {
    var next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem(THEME_KEY, next); } catch (err) { /* storage unavailable */ }
    updateThemeUI();
  }

  function toggleTheme() {
    setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  }

  function explanationBlock(q) {
    var explanation = currentExplanations()[q.id] || EXPL_EN[q.id];
    if (!explanation || !explanation.why || !explanation.wrong) return '';
    var open = state.explanationOpen.has(q.id);
    var panelId = 'explanation-' + q.id;
    return '<div class="explain-wrap">' +
      '<button type="button" class="explain-toggle" data-action="toggle-explanation" data-id="' + q.id + '" aria-expanded="' + open + '" aria-controls="' + panelId + '">' +
        '<span class="explain-sign">' + (open ? '−' : '+') + '</span>' +
        '<span>' + (open ? t('quiz.hideExplanation') : t('quiz.explanation')) + '</span>' +
      '</button>' +
      (open ? '<div class="explanation-panel" id="' + panelId + '">' +
        '<p><span class="exp-label">' + t('quiz.whyCorrect', { letter: q.answer }) + '</span>' + esc(explanation.why) + '</p>' +
        '<p><span class="exp-label">' + t('quiz.whyWrong') + '</span>' + esc(explanation.wrong) + '</p>' +
      '</div>' : '') +
    '</div>';
  }

  function toggleExplanation(id) {
    if (!id) return;
    if (state.explanationOpen.has(id)) state.explanationOpen.delete(id);
    else state.explanationOpen.add(id);

    if (state.view === 'quiz' && state.quiz) {
      renderQuiz(BANKS[state.quiz.bankId], state.quiz, { keepScroll: true });
      return;
    }
    if (state.view === 'results' && state.quiz) {
      var y = window.scrollY;
      renderResults(BANKS[state.quiz.bankId], state.quiz);
      window.scrollTo(0, y);
      return;
    }
    if (state.view === 'browse') {
      refreshBrowseList();
    }
  }

  function paint(html, scroll) {
    APP.innerHTML = html;
    if (scroll !== false) window.scrollTo(0, 0);
  }

  function showToast(message) {
    var toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
    }, 2400);
  }

  function parseHash() {
    var raw = (location.hash || '#/').replace(/^#\/?/, '');
    var split = raw.split('?');
    var path = split[0] || '';
    var query = split.slice(1).join('?');
    return {
      parts: path.split('/').filter(Boolean),
      params: new URLSearchParams(query)
    };
  }

  /* ======================================================================
     Progress recording
     ====================================================================== */

  function calcResult(quiz) {
    var items = quiz.ids.map(function (id) {
      var q = Q[id];
      var a = quiz.answers[id] || {};
      var checked = !!a.checked;
      var selected = a.selected || null;
      var correct = checked && selected === keyLetter(q);
      return {
        q: q,
        checked: checked,
        selected: selected,
        correct: correct,
        unanswered: !checked
      };
    });
    var correct = items.filter(function (it) { return it.correct; }).length;
    var wrong = items.filter(function (it) { return it.checked && !it.correct; }).length;
    var unanswered = items.filter(function (it) { return it.unanswered; }).length;
    return {
      items: items,
      total: items.length,
      correct: correct,
      wrong: wrong,
      unanswered: unanswered,
      percent: pct(correct, items.length)
    };
  }

  function recordQuizResult(quiz) {
    var result = calcResult(quiz);

    result.items.forEach(function (item) {
      if (!item.checked) return;
      var rec = progress.questions[item.q.id] || { attempts: 0, correct: false, wrong: 0 };
      rec.attempts += 1;
      rec.lastCorrect = item.correct;
      if (item.correct) rec.correct = true;
      else rec.wrong = (rec.wrong || 0) + 1;
      progress.questions[item.q.id] = rec;
    });

    var chapterMode = quiz.mode === 'chapter';
    var retryMode = quiz.mode === 'retry';
    if (!retryMode) {
      if (chapterMode) {
        var ckey = quiz.bankId + ':' + quiz.chapterKey;
        var prev = progress.chapters[ckey] || { attempts: 0, best: 0 };
        progress.chapters[ckey] = {
          best: Math.max(prev.best || 0, result.percent),
          last: result.percent,
          attempts: (prev.attempts || 0) + 1,
          correct: result.correct,
          total: result.total,
          at: Date.now()
        };
      } else {
        var bkey = quiz.bankId;
        var bprev = progress.banks[bkey] || { attempts: 0, best: 0 };
        progress.banks[bkey] = {
          best: Math.max(bprev.best || 0, result.percent),
          last: result.percent,
          attempts: (bprev.attempts || 0) + 1,
          correct: result.correct,
          total: result.total,
          at: Date.now()
        };
      }
    }

    saveProgress();
  }

  /* ======================================================================
     Quiz mechanics
     ====================================================================== */

  function pickMixed(bank, count) {
    var pools = bank.chapters.map(function (ch) {
      return shuffle(bank.questions.filter(function (q) { return q.chapter === ch.index; }).map(function (q) { return q.id; }));
    });
    var picked = [];
    pools.forEach(function (pool) { if (pool.length) picked.push(pool.shift()); });
    var rest = shuffle(pools.reduce(function (all, pool) { return all.concat(pool); }, []));
    while (picked.length < Math.min(count, bank.count) && rest.length) picked.push(rest.pop());
    return shuffle(picked).slice(0, Math.min(count, bank.count));
  }

  function startQuiz(bank, chapterKey, options) {
    options = options || {};
    var ch = null;
    if (chapterKey !== 'all' && chapterKey !== 'mixed') {
      ch = bank.chapters.filter(function (c) { return c.index === Number(chapterKey); })[0];
      if (!ch) return null;
    }

    var ids;
    var mode;

    if (options.ids) {
      ids = options.ids.slice();
      mode = options.mode || 'chapter';
    } else if (chapterKey === 'mixed') {
      ids = pickMixed(bank, 20);
      mode = 'mixed';
    } else if (chapterKey === 'all') {
      ids = bank.questions.map(function (q) { return q.id; });
      mode = 'all';
    } else {
      ids = bank.questions.filter(function (q) { return q.chapter === ch.index; }).map(function (q) { return q.id; });
      mode = 'chapter';
    }

    var quiz = {
      routeKey: 'practice/' + bank.id + '/' + chapterKey,
      bankId: bank.id,
      chapterKey: String(chapterKey),
      mode: mode,
      ids: ids,
      index: 0,
      answers: {},
      complete: false,
      recorded: false,
      isRetry: mode === 'retry',
      startedAt: Date.now()
    };

    state.quiz = quiz;
    state.explanationOpen = new Set();
    saveQuizStore();

    progress.last = {
      bankId: bank.id,
      chapterKey: String(chapterKey),
      routeKey: quiz.routeKey,
      at: Date.now()
    };
    saveProgress();

    return quiz;
  }

  function answerFor(quiz, id) {
    if (!quiz.answers[id]) quiz.answers[id] = { selected: null, checked: false };
    return quiz.answers[id];
  }

  function currentQuestion(quiz) {
    return Q[quiz.ids[quiz.index]];
  }

  function selectOption(letter) {
    var quiz = state.quiz;
    if (!quiz || quiz.complete) return;
    var q = currentQuestion(quiz);
    var a = answerFor(quiz, q.id);
    if (a.checked) return;
    if (!q.options.some(function (o) { return o.letter === letter; })) return;
    a.selected = letter;
    saveQuizStore();
    renderQuiz(BANKS[quiz.bankId], quiz, { keepScroll: true });
  }

  function checkAnswer() {
    var quiz = state.quiz;
    if (!quiz || quiz.complete) return;
    var q = currentQuestion(quiz);
    var a = answerFor(quiz, q.id);
    if (!a.selected) {
      showToast(t('quiz.chooseFirst'));
      return;
    }
    if (a.checked) return;
    a.checked = true;
    saveQuizStore();
    renderQuiz(BANKS[quiz.bankId], quiz, { keepScroll: true });
  }

  function nextQuestion() {
    var quiz = state.quiz;
    if (!quiz || quiz.complete) return;
    var q = currentQuestion(quiz);
    var a = answerFor(quiz, q.id);
    if (!a.checked) {
      showToast(t('quiz.checkFirst'));
      return;
    }
    if (quiz.index >= quiz.ids.length - 1) {
      finishQuiz();
      return;
    }
    quiz.index += 1;
    saveQuizStore();
    renderQuiz(BANKS[quiz.bankId], quiz);
  }

  function prevQuestion() {
    var quiz = state.quiz;
    if (!quiz || quiz.complete || quiz.index <= 0) return;
    quiz.index -= 1;
    saveQuizStore();
    renderQuiz(BANKS[quiz.bankId], quiz);
  }

  function jumpTo(index) {
    var quiz = state.quiz;
    if (!quiz || quiz.complete) return;
    if (!Number.isInteger(index) || index < 0 || index >= quiz.ids.length) return;
    quiz.index = index;
    saveQuizStore();
    renderQuiz(BANKS[quiz.bankId], quiz);
  }

  function finishQuiz() {
    var quiz = state.quiz;
    if (!quiz) return;
    var bank = BANKS[quiz.bankId];
    if (!quiz.complete) {
      quiz.complete = true;
      quiz.completedAt = Date.now();
      if (!quiz.recorded) {
        recordQuizResult(quiz);
        quiz.recorded = true;
      }
      saveQuizStore();
      history.replaceState(null, '', '#/' + quiz.routeKey + '?result=1');
    }
    state.resultFilter = 'all';
    renderResults(bank, quiz);
  }

  function retryMisses() {
    var quiz = state.quiz;
    if (!quiz) return;
    var result = calcResult(quiz);
    var ids = result.items.filter(function (item) { return !item.correct; }).map(function (item) { return item.q.id; });
    if (!ids.length) {
      showToast(t('quiz.nothingRetry'));
      return;
    }
    var bank = BANKS[quiz.bankId];
    var next = startQuiz(bank, quiz.chapterKey, {
      ids: ids,
      mode: 'retry'
    });
    if (!next) return;
    history.replaceState(null, '', '#/' + next.routeKey);
    renderQuiz(bank, next);
  }

  function retryQuiz() {
    var quiz = state.quiz;
    if (!quiz) return;
    var bank = BANKS[quiz.bankId];
    var next = startQuiz(bank, quiz.chapterKey, {
      ids: quiz.ids,
      mode: quiz.mode === 'retry' ? 'retry' : quiz.mode
    });
    if (!next) return;
    history.replaceState(null, '', '#/' + next.routeKey);
    renderQuiz(bank, next);
  }

  function restartQuiz() {
    var quiz = state.quiz;
    if (!quiz) return;
    if (!window.confirm(t('quiz.restartConfirm'))) return;
    var bank = BANKS[quiz.bankId];
    var next;
    if (quiz.mode === 'retry') {
      next = startQuiz(bank, quiz.chapterKey, {
        ids: quiz.ids,
        mode: 'retry'
      });
    } else {
      next = startQuiz(bank, quiz.chapterKey);
    }
    if (!next) return;
    history.replaceState(null, '', '#/' + next.routeKey);
    renderQuiz(bank, next);
  }

  /* ======================================================================
     Views — home
     ====================================================================== */

  function renderHome() {
    state.view = 'home';
    setActiveNav('home');
    setTitle(t('meta.title'));

    var totalQ = DATA.banks.reduce(function (sum, bank) { return sum + bank.count; }, 0);
    var totalMastered = DATA.banks.reduce(function (sum, bank) { return sum + bankMastered(bank); }, 0);

    var continueHtml = '';
    if (progress.last && BANKS[progress.last.bankId]) {
      var lastBank = BANKS[progress.last.bankId];
      var lastRoute = progress.last.routeKey || ('practice/' + lastBank.id + '/' + progress.last.chapterKey);
      continueHtml = '<div class="continue-strip">' + esc(t('hero.continue')) + ' <strong>' +
        esc(lastLabel(progress.last)) + '</strong>' +
        '<a class="text-link" href="#/' + esc(lastRoute) + '">' + esc(t('hero.open')) + '</a></div>';
    }

    var cards = DATA.banks.map(function (bank) {
      var mastered = bankMastered(bank);
      var percent = pct(mastered, bank.count);
      var title = bankText(bank, 'title');
      var subtitle = bankText(bank, 'subtitle');
      var kicker = bankText(bank, 'kicker');
      var source = bankText(bank, 'source');
      return '' +
        '<a class="bank-card ' + brandAccent(bank) + '" href="#/bank/' + bank.id + '">' +
          '<div class="bank-card__top">' +
            '<span class="bank-kicker">' + esc(kicker) + ' · ' + esc(source) + '</span>' +
            '<span class="bank-glyph" aria-hidden="true">' + (bank.id === 'auto' ? 'I' : 'II') + '</span>' +
          '</div>' +
          '<h2>' + esc(title) + '</h2>' +
          '<p class="bank-card__desc">' + esc(subtitle) + '</p>' +
          '<dl class="bank-card__meta">' +
            '<div><dt>' + esc(t('bank.summaryQuestions')) + '</dt><dd>' + bank.count + '</dd></div>' +
            '<div><dt>' + esc(t('bank.summaryChapters')) + '</dt><dd>' + bank.chapters.length + '</dd></div>' +
            '<div><dt>' + esc(t('bank.summaryMastered')) + '</dt><dd>' + mastered + '</dd></div>' +
          '</dl>' +
          '<div style="padding-top:17px">' +
            '<div class="progress-track"><span style="width:' + percent + '%"></span></div>' +
            '<div class="progress-caption"><span>' + esc(t('home.correctOnce', { p: percent })) + '</span><span>' + mastered + '/' + bank.count + '</span></div>' +
          '</div>' +
          '<div class="bank-card__footer">' +
            '<span class="bank-card__link">' + esc(t('home.openBank')) + '</span>' +
            '<span class="tag tag--plain">' + esc(t('home.chaptersTag', { n: bank.chapters.length })) + '</span>' +
          '</div>' +
        '</a>';
    }).join('');

    var html = '' +
      '<div class="wrap">' +
        '<section class="hero">' +
          '<div>' +
            '<p class="eyebrow">' + esc(t('hero.eyebrow')) + '</p>' +
            '<h1>' + t('hero.titleHtml') + '</h1>' +
            '<p class="hero-arabic" dir="rtl">' + esc(t('hero.tagline')) + '</p>' +
            '<p class="hero-lede">' + esc(t('hero.lede')) + '</p>' +
            '<div class="hero-stats">' +
              '<div class="hero-stat"><strong>' + totalQ + '</strong><span>' + esc(t('hero.statQuestions')) + '</span></div>' +
              '<div class="hero-stat"><strong>' + totalChapters() + '</strong><span>' + esc(t('hero.statChapters')) + '</span></div>' +
              '<div class="hero-stat"><strong>' + DATA.banks.length + '</strong><span>' + esc(t('hero.statBanks')) + '</span></div>' +
              '<div class="hero-stat"><strong>' + totalMastered + '</strong><span>' + esc(t('hero.statMastered')) + '</span></div>' +
            '</div>' +
            continueHtml +
          '</div>' +
          '<aside class="glance" aria-label="' + esc(t('hero.glanceTitle')) + '">' +
            '<p class="glance-kicker">' + esc(t('hero.glanceTitle')) + '</p>' +
            '<div class="glance-row"><span>' + esc(t('hero.glanceBanks')) + '</span><strong>2</strong></div>' +
            '<div class="glance-row"><span>' + esc(t('hero.glanceQuestions')) + '</span><strong>' + totalQ + '</strong></div>' +
            '<div class="glance-row"><span>' + esc(t('hero.glanceChapters')) + '</span><strong>' + totalChapters() + '</strong></div>' +
            '<div class="glance-row"><span>' + esc(t('hero.glanceExplanations')) + '</span><strong>' + totalQ + '</strong></div>' +
            '<div class="glance-row"><span>' + esc(t('hero.glanceNotes')) + '</span><strong>4</strong></div>' +
            '<p class="glance-note">' + esc(t('hero.glanceNote')) + '</p>' +
          '</aside>' +
        '</section>' +
      '</div>' +

      '<div class="wrap">' +
        '<section class="bank-grid" aria-label="' + esc(t('hero.statBanks')) + '">' + cards + '</section>' +
      '</div>' +

      '<section class="section">' +
        '<div class="wrap">' +
          '<div class="section-head">' +
            '<h2>' + esc(t('home.howTitle')) + '</h2>' +
            '<p>' + esc(t('home.howSub')) + '</p>' +
          '</div>' +
          '<div class="steps">' +
            '<div class="step"><span class="step-num">I</span><h3>' + esc(t('home.step1Title')) + '</h3><p>' + esc(t('home.step1Text')) + '</p></div>' +
            '<div class="step"><span class="step-num">II</span><h3>' + esc(t('home.step2Title')) + '</h3><p>' + t('home.step2Text') + '</p></div>' +
            '<div class="step"><span class="step-num">III</span><h3>' + esc(t('home.step3Title')) + '</h3><p>' + esc(t('home.step3Text')) + '</p></div>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="wrap">' +
          '<div class="about-note">' +
            '<h2>' + esc(t('home.keyTitle')) + '</h2>' +
            '<div>' +
              '<p>' + esc(t('home.keyText1')) + '</p>' +
              '<p>' + t('home.keyText2') + '</p>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>';

    paint(html);
  }

  /* ======================================================================
     Views — bank
     ====================================================================== */

  function renderBank(bank) {
    state.view = 'bank';
    setActiveNav(bank.id);
    setTitle(bankText(bank, 'title'));

    var mastered = bankMastered(bank);
    var rows = bank.chapters.map(function (ch) {
      var best = chapterBest(bank.id, ch.index);
      var show = best == null ? 0 : best;
      var masteredInChapter = chapterMastered(bank, ch.index);
      return '' +
        '<article class="chapter-row">' +
          '<div class="chapter-number"><strong>' + pad2(ch.index) + '</strong><small>' + esc(t('bank.chapterShort')) + '</small></div>' +
          '<div class="chapter-body">' +
            '<h3>' + esc(chapterText(bank, ch, 'title')) + '</h3>' +
            '<p>' + esc(chapterText(bank, ch, 'description')) + '</p>' +
            '<div class="chapter-meta">' +
              '<span>' + esc(t('bank.qRange', { first: ch.first, last: ch.last })) + '</span>' +
              '<span>' + esc(qCount(ch.count)) + '</span>' +
              (ch.stars ? '<span class="star">' + esc(t('bank.pastExam', { n: ch.stars })) + '</span>' : '') +
              '<span>' + esc(t('bank.mastered', { n: masteredInChapter })) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="chapter-score">' +
            '<div class="score-line"><span>' + esc(t('bank.bestScore')) + '</span>' +
              (best == null ? '<span class="no-score">' + esc(t('bank.notStarted')) + '</span>' : '<strong>' + best + '%</strong>') +
            '</div>' +
            '<div class="progress-track"><span style="width:' + show + '%"></span></div>' +
          '</div>' +
          '<div class="chapter-actions">' +
            '<a class="btn btn--primary btn--sm" href="#/practice/' + bank.id + '/' + ch.index + '">' + esc(t('bank.practice')) + '</a>' +
            '<a class="btn btn--ghost btn--sm" href="#/browse/' + bank.id + '/' + ch.index + '">' + esc(t('bank.review')) + '</a>' +
          '</div>' +
        '</article>';
    }).join('');

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<section class="page-head">' +
          '<div class="wrap">' +
            '<div class="page-head__inner">' +
              '<div class="page-head__main">' +
                '<div class="breadcrumb"><a href="#/">' + esc(t('nav.home')) + '</a><span class="sep">/</span><span>' + esc(bankText(bank, 'shortTitle')) + '</span></div>' +
                '<p class="eyebrow">' + esc(bankText(bank, 'kicker')) + '</p>' +
                '<h1>' + esc(bankText(bank, 'title')) + '</h1>' +
                '<p class="page-head__desc">' + esc(bankText(bank, 'subtitle')) + '</p>' +
                '<div class="bank-summary">' +
                  '<div><strong>' + bank.count + '</strong><span>' + esc(t('bank.summaryQuestions')) + '</span></div>' +
                  '<div><strong>' + bank.chapters.length + '</strong><span>' + esc(t('bank.summaryChapters')) + '</span></div>' +
                  '<div><strong>' + mastered + '</strong><span>' + esc(t('bank.summaryMastered')) + '</span></div>' +
                  '<div><strong>' + bank.chapters.reduce(function (n, c) { return n + (c.stars || 0); }, 0) + '</strong><span>' + esc(t('bank.summaryPast')) + '</span></div>' +
                '</div>' +
              '</div>' +
              '<div class="page-head__actions">' +
                '<a class="btn btn--primary" href="#/practice/' + bank.id + '/mixed">' + esc(t('bank.mixed20')) + '</a>' +
                '<a class="btn btn--ghost" href="#/practice/' + bank.id + '/all">' + esc(t('bank.fullBank')) + '</a>' +
                '<a class="btn btn--ghost" href="#/browse/' + bank.id + '/all">' + esc(t('bank.browseAll')) + '</a>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<div class="wrap contents">' +
          '<div class="contents-head">' +
            '<h2>' + esc(t('bank.contents')) + '</h2>' +
            '<p>' + esc(t('bank.chaptersMeta', { n: bank.chapters.length, q: bank.count })) + '</p>' +
          '</div>' +
          rows +
        '</div>' +
      '</div>';

    paint(html);
  }

  /* ======================================================================
     Views — practice / quiz
     ====================================================================== */

  function renderPractice(bank, chapterKey, params) {
    state.view = 'quiz';
    setActiveNav(bank.id);

    var routeKey = 'practice/' + bank.id + '/' + chapterKey;
    var wantsResult = params.get('result') === '1';
    var quiz = state.quiz || readQuizStore();

    if (quiz && quiz.routeKey === routeKey && quiz.complete && wantsResult) {
      state.quiz = quiz;
      renderResults(bank, quiz);
      return;
    }

    if (quiz && quiz.routeKey === routeKey && !quiz.complete && !wantsResult) {
      state.quiz = quiz;
      renderQuiz(bank, quiz);
      return;
    }

    if (wantsResult) {
      history.replaceState(null, '', '#/' + routeKey);
    }

    if (chapterKey !== 'all' && chapterKey !== 'mixed' && !bank.chapters.some(function (c) { return c.index === Number(chapterKey); })) {
      renderNotFound('notFound.chapter');
      return;
    }

    var nextQuiz = startQuiz(bank, chapterKey);
    if (!nextQuiz) {
      renderNotFound('notFound.practice');
      return;
    }
    renderQuiz(bank, nextQuiz);
  }

  function optionClass(q, a, letter) {
    var cls = 'option';
    if (a.checked) {
      if (letter === keyLetter(q)) cls += ' is-correct';
      else if (letter === a.selected) cls += ' is-wrong';
      else cls += ' is-dim';
    } else if (letter === a.selected) {
      cls += ' is-selected';
    }
    return cls;
  }

  function renderFeedback(q, a) {
    if (!a.checked) return '';
    var isCorrect = a.selected === keyLetter(q);
    var correctText = shownAnswer(q, q.answer);
    var selectedText = a.selected ? shownAnswer(q, a.selected) : '';
    var html = '<div class="feedback' + (isCorrect ? '' : ' is-wrong') + '" role="status">' +
      '<div class="feedback-title">' + esc(t(isCorrect ? 'quiz.correct' : 'quiz.notQuite')) + '</div>';
    if (isCorrect) {
      html += '<p><span dir="ltr"><strong>' + q.answer + '.</strong> ' + esc(correctText) + '</span></p>';
    } else {
      html += '<p>' + esc(t('quiz.correctAnswer')) + ' <strong dir="ltr">' + q.answer + '. ' + esc(correctText) + '</strong>.</p>';
      if (a.selected) html += '<p>' + esc(t('quiz.youChose')) + ' <strong dir="ltr">' + a.selected.toUpperCase() + '. ' + esc(selectedText) + '</strong>.</p>';
    }
    var note = keyNoteFor(q);
    if (note) {
      html += '<div class="key-note"><b>' + esc(t('quiz.keyNote')) + '</b> ' + esc(note) + '</div>';
    }
    html += '</div>';
    return html;
  }

  function renderQuiz(bank, quiz, options) {
    options = options || {};
    state.view = 'quiz';
    var q = currentQuestion(quiz);
    var a = answerFor(quiz, q.id);
    var total = quiz.ids.length;
    var index = quiz.index;
    var answered = quiz.ids.filter(function (id) {
      return quiz.answers[id] && quiz.answers[id].checked;
    }).length;
    var progressPercent = pct(index + 1, total);

    var optionsHtml = q.options.map(function (o) {
      return '<button type="button" class="' + optionClass(q, a, o.letter) + '" data-action="select-option" data-letter="' + o.letter + '"' +
        (a.checked ? ' disabled' : '') + ' aria-pressed="' + (a.selected === o.letter) + '" dir="ltr" lang="en">' +
        '<span class="option-letter">' + o.letter.toUpperCase() + '</span>' +
        '<span class="option-text">' + esc(o.text) + '</span>' +
        '</button>';
    }).join('');

    var mapHtml = quiz.ids.map(function (id, i) {
      var itemQ = Q[id];
      var itemA = quiz.answers[id] || {};
      var cls = '';
      if (i === index) cls += ' is-current';
      if (itemA.checked) cls += itemA.selected === keyLetter(itemQ) ? ' is-correct' : ' is-wrong';
      else if (itemA.selected) cls += ' is-selected';
      return '<button type="button" class="' + cls + '" data-action="jump" data-index="' + i + '" title="' + esc(t('quiz.questionOf', { n: i + 1, total: total })) + '">' + (i + 1) + '</button>';
    }).join('');

    var canCheck = !!a.selected;
    var actionHtml;
    if (a.checked) {
      actionHtml = '<button type="button" class="btn btn--primary btn-next" data-action="next">' +
        esc(index === total - 1 ? t('quiz.finish') : t('quiz.next')) + '</button>';
    } else {
      actionHtml = '<button type="button" class="btn btn--primary btn-check" data-action="check"' + (canCheck ? '' : ' disabled') + '>' + esc(t('quiz.check')) + '</button>';
    }

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<div class="quiz-wrap">' +
          '<div class="quiz-top">' +
            '<a class="quiz-back" href="#/bank/' + bank.id + '">' + esc(t('quiz.back', { bank: bankText(bank, 'shortTitle') })) + '</a>' +
            '<div class="quiz-context"><span>' + esc(quizSubLabel(bank, quiz)) + '</span><strong>' + esc(quizTitle(bank, quiz)) + '</strong></div>' +
            '<div class="quiz-meta"><span class="quiz-counter">' + esc(t('quiz.questionOf', { n: index + 1, total: total })) + '</span>' +
              '<button type="button" class="quiz-restart" data-action="restart">' + esc(t('quiz.restart')) + '</button></div>' +
          '</div>' +
          '<div class="quiz-progress" aria-hidden="true"><span style="width:' + progressPercent + '%"></span></div>' +
          '<article class="question-card">' +
            '<div class="question-top">' +
              '<span class="question-no">' + esc(t('quiz.questionShort', { n: q.num })) + '</span>' +
              '<span class="question-source">' + esc(t('quiz.source', { chapter: q.chapter, num: q.num })) + '</span>' +
              tagsFor(q) +
            '</div>' +
            '<h1 class="question-text" id="question-text" dir="ltr" lang="en">' + esc(q.question) + '</h1>' +
            '<div class="options" role="group" aria-labelledby="question-text" dir="ltr" lang="en">' + optionsHtml + '</div>' +
            renderFeedback(q, a) +
            (a.checked ? explanationBlock(q) : '') +
            '<div class="quiz-actions">' +
              '<button type="button" class="btn btn--ghost btn-prev" data-action="prev"' + (index === 0 ? ' disabled' : '') + '>' + esc(t('quiz.previous')) + '</button>' +
              '<span class="hint"><kbd>A</kbd>–<kbd>F</kbd> ' + esc(t('quiz.hintChoose')) + ' · <kbd>Enter</kbd> ' + esc(a.checked ? t('quiz.hintNext') : t('quiz.hintCheck')) + '</span>' +
              actionHtml +
            '</div>' +
          '</article>' +
          '<details class="quiz-map">' +
            '<summary><span>' + esc(t('quiz.mapTitle')) + ' · ' + esc(t('quiz.mapAnswered', { answered: answered, total: total })) + '</span></summary>' +
            '<div class="map-grid">' + mapHtml + '</div>' +
            '<div class="map-legend">' +
              '<span><i class="l-correct"></i>' + esc(t('quiz.legendCorrect')) + '</span>' +
              '<span><i class="l-wrong"></i>' + esc(t('quiz.legendWrong')) + '</span>' +
              '<span><i class="l-current"></i>' + esc(t('quiz.legendCurrent')) + '</span>' +
              '<span><i></i>' + esc(t('quiz.legendUnanswered')) + '</span>' +
            '</div>' +
          '</details>' +
        '</div>' +
      '</div>';

    paint(html, options.keepScroll !== true);
    setTitle(quizTitle(bank, quiz));
  }

  /* ======================================================================
     Views — results
     ====================================================================== */

  function verdictFor(percent) {
    if (percent >= 90) return t('results.verdict90');
    if (percent >= 75) return t('results.verdict75');
    if (percent >= 60) return t('results.verdict60');
    return t('results.verdictLow');
  }

  function reviewStatusClass(item) {
    if (item.correct) return 'is-correct';
    if (item.unanswered) return 'is-unanswered';
    return 'is-wrong';
  }

  function renderReviewCard(item) {
    var q = item.q;
    var status = reviewStatusClass(item);
    var note = keyNoteFor(q);
    var statusTag = item.correct ? '<span class="tag tag--correct">' + esc(t('results.correct')) + '</span>' :
      item.unanswered ? '<span class="tag tag--plain">' + esc(t('results.notAnswered')) + '</span>' :
      '<span class="tag tag--wrong">' + esc(t('results.yourAnswer', { letter: item.selected.toUpperCase() })) + '</span>';
    var opts = q.options.map(function (o) {
      var isKey = o.letter === keyLetter(q);
      var pickedWrong = item.checked && item.selected === o.letter && !isKey;
      var cls = isKey ? 'is-key' : pickedWrong ? 'is-picked-wrong' : '';
      var mark = isKey ? '<span class="mark">' + esc(t('browse.keyMark')) + '</span>' : pickedWrong ? '<span class="mark">' + esc(t('results.yourMark')) + '</span>' : '';
      return '<li class="' + cls + '"><span class="l">' + o.letter.toUpperCase() + '</span><span>' + esc(o.text) + '</span>' + mark + '</li>';
    }).join('');
    return '' +
      '<article class="review-card ' + status + '">' +
        '<div class="review-card__top">' +
          '<span class="review-card__num">' + esc(t('quiz.questionShort', { n: q.num })) + '</span>' +
          '<span class="review-card__source">' + esc(t('browse.source', { chapter: q.chapter, num: q.num })) + '</span>' +
          statusTag +
          tagsFor(q) +
        '</div>' +
        '<h3 dir="ltr" lang="en">' + esc(q.question) + '</h3>' +
        '<ul class="review-options" dir="ltr" lang="en">' + opts + '</ul>' +
        (note ? '<p class="review-note"><b>' + esc(t('quiz.keyNote')) + '</b> ' + esc(note) + '</p>' : '') +
        explanationBlock(q) +
      '</article>';
  }

  function renderResults(bank, quiz) {
    state.view = 'results';
    setActiveNav(bank.id);
    setTitle(t('results.title') + ' · ' + quizTitle(bank, quiz));

    if (!quiz.recorded) {
      recordQuizResult(quiz);
      quiz.recorded = true;
      saveQuizStore();
    }

    var result = calcResult(quiz);
    var filter = state.resultFilter || 'all';
    var counts = {
      all: result.items.length,
      correct: result.correct,
      wrong: result.wrong,
      unanswered: result.unanswered
    };
    var filtered = result.items.filter(function (item) {
      if (filter === 'correct') return item.correct;
      if (filter === 'wrong') return item.checked && !item.correct;
      if (filter === 'unanswered') return item.unanswered;
      return true;
    });

    var filters = [
      ['all', t('results.all', { n: counts.all })],
      ['wrong', t('results.wrong', { n: counts.wrong })],
      ['unanswered', t('results.unansweredFilter', { n: counts.unanswered })],
      ['correct', t('results.correctFilter', { n: counts.correct })]
    ].map(function (f) {
      return '<button type="button" class="filter-btn' + (filter === f[0] ? ' is-active' : '') + '" data-action="filter" data-filter="' + f[0] + '">' +
        esc(f[1]) + '</button>';
    }).join('');

    var reviewHtml = filtered.length ? filtered.map(renderReviewCard).join('') :
      '<div class="review-empty">' + esc(t('results.emptyFilter')) + '</div>';

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<div class="result-wrap">' +
          '<div class="result-card">' +
            '<h1 class="result-kicker">' + esc(bankText(bank, 'shortTitle')) + ' · ' + esc(quizTitle(bank, quiz)) + '</h1>' +
            '<div class="result-score"><strong>' + result.correct + '</strong><span>/ ' + result.total + '</span></div>' +
            '<p class="result-percent">' + esc(t('results.percent', { p: result.percent })) + '</p>' +
            '<p class="result-verdict">' + esc(verdictFor(result.percent)) + '</p>' +
            '<div class="result-bar"><span style="width:' + result.percent + '%"></span></div>' +
            '<div class="result-stats">' +
              '<div class="result-stat correct"><strong>' + result.correct + '</strong><span>' + esc(t('results.correct')) + '</span></div>' +
              '<div class="result-stat wrong"><strong>' + result.wrong + '</strong><span>' + esc(t('results.incorrect')) + '</span></div>' +
              '<div class="result-stat"><strong>' + result.unanswered + '</strong><span>' + esc(t('results.unanswered')) + '</span></div>' +
            '</div>' +
            '<div class="result-actions">' +
              '<button type="button" class="btn btn--primary" data-action="scroll-review">' + esc(t('results.reviewAnswers')) + '</button>' +
              (result.correct < result.total ? '<button type="button" class="btn btn--ghost" data-action="retry-wrong">' + esc(t('results.retryMisses')) + '</button>' : '') +
              '<button type="button" class="btn btn--ghost" data-action="retry-quiz">' + esc(t('results.retrySet')) + '</button>' +
              '<a class="btn btn--quiet" href="#/bank/' + bank.id + '">' + esc(t('results.backToChapters')) + '</a>' +
            '</div>' +
          '</div>' +

          '<div class="review-head" id="review">' +
            '<h2>' + esc(t('results.answerReview')) + '</h2>' +
            '<div class="review-filters">' + filters + '</div>' +
          '</div>' +
          '<div id="review-list">' + reviewHtml + '</div>' +
        '</div>' +
      '</div>';

    paint(html);
  }

  /* ======================================================================
     Views — browse
     ====================================================================== */

  function filterBrowse(bank, chapterKey) {
    var scope;
    if (chapterKey === 'all') {
      scope = bank.questions.slice();
    } else {
      var ch = Number(chapterKey);
      scope = bank.questions.filter(function (q) { return q.chapter === ch; });
    }
    var term = state.search.trim().toLowerCase();
    var items = scope;
    if (term) {
      items = scope.filter(function (q) {
        var hay = q.question + ' ' + q.options.map(function (o) { return o.text; }).join(' ') + ' q' + q.num + ' ' + q.num;
        return hay.toLowerCase().indexOf(term) !== -1;
      });
    }
    return { items: items, scopeTotal: scope.length };
  }

  function browseCard(q) {
    var showKey = !state.hideAnswers || state.revealed.has(q.id);
    var note = keyNoteFor(q);
    var opts = q.options.map(function (o) {
      var isKey = showKey && o.letter === keyLetter(q);
      return '<li class="' + (isKey ? 'is-key' : '') + '"><span class="l">' + o.letter.toUpperCase() + '</span><span>' + esc(o.text) + '</span>' +
        (isKey ? '<span class="mark">' + esc(t('browse.keyMark')) + '</span>' : '') + '</li>';
    }).join('');
    var footer = showKey
      ? '<span class="key-answer">' + esc(t('browse.keyLabel', { letter: q.answer })) + '</span>'
      : '<button type="button" class="text-link" data-action="reveal" data-id="' + q.id + '">' + esc(t('browse.revealAnswer')) + '</button>';
    return '' +
      '<article class="q-browse-card" id="q-' + q.id + '">' +
        '<div class="q-browse-card__top">' +
          '<span class="q-browse-card__num">' + esc(t('quiz.questionShort', { n: q.num })) + '</span>' +
          '<span class="q-browse-card__source">' + esc(t('browse.source', { chapter: q.chapter, num: q.num })) + '</span>' +
          tagsFor(q) +
        '</div>' +
        '<h3 dir="ltr" lang="en">' + esc(q.question) + '</h3>' +
        '<ul class="review-options" dir="ltr" lang="en">' + opts + '</ul>' +
        footer +
        (note ? '<p class="review-note"><b>' + esc(t('quiz.keyNote')) + '</b> ' + esc(note) + '</p>' : '') +
        explanationBlock(q) +
      '</article>';
  }

  function browseListHtml(bank, chapterKey) {
    var filtered = filterBrowse(bank, chapterKey);
    if (!filtered.items.length) {
      return '<div class="browse-empty"><strong>' + esc(t('browse.noResultsTitle')) + '</strong>' + esc(t('browse.noResultsText')) + '</div>';
    }
    if (chapterKey === 'all') {
      return bank.chapters.map(function (ch) {
        var items = filtered.items.filter(function (q) { return q.chapter === ch.index; });
        if (!items.length) return '';
        return '<section class="browse-chapter">' +
          '<div class="browse-chapter__head"><h2>' + esc(chapterText(bank, ch, 'title')) + '</h2><span>' + esc(qCount(items.length)) + '</span></div>' +
          items.map(browseCard).join('') +
        '</section>';
      }).join('');
    }
    var chapter = bank.chapters.filter(function (c) { return c.index === Number(chapterKey); })[0];
    return '<section class="browse-chapter">' +
      '<div class="browse-chapter__head"><h2>' + esc(chapter ? t('browse.questionsHeading') : t('browse.allQuestionsHeading')) + '</h2><span>' + esc(qCount(filtered.items.length)) + '</span></div>' +
      filtered.items.map(browseCard).join('') +
    '</section>';
  }

  function refreshBrowseList() {
    var bank = BANKS[state.browseBankId];
    if (!bank) return;
    var list = document.getElementById('browse-list');
    var count = document.getElementById('browse-count');
    var countAnswer = document.getElementById('browse-count-answer');
    var filtered = filterBrowse(bank, state.browseChapterKey);
    if (list) list.innerHTML = browseListHtml(bank, state.browseChapterKey);
    if (count) count.textContent = t('browse.questionsCount', { shown: filtered.items.length, total: filtered.scopeTotal });
    if (countAnswer) countAnswer.textContent = state.hideAnswers ? t('browse.hideAnswers') : t('browse.showAnswers');
  }

  function renderBrowse(bank, chapterKey) {
    state.view = 'browse';
    setActiveNav(bank.id);

    if (chapterKey !== 'all' && !bank.chapters.some(function (c) { return c.index === Number(chapterKey); })) {
      renderNotFound('notFound.chapter');
      return;
    }

    var key = bank.id + ':' + chapterKey;
    if (state.browseKey !== key) {
      state.browseKey = key;
      state.browseBankId = bank.id;
      state.browseChapterKey = chapterKey;
      state.search = '';
      state.hideAnswers = false;
      state.revealed = new Set();
    }
    state.browseBankId = bank.id;
    state.browseChapterKey = chapterKey;

    var chapter = chapterKey === 'all' ? null : bank.chapters.filter(function (c) { return c.index === Number(chapterKey); })[0];
    var pageTitle = chapter ? chapterText(bank, chapter, 'title') : t('browse.allQuestions');
    var pageDesc = chapter ? chapterText(bank, chapter, 'description') : t('browse.allDesc');
    var filtered = filterBrowse(bank, chapterKey);

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<section class="page-head">' +
          '<div class="wrap">' +
            '<div class="page-head__inner">' +
              '<div class="page-head__main">' +
                '<div class="breadcrumb"><a href="#/">' + esc(t('nav.home')) + '</a><span class="sep">/</span><a href="#/bank/' + bank.id + '">' + esc(bankText(bank, 'shortTitle')) + '</a><span class="sep">/</span><span>' + esc(t('browse.review')) + '</span></div>' +
                '<p class="eyebrow">' + (chapter ? esc(t('browse.chapterEyebrow', { n: pad2(chapter.index) })) : esc(t('browse.completeEyebrow'))) + '</p>' +
                '<h1>' + esc(pageTitle) + '</h1>' +
                '<p class="page-head__desc">' + esc(pageDesc) + '</p>' +
              '</div>' +
              '<div class="page-head__actions">' +
                (chapter
                  ? '<a class="btn btn--primary" href="#/practice/' + bank.id + '/' + chapter.index + '">' + esc(t('browse.practiceChapter')) + '</a>'
                  : '<a class="btn btn--primary" href="#/practice/' + bank.id + '/mixed">' + esc(t('bank.mixed20')) + '</a>') +
                '<a class="btn btn--ghost" href="#/bank/' + bank.id + '">' + esc(t('browse.backToBank')) + '</a>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<div class="wrap">' +
          '<div class="browse-toolbar">' +
            '<div class="search-field">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg>' +
              '<input id="browse-search" type="search" placeholder="' + esc(t('browse.searchPlaceholder')) + '" value="' + esc(state.search) + '" autocomplete="off" aria-label="' + esc(t('browse.searchPlaceholder')) + '">' +
            '</div>' +
            '<div class="toolbar-right">' +
              '<span class="browse-count" id="browse-count">' + esc(t('browse.questionsCount', { shown: filtered.items.length, total: filtered.scopeTotal })) + '</span>' +
              '<button type="button" class="answer-toggle" data-action="toggle-answers">' + esc(state.hideAnswers ? t('browse.showAnswers') : t('browse.hideAnswers')) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="browse-content" id="browse-list">' + browseListHtml(bank, chapterKey) + '</div>' +
        '</div>' +
      '</div>';

    paint(html);
    setTitle(pageTitle + ' · ' + t('browse.review'));
  }

  /* ======================================================================
     Views — progress
     ====================================================================== */

  function renderProgressBlock(bank) {
    var bankRec = progress.banks[bank.id];
    var bankRow = '';
    if (bankRec) {
      bankRow = '<tr class="bank-row">' +
        '<td><span class="ch-title">' + esc(t('progress.mixedFull')) + '</span><span class="ch-range">' + esc(t('progress.acrossAll')) + '</span></td>' +
        '<td>' + bank.count + '</td>' +
        '<td><span class="score-num">' + bankRec.best + '%</span><div class="table-bar"><span style="width:' + bankRec.best + '%"></span></div></td>' +
        '<td>' + bankRec.last + '%</td>' +
        '<td>' + (bankRec.attempts || 0) + '</td>' +
        '<td><a class="btn btn--ghost btn--sm" href="#/practice/' + bank.id + '/mixed">' + esc(t('quiz.mixed')) + '</a></td>' +
      '</tr>';
    }
    var rows = bank.chapters.map(function (ch) {
      var rec = chapterRecord(bank.id, ch.index);
      var best = rec && typeof rec.best === 'number' ? rec.best : null;
      var last = rec && typeof rec.last === 'number' ? rec.last : null;
      var attempts = rec && rec.attempts ? rec.attempts : 0;
      return '<tr>' +
        '<td><span class="ch-title">' + pad2(ch.index) + '. ' + esc(chapterText(bank, ch, 'title')) + '</span><span class="ch-range">' + esc(t('bank.qRange', { first: ch.first, last: ch.last })) + ' · ' + esc(qCount(ch.count)) + '</span></td>' +
        '<td>' + ch.count + '</td>' +
        '<td>' + (best == null ? '<span class="muted">—</span>' : '<span class="score-num">' + best + '%</span><div class="table-bar"><span style="width:' + best + '%"></span></div>') + '</td>' +
        '<td>' + (last == null ? '<span class="muted">—</span>' : last + '%') + '</td>' +
        '<td>' + (attempts || '<span class="muted">—</span>') + '</td>' +
        '<td><a class="btn btn--ghost btn--sm" href="#/practice/' + bank.id + '/' + ch.index + '">' + esc(t('bank.practice')) + '</a></td>' +
      '</tr>';
    }).join('');

    return '<section class="progress-block ' + brandAccent(bank) + '">' +
      '<div class="progress-block__head"><h2>' + esc(bankText(bank, 'title')) + '</h2><span>' + esc(t('progress.masteredOf', { mastered: bankMastered(bank), count: bank.count })) + '</span></div>' +
      '<table class="score-table">' +
        '<thead><tr><th scope="col">' + esc(t('progress.chapter')) + '</th><th scope="col">' + esc(t('progress.questions')) + '</th><th scope="col">' + esc(t('progress.best')) + '</th><th scope="col">' + esc(t('progress.last')) + '</th><th scope="col">' + esc(t('progress.attempts')) + '</th><th scope="col"><span class="visually-hidden">' + esc(t('progress.action')) + '</span></th></tr></thead>' +
        '<tbody>' + bankRow + rows + '</tbody>' +
      '</table>' +
    '</section>';
  }

  function renderProgress() {
    state.view = 'progress';
    setActiveNav('progress');
    setTitle(t('progress.title'));

    var totalQ = DATA.banks.reduce(function (sum, bank) { return sum + bank.count; }, 0);
    var mastered = DATA.banks.reduce(function (sum, bank) { return sum + bankMastered(bank); }, 0);
    var avg = averageBest();

    var html = '' +
      '<section class="page-head">' +
        '<div class="wrap">' +
          '<div class="page-head__inner">' +
            '<div class="page-head__main">' +
              '<div class="breadcrumb"><a href="#/">' + esc(t('nav.home')) + '</a><span class="sep">/</span><span>' + esc(t('progress.title')) + '</span></div>' +
              '<p class="eyebrow">' + esc(t('progress.eyebrow')) + '</p>' +
              '<h1>' + esc(t('progress.title')) + '</h1>' +
              '<p class="page-head__desc">' + esc(t('progress.desc')) + '</p>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div class="wrap progress-page">' +
        '<div class="progress-summary">' +
          '<div><strong dir="ltr">' + mastered + ' / ' + totalQ + '</strong><span>' + esc(t('progress.questionsMastered')) + '</span></div>' +
          '<div><strong dir="ltr">' + chaptersAttempted() + ' / ' + totalChapters() + '</strong><span>' + esc(t('progress.chaptersAttempted')) + '</span></div>' +
          '<div><strong>' + (avg == null ? '—' : avg + '%') + '</strong><span>' + esc(t('progress.averageBest')) + '</span></div>' +
        '</div>' +
        DATA.banks.map(renderProgressBlock).join('') +
        '<div class="progress-actions">' +
          '<p>' + esc(t('progress.note')) + '</p>' +
          '<button type="button" class="btn btn--danger" data-action="reset-progress">' + esc(t('progress.reset')) + '</button>' +
        '</div>' +
      '</div>';

    paint(html);
  }

  /* ======================================================================
     Not found
     ====================================================================== */

  function renderNotFound(messageKey) {
    state.view = 'error';
    setActiveNav('');
    setTitle(t('notFound.title'));
    paint('' +
      '<div class="empty-state">' +
        '<p class="eyebrow" style="justify-content:center">' + esc(t('notFound.eyebrow')) + '</p>' +
        '<h1>' + esc(t('notFound.title')) + '</h1>' +
        '<p>' + esc(t(messageKey || 'notFound.default')) + '</p>' +
        '<a class="btn btn--primary" href="#/">' + esc(t('notFound.home')) + '</a>' +
      '</div>');
  }

  /* ======================================================================
     Routing
     ====================================================================== */

  function route() {
    var parsed = parseHash();
    var parts = parsed.parts;
    var params = parsed.params;

    if (!parts.length) {
      renderHome();
      return;
    }

    var section = parts[0];
    var bank = BANKS[parts[1]];

    if (section === 'progress') {
      renderProgress();
      return;
    }

    if (!bank) {
      renderNotFound('notFound.bank');
      return;
    }

    if (section === 'bank') {
      renderBank(bank);
      return;
    }

    if (section === 'practice') {
      renderPractice(bank, parts[2] || 'all', params);
      return;
    }

    if (section === 'browse') {
      renderBrowse(bank, parts[2] || 'all');
      return;
    }

    renderNotFound();
  }

  /* ======================================================================
     Events
     ====================================================================== */

  function onClick(event) {
    var actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    var action = actionEl.dataset.action;
    if (!action) return;
    event.preventDefault();

    if (action === 'setup-lang') { previewSetupLang(actionEl.dataset.lang); return; }
    if (action === 'setup-theme') { previewSetupTheme(actionEl.dataset.theme); return; }
    if (action === 'setup-start') { finishSetup(); return; }
    if (action === 'toggle-theme') { toggleTheme(); return; }
    if (action === 'toggle-explanation') { toggleExplanation(actionEl.dataset.id); return; }
    if (action === 'select-option') {
      selectOption(actionEl.dataset.letter);
      return;
    }

    if (action === 'check') { checkAnswer(); return; }
    if (action === 'next') { nextQuestion(); return; }
    if (action === 'prev') { prevQuestion(); return; }
    if (action === 'jump') { jumpTo(Number(actionEl.dataset.index)); return; }
    if (action === 'restart') { restartQuiz(); return; }

    if (action === 'retry-wrong') { retryMisses(); return; }
    if (action === 'retry-quiz') { retryQuiz(); return; }

    if (action === 'scroll-review') {
      var review = document.getElementById('review');
      if (review) review.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (action === 'filter') {
      state.resultFilter = actionEl.dataset.filter || 'all';
      if (state.quiz) renderResults(BANKS[state.quiz.bankId], state.quiz);
      var reviewHead = document.getElementById('review');
      if (reviewHead) reviewHead.scrollIntoView({ block: 'start' });
      return;
    }

    if (action === 'toggle-answers') {
      state.hideAnswers = !state.hideAnswers;
      if (state.hideAnswers) state.revealed = new Set();
      var toggle = document.querySelector('[data-action="toggle-answers"]');
      if (toggle) toggle.textContent = state.hideAnswers ? t('browse.showAnswers') : t('browse.hideAnswers');
      refreshBrowseList();
      return;
    }

    if (action === 'reveal') {
      if (actionEl.dataset.id) state.revealed.add(actionEl.dataset.id);
      refreshBrowseList();
      return;
    }

    if (action === 'reset-progress') {
      if (!window.confirm(t('progress.resetConfirm'))) return;
      progress = emptyProgress();
      saveProgress();
      state.quiz = null;
      clearQuizStore();
      renderProgress();
      showToast(t('progress.resetDone'));
      return;
    }
  }

  function onLanguageChange(event) {
    if (event.target && event.target.id === 'language-select') {
      setLanguage(event.target.value);
    }
  }

  function onInput(event) {
    if (event.target && event.target.id === 'browse-search') {
      state.search = event.target.value;
      refreshBrowseList();
    }
  }

  function onKeyDown(event) {
    if (state.view !== 'quiz' || !state.quiz || state.quiz.complete) return;
    var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button' || tag === 'a') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    var quiz = state.quiz;
    var q = currentQuestion(quiz);
    var a = answerFor(quiz, q.id);
    var key = event.key.toLowerCase();

    if (/^[a-f]$/.test(key)) {
      if (!a.checked && q.options.some(function (o) { return o.letter === key; })) {
        event.preventDefault();
        selectOption(key);
      }
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      if (a.checked) nextQuestion();
      else checkAnswer();
      return;
    }

    if (event.key === 'ArrowRight') {
      if (quiz.index < quiz.ids.length - 1) {
        if (a.checked) { event.preventDefault(); nextQuestion(); }
        else { event.preventDefault(); jumpTo(quiz.index + 1); }
      }
      return;
    }

    if (event.key === 'ArrowLeft') {
      if (quiz.index > 0) {
        event.preventDefault();
        prevQuestion();
      }
    }
  }

  document.addEventListener('click', onClick);
  document.addEventListener('change', onLanguageChange);
  document.addEventListener('keydown', onKeyDown);
  APP.addEventListener('input', onInput);
  window.addEventListener('hashchange', route);

  document.documentElement.lang = currentLang === 'en' ? 'en' : 'ar';
  document.documentElement.dir = currentLang === 'en' ? 'ltr' : 'rtl';
  document.documentElement.setAttribute('data-language', currentLang);
  applyStaticTranslations();
  updateThemeUI();
  route();
  maybeShowSetup();
})();
