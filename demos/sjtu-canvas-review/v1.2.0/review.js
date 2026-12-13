function readStorage(key, defaultValue) {
  try {
    return JSON.parse(window.localStorage.getItem(key)) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The page still works when persistent storage is unavailable.
  }
}

function setupMastery(main) {
  const key = "sjtu_review_mastery_" + location.pathname;
  const saved = readStorage(key, []);
  const mastered = new Set(Array.isArray(saved) ? saved : []);
  const checks = [...main.querySelectorAll("[data-mastery]")];
  const counter = document.querySelector("#mastery-count");
  const progress = document.querySelector("#mastery-progress");

  function updateProgress() {
    const count = checks.filter(check => check.checked).length;
    counter.textContent = "已掌握 " + count + " / " + checks.length + " 项";
    progress.max = checks.length;
    progress.value = count;
  }

  checks.forEach(check => {
    check.checked = mastered.has(check.dataset.mastery);
    check.addEventListener("change", () => {
      writeStorage(key, checks.filter(item => item.checked).map(item => item.dataset.mastery));
      updateProgress();
    });
  });
  updateProgress();
}

function setupNavigation(main) {
  const toolbar = document.querySelector(".toolbar");
  const sidebar = document.querySelector(".sidebar");
  const tocToggle = document.querySelector("#toc-toggle");
  const search = document.querySelector("#search-input");
  const empty = document.querySelector("#search-empty");
  const toggleAll = document.querySelector("#toggle-all-steps");
  const modeButtons = [...document.querySelectorAll("[data-mode]")];
  const sections = [...main.querySelectorAll("section")];
  const links = [...sidebar.querySelectorAll("a")];
  const examples = [...main.querySelectorAll(".worked-example")];
  const allSteps = [...main.querySelectorAll(".step-item")];
  const modes = {
    all: sections.map(section => section.id),
    core: ["sec-overview", "sec-core"],
    teacher: ["sec-teacher", "sec-pitfalls"],
    practice: ["sec-examples", "sec-quiz"],
    quiz: ["sec-pitfalls", "sec-quiz"]
  };
  const cards = sections.map(section => [...section.querySelectorAll(".review-card")]);
  const searchText = cards.map(group => group.map(card => card.textContent.toLowerCase()));
  let mode = "all";

  function updateToggles() {
    toggleAll.textContent = allSteps.some(step => step.open) ? "折叠全部例题步骤" : "展开全部例题步骤";
    examples.forEach(example => {
      const steps = [...example.querySelectorAll(".step-item")];
      const toggle = example.querySelector(".step-toggle");
      toggle.textContent = steps.some(step => step.open) ? "遮住步骤自己做" : "展开全部步骤";
    });
  }

  function toggleSteps(steps) {
    const expand = !steps.some(step => step.open);
    steps.forEach(step => { step.open = expand; });
    updateToggles();
  }

  function updateActiveSection() {
    const threshold = toolbar.getBoundingClientRect().bottom + 28;
    const visible = sections.filter(section => !section.hidden);
    let active = visible[0];
    visible.forEach(section => {
      if (section.getBoundingClientRect().top <= threshold) active = section;
    });
    links.forEach(link => {
      if (active && link.hash === "#" + active.id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  function filter() {
    const query = search.value.trim().toLowerCase();
    sections.forEach((section, index) => {
      cards[index].forEach((card, cardIndex) => {
        card.hidden = !searchText[index][cardIndex].includes(query);
      });
      section.hidden = !modes[mode].includes(section.id)
        || Boolean(query && !cards[index].some(card => !card.hidden));
      links[index].hidden = section.hidden;
    });
    empty.hidden = sections.some(section => !section.hidden);
    updateActiveSection();
  }

  function setTocOpen(open) {
    sidebar.classList.toggle("is-open", open);
    tocToggle.setAttribute("aria-expanded", String(open));
  }

  function sizeToolbar() {
    document.documentElement.style.setProperty("--toolbar-height", toolbar.offsetHeight + "px");
    updateActiveSection();
  }

  sizeToolbar();
  if ("ResizeObserver" in window) new ResizeObserver(sizeToolbar).observe(toolbar);
  window.addEventListener("resize", sizeToolbar);
  window.addEventListener("scroll", updateActiveSection, {passive: true});
  tocToggle.addEventListener("click", () => setTocOpen(!sidebar.classList.contains("is-open")));
  sidebar.addEventListener("click", event => {
    if (event.target.closest("a")) setTocOpen(false);
  });

  modeButtons.forEach(button => {
    button.addEventListener("click", () => {
      mode = button.dataset.mode;
      modeButtons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      if (mode === "practice") allSteps.forEach(step => { step.open = false; });
      filter();
      updateToggles();
      if (mode === "quiz") {
        const first = sections.find(section => !section.hidden) || empty;
        first.scrollIntoView({block: "start"});
      }
    });
  });
  search.addEventListener("input", filter);
  toggleAll.addEventListener("click", () => toggleSteps(allSteps));
  examples.forEach(example => {
    example.querySelector(".step-toggle").addEventListener("click", () => {
      toggleSteps([...example.querySelectorAll(".step-item")]);
    });
  });
  allSteps.forEach(step => step.addEventListener("toggle", updateToggles));
  document.querySelector("#print-review").addEventListener("click", () => window.print());
  const includeAnswers = document.querySelector("#print-with-answers");
  const answerKey = document.querySelector("#print-answer-key");
  const syncAnswers = () => { answerKey.hidden = !includeAnswers.checked; };
  includeAnswers.addEventListener("change", syncAnswers);
  let printState = null;
  window.addEventListener("beforeprint", () => {
    syncAnswers();
    if (printState) return;
    printState = allSteps.map(step => step.open);
    allSteps.forEach(step => { step.open = true; });
  });
  window.addEventListener("afterprint", () => {
    if (!printState) return;
    allSteps.forEach((step, index) => { step.open = printState[index]; });
    printState = null;
  });
  filter();
  updateToggles();
}

function setupQuiz(main) {
  const choices = [...main.querySelectorAll("[data-answer-index]")];
  const score = document.querySelector("#quiz-score");
  const answers = new Map();

  function showScore() {
    const correct = [...answers.values()].filter(Boolean).length;
    score.textContent = "单选答对 " + correct + " / " + choices.length + " · 已答 " + answers.size;
  }

  choices.forEach(card => {
    const buttons = [...card.querySelectorAll(".quiz-options button")];
    const feedback = card.querySelector(".quiz-feedback");
    const correctIndex = Number(card.dataset.answerIndex);
    buttons.forEach((button, index) => {
      button.addEventListener("click", () => {
        const correct = index === correctIndex;
        answers.set(card, correct);
        buttons.forEach((option, optionIndex) => {
          const selected = optionIndex === index;
          option.setAttribute("aria-pressed", String(selected));
          option.classList.toggle("correct", optionIndex === correctIndex);
          option.classList.toggle("incorrect", selected && !correct);
        });
        feedback.querySelector("strong").textContent = correct ? "回答正确" : "回答有误";
        feedback.hidden = false;
        showScore();
      });
    });
  });

  main.querySelectorAll("[data-reveal]").forEach(button => {
    const target = document.getElementById(button.getAttribute("aria-controls"));
    button.addEventListener("click", () => {
      target.hidden = !target.hidden;
      button.setAttribute("aria-expanded", String(!target.hidden));
      button.textContent = (target.hidden ? "查看" : "收起") + button.dataset.reveal;
    });
  });
  showScore();
}

function setupHighlighter(main) {
  const toolbar = document.querySelector("#hl-toolbar");
  const key = "sjtu_review_hl_" + location.pathname;
  const ignored = ".katex, .katex-display, button, summary, input, [data-no-highlight]";
  const saved = readStorage(key, []);
  const colors = new Set(["yellow", "teal", "coral"]);
  let records = Array.isArray(saved) ? saved.filter(record =>
    record && typeof record.quote === "string" && record.quote.trim()
    && Number.isInteger(record.occurrence) && record.occurrence >= 0 && colors.has(record.color)
  ) : [];
  let pending = null;

  // Use one stable text stream for both selection and restoration. Marks do
  // not change the stream, and KaTeX's generated markup is outside it.
  function textMap() {
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT, {
      acceptNode: node => node.parentElement.closest(ignored)
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const nodes = [];
    let text = "";
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const start = text.length;
      text += node.data;
      nodes.push({node, start, end: text.length});
    }
    return {nodes, text};
  }

  function locate(text, quote, occurrence) {
    let start = -1;
    for (let index = 0; index <= occurrence; index += 1) {
      start = text.indexOf(quote, start + 1);
      if (start === -1) break;
    }
    return start;
  }

  function wrap(nodes, start, end, id, color) {
    nodes.forEach(entry => {
      if (entry.end <= start || entry.start >= end) return;
      const from = Math.max(0, start - entry.start);
      const to = Math.min(entry.end, end) - entry.start;
      if (from >= to) return;
      const range = document.createRange();
      range.setStart(entry.node, from);
      range.setEnd(entry.node, to);
      const mark = document.createElement("mark");
      mark.className = "user-hl";
      mark.dataset.color = color;
      mark.dataset.record = id;
      mark.title = "点击移除标注";
      range.surroundContents(mark);
    });
  }

  function renderMarks() {
    main.querySelectorAll(".user-hl").forEach(mark => mark.replaceWith(...mark.childNodes));
    main.normalize();
    records.forEach((record, index) => {
      const map = textMap();
      const start = locate(map.text, record.quote, record.occurrence);
      if (start >= 0) wrap(map.nodes, start, start + record.quote.length, index, record.color);
    });
  }

  function save() {
    writeStorage(key, records);
    renderMarks();
  }

  function hideToolbar() {
    pending = null;
    toolbar.hidden = true;
  }

  function updateSelection() {
    const selection = window.getSelection();
    if (toolbar.contains(document.activeElement)) return;
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) {
      hideToolbar();
      return;
    }
    const range = selection.getRangeAt(0);
    if (!main.contains(range.startContainer) || !main.contains(range.endContainer)) {
      hideToolbar();
      return;
    }

    const map = textMap();
    let start;
    let end;
    map.nodes.forEach(entry => {
      if (!range.intersectsNode(entry.node)) return;
      const from = range.startContainer === entry.node ? range.startOffset : 0;
      const to = range.endContainer === entry.node ? range.endOffset : entry.node.length;
      if (to <= from) return;
      start ??= entry.start + from;
      end = entry.start + to;
    });
    if (start === undefined) {
      hideToolbar();
      return;
    }
    const selected = map.text.slice(start, end);
    const quote = selected.trim();
    if (!quote) {
      hideToolbar();
      return;
    }
    start += selected.length - selected.trimStart().length;
    end = start + quote.length;
    let occurrence = 0;
    for (let position = map.text.indexOf(quote); position < start; position = map.text.indexOf(quote, position + 1)) {
      occurrence += 1;
    }
    pending = {quote, occurrence, start, end};
    const rect = range.getBoundingClientRect();
    toolbar.hidden = false;
    toolbar.style.left = Math.max(4, Math.min(rect.left, innerWidth - toolbar.offsetWidth - 4)) + "px";
    const above = rect.top - toolbar.offsetHeight - 7;
    toolbar.style.top = Math.max(4, Math.min(
      above >= 4 ? above : rect.bottom + 7, innerHeight - toolbar.offsetHeight - 4
    )) + "px";
  }

  toolbar.addEventListener("pointerdown", event => event.preventDefault());
  toolbar.querySelectorAll("button[data-color]").forEach(button => {
    button.addEventListener("click", () => {
      if (!pending) return;
      const {quote, occurrence, start, end} = pending;
      const {text} = textMap();
      records = records.filter(record => {
        const position = locate(text, record.quote, record.occurrence);
        return position < 0 || position + record.quote.length <= start || position >= end;
      });
      records.push({quote, occurrence, color: button.dataset.color});
      window.getSelection().removeAllRanges();
      hideToolbar();
      save();
    });
  });
  document.querySelector("#hl-clear").addEventListener("click", () => {
    records = [];
    window.getSelection()?.removeAllRanges();
    hideToolbar();
    save();
  });
  main.addEventListener("click", event => {
    const mark = event.target.closest(".user-hl");
    if (!mark || !window.getSelection()?.isCollapsed) return;
    records.splice(Number(mark.dataset.record), 1);
    save();
  });
  document.addEventListener("selectionchange", updateSelection);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") hideToolbar();
  });
  window.addEventListener("resize", hideToolbar);
  renderMarks();
}

document.addEventListener("DOMContentLoaded", () => {
  const main = document.querySelector("main");
  setupNavigation(main);
  setupMastery(main);
  setupQuiz(main);
  setupHighlighter(main);
});
