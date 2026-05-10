/* ═══════════════════════════════════════════════════════════
   ACCA Vocabulary PWA — Application Logic
   ═══════════════════════════════════════════════════════════ */

// ── Constants ────────────────────────────────────────────
const SUBJECTS = ['F1', 'F2', 'F3', 'F4'];
const STORAGE_KEY = 'acca_vocab_progress';
const MODES = [
  { id: 'card',   label: '词卡模式', icon: '' },
  { id: 'quiz',   label: '选择题',   icon: '' },
  { id: 'browse', label: '词表浏览', icon: '' },
  { id: 'review', label: '复习模式', icon: '' },
];

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ── State ────────────────────────────────────────────────
let vocabData = {};
let chapterMap = {};  // {F1: [{num, name, count}], ...}
let progress = {};

const state = {
  mode: 'card',
  subject: 'F1',
  chapter: null,
  chapterName: '',
  wordList: [],      // [{_idx, english, chinese, _key, ...}]
  wordIndex: 0,
  flipped: false,

  // Quiz
  quizWordIdx: -1,
  quizOptions: [],
  quizCorrectIdx: -1,
  quizAnswered: false,

  // Review
  reviewWords: [],
  reviewIndex: 0,

  // Browse
  searchQuery: '',
};

// ── Data Loading ─────────────────────────────────────────

async function loadVocabData() {
  try {
    const resp = await fetch('vocab_data.json');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    vocabData = await resp.json();
    buildChapterMap();
  } catch (err) {
    $('#card-area').innerHTML =
      '<div class="empty-state"><h3>加载失败</h3><p>无法加载词汇数据，请检查网络连接。</p></div>';
    console.error('Failed to load vocab data:', err);
  }
}

function buildChapterMap() {
  chapterMap = {};
  for (const subj of SUBJECTS) chapterMap[subj] = [];
  for (const [key, val] of Object.entries(vocabData)) {
    const subj = val.subject;
    chapterMap[subj].push({
      num: val.chapter,
      name: val.chapter_name,
      count: val.words.length,
    });
  }
  for (const subj of SUBJECTS) {
    chapterMap[subj].sort((a, b) => a.num - b.num);
  }
}

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    progress = raw ? JSON.parse(raw) : {};
  } catch {
    progress = {};
  }
}

function saveProgress() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
}

// ── Helpers ──────────────────────────────────────────────

function getWordId(subject, chapter, index) {
  return `${subject}_Ch${chapter}_${index}`;
}

function getProgressFor(subject, chapter, index) {
  const wid = getWordId(subject, chapter, index);
  return progress[wid] || { status: 'new', starred: false, review_count: 0, correct_count: 0 };
}

function ensureProgress(subject, chapter, index) {
  const wid = getWordId(subject, chapter, index);
  if (!progress[wid]) {
    progress[wid] = { status: 'new', starred: false, review_count: 0, correct_count: 0 };
  }
  return progress[wid];
}

function getWordsForChapter(subject, chapter) {
  const key = `${subject}_Ch${chapter}`;
  const val = vocabData[key];
  if (!val) return [];
  return val.words.map((w, idx) => {
    return { ...w, _idx: idx, _key: key };
  });
}

function getChapterKnownCount(subject, chapter) {
  const words = getWordsForChapter(subject, chapter);
  let known = 0;
  for (const w of words) {
    const p = getProgressFor(subject, chapter, w._idx);
    if (p.status === 'known') known++;
  }
  return known;
}

function getStats() {
  let total = 0, known = 0, unknown = 0, starred = 0;
  for (const [key, val] of Object.entries(vocabData)) {
    for (let idx = 0; idx < val.words.length; idx++) {
      total++;
      const p = getProgressFor(val.subject, val.chapter, idx);
      if (p.status === 'known') known++;
      else if (p.status === 'unknown') unknown++;
      if (p.starred) starred++;
    }
  }
  return { total, known, unknown, new: total - known - unknown, starred };
}

