'use strict';

function startStudyApp() {
  const storageKey = 'noonchi-study-v1';
  const cards = [...(window.DECK_FIRST || []), ...(window.DECK_SECOND || [])];
  const practice = Object.assign({}, window.PRACTICE_A01, window.PRACTICE_A38, window.PRACTICE_B01, window.PRACTICE_B38);
  const cardsById = new Map(cards.map((card, index) => [card.id, { card, index }]));
  const quizzes = new Map(cards.map((card) => [
    card.id,
    [card, ...(practice[card.id] || []).map(([scenario, prompt, first, second, answer, why]) => ({
      scenario,
      prompt,
      options: [first, second],
      answer,
      why,
    }))],
  ]));
  const chapters = new Map();
  const views = ['study', 'all', 'saved'];
  const byId = (id) => document.getElementById(id);

  for (const card of cards) {
    if (!chapters.has(card.chapter)) chapters.set(card.chapter, []);
    chapters.get(card.chapter).push(card);
  }

  function readState() {
    try {
      return JSON.parse(window.localStorage.getItem(storageKey)) || {};
    } catch {
      return {};
    }
  }

  const stored = readState();
  const saved = new Set((Array.isArray(stored.saved) ? stored.saved : []).filter((id) => cardsById.has(id)));
  const completed = new Set((Array.isArray(stored.completed) ? stored.completed : []).filter((id) => cardsById.has(id)));
  const responses = new Map();
  for (const [id, previous] of Object.entries(stored.responses || {})) {
    const questions = quizzes.get(id);
    if (questions) {
      const answers = Array.isArray(previous) ? previous : [previous];
      const checked = questions.map((_, index) => answers[index] === 0 || answers[index] === 1 ? answers[index] : null);
      responses.set(id, checked);
      if (!checked.some((answer) => answer !== null)) continue;
      completed.add(id);
    }
  }

  let currentId = cardsById.has(stored.currentId) ? stored.currentId : cards[0]?.id;
  const storedQuizIndex = stored.quizIndex;
  let quizIndex = Number.isInteger(storedQuizIndex) && quizzes.get(currentId)?.[storedQuizIndex]
    ? storedQuizIndex
    : resumeQuizIndex(currentId);
  let view = views.includes(stored.view) ? stored.view : 'study';
  let menuOpen = false;
  let query = '';

  function resumeQuizIndex(id) {
    const firstUnanswered = responses.get(id)?.findIndex((answer) => answer === null);
    return firstUnanswered > 0 ? firstUnanswered : 0;
  }

  function persist() {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({
        currentId,
        quizIndex,
        view,
        saved: [...saved],
        completed: [...completed],
        responses: Object.fromEntries(responses),
      }));
    } catch {
      // The app remains usable when local storage is unavailable.
    }
  }

  function put(id, value) {
    const element = byId(id);
    if (element) element.textContent = value;
  }

  function show(id, visible) {
    const element = byId(id);
    if (element) element.hidden = !visible;
  }

  function span(className, value) {
    const element = document.createElement('span');
    element.className = className;
    element.textContent = value;
    return element;
  }

  function focusHeading(id) {
    const heading = byId(id);
    if (!heading) return;
    heading.tabIndex = -1;
    if (id === 'card-title' && window.matchMedia('(max-width: 800px)').matches) {
      heading.focus({ preventScroll: true });
      byId('briefing-title')?.scrollIntoView({ block: 'start' });
    } else {
      heading.focus();
    }
  }

  function number(value, width = 2) {
    return String(value).padStart(width, '0');
  }

  function renderProgress() {
    const progress = cards.length ? Math.round(completed.size / cards.length * 100) : 0;
    const stats = {
      completed: completed.size,
      total: cards.length,
      progress: `${progress}%`,
      saved: saved.size,
    };
    for (const element of document.querySelectorAll('[data-stat]')) {
      if (Object.hasOwn(stats, element.dataset.stat)) {
        element.textContent = stats[element.dataset.stat];
      }
    }

    const bar = byId('progress-bar');
    if (bar?.tagName === 'PROGRESS') {
      bar.max = 100;
      bar.value = progress;
    } else if (bar) {
      bar.style.width = `${progress}%`;
      const meter = bar.closest('[role="progressbar"]');
      if (meter) meter.setAttribute('aria-valuenow', String(progress));
    }
  }

  function renderChapterList() {
    const list = byId('chapter-list');
    if (!list) return;
    const activeChapter = cardsById.get(currentId)?.card.chapter;
    const items = [];
    for (const [chapter, chapterCards] of chapters) {
      const chapterCompleted = chapterCards.filter((card) => completed.has(card.id)).length;
      const active = view === 'study' && chapter === activeChapter;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chapter-button';
      button.dataset.chapter = chapter;
      button.classList.toggle('is-active', active);
      button.classList.toggle('is-complete', chapterCompleted === chapterCards.length);
      if (active) button.setAttribute('aria-current', 'true');
      button.setAttribute('aria-label', `${chapter}, ${chapterCards.length}개 중 ${chapterCompleted}개 학습`);
      button.append(
        span('chapter-number', number(items.length + 1)),
        span('chapter-name', chapter),
        span('chapter-progress', `${chapterCompleted}/${chapterCards.length}`),
      );

      const item = document.createElement('li');
      item.append(button);
      items.push(item);
    }
    list.replaceChildren(...items);
  }

  function renderBookmark(card) {
    const button = byId('bookmark-button');
    if (!button) return;
    const isSaved = saved.has(card.id);
    button.classList.toggle('is-saved', isSaved);
    button.setAttribute('aria-pressed', String(isSaved));
    button.title = isSaved ? '카드 저장 취소' : '카드 저장';
    button.setAttribute('aria-label', button.title);
    const label = button.querySelector('[data-bookmark-label]');
    if (label) label.textContent = isSaved ? '저장됨' : '저장';
  }

  function renderQuiz(optionToFocus) {
    const questions = quizzes.get(currentId);
    const question = questions[quizIndex];
    const options = byId('quiz-options');
    const feedback = byId('quiz-feedback');
    const answers = responses.get(currentId);
    const response = answers?.[quizIndex];
    const answered = response === 0 || response === 1;
    const correct = response === question.answer;
    const totalAnswered = answers ? answers.filter((answer) => answer !== null).length : 0;
    put('quiz-progress', `응답 ${totalAnswered}/${questions.length}`);
    put('quiz-scenario', question.scenario || '');
    show('quiz-scenario', Boolean(question.scenario));
    put('quiz-prompt', question.prompt);
    show('next-quiz', answered && quizIndex < questions.length - 1);

    const steps = byId('quiz-steps');
    if (steps) {
      const buttons = questions.map((_, index) => {
        const button = document.createElement('button');
        const done = answers?.[index] === 0 || answers?.[index] === 1;
        button.type = 'button';
        button.className = 'quiz-step';
        button.dataset.quizIndex = String(index);
        button.classList.toggle('is-answered', done);
        if (index === quizIndex) button.setAttribute('aria-current', 'step');
        button.setAttribute('aria-label', `${index + 1}번 상황${done ? ', 응답 완료' : ''}`);
        button.textContent = index + 1;
        return button;
      });
      steps.replaceChildren(...buttons);
    }

    if (options) {
      const buttons = question.options.map((option, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiz-option';
        button.dataset.option = String(index);
        button.classList.toggle('is-selected', response === index);
        button.classList.toggle('is-correct', answered && question.answer === index);
        button.classList.toggle('is-incorrect', !correct && response === index);
        button.setAttribute('aria-pressed', String(response === index));
        if (answered) button.setAttribute('aria-disabled', 'true');
        const key = span('option-key', String(index + 1));
        key.setAttribute('aria-hidden', 'true');
        button.append(key, span('option-text', option));
        return button;
      });
      options.replaceChildren(...buttons);
      if (optionToFocus !== undefined) buttons[optionToFocus]?.focus({ preventScroll: true });
    }

    if (feedback) {
      feedback.classList.toggle('is-correct', answered && correct);
      feedback.classList.toggle('is-incorrect', answered && !correct);
      show('quiz-feedback', answered);
      put('quiz-result', correct ? '정답이에요' : `정답은 ${question.answer + 1}번이에요`);
      put('quiz-explanation', question.why);
    }
  }

  function renderStudy() {
    const entry = cardsById.get(currentId);
    if (!entry) return;
    const { card, index } = entry;
    const explanation = card.book.match(/^(?:\[\s*)?(?:책(?:의| 속|에서의)?\s*)?(?:개념\s*)?(?:설명|요지|논지)(?:\s*\]\s*|\s*[:：·.-]\s*)/u);
    const exampleLabel = /^(?:\[\s*)?책\s*(?:속|의)\s*(?:사례|예시)(?:\s*\])?\s*[:：·.-]\s*/u;
    put('card-chapter', card.chapter);
    put('card-topic', card.topic);
    put('card-title', card.title);
    put('card-lesson', card.lesson);
    put('card-book-label', explanation ? '책의 설명' : '책 속 사례');
    put('card-book', explanation ? card.book.slice(explanation[0].length) : card.book.replace(exampleLabel, ''));
    put('card-office', card.office);
    put('card-page', card.page);
    put('card-number', number(index + 1, 3));
    put('card-position', `${number(index + 1, 3)} / ${number(cards.length, 3)}`);

    const previous = byId('prev-card');
    if (previous) previous.disabled = index === 0;
    const next = byId('next-card');
    if (next) {
      const label = index === cards.length - 1 ? '학습 완료' : '다음 카드';
      next.setAttribute('aria-label', label);
      const nextLabel = next.querySelector('[data-next-label]');
      if (nextLabel) nextLabel.textContent = label;
    }

    renderBookmark(card);
    renderQuiz();
    show('finish-note', false);
  }

  function searchableText(card) {
    return `${card.chapter} ${card.topic} ${card.title} ${card.lesson} ${card.book} ${card.office}`
      .normalize('NFKC').toLocaleLowerCase('ko');
  }

  function renderCollection() {
    const collection = view === 'saved' ? cards.filter((card) => saved.has(card.id)) : cards;
    const search = query.normalize('NFKC').trim().toLocaleLowerCase('ko');
    const terms = search ? search.split(/\s+/u) : [];
    const results = terms.length ? collection.filter((card) => {
      const haystack = searchableText(card);
      return terms.every((term) => haystack.includes(term));
    }) : collection;

    const list = byId('collection-list');
    if (list) {
      const buttons = results.map((card) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'collection-card';
        button.dataset.cardId = card.id;
        button.classList.toggle('is-saved', saved.has(card.id));
        button.classList.toggle('is-complete', completed.has(card.id));

        const info = span('collection-info', '');
        info.append(
          span('collection-topic', `${card.chapter} · ${card.topic}`),
          span('collection-card-title', card.title),
          span('collection-excerpt', card.lesson),
        );
        const indicator = span('collection-indicator', saved.has(card.id) ? '★' : '↗');
        indicator.setAttribute('aria-hidden', 'true');
        button.append(span('collection-number', number(cardsById.get(card.id).index + 1, 3)), info, indicator);
        return button;
      });
      list.replaceChildren(...buttons);
    }

    put('collection-title', view === 'saved' ? '저장한 카드' : '전체 카드');
    put('collection-count', `${results.length}개 카드`);
    put('collection-empty', terms.length ? '검색어와 일치하는 카드가 없어요.' : '학습 카드에서 저장을 누르면 여기에 모여요.');
    show('collection-empty', results.length === 0);
    show('search-clear', query.length > 0);
  }

  function render() {
    for (const button of document.querySelectorAll('[data-view]')) {
      const active = button.dataset.view === view;
      button.classList.toggle('is-active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    document.body.dataset.activeView = view;
    const viewLabels = { study: '학습실', all: '전체 카드', saved: '저장한 카드' };
    put('topbar-view', viewLabels[view]);
    show('study-view', cards.length > 0 && view === 'study');
    show('collection-view', cards.length > 0 && view !== 'study');
    show('empty-view', cards.length === 0);
    renderProgress();
    renderChapterList();
    if (view === 'study') renderStudy();
    else renderCollection();
  }

  function setMenu(open) {
    menuOpen = open;
    document.body.dataset.menuOpen = String(open);
    const toggle = byId('menu-toggle');
    if (toggle) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? '학습 메뉴 닫기' : '학습 메뉴 열기');
    }
    show('menu-scrim', open);
    if (open) document.querySelector('.nav-item.is-active')?.focus();
  }

  function changeView(nextView, id = currentId) {
    if (!views.includes(nextView)) return;
    if (view !== nextView) {
      query = '';
      const input = byId('search-input');
      if (input) input.value = '';
    }
    view = nextView;
    if (id !== currentId) {
      currentId = id;
      quizIndex = resumeQuizIndex(id);
    }
    setMenu(false);
    persist();
    render();
    focusHeading(view === 'study' ? 'card-title' : 'collection-title');
  }

  function navigateCard(direction) {
    const entry = cardsById.get(currentId);
    if (!entry) return;
    if (direction === 1) completed.add(currentId);
    const next = cards[entry.index + direction];
    if (next) {
      changeView('study', next.id);
    } else if (direction === 1) {
      persist();
      renderProgress();
      renderChapterList();
      const message = completed.size === cards.length
        ? '모든 카드 학습 완료. 오늘도 살아남았다!'
        : '마지막 카드까지 확인했어요.';
      put('status-message', message);
      if (byId('finish-note')) {
        put('finish-note', message);
        show('finish-note', true);
      }
    }
  }

  function selectQuiz(index, focusStep) {
    if (!quizzes.get(currentId)?.[index]) return;
    quizIndex = index;
    persist();
    renderQuiz();
    if (focusStep) byId('quiz-steps')?.querySelector('[aria-current="step"]')?.focus({ preventScroll: true });
    else byId('quiz-title')?.focus();
  }

  function chooseOption(index, moveFocus = false) {
    const questions = quizzes.get(currentId);
    const question = questions?.[quizIndex];
    const answers = responses.get(currentId) || questions?.map(() => null);
    if (!question || answers[quizIndex] !== null || !Object.hasOwn(question.options, index)) return;
    answers[quizIndex] = index;
    responses.set(currentId, answers);
    completed.add(currentId);
    persist();
    renderQuiz(moveFocus ? index : undefined);
    renderProgress();
    renderChapterList();
  }

  for (const button of document.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => changeView(button.dataset.view));
  }
  byId('chapter-list')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-chapter]');
    const chapterCards = chapters.get(button?.dataset.chapter);
    if (!chapterCards) return;
    const next = chapterCards.find((card) => !completed.has(card.id)) || chapterCards[0];
    changeView('study', next.id);
  });
  byId('collection-list')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-card-id]');
    if (button) changeView('study', button.dataset.cardId);
  });
  byId('search-input')?.addEventListener('input', (event) => {
    query = event.target.value;
    renderCollection();
  });
  byId('search-clear')?.addEventListener('click', () => {
    query = '';
    const input = byId('search-input');
    if (input) {
      input.value = '';
      input.focus();
    }
    renderCollection();
  });
  byId('bookmark-button')?.addEventListener('click', () => {
    const card = cardsById.get(currentId)?.card;
    if (!card) return;
    const wasSaved = saved.has(card.id);
    if (wasSaved) saved.delete(card.id);
    else saved.add(card.id);
    persist();
    renderBookmark(card);
    renderProgress();
    put('status-message', wasSaved ? '저장을 취소했어요.' : '카드를 저장했어요.');
  });
  byId('quiz-options')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-option]');
    if (button) chooseOption(Number(button.dataset.option), true);
  });
  byId('quiz-steps')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-quiz-index]');
    if (button) selectQuiz(Number(button.dataset.quizIndex), true);
  });
  byId('next-quiz')?.addEventListener('click', () => selectQuiz(quizIndex + 1, false));
  byId('prev-card')?.addEventListener('click', () => navigateCard(-1));
  byId('next-card')?.addEventListener('click', () => navigateCard(1));
  byId('menu-toggle')?.addEventListener('click', () => setMenu(!menuOpen));
  byId('menu-scrim')?.addEventListener('click', () => {
    setMenu(false);
    byId('menu-toggle')?.focus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menuOpen) {
      setMenu(false);
      byId('menu-toggle')?.focus();
      return;
    }
    if (view !== 'study' || menuOpen || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]')) return;

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        navigateCard(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        navigateCard(1);
        break;
      case '1':
      case '2':
        event.preventDefault();
        chooseOption(Number(event.key) - 1, byId('quiz-options')?.contains(document.activeElement));
        break;
    }
  });

  setMenu(false);
  render();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startStudyApp, { once: true });
else startStudyApp();
