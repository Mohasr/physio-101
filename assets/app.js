/* ==========================================================================
   Physio 101 — application
   ========================================================================== */

(function () {
  'use strict';

  var DATA = window.PHYSIO_DATA;
  if (!DATA || !Array.isArray(DATA.banks)) return;

  var EXPL = window.PHYSIO_EXPLANATIONS || {};
  var APP = document.getElementById('app');
  var STORE_KEY = 'physio101.progress.v1';
  var QUIZ_KEY = 'physio101.quiz.v1';
  var THEME_KEY = 'physio101.theme';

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
    if (q.pastExam) out += '<span class="tag tag--exam" title="Marked as a past-exam question in the source bank">★ Past exam</span>';
    if (q.cancelled) out += '<span class="tag tag--cancelled" title="Marked as cancelled in the source bank">Cancelled</span>';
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

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function updateThemeUI() {
    var dark = currentTheme() === 'dark';
    var meta = document.getElementById('meta-theme');
    if (meta) meta.setAttribute('content', dark ? '#131518' : '#f6f1e6');
    var button = document.querySelector('[data-action="toggle-theme"]');
    if (button) {
      var label = dark ? 'Switch to light mode' : 'Switch to dark mode';
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
    }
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
    var explanation = EXPL[q.id];
    if (!explanation || !explanation.why || !explanation.wrong) return '';
    var open = state.explanationOpen.has(q.id);
    var panelId = 'explanation-' + q.id;
    return '<div class="explain-wrap">' +
      '<button type="button" class="explain-toggle" data-action="toggle-explanation" data-id="' + q.id + '" aria-expanded="' + open + '" aria-controls="' + panelId + '">' +
        '<span class="explain-sign">' + (open ? '−' : '+') + '</span>' +
        '<span>' + (open ? 'Hide explanation' : 'Explanation') + '</span>' +
      '</button>' +
      (open ? '<div class="explanation-panel" id="' + panelId + '">' +
        '<p><span class="exp-label">Why ' + q.answer + ' is correct</span>' + esc(explanation.why) + '</p>' +
        '<p><span class="exp-label">Why the others are wrong</span>' + esc(explanation.wrong) + '</p>' +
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
    var label;
    var subLabel;

    if (options.ids) {
      ids = options.ids.slice();
      mode = options.mode || 'chapter';
      label = options.label || 'Practice set';
      subLabel = options.subLabel || plural(ids.length, 'question', 'questions');
    } else if (chapterKey === 'mixed') {
      ids = pickMixed(bank, 20);
      mode = 'mixed';
      label = 'Mixed practice';
      subLabel = 'All chapters · ' + plural(ids.length, 'question', 'questions');
    } else if (chapterKey === 'all') {
      ids = bank.questions.map(function (q) { return q.id; });
      mode = 'all';
      label = 'Full bank';
      subLabel = 'All chapters · ' + plural(ids.length, 'question', 'questions');
    } else {
      ids = bank.questions.filter(function (q) { return q.chapter === ch.index; }).map(function (q) { return q.id; });
      mode = 'chapter';
      label = ch.title;
      subLabel = 'Chapter ' + ch.index + ' of ' + bank.chapters.length + ' · ' + plural(ids.length, 'question', 'questions');
    }

    var quiz = {
      routeKey: 'practice/' + bank.id + '/' + chapterKey,
      bankId: bank.id,
      chapterKey: String(chapterKey),
      mode: mode,
      label: label,
      subLabel: subLabel,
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
      label: label,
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
      showToast('Choose an answer first.');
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
      showToast('Check your answer first — or use the question map to jump.');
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
      showToast('Nothing to retry — everything was correct.');
      return;
    }
    var bank = BANKS[quiz.bankId];
    var next = startQuiz(bank, quiz.chapterKey, {
      ids: ids,
      mode: 'retry',
      label: 'Retry the misses',
      subLabel: plural(ids.length, 'question', 'questions') + ' to revisit'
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
      mode: quiz.mode === 'retry' ? 'retry' : quiz.mode,
      label: quiz.label,
      subLabel: quiz.subLabel
    });
    if (!next) return;
    history.replaceState(null, '', '#/' + next.routeKey);
    renderQuiz(bank, next);
  }

  function restartQuiz() {
    var quiz = state.quiz;
    if (!quiz) return;
    if (!window.confirm('Restart this practice session? The answers you have given in this session will be cleared.')) return;
    var bank = BANKS[quiz.bankId];
    var next;
    if (quiz.mode === 'retry') {
      next = startQuiz(bank, quiz.chapterKey, {
        ids: quiz.ids,
        mode: 'retry',
        label: 'Retry the misses',
        subLabel: quiz.subLabel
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
    setTitle('Autonomic & Blood MCQ Practice');

    var totalQ = DATA.banks.reduce(function (sum, bank) { return sum + bank.count; }, 0);
    var totalMastered = DATA.banks.reduce(function (sum, bank) { return sum + bankMastered(bank); }, 0);

    var continueHtml = '';
    if (progress.last && BANKS[progress.last.bankId]) {
      var lastBank = BANKS[progress.last.bankId];
      var lastRoute = progress.last.routeKey || ('practice/' + lastBank.id + '/' + progress.last.chapterKey);
      continueHtml = '<div class="continue-strip">Continue where you left off: <strong>' +
        esc(progress.last.label || lastBank.shortTitle) + '</strong>' +
        '<a class="text-link" href="#/' + esc(lastRoute) + '">Open</a></div>';
    }

    var cards = DATA.banks.map(function (bank) {
      var mastered = bankMastered(bank);
      var percent = pct(mastered, bank.count);
      return '' +
        '<a class="bank-card ' + brandAccent(bank) + '" href="#/bank/' + bank.id + '">' +
          '<div class="bank-card__top">' +
            '<span class="bank-kicker">' + esc(bank.kicker) + ' · ' + esc(bank.source) + '</span>' +
            '<span class="bank-glyph" aria-hidden="true">' + (bank.id === 'auto' ? 'I' : 'II') + '</span>' +
          '</div>' +
          '<h2>' + esc(bank.title) + '</h2>' +
          '<p class="bank-card__desc">' + esc(bank.subtitle) + '</p>' +
          '<dl class="bank-card__meta">' +
            '<div><dt>Questions</dt><dd>' + bank.count + '</dd></div>' +
            '<div><dt>Chapters</dt><dd>' + bank.chapters.length + '</dd></div>' +
            '<div><dt>Mastered</dt><dd>' + mastered + '</dd></div>' +
          '</dl>' +
          '<div style="padding-top:17px">' +
            '<div class="progress-track"><span style="width:' + percent + '%"></span></div>' +
            '<div class="progress-caption"><span>' + percent + '% correct at least once</span><span>' + mastered + '/' + bank.count + '</span></div>' +
          '</div>' +
          '<div class="bank-card__footer">' +
            '<span class="bank-card__link">Open the bank</span>' +
            '<span class="tag tag--plain">' + bank.chapters.length + ' chapters</span>' +
          '</div>' +
        '</a>';
    }).join('');

    var html = '' +
      '<div class="wrap">' +
        '<section class="hero">' +
          '<div>' +
            '<p class="eyebrow">Physiology · MCQ practice</p>' +
            '<h1>Read. Answer. <em>Know.</em></h1>' +
            '<p class="hero-arabic" dir="rtl">بنك أسئلة الفسيولوجي — ذاكر، جاوب، واعرف نتيجتك.</p>' +
            '<p class="hero-lede">Two MHR Physiology banks, arranged chapter by chapter. Work through the questions, check each answer, open a plain-language explanation, and keep a quiet record of what you have mastered.</p>' +
            '<div class="hero-stats">' +
              '<div class="hero-stat"><strong>' + totalQ + '</strong><span>Questions</span></div>' +
              '<div class="hero-stat"><strong>' + totalChapters() + '</strong><span>Chapters</span></div>' +
              '<div class="hero-stat"><strong>' + DATA.banks.length + '</strong><span>Question banks</span></div>' +
              '<div class="hero-stat"><strong>' + totalMastered + '</strong><span>Mastered by you</span></div>' +
            '</div>' +
            continueHtml +
          '</div>' +
          '<aside class="glance" aria-label="At a glance">' +
            '<p class="glance-kicker">At a glance</p>' +
            '<div class="glance-row"><span>Question banks</span><strong>2</strong></div>' +
            '<div class="glance-row"><span>Questions</span><strong>' + totalQ + '</strong></div>' +
            '<div class="glance-row"><span>Chapters</span><strong>' + totalChapters() + '</strong></div>' +
            '<div class="glance-row"><span>Explanations</span><strong>' + totalQ + '</strong></div>' +
            '<div class="glance-row"><span>Editor’s notes</span><strong>4</strong></div>' +
            '<p class="glance-note">Answers are checked instantly, with a short explanation for every question. Progress is saved in this browser — no account, no timer, no pressure.</p>' +
          '</aside>' +
        '</section>' +
      '</div>' +

      '<div class="wrap">' +
        '<section class="bank-grid" aria-label="Question banks">' + cards + '</section>' +
      '</div>' +

      '<section class="section">' +
        '<div class="wrap">' +
          '<div class="section-head">' +
            '<h2>How it works</h2>' +
            '<p>Three small steps, repeated until the chapter feels familiar.</p>' +
          '</div>' +
          '<div class="steps">' +
            '<div class="step"><span class="step-num">I</span><h3>Choose a chapter</h3><p>Start with a single chapter, or take a mixed set of twenty questions from across the bank.</p></div>' +
            '<div class="step"><span class="step-num">II</span><h3>Answer and check</h3><p>Select an option and check it straight away. Then open <em>Explanation</em> to see why the key is right and the other options are wrong.</p></div>' +
            '<div class="step"><span class="step-num">III</span><h3>Review the misses</h3><p>Finish the set, read the answer review, then retry only the questions you missed.</p></div>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section">' +
        '<div class="wrap">' +
          '<div class="about-note">' +
            '<h2>A note on the key</h2>' +
            '<div>' +
              '<p>The printed answer keys are used throughout. Four questions carry a short editor’s note where the source key or wording conflicted with standard physiology. Where a key was changed, the original letter is recorded in the note.</p>' +
              '<p>Questions marked <span class="tag tag--exam">★ Past exam</span> were flagged in the source bank. Questions marked <span class="tag tag--cancelled">Cancelled</span> were marked cancelled in the source and are kept for completeness.</p>' +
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
    setTitle(bank.title);

    var mastered = bankMastered(bank);
    var rows = bank.chapters.map(function (ch) {
      var best = chapterBest(bank.id, ch.index);
      var show = best == null ? 0 : best;
      var masteredInChapter = chapterMastered(bank, ch.index);
      return '' +
        '<article class="chapter-row">' +
          '<div class="chapter-number"><strong>' + pad2(ch.index) + '</strong><small>Ch</small></div>' +
          '<div class="chapter-body">' +
            '<h3>' + esc(ch.title) + '</h3>' +
            '<p>' + esc(ch.description) + '</p>' +
            '<div class="chapter-meta">' +
              '<span>Q ' + ch.first + '–' + ch.last + '</span>' +
              '<span>' + plural(ch.count, 'question', 'questions') + '</span>' +
              (ch.stars ? '<span class="star" title="' + ch.stars + ' questions flagged as past exam in the source">★ ' + ch.stars + ' past-exam</span>' : '') +
              '<span>' + masteredInChapter + ' mastered</span>' +
            '</div>' +
          '</div>' +
          '<div class="chapter-score">' +
            '<div class="score-line"><span>Best score</span>' +
              (best == null ? '<span class="no-score">Not started</span>' : '<strong>' + best + '%</strong>') +
            '</div>' +
            '<div class="progress-track"><span style="width:' + show + '%"></span></div>' +
          '</div>' +
          '<div class="chapter-actions">' +
            '<a class="btn btn--primary btn--sm" href="#/practice/' + bank.id + '/' + ch.index + '">Practice</a>' +
            '<a class="btn btn--ghost btn--sm" href="#/browse/' + bank.id + '/' + ch.index + '">Review</a>' +
          '</div>' +
        '</article>';
    }).join('');

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<section class="page-head">' +
          '<div class="wrap">' +
            '<div class="page-head__inner">' +
              '<div class="page-head__main">' +
                '<div class="breadcrumb"><a href="#/">Home</a><span class="sep">/</span><span>' + esc(bank.shortTitle) + '</span></div>' +
                '<p class="eyebrow">' + esc(bank.kicker) + '</p>' +
                '<h1>' + esc(bank.title) + '</h1>' +
                '<p class="page-head__desc">' + esc(bank.subtitle) + '</p>' +
                '<div class="bank-summary">' +
                  '<div><strong>' + bank.count + '</strong><span>Questions</span></div>' +
                  '<div><strong>' + bank.chapters.length + '</strong><span>Chapters</span></div>' +
                  '<div><strong>' + mastered + '</strong><span>Mastered</span></div>' +
                  '<div><strong>' + bank.chapters.reduce(function (n, c) { return n + (c.stars || 0); }, 0) + '</strong><span>Past-exam flags</span></div>' +
                '</div>' +
              '</div>' +
              '<div class="page-head__actions">' +
                '<a class="btn btn--primary" href="#/practice/' + bank.id + '/mixed">Mixed practice · 20</a>' +
                '<a class="btn btn--ghost" href="#/practice/' + bank.id + '/all">Full bank</a>' +
                '<a class="btn btn--ghost" href="#/browse/' + bank.id + '/all">Browse all</a>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<div class="wrap contents">' +
          '<div class="contents-head">' +
            '<h2>Contents</h2>' +
            '<p>' + bank.chapters.length + ' chapters · ' + bank.count + ' questions</p>' +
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
      renderNotFound('That chapter does not exist.');
      return;
    }

    var nextQuiz = startQuiz(bank, chapterKey);
    if (!nextQuiz) {
      renderNotFound('That practice set could not be opened.');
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
      '<div class="feedback-title">' + (isCorrect ? 'Correct' : 'Not quite') + '</div>';
    if (isCorrect) {
      html += '<p><strong>' + q.answer + '.</strong> ' + esc(correctText) + '</p>';
    } else {
      html += '<p>The correct answer is <strong>' + q.answer + '. ' + esc(correctText) + '</strong>.</p>';
      if (a.selected) html += '<p>You chose <strong>' + a.selected.toUpperCase() + '. ' + esc(selectedText) + '</strong>.</p>';
    }
    if (q.keyNote) {
      html += '<div class="key-note"><b>Editor’s note</b> ' + esc(q.keyNote) + '</div>';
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
        (a.checked ? ' disabled' : '') + ' aria-pressed="' + (a.selected === o.letter) + '">' +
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
      return '<button type="button" class="' + cls + '" data-action="jump" data-index="' + i + '" title="Question ' + (i + 1) + ' · Source Q ' + itemQ.num + '">' + (i + 1) + '</button>';
    }).join('');

    var canCheck = !!a.selected;
    var actionHtml;
    if (a.checked) {
      actionHtml = '<button type="button" class="btn btn--primary btn-next" data-action="next">' +
        (index === total - 1 ? 'Finish &amp; see score' : 'Next question →') + '</button>';
    } else {
      actionHtml = '<button type="button" class="btn btn--primary btn-check" data-action="check"' + (canCheck ? '' : ' disabled') + '>Check answer</button>';
    }

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<div class="quiz-wrap">' +
          '<div class="quiz-top">' +
            '<a class="quiz-back" href="#/bank/' + bank.id + '">← ' + esc(bank.shortTitle) + '</a>' +
            '<div class="quiz-context"><span>' + esc(quiz.subLabel) + '</span><strong>' + esc(quiz.label) + '</strong></div>' +
            '<div class="quiz-meta"><span class="quiz-counter">Question <b>' + (index + 1) + '</b> of ' + total + '</span>' +
              '<button type="button" class="quiz-restart" data-action="restart">Restart</button></div>' +
          '</div>' +
          '<div class="quiz-progress" aria-hidden="true"><span style="width:' + progressPercent + '%"></span></div>' +
          '<article class="question-card">' +
            '<div class="question-top">' +
              '<span class="question-no">Q ' + q.num + '</span>' +
              '<span class="question-source">Chapter ' + q.chapter + ' · Source Q ' + q.num + '</span>' +
              tagsFor(q) +
            '</div>' +
            '<h1 class="question-text" id="question-text">' + esc(q.question) + '</h1>' +
            '<div class="options" role="group" aria-labelledby="question-text">' + optionsHtml + '</div>' +
            renderFeedback(q, a) +
            (a.checked ? explanationBlock(q) : '') +
            '<div class="quiz-actions">' +
              '<button type="button" class="btn btn--ghost btn-prev" data-action="prev"' + (index === 0 ? ' disabled' : '') + '>← Previous</button>' +
              '<span class="hint"><kbd>A</kbd>–<kbd>F</kbd> choose · <kbd>Enter</kbd> ' + (a.checked ? 'next' : 'check') + '</span>' +
              actionHtml +
            '</div>' +
          '</article>' +
          '<details class="quiz-map">' +
            '<summary><span>Question map · ' + answered + ' of ' + total + ' answered</span></summary>' +
            '<div class="map-grid">' + mapHtml + '</div>' +
            '<div class="map-legend">' +
              '<span><i class="l-correct"></i>Correct</span>' +
              '<span><i class="l-wrong"></i>Incorrect</span>' +
              '<span><i class="l-current"></i>Current</span>' +
              '<span><i></i>Not answered</span>' +
            '</div>' +
          '</details>' +
        '</div>' +
      '</div>';

    paint(html, options.keepScroll !== true);
    setTitle(quiz.label);
  }

  /* ======================================================================
     Views — results
     ====================================================================== */

  function verdictFor(percent) {
    if (percent >= 90) return 'Excellent. This chapter is in good shape — keep it warm with a quick review.';
    if (percent >= 75) return 'Good work. A short pass over the misses should lock this chapter in.';
    if (percent >= 60) return 'A fair result. Read the answer review carefully, then retry the set.';
    return 'This one needs another pass. Review each answer below, then try the misses again.';
  }

  function reviewStatusClass(item) {
    if (item.correct) return 'is-correct';
    if (item.unanswered) return 'is-unanswered';
    return 'is-wrong';
  }

  function renderReviewCard(item) {
    var q = item.q;
    var status = reviewStatusClass(item);
    var statusTag = item.correct ? '<span class="tag tag--correct">Correct</span>' :
      item.unanswered ? '<span class="tag tag--plain">Not answered</span>' :
      '<span class="tag tag--wrong">Your answer: ' + item.selected.toUpperCase() + '</span>';
    var opts = q.options.map(function (o) {
      var isKey = o.letter === keyLetter(q);
      var pickedWrong = item.checked && item.selected === o.letter && !isKey;
      var cls = isKey ? 'is-key' : pickedWrong ? 'is-picked-wrong' : '';
      var mark = isKey ? '<span class="mark">Key</span>' : pickedWrong ? '<span class="mark">Your answer</span>' : '';
      return '<li class="' + cls + '"><span class="l">' + o.letter.toUpperCase() + '</span><span>' + esc(o.text) + '</span>' + mark + '</li>';
    }).join('');
    return '' +
      '<article class="review-card ' + status + '">' +
        '<div class="review-card__top">' +
          '<span class="review-card__num">Q ' + q.num + '</span>' +
          '<span class="review-card__source">Chapter ' + q.chapter + ' · Source Q ' + q.num + '</span>' +
          statusTag +
          tagsFor(q) +
        '</div>' +
        '<h3>' + esc(q.question) + '</h3>' +
        '<ul class="review-options">' + opts + '</ul>' +
        (q.keyNote ? '<p class="review-note"><b>Editor’s note</b> ' + esc(q.keyNote) + '</p>' : '') +
        explanationBlock(q) +
      '</article>';
  }

  function renderResults(bank, quiz) {
    state.view = 'results';
    setActiveNav(bank.id);
    setTitle('Result · ' + quiz.label);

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
      ['all', 'All', counts.all],
      ['wrong', 'Incorrect', counts.wrong],
      ['unanswered', 'Unanswered', counts.unanswered],
      ['correct', 'Correct', counts.correct]
    ].map(function (f) {
      return '<button type="button" class="filter-btn' + (filter === f[0] ? ' is-active' : '') + '" data-action="filter" data-filter="' + f[0] + '">' +
        f[1] + ' (' + f[2] + ')</button>';
    }).join('');

    var reviewHtml = filtered.length ? filtered.map(renderReviewCard).join('') :
      '<div class="review-empty">No questions in this filter.</div>';

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<div class="result-wrap">' +
          '<div class="result-card">' +
            '<h1 class="result-kicker">' + esc(bank.shortTitle) + ' · ' + esc(quiz.label) + '</h1>' +
            '<div class="result-score"><strong>' + result.correct + '</strong><span>/ ' + result.total + '</span></div>' +
            '<p class="result-percent">' + result.percent + '% correct</p>' +
            '<p class="result-verdict">' + verdictFor(result.percent) + '</p>' +
            '<div class="result-bar"><span style="width:' + result.percent + '%"></span></div>' +
            '<div class="result-stats">' +
              '<div class="result-stat correct"><strong>' + result.correct + '</strong><span>Correct</span></div>' +
              '<div class="result-stat wrong"><strong>' + result.wrong + '</strong><span>Incorrect</span></div>' +
              '<div class="result-stat"><strong>' + result.unanswered + '</strong><span>Unanswered</span></div>' +
            '</div>' +
            '<div class="result-actions">' +
              '<button type="button" class="btn btn--primary" data-action="scroll-review">Review the answers</button>' +
              (result.correct < result.total ? '<button type="button" class="btn btn--ghost" data-action="retry-wrong">Retry the misses</button>' : '') +
              '<button type="button" class="btn btn--ghost" data-action="retry-quiz">Retry the set</button>' +
              '<a class="btn btn--quiet" href="#/bank/' + bank.id + '">Back to chapters</a>' +
            '</div>' +
          '</div>' +

          '<div class="review-head" id="review">' +
            '<h2>Answer review</h2>' +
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
    var opts = q.options.map(function (o) {
      var isKey = showKey && o.letter === keyLetter(q);
      return '<li class="' + (isKey ? 'is-key' : '') + '"><span class="l">' + o.letter.toUpperCase() + '</span><span>' + esc(o.text) + '</span>' +
        (isKey ? '<span class="mark">Key</span>' : '') + '</li>';
    }).join('');
    var footer = showKey
      ? '<span class="key-answer">Key: ' + q.answer + '</span>'
      : '<button type="button" class="text-link" data-action="reveal" data-id="' + q.id + '">Reveal answer</button>';
    return '' +
      '<article class="q-browse-card" id="q-' + q.id + '">' +
        '<div class="q-browse-card__top">' +
          '<span class="q-browse-card__num">Q ' + q.num + '</span>' +
          '<span class="q-browse-card__source">Chapter ' + q.chapter + ' · Source Q ' + q.num + '</span>' +
          tagsFor(q) +
        '</div>' +
        '<h3>' + esc(q.question) + '</h3>' +
        '<ul class="review-options">' + opts + '</ul>' +
        footer +
        (q.keyNote ? '<p class="review-note"><b>Editor’s note</b> ' + esc(q.keyNote) + '</p>' : '') +
        explanationBlock(q) +
      '</article>';
  }

  function browseListHtml(bank, chapterKey) {
    var filtered = filterBrowse(bank, chapterKey);
    if (!filtered.items.length) {
      return '<div class="browse-empty"><strong>No questions found</strong>Try a different word, or clear the search.</div>';
    }
    if (chapterKey === 'all') {
      return bank.chapters.map(function (ch) {
        var items = filtered.items.filter(function (q) { return q.chapter === ch.index; });
        if (!items.length) return '';
        return '<section class="browse-chapter">' +
          '<div class="browse-chapter__head"><h2>' + esc(ch.title) + '</h2><span>' + plural(items.length, 'question', 'questions') + '</span></div>' +
          items.map(browseCard).join('') +
        '</section>';
      }).join('');
    }
    var chapter = bank.chapters.filter(function (c) { return c.index === Number(chapterKey); })[0];
    return '<section class="browse-chapter">' +
      '<div class="browse-chapter__head"><h2>' + (chapter ? 'Questions' : 'All questions') + '</h2><span>' + plural(filtered.items.length, 'question', 'questions') + '</span></div>' +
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
    if (count) count.textContent = filtered.items.length + ' of ' + filtered.scopeTotal + ' questions';
    if (countAnswer) countAnswer.textContent = state.hideAnswers ? 'Answers hidden' : 'Answers shown';
  }

  function renderBrowse(bank, chapterKey) {
    state.view = 'browse';
    setActiveNav(bank.id);

    if (chapterKey !== 'all' && !bank.chapters.some(function (c) { return c.index === Number(chapterKey); })) {
      renderNotFound('That chapter does not exist.');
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
    var pageTitle = chapter ? chapter.title : 'All questions';
    var pageDesc = chapter ? chapter.description : 'The complete bank, with every printed key shown. Use search to find a word or a question number.';
    var filtered = filterBrowse(bank, chapterKey);

    var html = '' +
      '<div class="' + brandAccent(bank) + '">' +
        '<section class="page-head">' +
          '<div class="wrap">' +
            '<div class="page-head__inner">' +
              '<div class="page-head__main">' +
                '<div class="breadcrumb"><a href="#/">Home</a><span class="sep">/</span><a href="#/bank/' + bank.id + '">' + esc(bank.shortTitle) + '</a><span class="sep">/</span><span>Review</span></div>' +
                '<p class="eyebrow">' + (chapter ? 'Chapter ' + pad2(chapter.index) + ' · Review' : 'Complete bank · Review') + '</p>' +
                '<h1>' + esc(pageTitle) + '</h1>' +
                '<p class="page-head__desc">' + esc(pageDesc) + '</p>' +
              '</div>' +
              '<div class="page-head__actions">' +
                (chapter
                  ? '<a class="btn btn--primary" href="#/practice/' + bank.id + '/' + chapter.index + '">Practice this chapter</a>'
                  : '<a class="btn btn--primary" href="#/practice/' + bank.id + '/mixed">Mixed practice · 20</a>') +
                '<a class="btn btn--ghost" href="#/bank/' + bank.id + '">Back to bank</a>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</section>' +
        '<div class="wrap">' +
          '<div class="browse-toolbar">' +
            '<div class="search-field">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg>' +
              '<input id="browse-search" type="search" placeholder="Search question text, options, or a question number…" value="' + esc(state.search) + '" autocomplete="off" aria-label="Search questions">' +
            '</div>' +
            '<div class="toolbar-right">' +
              '<span class="browse-count" id="browse-count">' + filtered.items.length + ' of ' + filtered.scopeTotal + ' questions</span>' +
              '<button type="button" class="answer-toggle" data-action="toggle-answers">' + (state.hideAnswers ? 'Show answers' : 'Hide answers') + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="browse-content" id="browse-list">' + browseListHtml(bank, chapterKey) + '</div>' +
        '</div>' +
      '</div>';

    paint(html);
    setTitle(pageTitle + ' · Review');
  }

  /* ======================================================================
     Views — progress
     ====================================================================== */

  function renderProgressBlock(bank) {
    var bankRec = progress.banks[bank.id];
    var bankRow = '';
    if (bankRec) {
      bankRow = '<tr class="bank-row">' +
        '<td><span class="ch-title">Mixed &amp; full-bank practice</span><span class="ch-range">Across all chapters</span></td>' +
        '<td>' + bank.count + '</td>' +
        '<td><span class="score-num">' + bankRec.best + '%</span><div class="table-bar"><span style="width:' + bankRec.best + '%"></span></div></td>' +
        '<td>' + bankRec.last + '%</td>' +
        '<td>' + (bankRec.attempts || 0) + '</td>' +
        '<td><a class="btn btn--ghost btn--sm" href="#/practice/' + bank.id + '/mixed">Mixed</a></td>' +
      '</tr>';
    }
    var rows = bank.chapters.map(function (ch) {
      var rec = chapterRecord(bank.id, ch.index);
      var best = rec && typeof rec.best === 'number' ? rec.best : null;
      var last = rec && typeof rec.last === 'number' ? rec.last : null;
      var attempts = rec && rec.attempts ? rec.attempts : 0;
      return '<tr>' +
        '<td><span class="ch-title">' + pad2(ch.index) + '. ' + esc(ch.title) + '</span><span class="ch-range">Q ' + ch.first + '–' + ch.last + ' · ' + plural(ch.count, 'question', 'questions') + '</span></td>' +
        '<td>' + ch.count + '</td>' +
        '<td>' + (best == null ? '<span class="muted">—</span>' : '<span class="score-num">' + best + '%</span><div class="table-bar"><span style="width:' + best + '%"></span></div>') + '</td>' +
        '<td>' + (last == null ? '<span class="muted">—</span>' : last + '%') + '</td>' +
        '<td>' + (attempts || '<span class="muted">—</span>') + '</td>' +
        '<td><a class="btn btn--ghost btn--sm" href="#/practice/' + bank.id + '/' + ch.index + '">Practice</a></td>' +
      '</tr>';
    }).join('');

    return '<section class="progress-block ' + brandAccent(bank) + '">' +
      '<div class="progress-block__head"><h2>' + esc(bank.title) + '</h2><span>' + bankMastered(bank) + ' of ' + bank.count + ' mastered</span></div>' +
      '<table class="score-table">' +
        '<thead><tr><th scope="col">Chapter</th><th scope="col">Questions</th><th scope="col">Best</th><th scope="col">Last</th><th scope="col">Attempts</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>' +
        '<tbody>' + bankRow + rows + '</tbody>' +
      '</table>' +
    '</section>';
  }

  function renderProgress() {
    state.view = 'progress';
    setActiveNav('progress');
    setTitle('Progress');

    var totalQ = DATA.banks.reduce(function (sum, bank) { return sum + bank.count; }, 0);
    var mastered = DATA.banks.reduce(function (sum, bank) { return sum + bankMastered(bank); }, 0);
    var avg = averageBest();

    var html = '' +
      '<section class="page-head">' +
        '<div class="wrap">' +
          '<div class="page-head__inner">' +
            '<div class="page-head__main">' +
              '<div class="breadcrumb"><a href="#/">Home</a><span class="sep">/</span><span>Progress</span></div>' +
              '<p class="eyebrow">Your ledger</p>' +
              '<h1>Progress</h1>' +
              '<p class="page-head__desc">A quiet record of what you have practised in this browser. Best scores are kept per chapter; mixed and full-bank attempts are recorded separately.</p>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>' +
      '<div class="wrap progress-page">' +
        '<div class="progress-summary">' +
          '<div><strong>' + mastered + ' / ' + totalQ + '</strong><span>Questions mastered</span></div>' +
          '<div><strong>' + chaptersAttempted() + ' / ' + totalChapters() + '</strong><span>Chapters attempted</span></div>' +
          '<div><strong>' + (avg == null ? '—' : avg + '%') + '</strong><span>Average best score</span></div>' +
        '</div>' +
        DATA.banks.map(renderProgressBlock).join('') +
        '<div class="progress-actions">' +
          '<p>Progress is stored only in this browser. “Mastered” means answered correctly at least once.</p>' +
          '<button type="button" class="btn btn--danger" data-action="reset-progress">Reset all progress</button>' +
        '</div>' +
      '</div>';

    paint(html);
  }

  /* ======================================================================
     Not found
     ====================================================================== */

  function renderNotFound(message) {
    state.view = 'error';
    setActiveNav('');
    setTitle('Not found');
    paint('' +
      '<div class="empty-state">' +
        '<p class="eyebrow" style="justify-content:center">Lost page</p>' +
        '<h1>Page not found</h1>' +
        '<p>' + esc(message || 'That bank or chapter does not exist.') + '</p>' +
        '<a class="btn btn--primary" href="#/">Return home</a>' +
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
      renderNotFound('That question bank does not exist.');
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
      if (toggle) toggle.textContent = state.hideAnswers ? 'Show answers' : 'Hide answers';
      refreshBrowseList();
      return;
    }

    if (action === 'reveal') {
      if (actionEl.dataset.id) state.revealed.add(actionEl.dataset.id);
      refreshBrowseList();
      return;
    }

    if (action === 'reset-progress') {
      if (!window.confirm('Reset all saved scores and question history? This cannot be undone.')) return;
      progress = emptyProgress();
      saveProgress();
      state.quiz = null;
      clearQuizStore();
      renderProgress();
      showToast('Progress reset.');
      return;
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
  document.addEventListener('keydown', onKeyDown);
  APP.addEventListener('input', onInput);
  window.addEventListener('hashchange', route);

  updateThemeUI();
  route();
})();