// ── UI Builders (one-time) ───────────────────────────────

function buildStaticUI() {
  // Mode selector in sidebar
  const modeSel = $('#mode-selector');
  modeSel.innerHTML = MODES.map(m =>
    `<button data-mode="${m.id}">${m.label}</button>`
  ).join('');

  // Subject tabs in sidebar
  const subjTabs = $('#subject-tabs');
  subjTabs.innerHTML = SUBJECTS.map(s =>
    `<button data-subject="${s}">${s}</button>`
  ).join('');

  // Top bar mode tabs
  const modeTabs = $('#mode-tabs');
  modeTabs.innerHTML = MODES.map(m =>
    `<button data-mode="${m.id}">${m.label.replace('模式','')}</button>`
  ).join('');

  // Bottom nav
  const bottomNav = $('#bottom-nav');
  const navIcons = { card: '&#128214;', quiz: '&#127919;', browse: '&#128196;', review: '&#128260;' };
  bottomNav.innerHTML = MODES.map(m =>
    `<button data-mode="${m.id}"><span class="nav-icon">${navIcons[m.id]}</span>${m.label.replace('模式','')}</button>`
  ).join('');
}

// ── Rendering ────────────────────────────────────────────

function renderAll() {
  renderSidebar();
  renderMain();
  updateModeUI();
}

function renderSidebar() {
  // Subject tabs
  $$('#subject-tabs button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.subject === state.subject);
  });

  // Chapter list
  const list = $('#chapter-list');
  const chapters = chapterMap[state.subject] || [];
  list.innerHTML = chapters.map(ch => {
    const known = getChapterKnownCount(state.subject, ch.num);
    const pct = ch.count > 0 ? Math.round((known / ch.count) * 100) : 0;
    return `<button data-chapter="${ch.num}">
      <span>Ch${ch.num} ${ch.name}</span>
      <span class="progress-tag">${known}/${ch.count} (${pct}%)</span>
    </button>`;
  }).join('');

  if (chapters.length === 0) {
    list.innerHTML = '<div style="padding:8px;color:var(--text-light);font-size:13px;">暂无章节</div>';
  }

  // Highlight current chapter
  $$('#chapter-list button').forEach(btn => {
    btn.classList.toggle('active', Number(btn.dataset.chapter) === state.chapter);
  });

  // Stats
  const stats = getStats();
  const statsPanel = $('#stats-panel');
  const statItems = [
    { label: '总词汇', value: stats.total, color: 'var(--primary)' },
    { label: '已掌握', value: stats.known, color: 'var(--success)' },
    { label: '待学习', value: stats.new, color: 'var(--warning)' },
    { label: '复习中', value: stats.unknown, color: 'var(--danger)' },
    { label: '收藏', value: stats.starred, color: 'var(--star)' },
  ];
  statsPanel.innerHTML = statItems.map(s =>
    `<div class="stats-row">
      <span class="label">${s.label}</span>
      <span class="value" style="color:${s.color}">${s.value}</span>
    </div>`
  ).join('');
}

function renderMain() {
  switch (state.mode) {
    case 'card':   renderCard(); break;
    case 'quiz':   renderQuiz(); break;
    case 'browse': renderBrowse(); break;
    case 'review': renderReview(); break;
  }
}

function updateModeUI() {
  // Sidebar mode buttons
  $$('#mode-selector button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  });
  // Top bar mode buttons
  $$('#mode-tabs button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  });
  // Bottom nav
  $$('#bottom-nav button').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
  });
  // Info
  updateInfoBar();
}

function updateInfoBar() {
  const info = $('#current-info');
  const chName = state.chapterName ? ` · ${state.chapterName}` : '';
  info.textContent = `${state.subject}${chName}`;
}

// ── Card Mode ────────────────────────────────────────────

