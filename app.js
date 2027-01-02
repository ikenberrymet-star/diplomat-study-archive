
"use strict";

/* Diplomat Study Archive | Vanilla JavaScript | no paid dependencies */
(() => {
  const ARCHIVE_URL = "./archive.json";
  const NEWS_URL = "./news.json";
  const STORAGE_KEY = "dsa.personal.v1";
  const STORAGE_VERSION = 1;
  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
  const MAX_NOTE_LENGTH = 100000;

  const SOURCE_LABELS = {
    ifans: "국립외교원",
    asan: "아산정책연구원",
    sejong: "세종연구소"
  };

  const TYPE_LABELS = {
    concept: "핵심 이론",
    case: "국제법 판례",
    exam: "기출문제",
    note: "학습 정리"
  };

  const state = {
    archive: [],
    theoryComparisons: [],
    studyReferences: [],
    irSyllabus: null,
    irTheoryHierarchy: [],
    irSyllabusExpanded: true,
    examAnswerPatterns: [],
    examCoverage: null,
    solutionCoverage: null,
    examAnalyses: [],
    selectedTheories: [],
    irTopicFilter:"all",
    irBooksExpanded:false,
    news: [],
    newsUpdatedAt: null,
    archiveLoaded: false,
    newsLoaded: false,
    archiveFilter: {
      subject: "all",
      type: "all",
      year: "all",
      sort: "newest",
      query: ""
    },
    newsFilter: {
      source: "all",
      sort: "newest",
      query: ""
    },
    studyPath: {subject:"국제정치학", section:"자료", branch:"국제정치이론", kind:"all"},
    chapterFilter:"all",
    personalTab: "bookmarks",
    activeMaterialId: null,
    personal: {
      version: STORAGE_VERSION,
      bookmarks: {},
      completed: {},
      notes: {},
      scraps: {}
    }
  };

  const $ = (id) => document.getElementById(id);

  const el = (tag, className = "", content = "") => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined && content !== null) {
      node.textContent = String(content);
    }
    return node;
  };

  const text = (value) => String(value ?? "");

  const isRecord = (value) =>
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);

  const normalize = (value) =>
    text(value).normalize("NFKC").toLocaleLowerCase().trim();

  const lines = (value) =>
    text(value)
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);

  const csv = (value) =>
    text(value)
      .split(",")
      .map(s => s.trim())
      .filter(Boolean);

  const debounce = (fn, ms = 140) => {
    let handle;
    return (...args) => {
      clearTimeout(handle);
      handle = setTimeout(() => fn(...args), ms);
    };
  };

  const formatDate = (value) => {
    if (value === null || value === undefined || value === "") {
      return "날짜 미상";
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? "날짜 미상"
      : new Intl.DateTimeFormat("ko-KR", {
          timeZone: "Asia/Seoul",
          year: "numeric",
          month: "2-digit",
          day: "2-digit"
        }).format(date);
  };

  const millis = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
  };

  const nonempty = (value) =>
    typeof value === "string" && value.trim().length > 0;

  const arrayStrings = (value) =>
    Array.isArray(value)
      ? value.filter(v => typeof v === "string")
      : [];

  function safeUrl(value) {
    try {
      const url = new URL(value);
      return ["https:", "http:"].includes(url.protocol)
        ? url.href
        : null;
    } catch {
      return null;
    }
  }

  function toast(message, kind = "success") {
    const holder = $("toast-container");
    const node = el("div", `toast ${kind}`, message);

    node.setAttribute(
      "role",
      kind === "error" ? "alert" : "status"
    );

    holder.append(node);
    setTimeout(() => node.remove(), 3500);
  }

  function makeButton(
    label,
    className,
    handler,
    options = {}
  ) {
    const btn = el("button", className, label);
    btn.type = "button";

    if (options.pressed !== undefined) {
      btn.setAttribute(
        "aria-pressed",
        String(options.pressed)
      );
    }

    if (options.title) btn.title = options.title;
    btn.addEventListener("click", handler);

    return btn;
  }

  function openDialog(id) {
    const dialog = $(id);
    if (dialog && !dialog.open) dialog.showModal();
  }

  function closeDialog(id) {
    const dialog = $(id);
    if (dialog?.open) dialog.close();
  }

  function resetDialog() {
    document
      .querySelectorAll("dialog.modal")
      .forEach(dialog => {
        dialog.addEventListener("click", event => {
          if (event.target === dialog) dialog.close();
        });
      });

    document
      .querySelectorAll("[data-close-dialog]")
      .forEach(btn => {
        btn.addEventListener("click", () => {
          closeDialog(btn.dataset.closeDialog);
        });
      });
  }

  function confirmAction(message, onAccept) {
    $("confirm-dialog-message").textContent = message;

    const accept = $("confirm-accept-btn");
    const cancel = $("confirm-cancel-btn");
    const dialog = $("confirm-dialog");

    const abort = new AbortController();

    const dismiss = () => {
      abort.abort();
      closeDialog("confirm-dialog");
    };

    accept.addEventListener(
      "click",
      () => {
        dismiss();
        onAccept();
      },
      { signal: abort.signal }
    );

    cancel.addEventListener(
      "click",
      dismiss,
      { signal: abort.signal }
    );

    dialog.addEventListener(
      "close",
      () => abort.abort(),
      { signal: abort.signal }
    );

    openDialog("confirm-dialog");
  }

  /* =====================================================
     1. PERSONAL DATA / LOCAL STORAGE
  ===================================================== */

  function cleanBooleanMap(value) {
    const result = {};
    if (!isRecord(value)) return result;

    for (const [key, flag] of Object.entries(value)) {
      if (
        key &&
        key.length <= 350 &&
        flag === true
      ) {
        result[key] = true;
      }
    }

    return result;
  }

  function cleanNotes(value) {
    const result = {};
    if (!isRecord(value)) return result;

    for (const [key, body] of Object.entries(value)) {
      if (
        key &&
        key.length <= 350 &&
        typeof body === "string" &&
        body.trim()
      ) {
        result[key] = body.slice(0, MAX_NOTE_LENGTH);
      }
    }

    return result;
  }

  function cleanScraps(value) {
    const result = {};
    if (!isRecord(value)) return result;

    for (const [key, entry] of Object.entries(value)) {
      if (
        !key ||
        key.length > 350 ||
        !isRecord(entry)
      ) continue;

      const url = safeUrl(entry.url);
      if (!url) continue;

      result[key] = {
        id: key,
        url,
        title: text(entry.title).slice(0, 500),
        summary: text(entry.summary).slice(0, 4000),
        source: text(entry.source).slice(0, 100),
        sourceName: text(entry.sourceName).slice(0, 150),
        publishedAt: nonempty(entry.publishedAt)
          ? entry.publishedAt
          : null,
        savedAt: nonempty(entry.savedAt)
          ? entry.savedAt
          : new Date().toISOString()
      };
    }

    return result;
  }

  function cleanPersonal(raw) {
    if (
      !isRecord(raw) ||
      raw.version !== STORAGE_VERSION
    ) {
      throw new Error("지원하지 않는 백업 형식입니다.");
    }

    return {
      version: STORAGE_VERSION,
      bookmarks: cleanBooleanMap(raw.bookmarks),
      completed: cleanBooleanMap(raw.completed),
      notes: cleanNotes(raw.notes),
      scraps: cleanScraps(raw.scraps)
    };
  }

  function loadPersonal() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);

      if (saved) {
        state.personal = cleanPersonal(
          JSON.parse(saved)
        );
      }
    } catch (err) {
      console.warn(
        "개인 학습 데이터를 읽지 못했습니다:",
        err
      );

      toast(
        "저장된 학습 데이터를 읽지 못했습니다. 백업을 확인하세요.",
        "error"
      );
    }
  }

  function savePersonal() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(state.personal)
      );
      return true;
    } catch (err) {
      console.error(
        "개인 학습 데이터 저장 실패:",
        err
      );

      toast(
        "브라우저 저장 공간이 부족하거나 저장이 차단되었습니다.",
        "error"
      );

      return false;
    }
  }

  function persistChange(update) {
    const snapshot = JSON.stringify(state.personal);
    update();

    if (!savePersonal()) {
      state.personal = JSON.parse(snapshot);
      return false;
    }

    updateStats();

    if (!$("my-study-view").hidden) {
      renderPersonal();
    }

    return true;
  }

  function toggleMap(mapName, id) {
    if (!id) return false;

    return persistChange(() => {
      if (state.personal[mapName][id]) {
        delete state.personal[mapName][id];
      } else {
        state.personal[mapName][id] = true;
      }
    });
  }

  function toggleBookmark(id) {
    if (toggleMap("bookmarks", id)) {
      renderArchive();
      refreshMaterialButtons();
    }
  }

  function toggleComplete(id) {
    if (toggleMap("completed", id)) {
      renderArchive();
      refreshMaterialButtons();
    }
  }

  function updateStats() {
    const set = (id, value) => {
      if ($(id)) $(id).textContent = String(value);
    };

    set("total-materials-count", state.archive.length);

    set(
      "completed-materials-count",
      Object.keys(state.personal.completed).filter(
        id => state.archive.some(item => item.id === id)
      ).length
    );

    set(
      "bookmarked-materials-count",
      Object.keys(state.personal.bookmarks).filter(
        id => state.archive.some(item => item.id === id)
      ).length
    );

    set(
      "my-completed-count",
      Object.keys(state.personal.completed).length
    );

    set(
      "my-bookmarks-count",
      Object.keys(state.personal.bookmarks).length
    );

    set(
      "my-notes-count",
      Object.keys(state.personal.notes).length
    );

    set(
      "my-scraps-count",
      Object.keys(state.personal.scraps).length
    );
  }

  /* =====================================================
     2. SHARED JSON DATA
  ===================================================== */

  async function readJson(url, forceFresh = false) {
    const path = forceFresh
      ? `${url}${url.includes("?") ? "&" : "?"}_refresh=${Date.now()}`
      : url;

    const response = await fetch(path, {
      cache: forceFresh ? "no-store" : "no-cache"
    });

    if (!response.ok) {
      throw new Error(`${url}: HTTP ${response.status}`);
    }

    return response.json();
  }

  function normalizeArchiveItem(item) {
    if (
      !isRecord(item) ||
      !nonempty(item.id) ||
      !nonempty(item.title)
    ) return null;

    return {
      ...item,
      id: item.id.trim(),
      title: item.title.trim(),
      subject: text(item.subject),
      type: text(item.type),
      year:
        Number.isInteger(Number(item.year)) &&
        item.year !== null &&
        item.year !== ""
          ? Number(item.year)
          : null,
      summary: text(item.summary),
      keywords: arrayStrings(item.keywords),
      relatedIds: arrayStrings(item.relatedIds),
      issues: arrayStrings(item.issues),
      holdings: arrayStrings(item.holdings),
      legalBases: arrayStrings(item.legalBases),
      examPoints: arrayStrings(item.examPoints),
      sources: Array.isArray(item.sources)
        ? item.sources.filter(isRecord)
        : [],
      theme: text(item.theme), category: text(item.category), subsection: text(item.subsection),
      chapter: item.chapter == null ? null : Number(item.chapter), chapterTitle: text(item.chapterTitle),
      facts: text(item.facts), examSignificance: text(item.examSignificance),
      verificationStatus: text(item.verificationStatus), verificationNote:text(item.verificationNote),
      yearLabel:text(item.yearLabel),
      answerOutline: Array.isArray(item.answerOutline)
        ? item.answerOutline.filter(isRecord)
        : [],
      answerGuide:isRecord(item.answerGuide)?item.answerGuide:null,
      examGuidance:isRecord(item.examGuidance)?item.examGuidance:null,
      examParts:Array.isArray(item.examParts)?item.examParts.filter(isRecord):[],
      examQualityAssessment:isRecord(item.examQualityAssessment)?item.examQualityAssessment:null,
      sampleAnswers:Array.isArray(item.sampleAnswers)?item.sampleAnswers.filter(isRecord):[],
      essaySolutions:Array.isArray(item.essaySolutions)?item.essaySolutions.filter(isRecord):[]
    };
  }

  function normalizeNewsItem(item) {
    if (
      !isRecord(item) ||
      !nonempty(item.id) ||
      !nonempty(item.title) ||
      !safeUrl(item.url)
    ) return null;

    return {
      id: item.id.trim(),
      title: item.title.trim(),
      url: safeUrl(item.url),
      summary: text(item.summary),
      source: text(item.source),
      sourceName: text(
        item.sourceName ||
        SOURCE_LABELS[item.source] ||
        item.source
      ),
      publishedAt:
        typeof item.publishedAt === "string"
          ? item.publishedAt
          : null,
      keywords: arrayStrings(item.keywords)
    };
  }

  async function loadArchive() {
    $("archive-loading").hidden = false;
    $("archive-error").hidden = true;

    try {
      const payload = await readJson(ARCHIVE_URL);

      if (
        !isRecord(payload) ||
        !Array.isArray(payload.items)
      ) {
        throw new Error(
          "archive.json의 items 배열이 없습니다."
        );
      }

      const seen = new Set();

      state.archive = payload.items
        .map(normalizeArchiveItem)
        .filter(item => {
          if (!item || seen.has(item.id)) return false;

          seen.add(item.id);
          return true;
        });

      state.studyReferences = Array.isArray(payload.studyReferences) ? payload.studyReferences.filter(isRecord) : [];
      state.irSyllabus = isRecord(payload.syllabus?.internationalPolitics) ? payload.syllabus.internationalPolitics : null;
      state.irTheoryHierarchy = Array.isArray(payload.irTheoryHierarchy) ? payload.irTheoryHierarchy.filter(isRecord) : [];
      state.examAnswerPatterns = Array.isArray(payload.examAnswerPatterns) ? payload.examAnswerPatterns.filter(isRecord) : [];
      state.examCoverage = isRecord(payload.examCoverage) ? payload.examCoverage : null;
      state.solutionCoverage = isRecord(payload.solutionCoverage) ? payload.solutionCoverage : null;
      state.examAnalyses = Array.isArray(payload.examAnalyses) ? payload.examAnalyses.filter(isRecord) : [];
      state.theoryComparisons = Array.isArray(payload.theoryComparisons) ? payload.theoryComparisons.filter(record =>
        isRecord(record) && Array.isArray(record.ids) && record.ids.length === 2
      ) : [];
      state.archiveLoaded = true;

      fillYearFilter();
      renderStudyNav();
      renderArchive();
      updateStats();
      renderPersonal();
      const direct=window.location.hash.match(/^#theory=([^&]+)/);
      if(direct){try{const id=decodeURIComponent(direct[1]);if(state.archive.some(x=>x.id===id))openMaterial(id);}catch{}}

    } catch (err) {
      console.error(
        "아카이브 불러오기 오류:",
        err
      );

      state.archiveLoaded = false;
      $("archive-error").hidden = false;

      $("archive-result-count").textContent =
        "자료를 불러올 수 없습니다.";

    } finally {
      $("archive-loading").hidden = true;
    }
  }

  async function loadNews({ manual = false } = {}) {
    const refreshButton = $("refresh-news-btn");
    const refreshStatus = $("news-refresh-status");

    const previousSignature = JSON.stringify({
      updatedAt: state.newsUpdatedAt,
      items: state.news
    });

    if (refreshButton && manual) {
      refreshButton.disabled = true;
    }

    if (refreshStatus && manual) {
      refreshStatus.textContent =
        "배포된 뉴스 확인 중...";
    }

    if (!state.newsLoaded) {
      $("news-loading").hidden = false;
    }

    $("news-error").hidden = true;

    try {
      const payload = await readJson(
        NEWS_URL,
        manual
      );

      if (
        !isRecord(payload) ||
        !Array.isArray(payload.items)
      ) {
        throw new Error(
          "news.json의 items 배열이 없습니다."
        );
      }

      const seen = new Set();

      state.news = payload.items
        .map(normalizeNewsItem)
        .filter(item => {
          if (!item || seen.has(item.id)) return false;

          seen.add(item.id);
          return true;
        });

      state.newsUpdatedAt = payload.updatedAt || null;
      state.newsLoaded = true;

      $("news-updated-at").textContent =
        state.newsUpdatedAt
          ? formatDate(state.newsUpdatedAt)
          : "아직 수집되지 않음";

      renderNews();
      renderPersonal();

      if (manual) {
        const latestSignature = JSON.stringify({
          updatedAt: state.newsUpdatedAt,
          items: state.news
        });

        const changed =
          previousSignature !== latestSignature;

        if (refreshStatus) {
          refreshStatus.textContent = changed
            ? "새로 배포된 뉴스 데이터를 불러왔습니다."
            : "현재 공개된 최신 데이터와 동일합니다.";
        }

        toast(
          changed
            ? "뉴스 목록을 갱신했습니다."
            : "새로 배포된 기사가 없습니다."
        );
      }

    } catch (err) {
      console.error("뉴스 불러오기 오류:", err);

      if (!state.newsLoaded) {
        $("news-error").hidden = false;

        $("news-result-count").textContent =
          "뉴스를 불러올 수 없습니다.";

        $("news-updated-at").textContent =
          "확인 불가";
      }

      if (manual) {
        if (refreshStatus) {
          refreshStatus.textContent =
            "다시 불러오지 못했습니다.";
        }

        toast(
          "뉴스 데이터 재조회에 실패했습니다.",
          "error"
        );
      }

    } finally {
      $("news-loading").hidden = true;

      if (refreshButton) {
        refreshButton.disabled = false;
      }
    }
  }

  function configureAdminActionsLink() {
    const link = $("admin-collect-link");
    if (!link) return;

    // Custom domains can specify owner/repository here.
    const CUSTOM_REPOSITORY = "";

    let repository = CUSTOM_REPOSITORY;

    if (
      !repository &&
      /^[a-z0-9-]+\.github\.io$/i.test(location.hostname)
    ) {
      const owner = location.hostname.split(".")[0];

      const name =
        location.pathname.split("/").filter(Boolean)[0] ||
        `${owner}.github.io`;

      repository = `${owner}/${name}`;
    }

    if (
      !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(repository)
    ) return;

    link.href =
      `https://github.com/${repository}/actions/workflows/update_news.yml`;

    link.hidden = false;
  }

  /* =====================================================
     3. NAVIGATION / FILTERING / CARDS
  ===================================================== */

  function switchView(view) {
    if (
      !["archive", "news", "my-study"].includes(view)
    ) return;

    const ids = {
      archive: "archive-view",
      news: "news-view",
      "my-study": "my-study-view"
    };

    for (const [key, id] of Object.entries(ids)) {
      $(id).hidden = key !== view;
    }

    document.querySelectorAll("[data-view]").forEach(btn => {
      const active = btn.dataset.view === view;

      btn.classList.toggle("active", active);

      if (active) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    $("mobile-nav").hidden = true;

    $("mobile-menu-btn").setAttribute(
      "aria-expanded",
      "false"
    );

    if (view === "my-study") {
      renderPersonal();
    }

    window.scrollTo({
      top: 0,
      behavior: "auto"
    });
  }

  function setPressedWithin(
    containerId,
    attribute,
    value
  ) {
    $(containerId)
      .querySelectorAll(`[${attribute}]`)
      .forEach(btn => {
        const key = attribute
          .replace(/^data-/, "")
          .replace(/-([a-z])/g, (_, c) => c.toUpperCase());

        const active = btn.dataset[key] === value;

        btn.classList.toggle("active", active);

        btn.setAttribute(
          "aria-pressed",
          String(active)
        );
      });
  }

  function fillYearFilter() {
    const selector = $("archive-year-filter");

    const years = [
      ...new Set(
        state.archive
          .map(item => item.year)
          .filter(Number.isInteger)
      )
    ].sort((a, b) => b - a);

    selector.replaceChildren(
      new Option("전체 연도", "all")
    );

    years.forEach(year => {
      selector.add(
        new Option(`${year}년`, String(year))
      );
    });

    if (
      !years.includes(Number(state.archiveFilter.year))
    ) {
      state.archiveFilter.year = "all";
    }

    selector.value = state.archiveFilter.year;
  }

  function searchableArchive(item) {
    return normalize([
      item.title,
      item.originalTitle,
      item.summary,
      item.content,
      item.subject,
      item.type,
      item.year,
      item.questionText,
      item.court, item.theme, item.category, item.chapterTitle, item.facts, item.examSignificance,
      ...item.keywords,
      ...item.issues,
      ...item.examPoints,
      ...item.holdings,
      ...item.legalBases
    ].join(" "));
  }


  const STUDY_BRANCHES = {
    "국제정치학":["국제정치이론","국제정치경제","외교사"],
    "국제법":["국제법","국제경제법"],
    "경제학":["미시경제학","거시경제학","국제경제학"],
    "학제통합논술":[]
  };
  function branchOf(item) {
    if(item.subject==="국제법" || item.subject==="국제경제법") return item.theme==="국제경제법"||item.subject==="국제경제법"?"국제경제법":"국제법";
    if(item.subject==="경제학") return item.category||"미시경제학";
    if(item.subject==="국제정치학") return item.category||"국제정치이론";
    return "";
  }
  function kindOf(item) {
    if(item.type==="exam") return "기출";
    if(item.type==="case") return "판례";
    if(item.type==="statute"||item.type==="treaty"||item.subsection==="조문")return "조문";
    return "이론";
  }
  function matchesStudyPath(item) {
    const p=state.studyPath;
    if(p.subject==="all")return p.section==="기출"?item.type==="exam":item.type!=="exam";
    if(p.subject==="국제법") {if(!["국제법","국제경제법"].includes(item.subject))return false;}
    else if(item.subject!==p.subject)return false;
    if(p.section==="기출")return item.type==="exam";
    if(p.section==="자료" && item.type==="exam")return false;
    if(p.branch!=="all"&&branchOf(item)!==p.branch)return false;
    if(p.kind!=="all"&&kindOf(item)!==p.kind)return false;
    if(state.chapterFilter!=="all"&&item.chapterTitle!==state.chapterFilter)return false;
    if(p.subject==="국제정치학" && state.irTopicFilter!=="all"){
      if(p.branch==="국제정치이론" && (item.theoryArea||"기타")!==state.irTopicFilter)return false;
      if(p.branch==="외교사" && (item.historyPeriod||"기타")!==state.irTopicFilter)return false;
    }
    return true;
  }
  function renderStudyNav() {
    const holder=$("subject-tabs");if(!holder)return;
    const p=state.studyPath;
    holder.className="study-navigation";
    holder.setAttribute("aria-label","과목별 학습자료 분류");
    const frag=document.createDocumentFragment();
    function menu(cls,field,options) {
      const row=el("div",cls);
      options.forEach(([value,label])=>{
        const active=p[field]===value;
        row.append(makeButton(label,"study-nav-button"+(active?" active":""),()=>{
          if(field==="subject" && value==="국제정치학"){window.location.assign("./theory-map.html");return;}
          if(field==="subject" && value==="경제학"){window.location.assign("./economics-guide.html");return;}
          if(field==="section" && value==="기출"){window.location.assign("./exam-library.html?subject="+encodeURIComponent(p.subject));return;}
          if(field==="section" && value==="자료" && p.subject==="국제정치학"){window.location.assign("./theory-map.html");return;}
          if(field==="section" && value==="자료" && p.subject==="경제학"){window.location.assign("./economics-guide.html");return;}
          p[field]=value;
          if(field==="subject"){p.section="all";p.branch="all";p.kind="all";}
          if(field==="section"){p.branch="all";p.kind="all";}
          if(field==="branch")p.kind="all";
          state.chapterFilter="all";
          state.irTopicFilter="all";
          state.archiveFilter.subject="all";state.archiveFilter.type="all";state.archiveFilter.year="all";
          $("archive-type-filter").value="all";$("archive-year-filter").value="all";
          renderStudyNav();renderArchive();
        },{pressed:active}));
      });
      frag.append(row);
    }
    menu("study-topnav","subject",[["all","전체"],["국제정치학","국제정치학"],["국제법","국제법"],["경제학","경제학"],["학제통합논술","학제통합논술"]]);
    if(p.subject!=="all"){
      menu("study-subnav","section",p.subject==="학제통합논술"?[["all","전체"],["기출","기출 · 연도별 문제지"]]:[["all","전체"],["자료","자료"],["기출","기출 · 연도별 문제·해설"]]);
      if(p.section==="자료" && p.subject!=="학제통합논술") {
        menu("study-branches","branch",[["all","전체 자료"],...STUDY_BRANCHES[p.subject].map(x=>[x,x])]);
        if(p.branch!=="all"&&p.subject==="국제법")menu("study-kinds","kind",[["all","전체"],["이론","이론"],["조문","조문"],["판례","판례"]]);
        if(p.branch!=="all"&&p.subject==="경제학")menu("study-kinds","kind",[["all","전체"],["이론","이론"]]);
      }
    }
    if(p.subject==="국제정치학" && p.section==="자료" && p.branch!=="all"){
      const bar=el("div","study-tools");
      const label=el("label","","단원 ");
      const select=el("select");select.add(new Option("전체 단원","all"));
      const key=p.branch==="외교사"?"historyPeriod":"theoryArea";
      const records=state.archive.filter(x=>x.subject==="국제정치학"&&x.category===p.branch);
      const options=[...new Set(records.map(x=>x[key]||"기타"))].sort((a,b)=>a.localeCompare(b,"ko"));
      options.forEach(x=>select.add(new Option(x,x)));
      if(!options.includes(state.irTopicFilter))state.irTopicFilter="all";
      select.value=state.irTopicFilter;
      select.addEventListener("change",()=>{state.irTopicFilter=select.value;renderArchive();});
      label.append(select);bar.append(label);
      bar.append(makeButton(state.irBooksExpanded?"참고 교재 목록 닫기":"참고 교재·검증 현황","study-reference-button",()=>{
        state.irBooksExpanded=!state.irBooksExpanded;
        renderStudyNav();renderStudyReferences();
      }));
      frag.append(bar);
    }
    if(p.subject==="국제법"&&p.section==="자료"&&(p.kind==="판례"||p.kind==="all")){
      const tools=el("div","study-tools");
      const label=el("label","","단원 ");
      const select=el("select");select.add(new Option("전체 단원","all"));
      const cases=state.archive.filter(x=>x.type==="case"&&(p.branch==="all"||branchOf(x)===p.branch));
      const chapters=[...new Set(cases.map(x=>x.chapterTitle).filter(Boolean))].sort((a,b)=>(cases.find(x=>x.chapterTitle===a)?.chapter||999)-(cases.find(x=>x.chapterTitle===b)?.chapter||999));
      chapters.forEach(x=>select.add(new Option(x,x)));
      select.value=state.chapterFilter;select.addEventListener("change",()=>{state.chapterFilter=select.value;renderArchive();});
      label.append(select);tools.append(label);
      tools.append(makeButton("＋ 판례 추가","study-add-case",()=>{
        $("gen-type").value="case";changeGeneratorType();$("gen-subject").value="국제법";openDialog("json-generator-dialog");
      }));
      frag.append(tools);
    }
    const path=el("p","study-breadcrumb",[p.subject==="all"?"전체":p.subject,p.section,p.branch,p.kind].filter(x=>x!=="all").join(" / "));
    frag.append(path);holder.replaceChildren(frag);
  }

  function filteredArchive() {
    const f = state.archiveFilter;

    const items = state.archive.filter(item =>
      matchesStudyPath(item) &&
      (f.subject === "all" || item.subject === f.subject) &&

      (f.type === "all" ||
        item.type === f.type) &&

      (f.year === "all" ||
        String(item.year) === f.year) &&

      (!f.query ||
        searchableArchive(item).includes(
          normalize(f.query)
        ))
    );

    items.sort((a, b) => {
      if (f.sort === "title") {
        return a.title.localeCompare(b.title, "ko");
      }

      const diff =
        (a.year ?? 0) - (b.year ?? 0);

      return (
        (f.sort === "oldest" ? diff : -diff) ||
        a.title.localeCompare(b.title, "ko")
      );
    });

    return items;
  }

  function renderArchive() {
    if (!state.archiveLoaded) return;

    const items = filteredArchive();
    const parent = $("archive-list");
    const fragment = document.createDocumentFragment();

    const treeMode=state.studyPath.subject==="국제정치학" && state.studyPath.section==="자료" && state.studyPath.branch==="국제정치이론";
    if(treeMode) fragment.append(renderIRTheoryTree(items));
    else {
      let previousYear=null;
      items.forEach(item => {
        if((state.studyPath.section==="기출"||state.studyPath.subject==="학제통합논술")&&previousYear!==item.year){previousYear=item.year;fragment.append(el("h3","study-year-heading",item.year?item.year+"년도 기출문제":"연도 미상"));}
        fragment.append(createArchiveCard(item));
      });
    }

    parent.replaceChildren(fragment);
    renderTheoryComparisonPanel();
    renderStudyReferences();
    renderIrSyllabus();
    renderExamMethodPanel();
    renderExamAnalysisPanel();
    renderExamSolutionCoverage();

    $("archive-empty").hidden = items.length > 0;

    $("archive-result-count").textContent =
      `${items.length}개 자료 / 전체 ${state.archive.length}개`;
  }


  function renderIRTheoryTree(items) {
    const root=el("section","ir-theory-tree");
    root.setAttribute("aria-label","국제정치이론 계층형 학습목차");
    const header=el("div","ir-tree-header");
    header.append(el("h2","","국제정치이론 · 학자별 전체 목차"));
    header.append(el("p","","현실주의 · 자유주의 · 구성주의를 중심으로 분파 → 학자 → 원전 순서로 정리했습니다. 각 제목을 누르면 상세 설명으로 이동합니다. 외교정책결정과 범패러다임 연구는 별도로 분류했습니다."));
    root.append(header);
    const allowed=new Set(items.map(x=>x.id));
    let hasItems=false;
    (state.irTheoryHierarchy||[]).forEach(group=>{
      const branches=(group.branches||[]).map(b=>({
        name:b.name,
        entries:(b.ids||[]).filter(id=>allowed.has(id)).map(id=>state.archive.find(x=>x.id===id)).filter(Boolean)
      })).filter(b=>b.entries.length);
      if(!branches.length)return;
      hasItems=true;
      const block=el("section","ir-tree-major");
      const h=el("h3","ir-tree-major-name",group.name);
      block.append(h);
      const grid=el("div","ir-tree-branches");
      branches.forEach(branch=>{
        const holder=el("section","ir-tree-branch");
        holder.append(el("h4","",branch.name));
        const ul=el("ul","ir-tree-list");
        branch.entries.forEach(item=>{
          const li=el("li","ir-tree-entry");
          const a=el("a","ir-tree-link",item.title+" ("+item.author+")");
          a.href="#theory="+encodeURIComponent(item.id);
          a.addEventListener("click",event=>{
            event.preventDefault();
            if(window.history?.replaceState)window.history.replaceState(null,"",a.href);
            openMaterial(item.id);
          });
          li.append(a);
          if(item.originalTitle){
            const work=el("small","ir-tree-work",item.year+" · "+item.originalTitle);
            li.append(work);
          }
          const buttons=el("div","ir-tree-actions");
          const selected=state.selectedTheories.includes(item.id);
          buttons.append(makeButton(selected?"☑ 비교 선택됨":"□ 비교 선택", "ir-tree-compare"+(selected?" active":""),()=>toggleTheoryComparison(item.id),{pressed:selected,title:"두 학설의 검증된 비교표 보기"}));
          li.append(buttons);
          ul.append(li);
        });
        holder.append(ul);grid.append(holder);
      });
      block.append(grid);root.append(block);
    });
    if(!hasItems)root.append(el("p","ir-tree-empty","현재 검색조건에 맞는 이론이 없습니다. 검색어·단원필터를 조정하세요."));
    root.append(el("p","ir-tree-disclaimer","※ 계열 구분은 학습 편의를 위한 분류입니다. 한 연구가 복수 패러다임과 관련될 수 있으며, 각 저작의 학술적 위치와 인용 가능 범위는 상세 화면에서 확인하세요."));
    return root;
  }

  function appendIRFullExplanation(container,item){
    if(item.subject!=="국제정치학"||item.category!=="국제정치이론"||item.type!=="concept")return;
    const intro=item.essayIntroduction;
    if(isRecord(intro)&&intro.text){
      const introBlock=el("section","ir-essay-intro");
      introBlock.append(el("h3","",intro.title||"논술형 서론 작성 예시"));
      introBlock.append(el("p","ir-essay-intro-text",intro.text));
      introBlock.append(el("p","ir-essay-intro-disclaimer","※ 출처에 근거하여 작성한 수험용 서론 예시이며 학자 자신의 직접 인용이나 공식 모범답안은 아닙니다."));
      if(intro.verifiedBasis){
        const notes=el("details","ir-essay-intro-basis");
        notes.append(el("summary","","원전 확인·서론 구성의 근거"));
        notes.append(el("p","",intro.verifiedBasis));
        introBlock.append(notes);
      }
      container.append(introBlock);
    }
    if(Array.isArray(item.detailSections)){
      const section=el("section","ir-full-detail");
      section.append(el("h3","","학설의 상세 설명"));
      item.detailSections.forEach(part=>{
        if(!part.heading||!part.text)return;
        const subsection=el("section","ir-detail-section");
        subsection.append(el("h4","",part.heading),el("p","",part.text));
        section.append(subsection);
      });
      container.append(section);
    }
  }

  function createArchiveCard(item) {
    const card = el("article", "archive-card");

    const header = el(
      "div",
      "archive-card-header"
    );

    header.append(
      el(
        "span",
        "material-category",
        `${item.subject} · ${item.type==="case"?branchOf(item)+" · 판례":(TYPE_LABELS[item.type]||item.type)}`
      )
    );

    if (item.year !== null) {
      header.append(
        el("span", "card-meta", `${item.yearLabel || item.year}년`)
      );
    }

    if(item.verified===false)header.append(el("span","study-verify",item.type==="exam"?"원문 대조 필요":"검증 필요"));
    if(item.type==="exam"&&item.sourceVerification)header.append(el("span","exam-original-confirmed","기존 문제지 배점 확인 기록"));
    if(item.type==="exam"&&item.examQualityAssessment?.unresolvedQuestionTextCount>0){
      header.append(el("span","study-verify","원문 확인 필요 "+item.examQualityAssessment.unresolvedQuestionTextCount+"개"));
    }
    if(item.type==="exam"&&item.essaySolutions?.length)header.append(el("span","exam-solution-complete","서술형 해설 "+item.essaySolutions.length+"개"));
    if(item.type==="exam"&&!item.essaySolutions?.length)header.append(el("span","exam-solution-pending","상세 해설 미작성"));
    if(item.subject==="국제정치학"&&item.type==="concept"&&item.relatedIds?.some(id=>id.startsWith("ir-exam-"))){
      const n=item.relatedIds.filter(id=>id.startsWith("ir-exam-")).length;
      header.append(el("span","exam-linked-count","연결 기출 "+n+"건"));
    }
    const heading = el(
      "h3",
      "archive-card-title"
    );

    heading.append(
      makeButton(
        item.title,
        "",
        () => openMaterial(item.id)
      )
    );

    const summary = el(
      "p",
      "archive-card-summary",
      item.summary
    );

    const tags = el(
      "div",
      "archive-keywords"
    );

    item.keywords.slice(0, 4).forEach(keyword => {
      tags.append(
        el("span", "keyword", keyword)
      );
    });

    const footer = el(
      "div",
      "archive-card-footer"
    );

    const open = makeButton(
      "상세 보기",
      "card-open-button",
      () => openMaterial(item.id)
    );

    const actions = el(
      "div",
      "archive-card-actions"
    );

    const bookmark =
      !!state.personal.bookmarks[item.id];

    const completed =
      !!state.personal.completed[item.id];

    actions.append(
      makeButton(
        bookmark ? "★" : "☆",
        "bookmark-btn" + (bookmark ? " active" : ""),
        () => toggleBookmark(item.id),
        {
          pressed: bookmark,
          title: "중요 자료 표시"
        }
      ),

      makeButton(
        completed ? "✓ 완료" : "✓",
        "complete-btn" + (completed ? " active" : ""),
        () => toggleComplete(item.id),
        {
          pressed: completed,
          title: "암기 완료 표시"
        }
      )
    );

    if (item.subject === "국제정치학" && item.type === "concept" && item.category !== "외교사") {
      const selected = state.selectedTheories.includes(item.id);
      actions.prepend(makeButton(
        selected ? "☑ 비교 선택" : "□ 비교 선택",
        "compare-select-button" + (selected ? " active" : ""),
        () => toggleTheoryComparison(item.id),
        {pressed: selected, title:"두 이론을 선택해 비교"}
      ));
    }

    footer.append(open, actions);

    card.append(
      header,
      heading,
      summary,
      tags,
      footer
    );

    return card;
  }


  function toggleTheoryComparison(id) {
    const item=state.archive.find(x=>x.id===id);
    if(!item || item.subject!=="국제정치학" || item.category==="외교사" || item.type!=="concept") return;
    if(state.selectedTheories.includes(id)){
      state.selectedTheories=state.selectedTheories.filter(x=>x!==id);
    } else {
      if(state.selectedTheories.length >= 2) {
        toast("한 번에 두 이론만 비교할 수 있습니다. 먼저 기존 선택을 해제하세요.", "warning");
        return;
      }
      state.selectedTheories.push(id);
    }
    renderArchive();
    if(state.selectedTheories.length===2) {
      const panel=$("theory-comparison-panel");
      if(panel)panel.scrollIntoView({behavior:"smooth",block:"start"});
    }
  }

  function addComparisonText(parent,tag,content,cssClass="") {
    const node=el(tag,cssClass,content);
    parent.append(node);
    return node;
  }

  function addComparisonSources(holder,sources) {
    if(!Array.isArray(sources)||!sources.length)return;
    const ul=el("ul","comparison-source-list");
    sources.forEach(record=>{
      const url=safeUrl(record?.url);
      if(!url)return;
      const li=el("li");
      const a=el("a","",record.label||"출처");
      a.href=url;a.target="_blank";a.rel="noopener noreferrer";
      li.append(a);ul.append(li);
    });
    holder.append(ul);
  }

  function renderTheoryComparisonPanel() {
    const list=$("archive-list");
    if(!list)return;
    let panel=$("theory-comparison-panel");
    if(!panel){
      panel=el("section","theory-comparison-panel");
      panel.id="theory-comparison-panel";
      panel.setAttribute("aria-label","이론 비교");
      list.parentNode.insertBefore(panel,list);
    }
    panel.replaceChildren();

    const path=state.studyPath;
    const active=(path.subject==="국제정치학" && path.section!=="기출" && path.branch!=="외교사");
    panel.hidden=!active;
    if(!active)return;
    const heading=el("div","theory-compare-heading");
    addComparisonText(heading,"h3","두 이론 비교");
    const selectionCount=state.selectedTheories.length;
    addComparisonText(heading,"span",selectionCount+"/2 선택됨","theory-compare-count");
    heading.append(makeButton("선택 초기화","theory-clear-selection",()=>{
      state.selectedTheories=[];
      renderArchive();
    }));
    panel.append(heading);
    addComparisonText(panel,"p","이론 카드의 ‘비교 선택’을 눌러 두 개를 고르세요. 검증된 비교 해설이 없는 조합은 원전별 요약만 병렬 표시하며 공통점·차이점을 임의로 만들어내지 않습니다.","theory-compare-help");
    if(selectionCount===0)return;
    const chosen=state.selectedTheories.map(id=>state.archive.find(x=>x.id===id)).filter(Boolean);
    const selectedBox=el("div","theory-selected-chips");
    chosen.forEach(item=>selectedBox.append(makeButton("× "+item.title,"theory-chip",()=>toggleTheoryComparison(item.id))));
    panel.append(selectedBox);
    if(chosen.length!==2)return;
    const match=state.theoryComparisons.find(x=>x.ids.includes(chosen[0].id)&&x.ids.includes(chosen[1].id));
    const details=el("div","theory-comparison-details");
    if(match) {
      addComparisonText(details,"h4",match.title);
      addComparisonText(details,"p",match.status||"학술자료에 근거한 비교","theory-comparison-status");
      addComparisonText(details,"h5","공통점");
      const commonList=el("ol","theory-common-list");
      (match.common||[]).forEach(entry=>{
        const li=el("li");
        addComparisonText(li,"strong",entry.point||"");
        if(entry.basis)addComparisonText(li,"p",entry.basis,"theory-evidence");
        if(entry.type)addComparisonText(li,"small",entry.type,"theory-evidence-label");
        commonList.append(li);
      });
      details.append(commonList);
      addComparisonText(details,"h5","차이점");
      const wrapper=el("div","theory-table-scroll");
      const table=el("table","theory-diff-table");
      const thead=el("thead");const headerRow=el("tr");
      ["쟁점",chosen[0].title,chosen[1].title].forEach(value=>headerRow.append(el("th","",value)));
      thead.append(headerRow);table.append(thead);
      const tbody=el("tbody");
      const flipped=chosen[0].id!==match.ids[0];
      (match.differences||[]).forEach(row=>{
        const tr=el("tr");
        tr.append(el("th","",row.dimension||""));
        tr.append(el("td","",flipped?row.right:row.left));
        tr.append(el("td","",flipped?row.left:row.right));
        tbody.append(tr);
      });
      table.append(tbody);wrapper.append(table);details.append(wrapper);
      if(match.examNote){
        addComparisonText(details,"h5","외교관후보자시험 답안 활용");
        addComparisonText(details,"p",match.examNote,"theory-exam-note");
      }
      addComparisonText(details,"h5","비교 해설의 근거 문헌");
      addComparisonSources(details,match.sources);
    } else {
      addComparisonText(details,"p","해당 두 이론의 직접 비교를 검증한 자료가 아직 등록되지 않았습니다. 아래에는 각각 검증한 이론 설명만 표시합니다. 비교 결론은 작성하지 않았습니다.","theory-comparison-unverified");
      const columns=el("div","theory-summary-columns");
      chosen.forEach(item=>{
        const card=el("article","theory-summary-card");
        addComparisonText(card,"h5",item.title);
        if(item.author)addComparisonText(card,"p","대표 학자: "+item.author);
        if(item.originalTitle)addComparisonText(card,"p","원전: "+item.originalTitle);
        if(item.summary)addComparisonText(card,"p",item.summary);
        addComparisonSources(card,item.sources);
        columns.append(card);
      });
      details.append(columns);
    }
    panel.append(details);
  }



  function renderIrSyllabus() {
    const list=$("archive-list");if(!list)return;
    let panel=$("ir-syllabus-panel");
    if(!panel) {
      panel=el("section","ir-syllabus-panel");
      panel.id="ir-syllabus-panel";
      panel.setAttribute("aria-label","국제정치학 단원별 논술형 학습 안내");
      list.parentNode.insertBefore(panel,list);
    }
    panel.replaceChildren();
    const path=state.studyPath;
    const active=path.subject==="국제정치학" && path.section==="자료" && path.branch!=="all";
    panel.hidden=!active;
    if(!active || !state.irSyllabus)return;
    const heading=el("div","ir-syllabus-header");
    heading.append(el("h3","","기출 연계 학습 목차 · "+path.branch));
    heading.append(makeButton(state.irSyllabusExpanded?"학습목차 접기":"학습목차 펼치기","study-reference-button",()=>{
      state.irSyllabusExpanded=!state.irSyllabusExpanded;
      renderIrSyllabus();
    }));
    panel.append(heading);
    panel.append(el("p","ir-syllabus-notice",
      "확인 가능한 학술원전·정부 기록과 공개 교재 목차를 기반으로 한 답안 학습순서입니다. 지정 기본서 본문의 직접 전사나 공식 수험 채점기준은 아닙니다."));
    if(!state.irSyllabusExpanded)return;
    const selected=(state.irSyllabus.units||[]).find(x=>x.key===path.branch);
    if(!selected)return;
    const listItems=el("div","ir-syllabus-units");
    (selected.units||[]).forEach(unit=>{
      const section=el("article","ir-syllabus-unit");
      section.append(el("h4","",unit.name||""));
      const themes=el("p","ir-syllabus-keywords","핵심 논점: "+(unit.includes||[]).join(" · "));
      section.append(themes,el("p","ir-syllabus-focus","답안 작성: "+(unit.focus||"")));
      listItems.append(section);
    });
    panel.append(listItems);
    if(state.irSyllabus.limitations)panel.append(el("p","ir-syllabus-limitation",state.irSyllabus.limitations));
  }

  function renderStudyReferences(){
    const list=$("archive-list");if(!list)return;
    let panel=$("study-references-panel");
    if(!panel){
      panel=el("section","study-references-panel");panel.id="study-references-panel";
      panel.setAttribute("aria-label","국제정치학 참고 교재 및 검증 범위");
      list.parentNode.insertBefore(panel,list);
    }
    panel.replaceChildren();
    const path=state.studyPath;
    panel.hidden=!(state.irBooksExpanded && path.subject==="국제정치학" && path.section==="자료");
    if(panel.hidden)return;
    panel.append(el("h3","","참고 교재·공식 서지 확인 현황"));
    panel.append(el("p","study-reference-notice","아래는 공개 출판사·도서관 서지 및 목차에서 확인된 범위입니다. 교재 원문 전체를 확인했다는 뜻이 아니며, 개별 이론의 원문은 해당 학술논문·원전 출처를 별도로 확인하세요."));
    const table=el("table","study-reference-table");
    const thead=el("thead");const tr=el("tr");
    ["교재 / 저자","판본","공개 자료 확인 범위"].forEach(x=>tr.append(el("th","",x)));
    thead.append(tr);table.append(thead);
    const tbody=el("tbody");
    state.studyReferences.forEach(ref=>{
      const row=el("tr");const name=el("td");
      const url=safeUrl(ref.url);
      if(url){const link=el("a","",ref.title+" / "+ref.author);link.href=url;link.target="_blank";link.rel="noopener noreferrer";name.append(link);}
      else name.textContent=ref.title+" / "+ref.author;
      row.append(name,el("td","",ref.edition||"판본 미상"),el("td","",ref.verifiedScope||"출판 정보 미확인"));
      tbody.append(row);
    });
    const unknown=el("tr");
    unknown.append(el("td","","핵심국제정치학 / 윤정진"),el("td","","판본 확인 필요"),el("td","","해당 정보는 정확히 확인되지 않습니다. 신뢰할 수 있는 출판사·서지 자료 확인 필요."));
    tbody.append(unknown);table.append(tbody);
    const scroll=el("div","study-reference-scroll");scroll.append(table);panel.append(scroll);
  }

  function filteredNews() {
    const f = state.newsFilter;

    const items = state.news.filter(item =>
      (f.source === "all" ||
        item.source === f.source) &&

      (!f.query ||
        normalize([
          item.title,
          item.summary,
          item.sourceName,
          ...item.keywords
        ].join(" ")).includes(
          normalize(f.query)
        ))
    );

    items.sort((a, b) => {
      const diff =
        millis(a.publishedAt) - millis(b.publishedAt);

      return (
        (f.sort === "oldest" ? diff : -diff) ||
        a.title.localeCompare(b.title, "ko")
      );
    });

    return items;
  }

  function createNewsCard(item) {
    const article = el("article", "news-card");

    const content = el(
      "div",
      "news-card-content"
    );

    const meta = el(
      "div",
      "news-card-meta"
    );

    const source = el(
      "span",
      "news-source",
      item.sourceName ||
      SOURCE_LABELS[item.source] ||
      "출처 미상"
    );

    source.dataset.source = item.source;

    const date = el(
      "time",
      "",
      formatDate(item.publishedAt)
    );

    if (item.publishedAt) {
      date.dateTime = item.publishedAt;
    }

    meta.append(source, date);

    const heading = el(
      "h3",
      "news-card-title"
    );

    const anchor = el(
      "a",
      "",
      item.title
    );

    anchor.href = item.url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";

    heading.append(anchor);

    content.append(
      meta,
      heading,
      el(
        "p",
        "news-card-summary",
        item.summary
      )
    );

    const actions = el(
      "div",
      "news-card-actions"
    );

    const saved =
      !!state.personal.scraps[item.id];

    actions.append(
      makeButton(
        saved ? "★ 스크랩됨" : "☆ 스크랩",
        "scrap-btn" + (saved ? " active" : ""),
        () => toggleScrap(item),
        { pressed: saved }
      )
    );

    const link = el(
      "a",
      "news-original-link",
      "원문 보기 ↗"
    );

    link.href = item.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";

    actions.append(link);
    article.append(content, actions);

    return article;
  }

  function renderNews() {
    if (!state.newsLoaded) return;

    const items = filteredNews();
    const fragment = document.createDocumentFragment();

    items.forEach(item => {
      fragment.append(createNewsCard(item));
    });

    $("news-list").replaceChildren(fragment);

    $("news-empty").hidden =
      items.length > 0;

    $("news-result-count").textContent =
      `${items.length}개 연구자료 / 전체 ${state.news.length}개`;
  }

  function toggleScrap(item) {
    if (persistChange(() => {
      if (state.personal.scraps[item.id]) {
        delete state.personal.scraps[item.id];
      } else {
        state.personal.scraps[item.id] = {
          id: item.id,
          title: item.title,
          summary: item.summary,
          url: item.url,
          source: item.source,
          sourceName: item.sourceName,
          publishedAt: item.publishedAt,
          savedAt: new Date().toISOString()
        };
      }
    })) {
      renderNews();
    }
  }

  /* =====================================================
     4. MATERIAL DETAIL / MEMOS
  ===================================================== */

  function appendTextSection(
    container,
    heading,
    content
  ) {
    if (!nonempty(content)) return;

    container.append(
      el("h3", "", heading),
      el("p", "", content)
    );
  }

  function appendListSection(
    container,
    heading,
    list
  ) {
    if (!Array.isArray(list) || !list.length) {
      return;
    }

    container.append(
      el("h3", "", heading)
    );

    const ul = el("ul");

    list.forEach(value => {
      ul.append(
        el("li", "", value)
      );
    });

    container.append(ul);
  }

  function appendSources(container, sources) {
    if (!sources.length) return;

    container.append(
      el("h3", "", "근거 및 공식 출처")
    );

    const list = el("ul");

    sources.forEach(source => {
      const href = safeUrl(source.url);
      if (!href) return;

      const li = el("li");

      const a = el(
        "a",
        "",
        source.label || href
      );

      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      li.append(a);
      list.append(li);
    });

    container.append(list);
  }

  function appendExamOutline(container, outline) {
    if (!outline.length) return;

    container.append(
      el("h3", "", "배점별 답안 목차")
    );

    const table = el("table");
    const head = el("thead");
    const hr = el("tr");

    ["목차", "배점", "내용"].forEach(label => {
      hr.append(el("th", "", label));
    });

    head.append(hr);

    const body = el("tbody");

    outline.forEach(entry => {
      const tr = el("tr");

      [
        entry.heading,
        entry.points ?? "-",
        entry.body
      ].forEach(value => {
        tr.append(el("td", "", value));
      });

      body.append(tr);
    });

    table.append(head, body);
    container.append(table);
  }




  function renderExamSolutionCoverage(){
    const list=$("archive-list");if(!list)return;
    let panel=$("exam-solution-coverage");
    if(!panel){panel=el("section","exam-solution-coverage");panel.id="exam-solution-coverage";list.parentNode.insertBefore(panel,list);}
    panel.replaceChildren();
    const p=state.studyPath;
    const visible=p.section==="기출"&&["국제정치학","국제법","경제학","학제통합논술"].includes(p.subject);
    panel.hidden=!visible;if(!visible)return;
    const records=state.archive.filter(x=>x.type==="exam"&&x.subject===p.subject);
    const completed=records.filter(x=>x.essaySolutions?.length===x.examParts?.length && x.essaySolutions?.length>0).length;
    const div=el("div","exam-coverage-stats");
    div.append(el("strong","",p.subject+" 상세 해설 "+completed+" / "+records.length+"개"));
    div.append(el("p","", "소문항별 서술형 해설이 있는 문항에만 ‘서술형 해설’ 표시가 붙습니다. 표시가 없는 문제는 아직 간략한 답안 목차만 제공합니다."));
    panel.append(div);
  }

  function renderExamAnalysisPanel(){
    const root=$("archive-list");if(!root)return;
    let panel=$("exam-analyses-panel");
    if(!panel){panel=el("section","exam-analyses-panel");panel.id="exam-analyses-panel";root.parentNode.insertBefore(panel,root);}
    panel.replaceChildren();
    const p=state.studyPath;
    const isCore=["국제정치학","국제법","경제학"].includes(p.subject);
    const show=isCore&&p.section==="기출";
    panel.hidden=!show;if(!show)return;
    const data=state.examAnalyses.find(x=>x.subject===p.subject);
    if(!data)return;
    panel.append(el("h3","",p.subject+" 기출의 반복 논점과 답안 작성법"));
    panel.append(el("p","exam-analysis-scope",data.scope||""));
    for(const t of (data.themes||[])){
      const card=el("details","exam-analysis-theme");
      card.append(el("summary","",t.name+" · "+(t.years||"")));
      card.append(el("p","",t.method||""));
      if(Array.isArray(t.examples)){
        const list=el("ul");
        t.examples.forEach(x=>list.append(el("li","",x)));
        card.append(list);
      }
      panel.append(card);
    }
    panel.append(el("p","answer-guide-caution","위 반복 논점 분석은 2020~2026년 사용자 제공 원본 문제지를 바탕으로 한 학습용 분류이며, 다음 시험의 출제나 공식 채점기준을 예측한 것이 아닙니다."));
  }

  function renderExamMethodPanel(){
    const list=$("archive-list");if(!list)return;
    let panel=$("exam-method-panel");
    if(!panel){panel=el("section","exam-method-panel");panel.id="exam-method-panel";list.parentNode.insertBefore(panel,list);}
    panel.replaceChildren();
    const p=state.studyPath;
    const show=p.subject==="국제정치학" && p.section==="기출";
    panel.hidden=!show;if(!show)return;
    panel.append(el("h3","","국제정치학 논술형 기출 분석 기준"));
    const official=document.createElement("a");
    official.href="https://gongmuwon.gosi.kr/oprut/EvmArDescriptionPrblmLst.do";
    official.target="_blank";official.rel="noopener noreferrer";
    official.className="exam-official-index-link";official.textContent="인사혁신처 공식 연도별 제2차시험 문제지 목록 열기";
    panel.append(official);
    panel.append(el("p","exam-method-notice","공식 채점기준이 공개되지 않은 경우 배점별 목차와 서술 배분은 수험용 예시로만 제시합니다. 각 연도의 모든 문항을 검증한 것처럼 표시하지 않습니다."));
    const templates=el("div","exam-pattern-list");
    state.examAnswerPatterns.forEach(pattern=>{
      const card=el("details","exam-pattern-card");
      card.append(el("summary","",pattern.name+" · "+pattern.verb));
      card.append(el("p","",pattern.method));
      card.append(el("small","",pattern.typical));
      templates.append(card);
    });
    panel.append(templates);
    if(state.examCoverage){
      const coverage=el("details","exam-coverage-status");
      coverage.append(el("summary","","연도별 문제 확인·미확인 현황"));
      [...(state.examCoverage.verified||[]),...(state.examCoverage.partial||[])]
        .sort((a,b)=>b.year-a.year).forEach(record=>{
          coverage.append(el("p","exam-coverage-row",record.year+"년 · "+record.status));
        });
      coverage.append(el("p","exam-coverage-unknown",state.examCoverage.notChecked||""));
      if(state.examCoverage.officialPortalAccess)coverage.append(el("p","exam-coverage-unknown",state.examCoverage.officialPortalAccess));
      panel.append(coverage);
    }
  }

  function appendAnswerGuide(container, guide) {
    if(!guide || !Array.isArray(guide.steps))return;
    const panel=el("section","answer-writing-guide");
    panel.append(el("h3","","논술형 답안에 쓰는 법"));
    panel.append(el("p","answer-guide-caution",guide.status||"수험용 예시"));
    if(guide.model)panel.append(el("p","",guide.model));
    const ordered=el("ol","answer-guide-steps");
    guide.steps.forEach(entry=>{
      const li=el("li");
      li.append(el("strong","",entry.heading||""),el("p","",entry.body||""));
      ordered.append(li);
    });
    panel.append(ordered);
    if(Array.isArray(guide.pointAllocationExamples)){
      const box=el("details","answer-guide-points");
      box.append(el("summary","","배점별 권장 서술 비중(예시)"));
      guide.pointAllocationExamples.forEach(x=>{
        const block=el("div","answer-points-block");
        block.append(el("h4","",x.points+"점짜리 소문항"));
        const ul=el("ul");(x.sections||[]).forEach(y=>ul.append(el("li","",y)));
        block.append(ul);box.append(block);
      });
      panel.append(box);
    }
    if(guide.notes)panel.append(el("p","answer-guide-caution",guide.notes));
    container.append(panel);
  }

  function appendExamGuidance(container,item){
    if(!item.examGuidance && !item.sampleAnswers?.length)return;
    const panel=el("section","exam-answer-guide");
    panel.append(el("h3","","기출문제 요구 분석·서술 가이드"));
    if(item.examGuidance?.editorNote)panel.append(el("p","answer-guide-caution",item.examGuidance.editorNote));
    if(Array.isArray(item.examGuidance?.parts)){
      item.examGuidance.parts.forEach((part,i)=>{
        const div=el("div","exam-part-analysis");
        div.append(el("h4","",(i+1)+") "+(part.points==null?"배점 미확인":part.points+"점")+" · "+(part.pattern||"서술")));
        div.append(el("p","",part.task||""));
        const ul=el("ol");
        (part.outline||[]).forEach(line=>ul.append(el("li","",line)));
        div.append(ul);panel.append(div);
      });
    }
    if(item.sampleAnswers?.length){
      const samples=el("section","exam-sample-answers");
      samples.append(el("h4","","답안지 문단 예시 (출제기관 정답 아님)"));
      item.sampleAnswers.forEach(ans=>{
        const details=el("details","exam-answer-sample");
        details.append(el("summary","",ans.part+"번 소문항: "+ans.heading));
        (ans.paragraphs||[]).forEach(par=>details.append(el("p","",par)));
        if(ans.evidenceNote)details.append(el("p","answer-guide-caution",ans.evidenceNote));
        samples.append(details);
      });
      panel.append(samples);
    }
    container.append(panel);
  }




  function appendExamGraph(container, spec) {
    if(!spec || !Array.isArray(spec.lines) || !spec.lines.length)return;
    const NS="http://www.w3.org/2000/svg";
    const drawing=(tag,attrs,textValue)=>{
      const node=document.createElementNS(NS,tag);
      Object.entries(attrs||{}).forEach(([key,value])=>node.setAttribute(key,String(value)));
      if(textValue!==undefined)node.textContent=String(textValue);
      return node;
    };
    const lines=spec.lines.filter(series=>Array.isArray(series.points)&&series.points.length>=2).map(series=>({
      label:String(series.label||"곡선"),
      points:series.points.map(pair=>[Number(pair[0]),Number(pair[1])]).filter(pair=>pair.every(Number.isFinite))
    })).filter(series=>series.points.length>=2);
    if(!lines.length)return;
    const marks=(Array.isArray(spec.points)?spec.points:[]).map(mark=>({
      x:Number(mark.x),y:Number(mark.y),label:String(mark.label||"")
    })).filter(mark=>Number.isFinite(mark.x)&&Number.isFinite(mark.y));
    const coords=lines.flatMap(series=>series.points).concat(marks.map(p=>[p.x,p.y]));
    let x0=Math.min(...coords.map(p=>p[0])),x1=Math.max(...coords.map(p=>p[0]));
    let y0=Math.min(...coords.map(p=>p[1])),y1=Math.max(...coords.map(p=>p[1]));
    if(x0===x1){x0-=1;x1+=1;}if(y0===y1){y0-=1;y1+=1;}
    const xm=(x1-x0)*.05, ym=(y1-y0)*.09;x0-=xm;x1+=xm;y0-=ym;y1+=ym;
    const W=680,H=348,l=70,r=28,t=25,b=61;
    const scaleX=x=>l+(x-x0)/(x1-x0)*(W-l-r);
    const scaleY=y=>H-b-(y-y0)/(y1-y0)*(H-t-b);
    const figure=el("figure","exam-figure");
    const figTitle=el("figcaption","exam-figure-title",String(spec.title||"경제학 그래프"));
    figure.append(figTitle);
    const svg=drawing("svg",{viewBox:"0 0 "+W+" "+H,role:"img","aria-label":String(spec.title||"경제학 분석 그래프")});
    const font={fill:"#52667d","font-size":"12","font-family":"system-ui, sans-serif"};
    const fmt=n=>Number(n).toLocaleString("ko-KR",{maximumFractionDigits:2});
    for(let i=0;i<=4;i++){
      const yy=y0+(y1-y0)*i/4, py=scaleY(yy);
      svg.append(drawing("line",{x1:l,x2:W-r,y1:py,y2:py,stroke:"#e6eaf0","stroke-width":1}));
      svg.append(drawing("text",{x:l-9,y:py+4,"text-anchor":"end",...font},fmt(yy)));
    }
    for(let i=0;i<=5;i++){
      const xx=x0+(x1-x0)*i/5,px=scaleX(xx);
      svg.append(drawing("text",{x:px,y:H-b+23,"text-anchor":"middle",...font},fmt(xx)));
    }
    svg.append(drawing("line",{x1:l,x2:W-r,y1:H-b,y2:H-b,stroke:"#66778b","stroke-width":"1.4"}));
    svg.append(drawing("line",{x1:l,x2:l,y1:t,y2:H-b,stroke:"#66778b","stroke-width":"1.4"}));
    svg.append(drawing("text",{x:(W+l-r)/2,y:H-10,"text-anchor":"middle",...font,"font-size":13},String(spec.xLabel||"x")));
    svg.append(drawing("text",{x:17,y:(H-b+t)/2,transform:"rotate(-90 17 "+((H-b+t)/2)+")","text-anchor":"middle",...font,"font-size":13},String(spec.yLabel||"y")));
    const colors=["#2677a2","#b66c33","#56875a","#9859a7","#bd525e"];
    lines.forEach((series,index)=>{
      const pts=series.points.map(pair=>scaleX(pair[0]).toFixed(1)+","+scaleY(pair[1]).toFixed(1)).join(" ");
      svg.append(drawing("polyline",{points:pts,fill:"none",stroke:colors[index%colors.length],"stroke-width":2.6,"stroke-linecap":"round","stroke-linejoin":"round"}));
    });
    marks.forEach(mark=>{
      const px=scaleX(mark.x),py=scaleY(mark.y);
      svg.append(drawing("circle",{cx:px,cy:py,r:4.5,fill:"#27394c",stroke:"#fff","stroke-width":1.5}));
      svg.append(drawing("text",{x:Math.min(W-9,px+9),y:Math.max(t+13,py-8),...font,"font-size":12,"font-weight":600},mark.label.slice(0,42)));
    });
    figure.append(svg);
    const legend=el("div","exam-figure-legend");
    lines.forEach((series,index)=>{
      const item=el("span","exam-figure-legend-item");
      const swatch=el("i","exam-figure-swatch");
      swatch.style.backgroundColor=colors[index%colors.length];
      item.append(swatch,document.createTextNode(series.label));legend.append(item);
    });
    figure.append(legend);
    if(spec.note)figure.append(el("p","exam-figure-note",String(spec.note)));
    container.append(figure);
  }

  // Format archived prose like a written exam script without editing source text.
  // Roman numbered section lead-ins become their own headings; narrative remains intact.
  function appendExamScriptParagraph(container, value){
    const raw=String(value??"").trim();
    if(!raw)return;
    const matched=raw.match(/^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\.)\s+(.{2,65}?)\.\s+([\s\S]+)$/u);
    let body=raw;
    const romanOnly=!matched?raw.match(/^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\.)\s+([\s\S]+)$/u):null;
    if(matched){
      const section=el("h5","exam-script-section-heading",matched[1]+" "+matched[2]);
      container.append(section);
      body=matched[3];
    }else if(romanOnly){
      body=romanOnly[2];
    }
    const p=el("p",matched?"exam-script-section-body":romanOnly?"exam-script-numbered-body":"exam-script-paragraph");
    if(romanOnly)p.append(el("strong","exam-script-roman-number",romanOnly[1]+" "));
    const chunks=body.split(/(\*\*[^*]+\*\*)/g);
    chunks.forEach(chunk=>{
      if(chunk.startsWith("**")&&chunk.endsWith("**")&&chunk.length>4){
        p.append(el("strong","",chunk.slice(2,-2)));
      }else{
        p.append(document.createTextNode(chunk));
      }
    });
    container.append(p);
  }

  function appendVerifiedEssaySolutions(container,item){
    if(item.type!=="exam"||!Array.isArray(item.essaySolutions)||!item.essaySolutions.length)return;
    const block=el("section","verified-exam-essay");
    block.dataset.depth=item.essaySolutions.every(a=>a.revisionGrade==="심화 개정")?"deep":"standard";
    const h=el("div","verified-essay-header");
    h.append(el("h3","","소문항별 서술형 해설"));
    h.append(el("span","verified-essay-progress","해설 "+item.essaySolutions.length+" / "+(item.examParts?.length||item.essaySolutions.length)+" 소문항"));
    block.append(h);
    const pending=(item.examParts||[]).filter(p=>/원본 PDF|원문 확인 필요|미확인|확인 필요/.test(text(p.task))).length;
    const supplementLinks={
      "law-exam-2026-q1": ["./international-law-2026-primary-sources.html","2026 국제법 조약법·국가책임 원전 대조"],
      "law-exam-2026-q2": ["./international-law-2026-primary-sources.html","2026 국제법 외교공관·ICJ 판례 원전 대조"],
      "law-exam-2026-q3": ["./international-law-2026-primary-sources.html","2026 국제법 우주법 조문 대조"],
      "econ-exam-2026-q1": ["./economics-2026-q1-effort.html","임금·노력·최저임금 심화 보충자료"],
      "econ-exam-2026-q2": ["./economics-2026-q2-seigniorage.html","화폐주조차익·인플레이션 조세 그래프 보충자료"],
      "econ-exam-2026-q3": ["./economics-2026-q3-portfolio.html","포트폴리오 밸런스·신축가격 통화모형 보충자료"]
    };
    if(supplementLinks[item.id]){
      const [href,label]=supplementLinks[item.id];
      const note=el("p","exam-revision-stamp");
      const link=el("a","",label);
      link.href=href;link.target="_blank";link.rel="noopener noreferrer";
      note.append("별도 보충 해설: ",link);
      block.append(note);
    }
    block.append(el("p","answer-guide-caution",pending?("이 기출의 "+pending+"개 소문항은 원문 질문이 미확인입니다. 해설은 학습용 초안으로 사용하고 공식 원문과 대조해야 합니다. 아래 하위 목차 배점은 공식 채점기준이 아닙니다."):"소문항 설명은 등록된 문제 요약이며 원문 전재가 아닐 수 있습니다. 기출 해설은 독립 작성한 학습용 답안으로, 공식 채점기준이나 출제기관 모범답안이 아닙니다. 목차 배점은 편집상 제안입니다."));
    const revised=item.essaySolutions.filter(a=>a.revisionGrade==="심화 개정").length;
    block.append(el("p","exam-revision-flag",revised===item.essaySolutions.length?"심화 개정: 소문항별 핵심 개념·논증·사안 적용을 확장한 학습용 해설":revised?"일부 소문항 심화 개정 ("+revised+"/"+item.essaySolutions.length+")":"기존 답안: 심화 개정 이전 분량 — 목차와 근거는 유지되지만 논증 보강이 필요합니다."));
    item.essaySolutions.forEach((answer,i)=>{
      const article=el("article","verified-essay-part");
      const qpart=Array.isArray(item.examParts)?item.examParts[i]:null;
      const qtask=text(qpart?.task);
      const unresolved=/원본 PDF|원문 확인 필요|미확인|확인 필요/.test(qtask);
      if(unresolved){
        article.append(el("p","answer-guide-caution","⚠ 원문 미확인: 이 소문항의 문제문장·수치·제시문을 현재 페이지에서 확인할 수 없습니다. 아래 해설은 주제별 학습용 초안이며 문제 조건에 대한 완전한 정답으로 간주할 수 없습니다."));
        if(qpart?.studyTask)article.append(el("p","exam-revision-stamp","해설에 근거해 재구성한 연습 논제(기출 원문 아님): "+qpart.studyTask));
      }else if(qtask){
        article.append(el("p","exam-revision-stamp","등록된 소문항 요약: "+qtask));
      }
      if(Array.isArray(answer.outline)&&answer.outline.length){
        const pts=answer.outline.map(line=>{const m=String(line).match(/(\\d+)점/);return m?Number(m[1]):null;});
        if(pts.every(Number.isFinite)&&pts.reduce((a,b)=>a+b,0)!==Number(answer.points)){
          article.append(el("p","answer-guide-caution","목차별 제안 점수와 소문항 총점이 일치하지 않을 수 있으니 원문 배점과 대조해야 합니다."));
        }
      }
      const heading=el("h4","",(answer.part||i+1)+") "+(answer.points??"배점 미확인")+"점 — "+(answer.heading||"해설"));
      article.append(heading);
      if(answer.revisionGrade==="심화 개정")article.append(el("p","exam-revision-stamp","심화 해설 · 근거 및 반론·사안포섭 보강"));
      if(answer.sourceReview?.verifiedIssues?.length){
        const provenance=el("details","exam-evidence-review");
        provenance.append(el("summary","","1차 원전 확인 범위 ("+answer.sourceReview.verifiedIssues.length+"개 논점)"));
        const details=el("ul");
        answer.sourceReview.verifiedIssues.forEach(meaning=>details.append(el("li","",meaning)));
        provenance.append(details);
        if(answer.sourceReview.scopeLimit)provenance.append(el("p","",answer.sourceReview.scopeLimit));
        article.append(provenance);
      }
      if(answer.calculationAudit?.verifiedIdentity){
        const calc=el("details","exam-evidence-review");
        calc.append(el("summary","","계산식·항등식 검산 기록"));
        if(answer.calculationAudit.inputs)calc.append(el("p","","사용한 함수: "+answer.calculationAudit.inputs));
        if(answer.calculationAudit.derived)calc.append(el("p","","검산 결과: "+answer.calculationAudit.derived));
        if(answer.calculationAudit.solution)calc.append(el("p","","검산 결과: "+answer.calculationAudit.solution));
        if(answer.calculationAudit.limitation)calc.append(el("p","","검산 범위의 한계: "+answer.calculationAudit.limitation));
        article.append(calc);
      }
      if(Array.isArray(answer.outline)&&answer.outline.length){
        const list=el("ol","verified-essay-outline");
        answer.outline.forEach(line=>list.append(el("li","",line)));
        article.append(list);
      }
      const content=el("div","verified-essay-prose");
      const paragraphs=Array.isArray(answer.paragraphs)?answer.paragraphs:[];
      const isRoman=par=>/^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\.\s+/.test(String(par));
      const firstSection=paragraphs.findIndex(isRoman);
      const sectionCount=paragraphs.filter(isRoman).length;
      // An introductory recap followed by multiple Roman-numbered sections is
      // editorial duplication, not extra examinable argument. Preserve it in a fold.
      if(firstSection>0 && sectionCount>=2){
        const recap=el("details","exam-script-recap");
        recap.append(el("summary","","핵심 요약 보기 (상세 답안과 중복되는 부분)"));
        const recapBody=el("div","exam-script-recap-body");
        paragraphs.slice(0,firstSection).forEach(par=>appendExamScriptParagraph(recapBody,par));
        recap.append(recapBody);
        article.append(recap);
        paragraphs.slice(firstSection).forEach(par=>appendExamScriptParagraph(content,par));
      }else{
        paragraphs.forEach(par=>appendExamScriptParagraph(content,par));
      }
      article.append(content);
      if(Array.isArray(answer.graphs))answer.graphs.forEach(graph=>appendExamGraph(article,graph));
      if(answer.notes)article.append(el("p","answer-guide-caution",answer.notes));
      if(Array.isArray(answer.sources)&&answer.sources.length){
        const detail=el("details","verified-essay-sources");
        detail.append(el("summary","","해당 소문항의 근거 자료"));
        const list=el("ul");
        answer.sources.forEach(source=>{
          const uri=safeUrl(source.url);
          if(!uri)return;
          const li=el("li"),a=el("a","",source.label||"근거 자료");
          a.href=uri;a.rel="noopener noreferrer";a.target="_blank";li.append(a);list.append(li);
        });
        detail.append(list);article.append(detail);
      }
      block.append(article);
    });
    container.append(block);
  }

  function appendExamWritingFramework(container,item){
    const w=item.examWriting;
    if(!w || item.type!=="concept" || item.subject!=="국제정치학")return;
    const section=el("section","exam-writing-framework");
    section.append(el("h3","","이론의 논술형 적용 구조"));
    section.append(el("p","answer-guide-caution",w.evidenceStatus||"자료 확인 범위를 검토하세요."));
    const rows=[
      ["핵심 명제",w.proposition],["전제",w.premise],["인과기제",w.causalMechanism],
      ["조건부 예측",w.prediction],["설명 범위·한계",w.limitations],
      ["답안 작성 순서",w.examUse]
    ];
    const dl=el("dl","exam-writing-rows");
    rows.forEach(([label,content])=>{
      if(!content)return;
      dl.append(el("dt","",label),el("dd","",content));
    });
    section.append(dl);
    const quote=el("div","exam-original-quote");
    quote.append(el("h4","","원전 원문 확인"));
    if(w.originalQuote){
      const block=el("blockquote","",w.originalQuote);
      quote.append(block);
    }else{
      quote.append(el("p","answer-guide-caution","해당 문구의 원전 원문은 정확히 확인되지 않습니다. 인용문을 임의로 작성하지 않았습니다."));
    }
    if(w.quoteProvenance)quote.append(el("p","exam-quote-provenance",w.quoteProvenance));
    section.append(quote);
    container.append(section);
  }


  function appendDetailedCaseStudy(container, item) {
    const detail=item.caseDetails;
    if(item.type!=="case" || !isRecord(detail))return;
    const section=el("section","case-detailed-study");
    section.append(el("h3","case-detailed-title","판례 심화 학습"));
    section.append(el("p","case-detailed-disclaimer",detail.verificationDisclaimer||
      "추가 해설은 판결문 전수검증이 완료되지 않은 학습용 요약입니다."));
    if(detail.requiresVerification) {
      section.append(el("p","case-detailed-warning",
        "사건번호·재판기관·판결 주문 등 확인이 더 필요한 항목입니다. 판시가 확정된 사실처럼 인용하지 마세요."));
    }
    const narrative=el("div","case-detailed-narrative");
    [
      ["사건 배경과 사실관계의 이해",detail.detailedBackground],
      ["판단구조와 법리 연결",detail.judicialReasoning],
      ["시험 답안에 적용하는 방식",detail.answerApplication],
      ["혼동하기 쉬운 논점",detail.commonPitfall]
    ].forEach(([heading,value])=>{
      if(!value)return;
      const card=el("div","case-detailed-piece");
      card.append(el("h4","",heading),el("p","",value));
      narrative.append(card);
    });
    section.append(narrative);
    const steps=Array.isArray(detail.caseStages)?detail.caseStages:[];
    if(steps.length){
      const fold=el("details","case-detailed-steps");
      fold.append(el("summary","","사건의 이해: 단계별 정리"));
      const list=el("ol","case-detailed-timeline");
      steps.forEach(stage=>{
        if(!isRecord(stage))return;
        const li=el("li");
        li.append(el("strong","",text(stage["단계"]||"단계")),el("p","",text(stage["내용"]||"")));
        list.append(li);
      });
      fold.append(list);
      section.append(fold);
    }
    const holdings=Array.isArray(detail.coreHoldings)?detail.coreHoldings:[];
    if(holdings.length){
      const fold=el("details","case-detailed-holdings");
      fold.append(el("summary","","추가 학습용 핵심 판시 정리"));
      const list=el("ul");
      holdings.forEach(h=>list.append(el("li","",h)));
      fold.append(list);section.append(fold);
    }
    const references=Array.isArray(detail.visualReferences)?detail.visualReferences:[];
    if(references.length){
      const fold=el("details","case-detailed-media");
      fold.append(el("summary","","관련 지도·사진 탐색 링크 (원본 자료 아님)"));
      fold.append(el("p","case-detailed-caveat",
        "외부 페이지를 여는 탐색용 링크로, 실제 판례 사진이나 지도의 정확성·재사용 권한이 확인된 것은 아닙니다."));
      const ul=el("ul");
      references.forEach(ref=>{
        if(!isRecord(ref))return;
        const url=safeUrl(ref.url);
        if(!url)return;
        const li=el("li");
        const a=el("a","",text(ref["제목"]||"외부 자료 링크"));
        a.href=url;a.target="_blank";a.rel="noopener noreferrer";
        li.append(a);
        if(ref["검증상태"])li.append(el("span","case-media-status"," — "+text(ref["검증상태"])));
        ul.append(li);
      });
      fold.append(ul);section.append(fold);
    }
    const check=el("details","case-detailed-verification");
    check.append(el("summary","","출처 및 검증 상태 확인"));
    if(detail.sourceStatus)check.append(el("p","", "첨부 패키지의 검증 상태: "+detail.sourceStatus));
    if(detail.sourceNote)check.append(el("p","", "추가 확인사항: "+detail.sourceNote));
    check.append(el("p","case-detailed-caveat","위 표시는 첨부 자료의 작성 상태를 옮긴 것으로, 이 홈페이지에서 판결문 원문을 새로 대조했다는 의미가 아닙니다."));
    section.append(check);
    container.append(section);
  }

  function openMaterial(id) {
    const item = state.archive.find(
      record => record.id === id
    );

    if (!item) {
      toast(
        "해당 자료를 찾을 수 없습니다.",
        "error"
      );
      return;
    }

    state.activeMaterialId = id;

    const isIRTheory=item.subject==="국제정치학" && item.category==="국제정치이론" && item.type==="concept";
    $("material-dialog-title").textContent = isIRTheory ? item.title+" ("+item.author+")" : item.title;

    $("material-dialog-category").textContent =
      `${item.subject} · ${TYPE_LABELS[item.type] || item.type}`;

    const meta = $("material-dialog-meta");
    meta.replaceChildren();

    [
      item.year !== null
        ? `${item.year}년`
        : "",
      item.court || "",
      item.questionNumber || "",
      item.totalPoints != null
        ? `${item.totalPoints}점`
        : ""
    ]
      .filter(Boolean)
      .forEach(value => {
        meta.append(
          el("span", "", value)
        );
      });

    const area = $("material-dialog-content");
    area.replaceChildren();

    if (item.summary && !isIRTheory) {
      appendTextSection(
        area,
        "개요",
        item.summary
      );
    }
    if(isIRTheory)appendIRFullExplanation(area,item);

    if (item.originalTitle && !isIRTheory) {
      appendTextSection(
        area,
        item.type==="case"?"공식 사건명":"원전·영문 자료명",
        item.originalTitle
      );
    }

    if (item.questionText) {
      appendTextSection(
        area,
        item.type==="exam"?"문항 요구 및 원본 안내":"문제 원문",
        item.questionText
      );
    }

    if (item.content) {
      appendTextSection(
        area,
        isIRTheory?"원전 근거·학설과 학술적 한계":"상세 설명",
        item.content
      );
    }

    if(item.chapterTitle)appendTextSection(area,"단원",(item.chapter?"제"+item.chapter+"장 ":"")+item.chapterTitle);
    if(item.facts)appendTextSection(area,"사실관계",item.facts);
    appendListSection(
      area,
      "핵심 쟁점",
      item.issues
    );

    appendListSection(
      area,
      "판시 요지",
      item.holdings
    );

    appendListSection(
      area,
      "법적 근거",
      item.legalBases
    );

    appendListSection(
      area,
      "답안 작성 핵심 논점",
      item.examPoints
    );

    if(item.examSignificance)appendTextSection(area,"수험적 의의",item.examSignificance);
    appendDetailedCaseStudy(area,item);
    appendExamOutline(
      area,
      item.answerOutline
    );
    if(item.subject==="국제정치학")appendExamWritingFramework(area,item);
    appendAnswerGuide(area,item.answerGuide);
    if(item.type==="exam"){
      appendVerifiedEssaySolutions(area,item);
      appendExamGuidance(area,item);
    }

    if (item.relatedIds.length) {
      const related = item.relatedIds
        .map(x =>
          state.archive.find(y => y.id === x)
        )
        .filter(Boolean);

      if (related.length) {
        const title=related.some(record=>record.type==="exam")?"관련 기출·이론 연결":"관련 학습 자료";
        area.append(el("h3","",title));
        if(item.subject==="국제정치학")area.append(el("p","exam-link-disclaimer","연결은 학습을 위한 논점 매핑이며 출제기관의 공식 채점기준이나 정답 이론의 지정은 아닙니다."));
        related.forEach(record => {
          const label=record.type==="exam"
            ? record.year+"년 "+(record.questionNumber||"")+" · "+record.title+(record.totalPoints?" ["+record.totalPoints+"점]":"")
            : record.title;
          area.append(
            makeButton(
              label,
              "secondary-button related-study-button",
              () => openMaterial(record.id)
            )
          );
        });
      }
    }

    if(item.type==="exam"&&item.sourceVerification){
      appendTextSection(area,"원본 PDF 검증 정보",item.sourceVerification+"\n원본 파일: "+(item.originalFile||"파일명 확인 필요")+(item.originalPdfHosted===false?"\n※ 현재 GitHub Pages에서 원본 PDF를 직접 내려받을 수는 없습니다. 첨부 ZIP에 원본이 보관되어 있습니다.":""));
      if(Array.isArray(item.examParts)&&item.examParts.length){
        appendListSection(area,"등록된 소문항 배점 및 문제 요약(원문 검증과 별개)",item.examParts.map((part,i)=>(i+1)+") "+(part.points==null?"미확인":part.points+"점")+": "+(part.task||"문항 원문 참조")));
      }
      if(item.examQualityAssessment?.unresolvedQuestionTextCount>0){
        area.append(el("p","status-warning","⚠ 이 문제의 소문항 "+item.examQualityAssessment.unresolvedQuestionTextCount+"개는 원문 질문 문구의 재확인이 필요합니다. 기존 PDF 배점 확인 기록이 개별 논증·계산·법적 근거의 검증을 뜻하지는 않습니다."));
      }
    }
    if(item.subject==="국제정치학"){
      if(item.theoryArea) appendTextSection(area,"이론 분류",item.theoryArea);
      if(item.historyPeriod) appendTextSection(area,"외교사 시기",item.historyPeriod);
      if(Array.isArray(item.bookConnections)&&item.bookConnections.length)
        appendTextSection(area,"연계 교재(공개 목차 기준)",item.bookConnections.join(" / ")+"\n※ 해당 교재 본문에서 이 설명을 직접 발췌한 것은 아닙니다.");
    }
    appendSources(
      area,
      item.sources
    );

    if (item.verified === false) {
      area.append(
        el(
          "p",
          "status-warning",
          "※ 공식 원문과 개별 대조가 완료되지 않은 초안입니다. "+(item.verificationStatus||"검증 필요")+(item.verificationNote?" / "+item.verificationNote:"")
        )
      );
    }

    $("material-memo").value =
      state.personal.notes[id] || "";

    $("memo-save-status").textContent = "";

    refreshMaterialButtons();
    openDialog("material-dialog");
  }

  function refreshMaterialButtons() {
    const id = state.activeMaterialId;
    if (!id) return;

    const bookmark =
      !!state.personal.bookmarks[id];

    const complete =
      !!state.personal.completed[id];

    $("material-bookmark-btn").textContent =
      bookmark
        ? "★ 중요 자료 해제"
        : "☆ 중요 자료";

    $("material-complete-btn").textContent =
      complete
        ? "✓ 암기 완료 해제"
        : "✓ 암기 완료";

    $("material-bookmark-btn").setAttribute(
      "aria-pressed",
      String(bookmark)
    );

    $("material-complete-btn").setAttribute(
      "aria-pressed",
      String(complete)
    );
  }

  function saveMemo() {
    const id = state.activeMaterialId;
    if (!id) return;

    const memo = $("material-memo").value;

    if (memo.length > MAX_NOTE_LENGTH) {
      toast(
        `메모는 최대 ${MAX_NOTE_LENGTH}자까지 저장할 수 있습니다.`,
        "error"
      );
      return;
    }

    if (persistChange(() => {
      if (memo.trim()) {
        state.personal.notes[id] = memo;
      } else {
        delete state.personal.notes[id];
      }
    })) {
      $("memo-save-status").textContent =
        "저장되었습니다.";

      toast(
        "단권화 메모를 저장했습니다."
      );
    }
  }

  /* =====================================================
     5. PERSONAL STUDY DASHBOARD
  ===================================================== */

  function switchPersonalTab(tab) {
    if (
      ![
        "bookmarks",
        "completed",
        "notes",
        "scraps"
      ].includes(tab)
    ) return;

    state.personalTab = tab;

    document
      .querySelectorAll("[data-personal-tab]")
      .forEach(btn => {
        const active =
          btn.dataset.personalTab === tab;

        btn.classList.toggle(
          "active",
          active
        );

        btn.setAttribute(
          "aria-pressed",
          String(active)
        );
      });

    renderPersonal();
  }

  function renderPersonal() {
    const parent = $("personal-content");
    const tab = state.personalTab;
    const fragment = document.createDocumentFragment();

    let count = 0;

    if (tab === "scraps") {
      const records = Object.values(
        state.personal.scraps
      ).sort(
        (a, b) =>
          millis(b.savedAt) - millis(a.savedAt)
      );

      records.forEach(item => {
        fragment.append(
          createNewsCard(item)
        );
      });

      count = records.length;

    } else {
      const collection =
        tab === "bookmarks"
          ? state.personal.bookmarks
          : tab === "completed"
            ? state.personal.completed
            : state.personal.notes;

      const ids = Object.keys(collection);
      const grid = el("div", "archive-grid");

      ids.forEach(id => {
        const item = state.archive.find(
          record => record.id === id
        );

        if (item) {
          grid.append(
            createArchiveCard(item)
          );
        } else {
          const note = el(
            "article",
            "personal-item"
          );

          note.append(
            el("h3", "", id),
            el(
              "p",
              "",
              "현재 공개 아카이브에서 찾을 수 없는 자료입니다."
            )
          );

          if (tab === "notes") {
            note.append(
              el(
                "p",
                "",
                state.personal.notes[id]
              )
            );
          }

          note.append(
            makeButton(
              "이 기록 삭제",
              "secondary-button",
              () => {
                confirmAction(
                  "공개 아카이브에서 찾을 수 없는 이 개인 기록을 삭제할까요?",
                  () => {
                    if (persistChange(() => {
                      delete state.personal[tab][id];
                    })) {
                      renderPersonal();
                    }
                  }
                );
              }
            )
          );

          grid.append(note);
        }
      });

      fragment.append(grid);
      count = ids.length;
    }

    parent.replaceChildren(fragment);

    $("personal-empty").hidden =
      count > 0;

    updateStats();
  }

  /* =====================================================
     6. EXPORT / IMPORT / RESET
  ===================================================== */

  function downloadJson(payload, filename) {
    const blob = new Blob(
      [JSON.stringify(payload, null, 2) + "\n"],
      {
        type: "application/json;charset=utf-8"
      }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.append(link);
    link.click();
    link.remove();

    setTimeout(
      () => URL.revokeObjectURL(url),
      1000
    );
  }

  function exportPersonal() {
    const date = new Date()
      .toISOString()
      .slice(0, 10);

    downloadJson(
      {
        ...state.personal,
        exportedAt: new Date().toISOString()
      },
      `diplomat-study-backup-${date}.json`
    );

    toast(
      "학습 데이터 백업 파일을 만들었습니다."
    );
  }

  async function importPersonalFile(file) {
    if (!file) return;

    if (file.size > MAX_IMPORT_BYTES) {
      toast(
        "백업 파일은 5MB 이하여야 합니다.",
        "error"
      );
      return;
    }

    let incoming;

    try {
      incoming = cleanPersonal(
        JSON.parse(await file.text())
      );
    } catch (err) {
      toast(
        "올바른 백업 JSON이 아닙니다: " +
        err.message,
        "error"
      );
      return;
    }

    confirmAction(
      "가져온 백업으로 현재 기기의 학습 기록 전체를 대체합니다. 계속할까요?",
      () => {
        const previous = state.personal;
        state.personal = incoming;

        if (!savePersonal()) {
          state.personal = previous;
          return;
        }

        renderArchive();
        renderNews();
        renderPersonal();
        updateStats();
        refreshMaterialButtons();

        toast(
          "백업 데이터를 복원했습니다."
        );
      }
    );
  }

  function resetPersonal() {
    confirmAction(
      "이 브라우저의 모든 암기 기록, 북마크, 메모, 뉴스 스크랩을 삭제합니다. 삭제 전 백업을 권장합니다. 계속할까요?",
      () => {
        const previous = state.personal;

        state.personal = {
          version: STORAGE_VERSION,
          bookmarks: {},
          completed: {},
          notes: {},
          scraps: {}
        };

        if (!savePersonal()) {
          state.personal = previous;
          return;
        }

        $("material-memo").value = "";

        renderArchive();
        renderNews();
        renderPersonal();
        updateStats();
        refreshMaterialButtons();

        closeDialog("settings-dialog");

        toast(
          "개인 학습 데이터를 초기화했습니다."
        );
      }
    );
  }

  /* =====================================================
     7. JSON GENERATOR
  ===================================================== */

  function value(id) {
    return $(id).value.trim();
  }


  function enableCasePaste() {
    const form=$("json-generator-form");if(!form||$("case-paste-box"))return;
    const section=el("section","case-paste-section");
    const heading=el("h3","","판례 원고 한번에 붙여넣기");
    const help=el("p","","다른 채팅에서 만든 '사건명: ... 핵심쟁점: ...' 형식의 원고를 붙여넣고 자동 분류하세요. 분류 결과를 확인한 뒤 JSON을 생성합니다.");
    const input=document.createElement("textarea");
    input.id="case-paste-box";input.rows=9;input.placeholder="사건명: ...\n영문 사건명: ...\n연도: ...\n테마: 국제법\n단원: ...\n\n핵심쟁점:\n- ...\n\n사실관계:\n...";
    const parse=makeButton("원고 자동 분류","study-add-case",()=>{
      const source=input.value.trim();if(!source){toast("원고를 입력해 주세요.","warning");return;}
      const fields={};let key="";
      const aliases={"사건명":"title","영문 사건명":"original","영문사건명":"original","연도":"year","재판기관":"court","테마":"theme","단원":"chapter",
        "핵심쟁점":"issues","핵심 쟁점":"issues","사실관계":"facts","법리 및 판시":"holdings","법리 및 판시요지":"holdings",
        "수험적 의의":"exam","관련조문":"legal","관련 조문":"legal","키워드":"keywords","공식출처":"source","공식 출처":"source","검증상태":"verification"};
      for(const line of source.split(/\r?\n/)){
        const m=/^\s*([^:：]{2,18})\s*[:：]\s*(.*)$/.exec(line);
        if(m&&aliases[m[1].trim()]){key=aliases[m[1].trim()];fields[key]=[m[2].trim()];}
        else if(key){fields[key].push(line.trim());}
      }
      const txt=k=>(fields[k]||[]).join("\n").trim();
      const items=k=>txt(k).split(/\n/).map(x=>x.replace(/^[-•*]\s*/,"").trim()).filter(Boolean).join("\n");
      const set=(id,v)=>{if($(id)&&v)$(id).value=v;};
      set("gen-type","case");changeGeneratorType();
      set("gen-subject","국제법");set("gen-title",txt("title"));set("gen-original-title",txt("original"));
      set("gen-year",(txt("year").match(/\d{4}/)||[])[0]||"");set("gen-court",txt("court"));
      set("gen-issues",items("issues"));set("gen-content",txt("facts"));set("gen-holdings",items("holdings"));
      set("gen-exam-points",txt("exam"));set("gen-legal-bases",items("legal"));
      set("gen-keywords",txt("keywords").replace(/\n/g,", "));
      set("gen-source-url",(txt("source").match(/https?:\/\/[^\s]+/)||[])[0]||"");
      set("case-theme",txt("theme")||"국제법");set("case-chapter",txt("chapter"));
      set("case-facts",txt("facts"));set("case-exam-significance",txt("exam"));
      if($("gen-id")&&!$("gen-id").value.trim()){
        const n=Date.now().toString(36);$("gen-id").value="case-"+n;
      }
      toast("원고 항목을 입력칸으로 분류했습니다. 내용을 검토하세요.");
    });
    section.append(heading,help,input,parse);
    const themeLabel=el("label","","판례 테마");
    const theme=document.createElement("select");theme.id="case-theme";
    ["국제법","국제경제법"].forEach(x=>theme.add(new Option(x,x)));themeLabel.append(theme);
    const chapterLabel=el("label","","단원");
    const chapter=document.createElement("input");chapter.id="case-chapter";chapter.placeholder="예: 제1장 국제법의 법원";chapterLabel.append(chapter);
    const factsLabel=el("label","","사실관계");
    const facts=document.createElement("textarea");facts.id="case-facts";facts.rows=5;factsLabel.append(facts);
    const examLabel=el("label","","수험적 의의");
    const exam=document.createElement("textarea");exam.id="case-exam-significance";exam.rows=4;examLabel.append(exam);
    section.append(themeLabel,chapterLabel,factsLabel,examLabel);
    form.prepend(section);
    const exportBtn=makeButton("기존 판례와 합친 archive.json 다운로드","secondary-button",()=>{
      try {
        const e=JSON.parse($("generated-json").value);
        const items=[...state.archive.filter(x=>x.id!==e.id),e];
        downloadJson({schemaVersion:1,updatedAt:new Date().toISOString().slice(0,10),items},"archive.json");
        toast("기존 자료를 포함한 통합 archive.json 파일을 내려받았습니다.");
      }catch{toast("먼저 JSON을 생성해 주세요.","warning");}
    });
    const output=$("generator-output-section");if(output)output.append(exportBtn);
  }

  function generateJson(event) {
    event.preventDefault();

    const type = value("gen-type");
    const id = value("gen-id");

    if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
      toast(
        "ID에는 영문, 숫자, 하이픈, 밑줄만 사용할 수 있습니다.",
        "error"
      );
      return;
    }

    if (
      state.archive.some(item => item.id === id)
    ) {
      toast(
        "이미 사용 중인 ID입니다.",
        "error"
      );
      return;
    }

    const rawYear = value("gen-year");

    const year = rawYear
      ? Number(rawYear)
      : null;

    const sourceName =
      value("gen-source-label");

    const sourceAddress =
      value("gen-source-url");

    if (
      sourceAddress &&
      !safeUrl(sourceAddress)
    ) {
      toast(
        "출처 주소는 http 또는 https URL이어야 합니다.",
        "error"
      );
      return;
    }

    const entry = {
      id,
      type,
      subject: value("gen-subject"),
      title: value("gen-title"),
      year,
      keywords: csv(value("gen-keywords")),
      summary: value("gen-summary"),
      content: value("gen-content"),
      issues: lines(value("gen-issues")),
      examPoints: lines(value("gen-exam-points")),
      relatedIds: csv(value("gen-related-ids")),
      verified: $("gen-verified").checked,
      sources: sourceAddress
        ? [
            {
              label:
                sourceName || "원문 출처",
              url: sourceAddress
            }
          ]
        : []
    };

    if (type === "case") {
      entry.theme=$("case-theme")?.value || (state.studyPath.branch==="국제경제법"?"국제경제법":"국제법");
      entry.category=entry.theme;entry.subsection="판례";
      const chapterText=$("case-chapter")?.value.trim()||"";
      const match=/^제(\d+)장\s*(.*)$/.exec(chapterText);
      entry.chapter=match?Number(match[1]):null;entry.chapterTitle=match?match[2]:chapterText;
      entry.facts=$("case-facts")?.value.trim()||"";
      entry.examSignificance=$("case-exam-significance")?.value.trim()||"";
      entry.verified=$("gen-verified").checked;
      entry.verificationStatus=entry.verified?"작성자 확인":"공식 판결문 대조 필요";
      entry.originalTitle =
        value("gen-original-title");

      entry.court =
        value("gen-court");

      entry.decisionDate =
        value("gen-decision-date") || null;

      entry.holdings =
        lines(value("gen-holdings"));

      entry.legalBases =
        lines(value("gen-legal-bases"));
    }

    if (type === "exam") {
      const number =
        value("gen-total-points");

      entry.examName =
        value("gen-exam-name");

      entry.questionNumber =
        value("gen-question-number") || null;

      entry.totalPoints = number
        ? Number(number)
        : null;

      entry.questionText =
        value("gen-question-text");

      entry.answerOutline = lines(
        $("gen-answer-outline").value
      )
        .map(row => {
          const [
            heading = "",
            points = "",
            ...parts
          ] = row
            .split("|")
            .map(part => part.trim());

          if (!heading) return null;

          const numeric =
            points === ""
              ? null
              : Number(points);

          return {
            heading,
            points: Number.isFinite(numeric)
              ? numeric
              : null,
            body: parts.join(" | ")
          };
        })
        .filter(Boolean);

      const allocations =
        entry.answerOutline
          .map(x => x.points)
          .filter(x => x !== null);

      if (
        entry.totalPoints !== null &&
        allocations.length &&
        allocations.length ===
          entry.answerOutline.length
      ) {
        const sum = allocations.reduce(
          (total, amount) =>
            total + amount,
          0
        );

        if (
          Math.abs(sum - entry.totalPoints) >
          0.001
        ) {
          toast(
            `목차 배점 합계(${sum})와 문항 배점(${entry.totalPoints})이 다릅니다.`,
            "warning"
          );
        }
      }
    }

    $("generated-json").value =
      JSON.stringify(entry, null, 2);

    $("generator-output-section").hidden =
      false;

    $("generator-status").textContent =
      "JSON 객체가 생성되었습니다. archive.json의 items 배열에 추가하세요.";

    $("generator-output-section").scrollIntoView({
      behavior: "smooth",
      block: "nearest"
    });
  }

  function changeGeneratorType() {
    const type = value("gen-type");

    $("gen-case-fields").hidden =
      type !== "case";

    $("gen-exam-fields").hidden =
      type !== "exam";
  }

  async function copyGeneratedJson() {
    const generated =
      $("generated-json").value;

    if (!generated) return;

    try {
      await navigator.clipboard.writeText(
        generated
      );

      $("generator-status").textContent =
        "클립보드에 복사했습니다.";

      toast(
        "JSON 코드를 복사했습니다."
      );

    } catch {
      $("generated-json").focus();
      $("generated-json").select();

      toast(
        "자동 복사가 제한되었습니다. 선택된 코드를 직접 복사하세요.",
        "warning"
      );
    }
  }

  function downloadGeneratedJson() {
    try {
      const entry = JSON.parse(
        $("generated-json").value
      );

      downloadJson(
        entry,
        `${entry.id || "archive-item"}.json`
      );

    } catch {
      toast(
        "먼저 JSON을 생성하세요.",
        "error"
      );
    }
  }

  /* =====================================================
     8. EVENT LISTENERS
  ===================================================== */

  function bindEvents() {
    document
      .querySelectorAll("[data-view]")
      .forEach(btn => {
        btn.addEventListener(
          "click",
          () => switchView(btn.dataset.view)
        );
      });

    $("mobile-menu-btn").addEventListener(
      "click",
      () => {
        const nav = $("mobile-nav");

        nav.hidden = !nav.hidden;

        $("mobile-menu-btn").setAttribute(
          "aria-expanded",
          String(!nav.hidden)
        );
      }
    );

    document
      .querySelector(".site-logo")
      .addEventListener(
        "click",
        event => {
          event.preventDefault();
          switchView("archive");
        }
      );

    $("subject-tabs").addEventListener(
      "click",
      event => {
        const btn = event.target.closest(
          "button[data-subject]"
        );

        if (!btn) return;

        state.archiveFilter.subject =
          btn.dataset.subject;

        setPressedWithin(
          "subject-tabs",
          "data-subject",
          btn.dataset.subject
        );

        renderArchive();
      }
    );

    $("archive-search").addEventListener(
      "input",
      debounce(event => {
        state.archiveFilter.query =
          event.target.value;

        renderArchive();
      })
    );

    for (const [id, key] of [
      ["archive-type-filter", "type"],
      ["archive-year-filter", "year"],
      ["archive-sort", "sort"]
    ]) {
      $(id).addEventListener(
        "change",
        event => {
          state.archiveFilter[key] =
            event.target.value;

          renderArchive();
        }
      );
    }

    $("archive-reset-btn").addEventListener(
      "click",
      () => {
        state.archiveFilter = {
          subject: "all",
          type: "all",
          year: "all",
          sort: "newest",
          query: ""
        };

        $("archive-search").value = "";
        $("archive-type-filter").value = "all";
        $("archive-year-filter").value = "all";
        $("archive-sort").value = "newest";

        setPressedWithin(
          "subject-tabs",
          "data-subject",
          "all"
        );

        renderArchive();
      }
    );

    $("news-source-filters").addEventListener(
      "click",
      event => {
        const btn = event.target.closest(
          "button[data-source]"
        );

        if (!btn) return;

        state.newsFilter.source =
          btn.dataset.source;

        setPressedWithin(
          "news-source-filters",
          "data-source",
          btn.dataset.source
        );

        renderNews();
      }
    );

    $("news-search").addEventListener(
      "input",
      debounce(event => {
        state.newsFilter.query =
          event.target.value;

        renderNews();
      })
    );

    $("news-sort").addEventListener(
      "change",
      event => {
        state.newsFilter.sort =
          event.target.value;

        renderNews();
      }
    );

    $("news-reset-btn").addEventListener(
      "click",
      () => {
        state.newsFilter = {
          source: "all",
          sort: "newest",
          query: ""
        };

        $("news-search").value = "";
        $("news-sort").value = "newest";

        setPressedWithin(
          "news-source-filters",
          "data-source",
          "all"
        );

        renderNews();
      }
    );

    $("my-study-tabs").addEventListener(
      "click",
      event => {
        const btn = event.target.closest(
          "button[data-personal-tab]"
        );

        if (btn) {
          switchPersonalTab(
            btn.dataset.personalTab
          );
        }
      }
    );

    $("archive-retry-btn").addEventListener(
      "click",
      loadArchive
    );

    $("news-retry-btn").addEventListener(
      "click",
      () => loadNews()
    );

    if ($("refresh-news-btn")) {
      $("refresh-news-btn").addEventListener(
        "click",
        () => loadNews({ manual: true })
      );
    }

    $("material-bookmark-btn").addEventListener(
      "click",
      () => toggleBookmark(
        state.activeMaterialId
      )
    );

    $("material-complete-btn").addEventListener(
      "click",
      () => toggleComplete(
        state.activeMaterialId
      )
    );

    $("save-memo-btn").addEventListener(
      "click",
      saveMemo
    );

    $("open-settings-btn").addEventListener(
      "click",
      () => openDialog(
        "settings-dialog"
      )
    );

    $("export-data-btn").addEventListener(
      "click",
      exportPersonal
    );

    $("settings-export-btn").addEventListener(
      "click",
      exportPersonal
    );

    $("import-data-btn").addEventListener(
      "click",
      () => $("import-data-file").click()
    );

    $("import-data-file").addEventListener(
      "change",
      async event => {
        const file =
          event.target.files?.[0];

        event.target.value = "";

        await importPersonalFile(file);
      }
    );

    $("clear-personal-data-btn").addEventListener(
      "click",
      resetPersonal
    );

    $("open-json-generator-btn").addEventListener(
      "click",
      () => {
        closeDialog("settings-dialog");

        openDialog(
          "json-generator-dialog"
        );
      }
    );

    $("gen-type").addEventListener(
      "change",
      changeGeneratorType
    );

    $("json-generator-form").addEventListener(
      "submit",
      generateJson
    );

    $("json-generator-form").addEventListener(
      "reset",
      () => {
        setTimeout(() => {
          changeGeneratorType();

          $("generator-output-section").hidden =
            true;
        }, 0);
      }
    );

    $("copy-json-btn").addEventListener(
      "click",
      copyGeneratedJson
    );

    $("download-json-btn").addEventListener(
      "click",
      downloadGeneratedJson
    );

    document.addEventListener(
      "keydown",
      event => {
        if (
          (event.ctrlKey || event.metaKey) &&
          event.shiftKey &&
          event.key.toLowerCase() === "j"
        ) {
          event.preventDefault();

          if (
            !$("material-dialog").open &&
            !$("confirm-dialog").open
          ) {
            closeDialog(
              "settings-dialog"
            );

            openDialog(
              "json-generator-dialog"
            );
          }
        }
      }
    );

    resetDialog();
  }

  /* =====================================================
     9. INITIALIZATION
  ===================================================== */

  function init() {
    loadPersonal();
    bindEvents();
    configureAdminActionsLink();

    switchView("archive");
    renderStudyNav();
    enableCasePaste();
    changeGeneratorType();
    updateStats();

    void Promise.all([
      loadArchive(),
      loadNews()
    ]);
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      init,
      { once: true }
    );
  } else {
    init();
  }
})();
