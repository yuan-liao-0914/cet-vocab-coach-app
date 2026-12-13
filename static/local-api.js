(function () {
  "use strict";

  const STORAGE_KEY = "cetVocabCoachStateV1";
  const ALLOWED_LEVELS = new Set(["all", "cet4", "cet6"]);
  let words = [];
  let wordMap = new Map();

  function defaultState() {
    return {
      version: 1,
      settings: { daily_target: 20, exam_level: "all" },
      plans: {},
      attempts: [],
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return defaultState();
      return {
        version: 1,
        settings: {
          daily_target: Number(parsed.settings?.daily_target) || 20,
          exam_level: ALLOWED_LEVELS.has(parsed.settings?.exam_level)
            ? parsed.settings.exam_level
            : "all",
        },
        plans: parsed.plans && typeof parsed.plans === "object" ? parsed.plans : {},
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
      };
    } catch (_) {
      return defaultState();
    }
  }

  let state = loadState();

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.warn("学习记录保存失败", error);
    }
  }

  function fail(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    throw error;
  }

  function todayString() {
    const current = new Date();
    return `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}-${String(current.getDate()).padStart(2, "0")}`;
  }

  function validateDay(day) {
    const value = String(day || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("日期格式应为 YYYY-MM-DD");
    const [year, month, date] = value.split("-").map(Number);
    const parsed = new Date(year, month - 1, date, 12, 0, 0);
    if (
      parsed.getFullYear() !== year
      || parsed.getMonth() !== month - 1
      || parsed.getDate() !== date
    ) {
      fail("日期无效");
    }
    return value;
  }

  function shuffle(items) {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
    }
    return items;
  }

  function getSettings() {
    return { ...state.settings };
  }

  function wordsForLevel(level) {
    if (level === "cet4") return words.filter((word) => word.isCet4);
    if (level === "cet6") return words.filter((word) => word.isCet6);
    return words.slice();
  }

  function reviewSummary(day) {
    const attempts = state.attempts.filter((attempt) => attempt.day === day);
    const correct = attempts.reduce((sum, attempt) => sum + (attempt.correct ? 1 : 0), 0);
    return {
      total: attempts.length,
      correct,
      accuracy: attempts.length ? Math.round((correct / attempts.length) * 100) : null,
    };
  }

  function planSummary(day) {
    const plan = state.plans[day];
    if (!plan) return null;
    const total = plan.words.length;
    const learned = plan.words.filter((item) => item.learned).length;
    return {
      day,
      target: plan.target,
      level: plan.level,
      total,
      learned,
      completed: Boolean(plan.completed_at) && total > 0,
      progress: total ? Math.round((learned / total) * 100) : 0,
    };
  }

  function planPayload(day) {
    const plan = state.plans[day];
    if (!plan) return null;
    const summary = planSummary(day);
    const planWords = plan.words.map((item) => {
      const word = wordMap.get(item.wordId);
      if (!word) return null;
      return {
        ...word,
        learned: Boolean(item.learned),
        learned_at: item.learned_at || null,
        position: item.position,
      };
    }).filter(Boolean);
    return {
      ...summary,
      created_at: plan.created_at,
      completed_at: plan.completed_at || null,
      is_today: day === todayString(),
      words: planWords,
    };
  }

  function syncCompletion(plan) {
    const allLearned = plan.words.length > 0 && plan.words.every((item) => item.learned);
    if (allLearned && !plan.completed_at) plan.completed_at = new Date().toISOString();
    if (!allLearned) plan.completed_at = null;
  }

  function createPlan(day) {
    const settings = getSettings();
    const target = Math.max(1, Math.min(Number(settings.daily_target) || 20, 200));
    const level = ALLOWED_LEVELS.has(settings.exam_level) ? settings.exam_level : "all";
    const pool = wordsForLevel(level);
    const historyIds = new Set();
    Object.values(state.plans).forEach((plan) => {
      plan.words.forEach((item) => historyIds.add(item.wordId));
    });

    const fresh = shuffle(pool.filter((word) => !historyIds.has(word.id)));
    const selected = fresh.slice(0, target);
    if (selected.length < target) {
      const selectedIds = new Set(selected.map((word) => word.id));
      const extras = shuffle(pool.filter((word) => !selectedIds.has(word.id)));
      selected.push(...extras.slice(0, target - selected.length));
    }
    if (!selected.length) fail("当前词库没有可用单词", 500);

    state.plans[day] = {
      day,
      target,
      level,
      created_at: new Date().toISOString(),
      completed_at: null,
      words: selected.map((word, position) => ({
        wordId: word.id,
        position,
        learned: false,
        learned_at: null,
      })),
    };
    persist();
  }

  function bootstrap() {
    const learnedIds = new Set();
    const studyDays = new Set();
    Object.values(state.plans).forEach((plan) => {
      plan.words.forEach((item) => {
        if (item.learned) {
          learnedIds.add(item.wordId);
          studyDays.add(plan.day);
        }
      });
    });
    const reviewTotal = state.attempts.length;
    const reviewCorrect = state.attempts.reduce(
      (sum, attempt) => sum + (attempt.correct ? 1 : 0),
      0,
    );
    return {
      today: todayString(),
      settings: getSettings(),
      stats: {
        words_total: words.length,
        cet4_total: words.filter((word) => word.isCet4).length,
        cet6_total: words.filter((word) => word.isCet6).length,
        learned_total: learnedIds.size,
        study_days: studyDays.size,
        review_total: reviewTotal,
        review_correct: reviewCorrect,
        review_accuracy: reviewTotal ? Math.round((reviewCorrect / reviewTotal) * 100) : null,
      },
      today_plan: planSummary(todayString()),
    };
  }

  function saveSettings(body) {
    const dailyTarget = Number(body.daily_target);
    if (!Number.isInteger(dailyTarget) || dailyTarget < 1 || dailyTarget > 200) {
      fail("每日学习数量应在 1 到 200 之间");
    }
    const examLevel = String(body.exam_level || "all");
    if (!ALLOWED_LEVELS.has(examLevel)) fail("考试类型只能是 all、cet4 或 cet6");
    state.settings = { daily_target: dailyTarget, exam_level: examLevel };
    const today = todayString();
    const currentPlan = planSummary(today);
    let resetToday = false;
    if (currentPlan && currentPlan.learned === 0) {
      delete state.plans[today];
      resetToday = true;
    }
    persist();
    return {
      settings: getSettings(),
      reset_today: resetToday,
      today_plan: planSummary(today),
    };
  }

  function allDays() {
    return Object.values(state.plans)
      .sort((left, right) => right.day.localeCompare(left.day))
      .map((plan) => {
        const summary = planSummary(plan.day);
        const review = reviewSummary(plan.day);
        return { ...summary, review_total: review.total, review_correct: review.correct, review_accuracy: review.accuracy };
      });
  }

  function quizForDay(day, limit) {
    const plan = state.plans[day];
    if (!plan || !plan.words.length) fail("该日期没有可复习的单词", 404);
    const dayIds = new Set(plan.words.map((item) => item.wordId));
    const dayWords = plan.words
      .map((item) => wordMap.get(item.wordId))
      .filter(Boolean);
    const questionWords = shuffle(dayWords.slice()).slice(0, limit);

    const candidates = shuffle(words.filter((word) => !dayIds.has(word.id)));
    const distractors = [];
    for (const word of candidates) {
      if (word.meaning && !distractors.includes(word.meaning)) distractors.push(word.meaning);
      if (distractors.length >= 80) break;
    }

    const questions = questionWords.map((word) => {
      const choices = [word.meaning];
      for (const candidate of distractors) {
        if (!choices.includes(candidate)) choices.push(candidate);
        if (choices.length === 4) break;
      }
      for (const fallback of ["暂无释义", "（其他释义）", "（干扰项）"]) {
        if (choices.length === 4) break;
        if (!choices.includes(fallback)) choices.push(fallback);
      }
      shuffle(choices);
      return {
        word_id: word.id,
        word: word.word,
        us: word.us,
        uk: word.uk,
        meaning: word.meaning,
        options: choices,
        answer: choices.indexOf(word.meaning),
      };
    });

    return {
      day,
      total: questions.length,
      questions,
      review: reviewSummary(day),
    };
  }

  function generatedSentences(word, translation, partOfSpeech) {
    const cleanTranslation = translation.split("；")[0].trim() || word;
    const lowerWord = word.toLowerCase();
    const capWord = word.charAt(0).toUpperCase() + word.slice(1);
    const pos = String(partOfSpeech || "").toLowerCase();
    if (pos.startsWith("v")) {
      return [
        { sentence: `We need to ${lowerWord} this problem together.`, translation: `我们需要一起${cleanTranslation}这个问题。` },
        { sentence: `She tried to ${lowerWord} it in a simple way.`, translation: `她试着用简单的方式${cleanTranslation}它。` },
      ];
    }
    if (pos.startsWith("adj")) {
      return [
        { sentence: `It was a ${lowerWord} experience for everyone.`, translation: `对每个人来说，这是一次${cleanTranslation}的经历。` },
        { sentence: `The situation became ${lowerWord} after a while.`, translation: `过了一会儿，情况变得${cleanTranslation}。` },
      ];
    }
    if (pos.startsWith("adv")) {
      return [
        { sentence: `She explained the plan ${lowerWord}.`, translation: `她${cleanTranslation}解释了这个计划。` },
        { sentence: `The meeting ended ${lowerWord}.`, translation: `会议${cleanTranslation}结束了。` },
      ];
    }
    if (pos.startsWith("n")) {
      return [
        { sentence: `${capWord} is a common topic in everyday conversations.`, translation: `${cleanTranslation}是日常对话中的常见话题。` },
        { sentence: `We talked about ${lowerWord} after class.`, translation: `课后我们谈到了${cleanTranslation}。` },
      ];
    }
    return [
      { sentence: `The word "${lowerWord}" often appears in English reading.`, translation: `“${lowerWord}”这个词经常出现在英语阅读中。` },
      { sentence: `Try to use ${lowerWord} in your next conversation.`, translation: `试着在下次对话中使用${cleanTranslation}。` },
    ];
  }

  function expressionPayload(word) {
    const partOfSpeech = word.translations?.[0]?.type || "";
    return {
      id: word.id,
      word: word.word,
      us: word.us,
      uk: word.uk,
      translations: word.translations || [],
      phrases: (word.phrases || []).slice(0, 8),
      sentences: (word.sentences || []).slice(0, 5),
      generated_sentences: generatedSentences(word.word, word.meaning, partOfSpeech),
      source: (word.phrases?.length || word.sentences?.length) ? "GitHub 开源词库" : "本地场景句",
      is_cet4: Boolean(word.isCet4),
      is_cet6: Boolean(word.isCet6),
    };
  }

  function searchWords(query) {
    const normalized = String(query || "").trim().toLowerCase();
    if (!normalized) return { query: "", results: [] };
    const results = words
      .filter((word) => word.normalized.includes(normalized) || word.meaning.includes(normalized))
      .sort((left, right) => {
        const leftRank = left.normalized === normalized ? 0 : left.normalized.startsWith(normalized) ? 1 : 2;
        const rightRank = right.normalized === normalized ? 0 : right.normalized.startsWith(normalized) ? 1 : 2;
        return leftRank - rightRank || left.word.length - right.word.length || left.word.localeCompare(right.word);
      })
      .slice(0, 30)
      .map((word) => ({
        id: word.id,
        word: word.word,
        us: word.us,
        uk: word.uk,
        meaning: word.meaning,
        is_cet4: Boolean(word.isCet4),
        is_cet6: Boolean(word.isCet6),
      }));
    return { query: normalized, results };
  }

  async function loadWords() {
    const response = await fetch(new URL("vocab.json", document.baseURI), { cache: "force-cache" });
    if (!response.ok) throw new Error(`词库加载失败（${response.status}）`);
    const payload = await response.json();
    if (!Array.isArray(payload) || !payload.length) throw new Error("词库数据为空");
    words = payload;
    wordMap = new Map(words.map((word) => [word.id, word]));
    return words;
  }

  const ready = loadWords();

  async function request(path, options = {}) {
    await ready;
    const url = new URL(path, document.baseURI);
    const route = url.pathname;
    const method = String(options.method || "GET").toUpperCase();
    let body = options.body || {};
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch (_) {
        body = {};
      }
    }

    if (method === "GET" && route === "/api/health") {
      return { ok: true, date: todayString() };
    }
    if (method === "GET" && route === "/api/bootstrap") {
      return bootstrap();
    }
    if (route === "/api/settings") {
      if (method === "GET") return getSettings();
      if (method === "POST") return saveSettings(body);
    }

    let match = route.match(/^\/api\/plan\/([^/]+)\/learn$/);
    if (method === "GET" && match) {
      const day = validateDay(decodeURIComponent(match[1]));
      if (!state.plans[day]) {
        if (day !== todayString()) fail("该日期没有学习计划", 404);
        createPlan(day);
      }
      return planPayload(day);
    }

    match = route.match(/^\/api\/plan\/([^/]+)\/word\/(\d+)$/);
    if (method === "POST" && match) {
      const day = validateDay(decodeURIComponent(match[1]));
      const wordId = Number(match[2]);
      const plan = state.plans[day];
      if (!plan) fail("该日期没有学习计划", 404);
      const item = plan.words.find((entry) => entry.wordId === wordId);
      if (!item) fail("该单词不在这一天的计划中", 404);
      item.learned = Boolean(body.learned);
      item.learned_at = item.learned ? new Date().toISOString() : null;
      syncCompletion(plan);
      persist();
      return planPayload(day);
    }

    match = route.match(/^\/api\/plan\/([^/]+)\/complete$/);
    if (method === "POST" && match) {
      const day = validateDay(decodeURIComponent(match[1]));
      const plan = state.plans[day];
      if (!plan) fail("该日期没有学习计划", 404);
      const now = new Date().toISOString();
      plan.words.forEach((item) => {
        item.learned = true;
        item.learned_at = item.learned_at || now;
      });
      plan.completed_at = plan.completed_at || now;
      persist();
      return planPayload(day);
    }

    if (method === "GET" && route === "/api/days") {
      const days = allDays();
      return { days, count: days.length, today: todayString() };
    }

    match = route.match(/^\/api\/day\/([^/]+)$/);
    if (method === "GET" && match) {
      const day = validateDay(decodeURIComponent(match[1]));
      const payload = planPayload(day);
      if (!payload) fail("该日期没有学习计划", 404);
      payload.review = reviewSummary(day);
      return payload;
    }

    match = route.match(/^\/api\/quiz\/([^/]+)$/);
    if (method === "GET" && match) {
      const day = validateDay(decodeURIComponent(match[1]));
      let limit = Number(url.searchParams.get("limit") || 50);
      if (!Number.isFinite(limit)) limit = 50;
      limit = Math.max(1, Math.min(Math.trunc(limit), 100));
      return quizForDay(day, limit);
    }

    if (method === "POST" && route === "/api/review/record") {
      const day = validateDay(String(body.day || ""));
      const wordId = Number(body.word_id);
      if (!Number.isInteger(wordId) || typeof body.correct !== "boolean") {
        fail("复习记录参数无效");
      }
      const plan = state.plans[day];
      if (!plan || !plan.words.some((item) => item.wordId === wordId)) {
        fail("该单词不属于这个复习日", 404);
      }
      state.attempts.push({
        day,
        word_id: wordId,
        correct: body.correct,
        created_at: new Date().toISOString(),
      });
      persist();
      return reviewSummary(day);
    }

    match = route.match(/^\/api\/word\/(\d+)\/expression$/);
    if (method === "GET" && match) {
      const word = wordMap.get(Number(match[1]));
      if (!word) fail("没有找到这个单词", 404);
      return expressionPayload(word);
    }

    if (method === "GET" && route === "/api/search") {
      return searchWords(url.searchParams.get("q") || "");
    }

    fail("接口或资源不存在", 404);
  }

  window.LocalCETAPI = { request, ready };
})();