function loadChapter(subject, chapter) {
  state.subject = subject;
  state.chapter = chapter;
  state.wordIndex = 0;
  state.flipped = false;
  state.wordList = getWordsForChapter(subject, chapter);

  const key = `${subject}_Ch${chapter}`;
  const val = vocabData[key];
  state.chapterName = val ? val.chapter_name : '';

  state.mode = 'card';
  renderAll();
}

function renderCard() {
  const area = $('#card-area');
  const actions = $('#action-bar');

  if (state.wordList.length === 0) {
    area.innerHTML = '<div class="empty-state"><h3>该章节暂无词汇</h3><p>请选择其他章节</p></div>';
    actions.innerHTML = '';
    return;
  }

  const idx = state.wordIndex;
  const total = state.wordList.length;
  if (idx >= total) {
    renderCardComplete();
    return;
  }

  const word = state.wordList[idx];
  const p = getProgressFor(state.subject, state.chapter, word._idx);
  const known = getChapterKnownCount(state.subject, state.chapter);
  const pct = total > 0 ? (known / total) * 100 : 0;

  const starText = p.starred ? '★ 已收藏' : '☆ 收藏';

  area.innerHTML = `
    <div class="word-card" id="word-card">
      <div class="card-subtitle">${state.subject} · ${state.chapterName}  (${idx + 1}/${total})</div>
      <div class="card-english">${escapeHTML(word.english)}</div>
      <div class="card-chinese" id="card-chn">${state.flipped ? escapeHTML(word.chinese) : ''}</div>
      <div class="card-progress-info">已掌握 ${known}/${total}</div>
      <div class="progress-bar">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>
    </div>
    <div class="swipe-hint">← 不认识 &nbsp;|&nbsp; 认识 →</div>
  `;

  actions.innerHTML = `
    <button class="btn btn-unknown" id="btn-unknown">不认识</button>
    <button class="btn btn-flip" id="btn-flip">翻转</button>
    <button class="btn btn-star ${p.starred ? 'starred' : ''}" id="btn-star">${starText}</button>
    <button class="btn btn-known" id="btn-known">认识</button>
  `;

  // Event bindings
  $('#btn-flip').addEventListener('click', flipCard);
  $('#btn-known').addEventListener('click', markKnown);
  $('#btn-unknown').addEventListener('click', markUnknown);
  $('#btn-star').addEventListener('click', toggleStar);

  // Swipe support
  setupSwipe();

}

function renderCardComplete() {
  $('#card-area').innerHTML = `
    <div class="empty-state">
      <h3>恭喜!</h3>
      <p>本章词汇已全部学习完毕</p>
      <p style="margin-top:8px;">选择其他章节继续学习</p>
      <button class="btn btn-flip" id="btn-restart" style="margin:16px auto;">重新学习本章</button>
    </div>
  `;
  $('#action-bar').innerHTML = '';
  $('#btn-restart').addEventListener('click', () => {
    loadChapter(state.subject, state.chapter);
  });
}

function flipCard() {
  state.flipped = !state.flipped;
  const chnEl = $('#card-chn');
  if (state.flipped && state.wordList.length > 0) {
    const word = state.wordList[state.wordIndex];
    chnEl.textContent = word.chinese;
  } else {
    chnEl.textContent = '';
  }
}

function markKnown() {
  if (state.wordList.length === 0) return;
  const word = state.wordList[state.wordIndex];
  const p = ensureProgress(state.subject, state.chapter, word._idx);
  p.status = 'known';
  saveProgress();
  advanceCard();
}

function markUnknown() {
  if (state.wordList.length === 0) return;
  const word = state.wordList[state.wordIndex];
  const p = ensureProgress(state.subject, state.chapter, word._idx);
  p.status = 'unknown';
  p.review_count = (p.review_count || 0) + 1;
  saveProgress();
  advanceCard();
}

function toggleStar() {
  if (state.wordList.length === 0) return;
  const word = state.wordList[state.wordIndex];
  const p = ensureProgress(state.subject, state.chapter, word._idx);
  p.starred = !p.starred;
  saveProgress();
  renderCard();
}

