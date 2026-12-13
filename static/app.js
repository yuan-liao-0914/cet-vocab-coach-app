"use strict";

const state = {
  bootstrap: null,
  settings: { daily_target: 20, exam_level: "all" },
  todayPlan: null,
  days: [],
  dayDetail: null,
  quiz: null,
  currentView: "today",
  expressionRequest: 0,
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const icons = {
  speaker: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5Z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path><path d="M18.2 6a8.5 8.5 0 0 1 0 12"></path></svg>',
  sparkles: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3-1.2 3.3a5 5 0 0 1-3 3L4.5 10.5l3.3 1.2a5 5 0 0 1 3 3L12 18l1.2-3.3a5 5 0 0 1 3-3l3.3-1.2-3.3-1.2a5 5 0 0 1-3-3L12 3Z"></path><path d="m19 16-.6 1.4a2.4 2.4 0 0 1-1.4 1.4L15.5 19.5l1.5.6a2.4 2.4 0 0 1 1.4 1.4l.6 1.5.6-1.5a2.4 2.4 0 0 1 1.4-1.4l1.5-.6-1.5-.6a2.4 2.4 0 0 1-1.4-1.4L19 16Z"></path></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"></path></svg>',
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"></path></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"></path><path d="m13 6 6 6-6 6"></path></svg>',
};

const levelLabels = {
  all: "四级 + 六级",
  cet4: "CET-4",
  cet6: "CET-6",
};

const escapeMap = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => escapeMap[character]);
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function parseLocalDay(day) {
  return new Date(`${day}T12:00:00`);
}

function weekdayText(day) {
  return new Intl.DateTimeFormat("zh-CN", { weekday: "long" }).format(parseLocalDay(day));
}

function monthDayText(day) {
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(parseLocalDay(day));
}

function longDateText(day) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(parseLocalDay(day));
}