function advanceCard() {
  state.wordIndex++;
  state.flipped = false;
  renderCard();
  renderSidebar();
}

function setupSwipe() {
  const card = $('#word-card');
  if (!card) return;

  let startX = 0;
  let moved = false;

  const onStart = (x) => {
    startX = x;
    moved = false;
    card.style.transition = 'none';
  };

  const onMove = (x) => {
    const dx = x - startX;
    if (Math.abs(dx) > 10) {
      moved = true;
      card.style.transform = `translateX(${dx * 0.4}px)`;
      card.style.opacity = 1 - Math.abs(dx) / 400;
    }
  };

  const onEnd = (x) => {
    card.style.transition = 'transform 0.25s, opacity 0.25s';
    const dx = x - startX;
    if (Math.abs(dx) > 80) {
      card.style.transform = `translateX(${dx > 0 ? 200 : -200}px)`;
      card.style.opacity = '0';
      if (dx > 0) markKnown();
      else markUnknown();
      setTimeout(() => {
        card.style.transform = '';
        card.style.opacity = '';
      }, 250);
    } else {
      card.style.transform = '';
      card.style.opacity = '';
    }
    moved = false;
  };

  card.addEventListener('touchstart', (e) => {
    onStart(e.touches[0].clientX);
  }, { passive: true });

  card.addEventListener('touchmove', (e) => {
    onMove(e.touches[0].clientX);
  });

  card.addEventListener('touchend', (e) => {
    onEnd(e.changedTouches[0].clientX);
  });

  // Mouse swipe for desktop
  card.addEventListener('mousedown', (e) => {
    onStart(e.clientX);
    const onMove_ = (ev) => onMove(ev.clientX);
    const onEnd_ = (ev) => {
      onEnd(ev.clientX);
      document.removeEventListener('mousemove', onMove_);
      document.removeEventListener('mouseup', onEnd_);
    };
    document.addEventListener('mousemove', onMove_);
    document.addEventListener('mouseup', onEnd_);
  });
}

// ── Quiz Mode ────────────────────────────────────────────

function startQuiz() {
  state.quizAnswered = false;
  state.flipped = false;

  if (state.wordList.length === 0) {
    $('#card-area').innerHTML =
      '<div class="empty-state"><h3>请先在左侧选择一个章节</h3></div>';
    $('#action-bar').innerHTML = '';
    return;
  }

  // Pick random word
  const idx = Math.floor(Math.random() * state.wordList.length);
  state.quizWordIdx = idx;
  const word = state.wordList[idx];

  // Gather all Chinese definitions for distractors
  const allChinese = [];
  for (const [key, val] of Object.entries(vocabData)) {
    for (const w of val.words) {
      allChinese.push(w.chinese);
    }
  }

  // 3 distractors
  const distractors = allChinese
    .filter(c => c !== word.chinese)
    .sort(() => Math.random() - 0.5)
    .slice(0, 3);

  const options = [word.chinese, ...distractors].sort(() => Math.random() - 0.5);
  state.quizCorrectIdx = options.indexOf(word.chinese);
  state.quizOptions = options;

  renderQuiz();
}

function renderQuiz() {
  const area = $('#card-area');
  const word = state.wordList[state.quizWordIdx];

  area.innerHTML = `
    <div class="word-card">
      <div class="card-subtitle">${state.subject} · ${state.chapterName} · 选择题</div>
      <div class="card-english">${escapeHTML(word.english)}</div>
      <div class="card-chinese">请选择正确的中文释义</div>
    </div>
    <div style="width:100%;max-width:400px;margin-top:8px;" id="quiz-options">
      ${state.quizOptions.map((opt, i) => `
        <button class="quiz-option" data-index="${i}">${escapeHTML(opt)}</button>
      `).join('')}
    </div>
    <div id="quiz-feedback"></div>
  `;

  $('#action-bar').innerHTML = '';

  $$('#quiz-options .quiz-option').forEach(btn => {
    btn.addEventListener('click', () => checkQuizAnswer(Number(btn.dataset.index)));
  });
}

function checkQuizAnswer(selectedIdx) {
  if (state.quizAnswered) return;
  state.quizAnswered = true;

  const word = state.wordList[state.quizWordIdx];
  const correct = selectedIdx === state.quizCorrectIdx;

  // Record progress
  const p = ensureProgress(state.subject, state.chapter, word._idx);
  p.review_count = (p.review_count || 0) + 1;
  if (correct) {
    p.correct_count = (p.correct_count || 0) + 1;
    if (p.correct_count >= 2) p.status = 'known';
  } else {
    p.status = 'unknown';
  }
  saveProgress();

  // Color buttons
  $$('#quiz-options .quiz-option').forEach((btn, i) => {
    btn.disabled = true;
    if (i === state.quizCorrectIdx) {
      btn.classList.add('correct');
    } else if (i === selectedIdx && !correct) {
      btn.classList.add('incorrect');
    } else {
      btn.classList.add('dimmed');
    }
  });

  // Feedback
  const fb = $('#quiz-feedback');
  if (correct) {
    fb.innerHTML = '<div style="text-align:center;color:var(--success);font-weight:600;margin-top:8px;">正确!</div>';
  } else {
    fb.innerHTML = `<div style="text-align:center;color:var(--danger);font-weight:600;margin-top:8px;">正确答案: ${escapeHTML(state.quizOptions[state.quizCorrectIdx])}</div>`;
  }
  fb.innerHTML += '<button class="quiz-next" id="quiz-next-btn">下一题</button>';

  $('#quiz-next-btn').addEventListener('click', startQuiz);
  renderSidebar();
}

// ── Browse Mode ──────────────────────────────────────────

function renderBrowse() {
  const area = $('#card-area');
  const actions = $('#action-bar');

  state.searchQuery = '';
  area.innerHTML = `
    <div class="browse-header">
      <input type="text" id="browse-search" placeholder="搜索英文或中文...">
    </div>
    <div class="browse-list" id="browse-list"></div>
  `;
  actions.innerHTML = '';

  renderBrowseList();
  $('#browse-search').addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderBrowseList();
  });
}

function renderBrowseList() {
  const list = $('#browse-list');
  if (!list) return;

  let words = getWordsForChapter(state.subject, state.chapter);

  // Search filter
  const q = state.searchQuery.toLowerCase().trim();
  if (q) {
    words = words.filter(w =>
      w.english.toLowerCase().includes(q) ||
      w.chinese.toLowerCase().includes(q)
    );
  }

  if (words.length === 0) {
    list.innerHTML = '<div class="empty-state"><p>无匹配词汇</p></div>';
    return;
  }

  list.innerHTML = words.map(w => {
    const p = getProgressFor(state.subject, state.chapter, w._idx);
    let icon = '';
    let iconStyle = '';
    if (p.status === 'known') {
      icon = '&#10003;';
      iconStyle = 'color:var(--success)';
    } else if (p.status === 'unknown') {
      icon = '&#10007;';
      iconStyle = 'color:var(--danger)';
    }
    const star = p.starred ? '<span class="s-icon">&#9733;</span>' : '';
    return `<div class="browse-item">
      <span class="status-icon" style="${iconStyle}">${icon}</span>
      <span class="eng">${escapeHTML(w.english)}</span>
      <span class="chn">${escapeHTML(w.chinese)}</span>
      ${star}
    </div>`;
  }).join('');
}

// ── Review Mode ──────────────────────────────────────────

function startReview() {
  state.flipped = false;

  // Collect words: unknown or starred
  state.reviewWords = [];
  for (const [key, val] of Object.entries(vocabData)) {
    if (state.subject && val.subject !== state.subject) continue;
    for (let idx = 0; idx < val.words.length; idx++) {
      const p = getProgressFor(val.subject, val.chapter, idx);
      if (p.status === 'unknown' || p.starred) {
        state.reviewWords.push({
          ...val.words[idx],
          _idx: idx,
          _key: key,
          _wid: getWordId(val.subject, val.chapter, idx),
          _status: p.status || 'new',
          _starred: p.starred || false,
          subject: val.subject,
          chapter: val.chapter,
          chapter_name: val.chapter_name,
        });
      }
    }
  }

  state.reviewIndex = 0;
  renderReview();
}