function relativeDayText(day) {
  const today = state.bootstrap?.today || new Date().toISOString().slice(0, 10);
  const difference = Math.round(
    (Date.parse(`${day}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86400000,
  );
  if (difference === 0) return "今天";
  if (difference === -1) return "昨天";
  return "";
}

function phoneticMarkup(word) {
  const items = [];
  if (word.us) items.push(`<span><b>US</b> /${escapeHtml(word.us)}/</span>`);
  if (word.uk) items.push(`<span><b>UK</b> /${escapeHtml(word.uk)}/</span>`);
  return items.join("");
}

function uniqueTypes(translations = []) {
  return [...new Set(translations.map((item) => item.type).filter(Boolean))];
}

async function api(path, options = {}) {
  if (window.LocalCETAPI) {
    return window.LocalCETAPI.request(path, options);
  }
  const init = { ...options, headers: { Accept: "application/json", ...(options.headers || {}) } };
  if (init.body && typeof init.body !== "string") {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(init.body);
  }
  const response = await fetch(path, init);
  let payload = null;
  try {
    payload = await response.json();
  } catch (_) {
    payload = null;
  }
  if (!response.ok) {
    throw new Error(payload?.error || `请求失败（${response.status}）`);
  }
  return payload;
}

let toastTimer = null;
function showToast(message, type = "info") {
  const toast = $("#toast");
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.className = `toast${type === "error" ? " error" : ""}`;
  toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 3400);
}

let activeSpeechButton = null;
function speakText(text, element = null) {
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
    showToast("当前浏览器不支持语音朗读，请使用 Safari、Chrome 或 Edge。", "error");
    return;
  }
  window.speechSynthesis.cancel();
  if (activeSpeechButton) activeSpeechButton.classList.remove("speaking");
  activeSpeechButton = element;
  if (element?.classList.contains("speak-button")) element.classList.add("speaking");

  const utterance = new SpeechSynthesisUtterance(String(text));
  utterance.lang = "en-US";
  utterance.rate = 0.82;
  utterance.pitch = 1;

  const voices = window.speechSynthesis.getVoices();
  const englishVoices = voices.filter((voice) => voice.lang?.toLowerCase().startsWith("en"));
  const preferred = englishVoices.find((voice) => /Samantha|Ava|Google US English|Microsoft Aria/i.test(voice.name))
    || englishVoices.find((voice) => voice.lang === "en-US")
    || englishVoices[0];
  if (preferred) utterance.voice = preferred;
  utterance.onend = () => {
    if (activeSpeechButton) activeSpeechButton.classList.remove("speaking");
    activeSpeechButton = null;
  };
  utterance.onerror = () => {
    if (activeSpeechButton) activeSpeechButton.classList.remove("speaking");
    activeSpeechButton = null;
  };
  window.speechSynthesis.speak(utterance);
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => window.speechSynthesis.getVoices());
}

function syncBodyLock() {
  const hasOpenModal = $$(".modal-backdrop").some((modal) => !modal.hidden);
  document.body.style.overflow = hasOpenModal ? "hidden" : "";
}

function openModal(element) {
  element.hidden = false;
  syncBodyLock();
}

function closeModal(element) {
  element.hidden = true;
  syncBodyLock();
}

function showView(view) {
  state.currentView = view;
  $$(".view").forEach((section) => {
    section.hidden = section.id !== `${view}View`;
  });
  $$(".mode-tab").forEach((tab) => {
    const tabView = tab.dataset.view;
    const active = view === "today" ? tabView === "today" : tabView === "review";
    tab.classList.toggle("active", active);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function loadBootstrap() {
  state.bootstrap = await api("/api/bootstrap");
  state.settings = state.bootstrap.settings;
  const stats = state.bootstrap.stats;
  $("#statLearned").textContent = Number(stats.learned_total).toLocaleString("zh-CN");
  $("#statDays").textContent = Number(stats.study_days).toLocaleString("zh-CN");
  $("#statAccuracy").textContent = stats.review_accuracy == null ? "—" : `${stats.review_accuracy}%`;
  const today = state.bootstrap.today;
  $("#todayLabel").textContent = `${longDateText(today)} · ${weekdayText(today)}`;
  return state.bootstrap;
}

function setActiveTarget(target) {
  const input = $("#dailyTargetInput");
  input.value = target;
  $$("#targetPresets button").forEach((button) => {
    button.classList.toggle("active", Number(button.dataset.target) === Number(target));
  });
}

function openSettings() {
  const settings = state.settings;
  $$("#examLevelOptions button").forEach((button) => {
    button.classList.toggle("active", button.dataset.level === settings.exam_level);
  });
  setActiveTarget(settings.daily_target);
  openModal($("#settingsModal"));
}

async function saveSettings() {
  const input = $("#dailyTargetInput");
  const dailyTarget = Number(input.value);
  if (!Number.isInteger(dailyTarget) || dailyTarget < 1 || dailyTarget > 200) {
    showToast("每天学习词数应为 1 到 200 之间的整数。", "error");
    input.focus();
    return;
  }
  const activeLevel = $("#examLevelOptions button.active")?.dataset.level || "all";
  const button = $("#saveSettingsButton");
  button.disabled = true;
  button.textContent = "保存中…";
  try {
    const result = await api("/api/settings", {
      method: "POST",
      body: { daily_target: dailyTarget, exam_level: activeLevel },
    });
    state.settings = result.settings;
    closeModal($("#settingsModal"));
    await Promise.all([loadBootstrap(), loadTodayPlan()]);
    showToast(
      result.reset_today
        ? "计划已更新，今日单词已重新生成。"
        : "设置已保存；今天已开始的计划会继续保留。",
    );
  } catch (error) {
    showToast(error.message, "error");
  } finally {
    button.disabled = false;
    button.textContent = "保存计划";
  }
}

function wordCardMarkup(word) {
  const types = uniqueTypes(word.translations);
  const learnedClass = word.learned ? " learned" : "";
  return `
    <article class="word-card${learnedClass}" data-card-word-id="${word.id}">
      <div class="word-card-top">
        <span class="word-index">${pad2(word.position + 1)}</span>
        <div class="word-main">
          <h3 class="word-title" data-speak="${escapeHtml(word.word)}" title="点击朗读 ${escapeHtml(word.word)}">${escapeHtml(word.word)}</h3>
          <div class="phonetic">${phoneticMarkup(word)}</div>
        </div>
        <button class="speak-button" type="button" data-speak="${escapeHtml(word.word)}" aria-label="朗读 ${escapeHtml(word.word)}">
          ${icons.speaker}
        </button>
      </div>
      <div class="meaning-block">
        <p>${escapeHtml(word.meaning)}</p>
        ${types.length ? `<div class="translation-tags">${types.map((type) => `<span class="pos-tag">${escapeHtml(type)}</span>`).join("")}</div>` : ""}
      </div>
      <div class="word-actions">
        <button class="word-action" type="button" data-action="expression" data-word-id="${word.id}">
          ${icons.sparkles}
          造句 / 表达
        </button>
        <button class="word-action${word.learned ? " learned" : ""}" type="button" data-action="toggle-learned" data-word-id="${word.id}" data-next-learned="${word.learned ? "false" : "true"}" aria-pressed="${word.learned}">
          ${word.learned ? icons.check : icons.arrow}
          ${word.learned ? "已记住" : "标记记住"}
        </button>
      </div>
    </article>
  `;
}

function renderTodayPlan() {
  const plan = state.todayPlan;
  if (!plan) return;
  const total = Number(plan.total || 0);
  const learned = Number(plan.learned || 0);
  const progress = total ? Math.round((learned / total) * 100) : 0;
  const level = levelLabels[plan.level] || plan.level;
  const minutes = Math.max(5, Math.round(total * 0.6));

  $("#planMeta").textContent = `${total} 个单词 · ${level} · 预计 ${minutes} 分钟`;
  $("#todayProgressBar").style.width = `${progress}%`;
  $("#todayProgressText").textContent = `${learned} / ${total}`;

  const completeButton = $("#completePlanButton");
  completeButton.disabled = plan.completed;
  completeButton.textContent = plan.completed ? "今日已完成" : "一键完成今日";

  const completionNote = $("#completionNote");
  completionNote.hidden = !plan.completed;
  if (plan.completed) {
    completionNote.textContent = "今天的词表已全部标记记住。现在去“按日复习”做一次英文选中文测试吧。";
  }

  const container = $("#todayWords");
  if (!plan.words?.length) {
    container.innerHTML = '<div class="empty-state"><strong>今天还没有单词</strong>请调整学习设置后重试。</div>';
    return;
  }
  container.innerHTML = plan.words.map(wordCardMarkup).join("");
}

async function loadTodayPlan() {
  const today = state.bootstrap?.today;
  if (!today) return;
  try {
    state.todayPlan = await api(`/api/plan/${today}/learn`);
    renderTodayPlan();
  } catch (error) {
    $("#todayWords").innerHTML = `<div class="empty-state"><strong>今日计划加载失败</strong>${escapeHtml(error.message)}</div>`;
    showToast(error.message, "error");
  }
}

async function toggleWordLearned(wordId, learned, button) {
  const today = state.todayPlan?.day;
  if (!today) return;
  const scrollPosition = window.scrollY;
  if (button) button.disabled = true;
  try {
    state.todayPlan = await api(`/api/plan/${today}/word/${wordId}`, {
      method: "POST",
      body: { learned },
    });
    renderTodayPlan();
    window.scrollTo({ top: scrollPosition, behavior: "instant" });
    loadBootstrap().catch(() => {});
    if (state.todayPlan.completed) {
      showToast("今日计划完成，去做一次复习测试吧。");
    }
  } catch (error) {
    if (button) button.disabled = false;
    showToast(error.message, "error");
  }
}

async function completeTodayPlan() {
  const day = state.todayPlan?.day;
  if (!day) return;
  const button = $("#completePlanButton");
  button.disabled = true;
  button.textContent = "正在完成…";
  try {
    state.todayPlan = await api(`/api/plan/${day}/complete`, { method: "POST" });
    renderTodayPlan();
    await loadBootstrap();
    showToast("今天的学习计划已完成。");
  } catch (error) {
    button.disabled = false;
    button.textContent = "一键完成今日";
    showToast(error.message, "error");
  }
}

function dayCardMarkup(day) {
  const date = parseLocalDay(day.day);
  const dayNumber = date.getDate();
  const month = date.getMonth() + 1;
  const relative = relativeDayText(day.day);
  const status = day.completed ? "已完成" : day.learned > 0 ? "进行中" : "未开始";
  const statusClass = relative === "今天" ? " today" : "";
  const accuracy = day.review_accuracy == null ? "未测试" : `${day.review_accuracy}%`;
  const accuracyCaption = day.review_accuracy == null ? "尚未复习" : `${day.review_correct} / ${day.review_total} 题`;
  return `
    <button class="day-card" type="button" data-day="${escapeHtml(day.day)}" aria-label="打开 ${escapeHtml(longDateText(day.day))} 的学习记录">
      <span class="date-block">
        <strong>${dayNumber}</strong>
        <span>${month}月</span>
      </span>
      <span class="day-card-main">
        <span class="day-card-title">
          <h3>${escapeHtml(monthDayText(day.day))}${relative ? ` · ${relative}` : ""}</h3>
          <span class="status-badge${statusClass}">${status}</span>
        </span>
        <p>${day.total} 个单词 · 已掌握 ${day.learned} 个 · ${levelLabels[day.level] || day.level}</p>
        <span class="mini-progress"><span style="width:${day.progress || 0}%"></span></span>
      </span>
      <span class="review-accuracy">
        <strong>${accuracy}</strong>
        <span>${accuracyCaption}</span>
      </span>
      <span class="card-chevron">${icons.chevron}</span>
    </button>
  `;
}

function renderReviewSummary() {
  const attempted = state.days.reduce((sum, day) => sum + Number(day.review_total || 0), 0);
  const correct = state.days.reduce((sum, day) => sum + Number(day.review_correct || 0), 0);
  const pill = $("#reviewSummaryPill");
  if (!attempted) {
    pill.textContent = state.days.length ? `${state.days.length} 个学习日 · 还没有测试记录` : "还没有学习记录";
    return;
  }
  pill.textContent = `${state.days.length} 个学习日 · 累计答题 ${attempted} 次 · 正确率 ${Math.round((correct / attempted) * 100)}%`;
}

async function loadReviewDays() {
  const list = $("#reviewList");
  list.innerHTML = '<div class="skeleton-row"></div><div class="skeleton-row"></div>';
  try {
    const payload = await api("/api/days");
    state.days = payload.days;
    renderReviewSummary();
    if (!payload.days.length) {
      list.innerHTML = '<div class="empty-state"><strong>还没有学习记录</strong>先完成今天的词表，明天起就能按日期回来复习。</div>';
      return;
    }
    list.innerHTML = payload.days.map(dayCardMarkup).join("");
  } catch (error) {
    list.innerHTML = `<div class="empty-state"><strong>复习记录加载失败</strong>${escapeHtml(error.message)}</div>`;
    showToast(error.message, "error");
  }
}

function dayWordRowMarkup(word) {
  return `
    <div class="day-word-row">
      <span class="row-index">${pad2(word.position + 1)}</span>
      <div class="row-word">
        <strong data-speak="${escapeHtml(word.word)}" title="点击朗读">${escapeHtml(word.word)}</strong>
        ${word.us ? `<span>/ ${escapeHtml(word.us)} /</span>` : ""}
      </div>
      <p class="row-meaning">${escapeHtml(word.meaning)}</p>
      <div class="row-actions">
        <button class="speak-button" type="button" data-speak="${escapeHtml(word.word)}" aria-label="朗读 ${escapeHtml(word.word)}">${icons.speaker}</button>
        <button class="speak-button" type="button" data-action="expression" data-word-id="${word.id}" aria-label="查看 ${escapeHtml(word.word)} 的造句和表达">${icons.sparkles}</button>
        ${word.learned ? `<span class="row-learned" title="已记住">${icons.check}</span>` : ""}
      </div>
    </div>
  `;
}

function renderDayDetail() {
  const detail = state.dayDetail;
  if (!detail) return;
  const relative = relativeDayText(detail.day);
  $("#dayWeekday").textContent = `${weekdayText(detail.day)}${relative ? ` · ${relative}` : ""} · ${levelLabels[detail.level] || detail.level}`;
  $("#dayTitle").textContent = `${monthDayText(detail.day)}学习记录`;
  $("#daySubtitle").textContent = `${longDateText(detail.day)} · 当天共学习 ${detail.total} 个单词，已掌握 ${detail.learned} 个。`;
  $("#dayStats").innerHTML = `
    <div class="day-stat"><span>计划词数</span><strong>${detail.total}</strong></div>
    <div class="day-stat"><span>已掌握</span><strong>${detail.learned}</strong></div>
    <div class="day-stat"><span>测试正确率</span><strong>${detail.review?.accuracy == null ? "—" : `${detail.review.accuracy}%`}</strong></div>
  `;
  $("#startQuizButton").disabled = !detail.words?.length;
  $("#dayWords").innerHTML = detail.words?.length
    ? detail.words.map(dayWordRowMarkup).join("")
    : '<div class="empty-state"><strong>这一天的计划为空</strong></div>';
}

async function openDay(day) {
  showView("day");
  $("#dayWords").innerHTML = '<div class="skeleton-row"></div><div class="skeleton-row"></div><div class="skeleton-row"></div>';
  $("#dayStats").innerHTML = "";
  try {
    state.dayDetail = await api(`/api/day/${encodeURIComponent(day)}`);
    renderDayDetail();
  } catch (error) {
    showToast(error.message, "error");
    showView("review");
  }
}

function updateQuizProgress() {
  const quiz = state.quiz;
  if (!quiz) return;
  const displayIndex = Math.min(quiz.index + 1, quiz.questions.length);
  $("#quizProgressLabel").textContent = quiz.index >= quiz.questions.length
    ? "本轮测试完成"
    : `第 ${displayIndex} / ${quiz.questions.length} 题`;
  const percentage = quiz.index >= quiz.questions.length
    ? 100
    : Math.round((quiz.index / quiz.questions.length) * 100);
  $("#quizProgressBar").style.width = `${percentage}%`;
}

function renderQuizQuestion() {
  const quiz = state.quiz;
  if (!quiz) return;
  if (quiz.index >= quiz.questions.length) {
    renderQuizResult();
    return;
  }
  updateQuizProgress();
  const question = quiz.questions[quiz.index];
  const letters = ["A", "B", "C", "D"];
  $("#quizContent").innerHTML = `
    <article class="quiz-card">
      <p class="quiz-instruction">选择正确的中文释义</p>
      <div class="quiz-word-block">
        <div class="quiz-word-line">
          <h2 class="quiz-word" data-speak="${escapeHtml(question.word)}" title="点击朗读">${escapeHtml(question.word)}</h2>
          <button class="speak-button" type="button" data-speak="${escapeHtml(question.word)}" aria-label="朗读 ${escapeHtml(question.word)}">${icons.speaker}</button>
        </div>
        <div class="phonetic">${phoneticMarkup(question)}</div>
      </div>
      <div class="quiz-options" role="group" aria-label="中文释义选项">
        ${question.options.map((option, index) => `
          <button class="quiz-option" type="button" data-quiz-option="${index}">
            <span class="option-letter">${letters[index]}</span>
            <span>${escapeHtml(option)}</span>
          </button>
        `).join("")}
      </div>
    </article>
  `;
}

function answerQuizQuestion(selectedIndex) {
  const quiz = state.quiz;
  if (!quiz || quiz.answered) return;
  const question = quiz.questions[quiz.index];
  if (!Number.isInteger(selectedIndex)) return;
  const isCorrect = selectedIndex === question.answer;
  quiz.answered = true;
  if (isCorrect) {
    quiz.correct += 1;
  } else {
    quiz.wrong.push({
      word: question.word,
      meaning: question.meaning,
      selected: question.options[selectedIndex],
    });
  }

  $$(".quiz-option").forEach((button, index) => {
    button.disabled = true;
    if (index === question.answer) button.classList.add("correct");
    if (index === selectedIndex && !isCorrect) button.classList.add("wrong");
  });

  const isLast = quiz.index === quiz.questions.length - 1;
  const feedback = document.createElement("div");
  feedback.className = `quiz-feedback ${isCorrect ? "correct-feedback" : "wrong-feedback"}`;
  feedback.innerHTML = `
    <div>
      <strong>${isCorrect ? "答对了，记忆很稳。" : "再记一次，下次就会了。"}</strong>
      <p>${isCorrect ? escapeHtml(question.meaning) : `正确答案：${escapeHtml(question.meaning)}`}</p>
    </div>
    <button class="button button-primary" type="button" data-quiz-next>${isLast ? "查看结果" : "下一题"} ${icons.arrow}</button>
  `;
  $(".quiz-card")?.appendChild(feedback);

  api("/api/review/record", {
    method: "POST",
    body: { day: quiz.day, word_id: question.word_id, correct: isCorrect },
  })
    .then((review) => {
      quiz.review = review;
    })
    .catch((error) => showToast(`答题记录未保存：${error.message}`, "error"));
}

function nextQuizQuestion() {
  const quiz = state.quiz;
  if (!quiz || !quiz.answered) return;
  quiz.index += 1;
  quiz.answered = false;
  renderQuizQuestion();
}

function renderQuizResult() {
  const quiz = state.quiz;
  if (!quiz) return;
  updateQuizProgress();
  const total = quiz.questions.length;
  const percentage = total ? Math.round((quiz.correct / total) * 100) : 0;
  let headline = "继续积累，会越来越熟。";
  if (percentage === 100) headline = "全对，今天的单词真的记住了。";
  else if (percentage >= 80) headline = "表现很好，再复习一遍会更牢。";
  else if (percentage >= 60) headline = "基础已经有了，重点看看错词。";

  const wrongMarkup = quiz.wrong.length
    ? `
      <div class="wrong-review">
        <h3>本轮错词 ${quiz.wrong.length} 个</h3>
        <div class="wrong-list">
          ${quiz.wrong.map((item) => `
            <div class="wrong-item">
              <strong>${escapeHtml(item.word)}</strong>
              <span>${escapeHtml(item.meaning)}</span>
            </div>
          `).join("")}
        </div>
      </div>
    `
    : '<p class="expression-note">没有错词。可以隔一天再测一次，确认不是短期记忆。</p>';

  $("#quizContent").innerHTML = `
    <article class="result-card">
      <p class="section-kicker">REVIEW COMPLETE</p>
      <div class="score-ring" style="--score:${percentage}">
        <div>
          <strong>${percentage}%</strong>
          <span>正确率</span>
        </div>
      </div>
      <h2>${headline}</h2>
      <p>${monthDayText(quiz.day)}的复习共 ${total} 题，答对 ${quiz.correct} 题。</p>
      ${wrongMarkup}
      <div class="result-actions">
        <button class="button button-primary" type="button" data-result-action="retry">再测一次</button>
        <button class="button button-quiet" type="button" data-result-action="day">返回当天词表</button>
        <button class="button button-quiet" type="button" data-result-action="review">复习列表</button>
      </div>
    </article>
  `;
}

async function startQuiz(day) {
  showView("quiz");
  $("#quizContent").innerHTML = '<div class="empty-state"><strong>正在准备题目…</strong>从当天词表中随机抽取单词。</div>';
  $("#quizProgressLabel").textContent = "准备中…";
  $("#quizProgressBar").style.width = "0%";
  try {
    const payload = await api(`/api/quiz/${encodeURIComponent(day)}`);
    state.quiz = {
      day: payload.day,
      questions: payload.questions,
      index: 0,
      correct: 0,
      wrong: [],
      answered: false,
      review: payload.review,
    };
    renderQuizQuestion();
  } catch (error) {
    showToast(error.message, "error");
    await openDay(day);
  }
}

function sentenceMarkup(item, generated = false) {
  const sentence = String(item.sentence || "");
  const translation = String(item.translation || "");
  return `
    <div class="sentence-item${generated ? " generated-sentence" : ""}">
      <p>${escapeHtml(sentence)}</p>
      <span>${escapeHtml(translation)}</span>
      <button class="speak-button sentence-speak" type="button" data-speak="${escapeHtml(sentence)}" aria-label="朗读例句">${icons.speaker}</button>
    </div>
  `;
}

function expressionMarkup(data) {
  const translationChips = (data.translations || []).map((item) => `
    <span class="translation-chip">${escapeHtml(item.translation)}${item.type ? `<b>${escapeHtml(item.type)}</b>` : ""}</span>
  `).join("");
  const phrases = data.phrases || [];
  const sentences = data.sentences || [];
  const generated = data.generated_sentences || [];

  return `
    <div class="expression-head">
      <div>
        <p class="section-kicker">WORD IN CONTEXT</p>
        <div class="expression-word-line">
          <h2 class="expression-word" id="expressionTitle">${escapeHtml(data.word)}</h2>
          <button class="speak-button" type="button" data-speak="${escapeHtml(data.word)}" aria-label="朗读 ${escapeHtml(data.word)}">${icons.speaker}</button>
        </div>
        <div class="phonetic">${phoneticMarkup(data)}</div>
      </div>
      <span class="expression-source">${escapeHtml(data.source)}</span>
    </div>
    <div class="expression-translations">${translationChips}</div>

    <section class="expression-section">
      <h3>日常常见搭配</h3>
      ${phrases.length ? `
        <div class="phrase-list">
          ${phrases.map((item) => `
            <div class="phrase-item">
              <strong>${escapeHtml(item.phrase)}</strong>
              <span>${escapeHtml(item.translation)}</span>
            </div>
          `).join("")}
        </div>
      ` : '<p class="expression-empty">开源词库暂未收录固定搭配，下面用场景句帮助你开口。</p>'}
    </section>

    <section class="expression-section">
      <h3>词库双语例句</h3>
      ${sentences.length
        ? `<div class="sentence-list">${sentences.map((item) => sentenceMarkup(item, false)).join("")}</div>`
        : '<p class="expression-empty">这个单词暂时没有词库例句，可以直接使用下面的场景句。</p>'}
    </section>

    <section class="expression-section">
      <h3>一键场景造句</h3>
      <div class="sentence-list">${generated.map((item) => sentenceMarkup(item, true)).join("")}</div>
      <p class="expression-note">例句优先使用 GitHub 开源词库中的真实语料；场景句由本地模板生成，适合快速练习，不依赖网络 API。</p>
    </section>
  `;
}

async function openExpression(wordId) {
  state.expressionRequest += 1;
  const requestId = state.expressionRequest;
  $("#expressionContent").innerHTML = '<div class="expression-loading">正在整理搭配和例句…</div>';
  openModal($("#expressionModal"));
  try {
    const data = await api(`/api/word/${wordId}/expression`);
    if (requestId !== state.expressionRequest) return;
    $("#expressionContent").innerHTML = expressionMarkup(data);
  } catch (error) {
    if (requestId !== state.expressionRequest) return;
    $("#expressionContent").innerHTML = `<div class="empty-state"><strong>内容加载失败</strong>${escapeHtml(error.message)}</div>`;
    showToast(error.message, "error");
  }
}

let searchTimer = null;
function openSearchPanel() {
  const panel = $("#searchPanel");
  panel.hidden = false;
  window.setTimeout(() => $("#searchInput").focus(), 60);
}

function closeSearchPanel() {
  $("#searchPanel").hidden = true;
}

async function runSearch(query) {
  const results = $("#searchResults");
  if (!query.trim()) {
    results.innerHTML = '<p class="search-hint">输入单词或中文释义，点击结果查看搭配和例句。</p>';
    return;
  }
  results.innerHTML = '<p class="search-hint">正在查找…</p>';
  try {
    const payload = await api(`/api/search?q=${encodeURIComponent(query.trim())}`);
    if (!payload.results.length) {
      results.innerHTML = '<p class="search-empty">没有找到匹配的单词，试试更短的拼写或中文关键词。</p>';
      return;
    }
    results.innerHTML = payload.results.map((item) => `
      <button class="search-result" type="button" data-word-id="${item.id}">
        <strong>${escapeHtml(item.word)}</strong>
        <span>${escapeHtml(item.meaning)}</span>
        <small>${item.is_cet4 && item.is_cet6 ? "CET-4/6" : item.is_cet4 ? "CET-4" : "CET-6"}</small>
      </button>
    `).join("");
  } catch (error) {
    results.innerHTML = `<p class="search-empty">${escapeHtml(error.message)}</p>`;
  }
}

function wireEvents() {
  $("#settingsButton").addEventListener("click", openSettings);
  $("#openSettingsInline").addEventListener("click", openSettings);
  $("#saveSettingsButton").addEventListener("click", saveSettings);
  $("#completePlanButton").addEventListener("click", completeTodayPlan);
  $("#startQuizButton").addEventListener("click", () => {
    if (state.dayDetail?.day) startQuiz(state.dayDetail.day);
  });
  $("#quizBackButton").addEventListener("click", () => {
    if (state.quiz?.day) openDay(state.quiz.day);
    else showView("review");
  });
  $("#brandHome").addEventListener("click", (event) => {
    event.preventDefault();
    showView("today");
  });

  $$(".mode-tab").forEach((tab) => {
    tab.addEventListener("click", async () => {
      if (tab.dataset.view === "today") {
        showView("today");
      } else {
        showView("review");
        await loadReviewDays();
      }
    });
  });

  $$("#examLevelOptions button").forEach((button) => {
    button.addEventListener("click", () => {
      $$("#examLevelOptions button").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
    });
  });

  $("#targetPresets").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-target]");
    if (button) setActiveTarget(Number(button.dataset.target));
  });

  $("#dailyTargetInput").addEventListener("input", (event) => {
    const value = Number(event.target.value);
    $$("#targetPresets button").forEach((button) => {
      button.classList.toggle("active", Number(button.dataset.target) === value);
    });
  });

  $("#searchToggle").addEventListener("click", () => {
    if ($("#searchPanel").hidden) openSearchPanel();
    else closeSearchPanel();
  });
  $("#closeSearch").addEventListener("click", closeSearchPanel);
  $("#searchInput").addEventListener("input", (event) => {
    window.clearTimeout(searchTimer);
    const query = event.target.value;
    searchTimer = window.setTimeout(() => runSearch(query), 260);
  });
  $("#searchInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      window.clearTimeout(searchTimer);
      runSearch(event.target.value);
    }
  });

  $$(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener("click", (event) => {
    const closeButton = event.target.closest("[data-close-modal]");
    if (closeButton) {
      closeModal(closeButton.closest(".modal-backdrop"));
      return;
    }

    const speakTarget = event.target.closest("[data-speak]");
    if (speakTarget) {
      event.preventDefault();
      speakText(speakTarget.dataset.speak, speakTarget);
      return;
    }

    const expressionButton = event.target.closest('[data-action="expression"]');
    if (expressionButton) {
      event.preventDefault();
      openExpression(Number(expressionButton.dataset.wordId));
      return;
    }

    const learnedButton = event.target.closest('[data-action="toggle-learned"]');
    if (learnedButton) {
      const nextLearned = learnedButton.dataset.nextLearned === "true";
      toggleWordLearned(Number(learnedButton.dataset.wordId), nextLearned, learnedButton);
      return;
    }

    const dayCard = event.target.closest("[data-day]");
    if (dayCard) {
      openDay(dayCard.dataset.day);
      return;
    }

    const quizOption = event.target.closest("[data-quiz-option]");
    if (quizOption) {
      answerQuizQuestion(Number(quizOption.dataset.quizOption));
      return;
    }

    const quizNext = event.target.closest("[data-quiz-next]");
    if (quizNext) {
      nextQuizQuestion();
      return;
    }

    const resultAction = event.target.closest("[data-result-action]");
    if (resultAction && state.quiz) {
      const action = resultAction.dataset.resultAction;
      if (action === "retry") startQuiz(state.quiz.day);
      else if (action === "day") openDay(state.quiz.day);
      else if (action === "review") {
        showView("review");
        loadReviewDays();
      }
      return;
    }

    const reviewBack = event.target.closest("[data-go-review]");
    if (reviewBack) {
      showView("review");
      loadReviewDays();
      return;
    }

    const searchResult = event.target.closest(".search-result[data-word-id]");
    if (searchResult) {
      closeSearchPanel();
      openExpression(Number(searchResult.dataset.wordId));
    }
  });

  document.addEventListener("keydown", (event) => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;

    if (event.key === "Escape") {
      const openModalElement = $$(".modal-backdrop").find((modal) => !modal.hidden);
      if (openModalElement) closeModal(openModalElement);
      else closeSearchPanel();
      return;
    }

    if (state.currentView !== "quiz" || !state.quiz) return;
    if (/^[1-4]$/.test(event.key)) {
      answerQuizQuestion(Number(event.key) - 1);
    } else if (event.key === "Enter" && state.quiz.answered) {
      nextQuizQuestion();
    }
  });
}

async function init() {
  wireEvents();
  try {
    await loadBootstrap();
    await loadTodayPlan();
  } catch (error) {
    $("#todayWords").innerHTML = `<div class="empty-state"><strong>应用启动失败</strong>${escapeHtml(error.message)}</div>`;
    showToast(error.message, "error");
  }
}

init();