function renderReview() {
  const area = $('#card-area');
  const actions = $('#action-bar');

  if (state.reviewWords.length === 0) {
    area.innerHTML = `
      <div class="empty-state">
        <h3>复习模式</h3>
        <p>没有需要复习的词汇</p>
        <p style="font-size:13px;">在学习时将不认识或收藏的词汇加入复习队列</p>
      </div>`;
    actions.innerHTML = '';
    return;
  }

  if (state.reviewIndex >= state.reviewWords.length) {
    area.innerHTML = `
      <div class="empty-state">
        <h3>复习完成!</h3>
        <p>所有待复习词汇已处理完毕</p>
        <button class="btn btn-flip" id="btn-review-restart" style="margin:16px auto;">重新复习</button>
      </div>`;
    actions.innerHTML = '';
    $('#btn-review-restart')?.addEventListener('click', startReview);
    return;
  }

  const w = state.reviewWords[state.reviewIndex];
  const total = state.reviewWords.length;
  const ri = state.reviewIndex;
  const pct = total > 0 ? ((ri + 1) / total) * 100 : 0;
  const starText = w._starred ? '★ 已收藏' : '☆ 收藏';

  area.innerHTML = `
    <div class="word-card" id="word-card">
      <div class="card-subtitle">复习 · ${w.chapter_name}  (${ri + 1}/${total})</div>
      <div class="card-english">${escapeHTML(w.english)}</div>
      <div class="card-chinese">${state.flipped ? escapeHTML(w.chinese) : ''}</div>
      <div class="card-progress-info">复习中 ${ri + 1}/${total}</div>
      <div class="progress-bar">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>
    </div>
  `;

  actions.innerHTML = `
    <button class="btn btn-unknown" id="btn-review-unknown">不认识</button>
    <button class="btn btn-flip" id="btn-review-flip">翻转</button>
    <button class="btn btn-star ${w._starred ? 'starred' : ''}" id="btn-review-star">${starText}</button>
    <button class="btn btn-known" id="btn-review-known">认识</button>
  `;

  $('#btn-review-flip').addEventListener('click', reviewFlip);
  $('#btn-review-known').addEventListener('click', () => reviewMark('known'));
  $('#btn-review-unknown').addEventListener('click', () => reviewMark('unknown'));
  $('#btn-review-star').addEventListener('click', reviewToggleStar);
}

function reviewFlip() {
  state.flipped = !state.flipped;
  const w = state.reviewWords[state.reviewIndex];
  $('#card-chn').textContent = state.flipped ? w.chinese : '';
}

function reviewMark(status) {
  const w = state.reviewWords[state.reviewIndex];
  const p = ensureProgress(w.subject, w.chapter, w._idx);
  if (status === 'known') {
    p.status = 'known';
  } else {
    p.status = 'unknown';
    p.review_count = (p.review_count || 0) + 1;
  }
  saveProgress();
  state.reviewIndex++;
  state.flipped = false;
  renderReview();
  renderSidebar();
}

function reviewToggleStar() {
  const w = state.reviewWords[state.reviewIndex];
  const p = ensureProgress(w.subject, w.chapter, w._idx);
  p.starred = !p.starred;
  saveProgress();
  state.reviewWords[state.reviewIndex]._starred = p.starred;
  renderReview();
  renderSidebar();
}

// ── Event Delegation ─────────────────────────────────────

function setupEvents() {
  // Overlay click closes sidebar
  $('#overlay').addEventListener('click', closeSidebar);

  // Sidebar close button
  $('#sidebar-close').addEventListener('click', closeSidebar);

  // Menu button opens sidebar
  $('#menu-btn').addEventListener('click', openSidebar);

  // Sidebar mode buttons
  $('#mode-selector').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    switchMode(btn.dataset.mode);
    closeSidebar();
  });

  // Subject tabs
  $('#subject-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    switchSubject(btn.dataset.subject);
  });

  // Chapter list
  $('#chapter-list').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const ch = Number(btn.dataset.chapter);
    if (ch) {
      loadChapter(state.subject, ch);
      closeSidebar();
    }
  });

  // Top bar mode tabs
  $('#mode-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    switchMode(btn.dataset.mode);
  });

  // Bottom nav
  $('#bottom-nav').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    switchMode(btn.dataset.mode);
  });
}

// ── Mode / Subject Switching ─────────────────────────────

function switchMode(mode) {
  state.mode = mode;
  state.flipped = false;
  state.quizAnswered = false;

  // Ensure we have words loaded
  if (!state.chapter) {
    const chapters = chapterMap[state.subject] || [];
    if (chapters.length > 0) {
      state.chapter = chapters[0].num;
      state.wordList = getWordsForChapter(state.subject, state.chapter);
      const key = `${state.subject}_Ch${state.chapter}`;
      const val = vocabData[key];
      state.chapterName = val ? val.chapter_name : '';
    }
  }

  document.removeEventListener('keydown', onKeyDown);

  switch (mode) {
    case 'card':   renderCard(); break;
    case 'quiz':   startQuiz(); break;
    case 'browse': renderBrowse(); break;
    case 'review': startReview(); break;
  }

  // Re-attach keyboard for modes that use it
  if (mode === 'card' || mode === 'quiz' || mode === 'review') {
    document.addEventListener('keydown', onKeyDown);
  }

  renderSidebar();
  updateModeUI();
}

function switchSubject(subject) {
  state.subject = subject;
  const chapters = chapterMap[subject] || [];
  if (chapters.length > 0) {
    loadChapter(subject, chapters[0].num);
  } else {
    state.chapter = null;
    state.chapterName = '';
    state.wordList = [];
    renderAll();
  }
}

// ── Sidebar Toggle (mobile) ──────────────────────────────

function openSidebar() {
  $('#sidebar').classList.add('open');
  $('#overlay').classList.add('show');
}

function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#overlay').classList.remove('show');
}

// ── Keyboard ─────────────────────────────────────────────

function onKeyDown(e) {
  if (e.target.tagName === 'INPUT') return;

  switch (e.key) {
    case ' ':
      e.preventDefault();
      if (state.mode === 'card') flipCard();
      else if (state.mode === 'review') reviewFlip();
      break;
    case 'ArrowRight':
      if (state.mode === 'card') markKnown();
      else if (state.mode === 'review') reviewMark('known');
      break;
    case 'ArrowLeft':
      if (state.mode === 'card') markUnknown();
      else if (state.mode === 'review') reviewMark('unknown');
      break;
    case 's':
    case 'S':
      if (state.mode === 'card') toggleStar();
      else if (state.mode === 'review') reviewToggleStar();
      break;
    case '1': case '2': case '3': case '4':
      if (state.mode === 'quiz' && !state.quizAnswered) {
        checkQuizAnswer(Number(e.key) - 1);
      }
      break;
  }
}

// ── Utility ──────────────────────────────────────────────

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

// ── Init ─────────────────────────────────────────────────

async function init() {
  buildStaticUI();
  setupEvents();
  await loadVocabData();
  loadProgress();

  // Default: load first chapter of F1
  const chapters = chapterMap['F1'] || [];
  if (chapters.length > 0) {
    const ch = chapters[0];
    state.subject = 'F1';
    state.chapter = ch.num;
    state.chapterName = ch.name;
    state.wordList = getWordsForChapter('F1', ch.num);
  }

  renderAll();
  document.addEventListener('keydown', onKeyDown);  // active for initial card mode
}

document.addEventListener('DOMContentLoaded', init);
