/* AI 비서실 웹 앱
 * 세션 토큰은 sessionStorage 에만 둔다. 401 이 오면 즉시 로그아웃 화면으로 돌아간다.
 */
(() => {
  "use strict";

  const CONFIG = window.AI_OFFICE_CONFIG || {};
  const RELAY_URL = String(CONFIG.RELAY_URL || "").replace(/\/+$/, "");
  const CLIENT_ID = String(CONFIG.GOOGLE_CLIENT_ID || "");

  const SESSION_KEY = "ai-office.session";
  const EMAIL_KEY = "ai-office.email";
  const NAME_KEY = "ai-office.name";
  const MODE_KEY = "ai-office.mode";
  const TURNS_KEY = "ai-office.turns";

  const OFFICE_POLL_MS = 25000;
  const ROOM_POLL_MS = 28000;

  const LABELS = {
    pickle: "피클AI",
    muse: "메타 뮤즈",
    grok: "그록",
    gpt: "지피티",
    claude: "클로드",
    gemini: "제미나이",
    me: "나",
  };
  const PERSON = {
    pickle: { avatar: "🥒", avatarClass: "avatar-pickle" },
    muse: { avatar: "🎼", avatarClass: "avatar-muse" },
    grok: { avatar: "⚡", avatarClass: "avatar-grok" },
    gpt: { avatar: "🌱", avatarClass: "avatar-gpt" },
    claude: { avatar: "🧭", avatarClass: "avatar-claude" },
    gemini: { avatar: "✨", avatarClass: "avatar-gemini" },
  };
  const MUSE_SOURCES = new Set(["web", "agent-room"]);

  const state = {
    email: "",
    name: "",
    tab: "office",
    target: "pickle",
    mode: "once",
    turns: 4,
    officeNotes: new Map(),
    officeSince: "",
    feed: [],
    acked: new Set(),
    tidy: false,
    rendered: false,
    officeTimer: null,
    roomTimer: null,
    sending: false,
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  // ────────────────────────────────────────────────────────── 유틸
  const escapeTime = (iso) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  };

  const MEETING_HEADER = /^\[자동 회의 (\d+)\/(\d+)\]\s*(?:주제:\s*)?([^\n]*)\n?/;

  function splitHeader(text) {
    const raw = String(text || "");
    const match = raw.match(MEETING_HEADER);
    if (!match) return { index: 0, max: 0, topic: "", body: raw.trim() };
    return {
      index: Number(match[1]),
      max: Number(match[2]),
      topic: match[3].trim(),
      body: raw.slice(match[0].length).trim(),
    };
  }

  function sourcePerson(source) {
    const name = String(source || "");
    if (MUSE_SOURCES.has(name)) return "muse";
    return Object.prototype.hasOwnProperty.call(PERSON, name) ? name : "pickle";
  }

  function personMeta(source) {
    return PERSON[sourcePerson(source)] || PERSON.pickle;
  }

  function toast(message, ms = 2600) {
    const el = $("#toast");
    el.textContent = message;
    el.classList.remove("hidden");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.classList.add("hidden"), ms);
  }

  class ApiError extends Error {
    constructor(status, detail) {
      super(detail || `HTTP ${status}`);
      this.status = status;
      this.detail = detail;
    }
  }

  const token = () => sessionStorage.getItem(SESSION_KEY) || "";

  async function api(path, { method = "GET", body } = {}) {
    if (!RELAY_URL) throw new ApiError(0, "RELAY_URL 이 설정되지 않았어요.");
    let response;
    try {
      response = await fetch(RELAY_URL + path, {
        method,
        headers: {
          ...(body ? { "Content-Type": "application/json" } : {}),
          Authorization: `Bearer ${token()}`,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (error) {
      throw new ApiError(0, "릴레이에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.");
    }

    let data = null;
    try {
      data = await response.json();
    } catch (_) {
      data = null;
    }

    if (response.status === 401) {
      logout("세션이 끝났어요. 다시 로그인해 주세요.");
      throw new ApiError(401, "세션이 끝났어요.");
    }
    if (!response.ok) {
      const detail =
        response.status === 429
          ? "요청이 너무 잦아요. 잠시 뒤 다시 시도해 주세요."
          : (data && (data.detail || data.message)) || `HTTP ${response.status}`;
      throw new ApiError(response.status, typeof detail === "string" ? detail : "요청을 처리하지 못했어요.");
    }
    return data || {};
  }

  // ────────────────────────────────────────────────────────── 로그인
  function hasConfig() {
    return Boolean(
      RELAY_URL &&
        CLIENT_ID &&
        !/YOUR[_-]/i.test(RELAY_URL) &&
        !/YOUR[_-]?GOOGLE/i.test(CLIENT_ID)
    );
  }

  function showSetup() {
    $("#setup-banner").classList.remove("hidden");
    $("#setup-detail").textContent =
      "assets/config.js 의 GOOGLE_CLIENT_ID 와 RELAY_URL 을 실제 값으로 바꾼 뒤 새로고침해 주세요.";
    $("#login-status").textContent = "config.js 를 채우면 Google 로그인 버튼이 나타나요.";
  }

  function initGoogle() {
    if (!hasConfig()) {
      showSetup();
      return;
    }
    if (!window.google || !window.google.accounts || !window.google.accounts.id) {
      setTimeout(initGoogle, 250);
      return;
    }
    window.google.accounts.id.initialize({
      client_id: CLIENT_ID,
      callback: onCredential,
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    const slot = $("#gsi-button");
    slot.innerHTML = "";
    window.google.accounts.id.renderButton(slot, {
      type: "standard",
      theme: "filled_black",
      size: "large",
      shape: "pill",
      text: "signin_with",
      logo_alignment: "left",
      locale: "ko",
      width: 280,
    });
  }

  async function onCredential(response) {
    const status = $("#login-status");
    status.textContent = "확인 중…";
    try {
      const data = await fetch(`${RELAY_URL}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_token: response.credential }),
      }).then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) throw new ApiError(res.status, payload.detail || "로그인하지 못했어요.");
        return payload;
      });
      sessionStorage.setItem(SESSION_KEY, data.token);
      sessionStorage.setItem(EMAIL_KEY, data.email || "");
      sessionStorage.setItem(NAME_KEY, data.name || "");
      status.textContent = "";
      enterApp(data.email || "", data.name || "");
    } catch (error) {
      status.textContent =
        error.status === 403
          ? "허용되지 않은 계정이에요."
          : error.message || "로그인하지 못했어요.";
    }
  }

  async function restoreSession() {
    if (!token()) {
      showLogin();
      return;
    }
    try {
      const me = await api("/api/auth/me");
      enterApp(me.email || sessionStorage.getItem(EMAIL_KEY) || "", sessionStorage.getItem(NAME_KEY) || "");
    } catch (error) {
      if (error.status !== 401) {
        showLogin();
        $("#login-status").textContent = error.message || "";
      }
    }
  }

  function showLogin() {
    stopTimers();
    $("#app-screen").classList.add("hidden");
    $("#login-screen").classList.remove("hidden");
    initGoogle();
  }

  function logout(message = "") {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(EMAIL_KEY);
    sessionStorage.removeItem(NAME_KEY);
    state.feed = [];
    state.officeNotes.clear();
    state.acked.clear();
    state.rendered = false;
    $("#chat").innerHTML = '<p class="empty">아직 대화가 없어요. 아래에서 회의를 열어 보세요.</p>';
    $("#office-list").innerHTML = '<p class="empty">아직 보낸 지시가 없어요.</p>';
    if (window.google && window.google.accounts && window.google.accounts.id) {
      try {
        window.google.accounts.id.disableAutoSelect();
      } catch (_) {}
    }
    showLogin();
    $("#login-status").textContent = message;
  }

  // ────────────────────────────────────────────────────────── 앱 진입
  function enterApp(email, name) {
    state.email = email;
    state.name = name || (email ? email.split("@")[0] : "나");
    $("#login-screen").classList.add("hidden");
    $("#app-screen").classList.remove("hidden");
    $("#me-name").textContent = state.name;

    state.mode = sessionStorage.getItem(MODE_KEY) === "meeting" ? "meeting" : "once";
    state.turns = [4, 6, 8].includes(Number(sessionStorage.getItem(TURNS_KEY)))
      ? Number(sessionStorage.getItem(TURNS_KEY))
      : 4;
    applyMode();

    state.officeSince = new Date().toISOString();
    setTarget(state.target);
    seedOffice();
    refreshFeed({ initial: true });
    pollOffice();
    startTimers();
  }

  function startTimers() {
    stopTimers();
    state.officeTimer = setInterval(pollOffice, OFFICE_POLL_MS);
    state.roomTimer = setInterval(() => refreshFeed(), ROOM_POLL_MS);
  }

  function stopTimers() {
    if (state.officeTimer) clearInterval(state.officeTimer);
    if (state.roomTimer) clearInterval(state.roomTimer);
    state.officeTimer = null;
    state.roomTimer = null;
  }

  // ────────────────────────────────────────────────────────── 탭
  function switchTab(tab) {
    state.tab = tab;
    $$(".tab").forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    $("#tab-office").classList.toggle("hidden", tab !== "office");
    $("#tab-room").classList.toggle("hidden", tab !== "room");
    if (tab === "office") seedOffice();
    if (tab === "room") refreshFeed();
  }

  // ────────────────────────────────────────────────────────── 비서실 지시
  function setTarget(target) {
    state.target = target;
    $$(".target").forEach((button) => {
      const active = button.dataset.target === target;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-checked", String(active));
    });
    $("#office-hint").textContent =
      target === "pickle"
        ? "1회 질문으로 전달돼요 · 다음 확인(최대 5분) 때 답해요."
        : "1회 질문으로 전달돼요 · 1분 확인 때 답해요.";
  }

  async function seedOffice() {
    try {
      const data = await api("/api/agent-chat/feed?limit=100");
      (data.items || []).forEach((item) => {
        if (item.meeting_id) return; // 회의는 채팅방에서 보여 준다
        state.officeNotes.set(item.id, item);
      });
      renderOffice();
      ackRendered();
    } catch (error) {
      if (error.status !== 401) console.warn(error);
    }
  }

  async function pollOffice() {
    const since = state.officeSince || new Date(Date.now() - 864e5).toISOString();
    try {
      const data = await api(`/api/muse-chat/replies?since=${encodeURIComponent(since)}&limit=50`);
      const items = data.items || [];
      if (items.length) {
        items.sort((a, b) => String(a.replied_at).localeCompare(String(b.replied_at)));
        items.forEach((item) => state.officeNotes.set(item.id, item));
        state.officeSince = String(items[items.length - 1].replied_at);
        renderOffice();
        ackRendered();
        if (state.tab === "office") toast("새 답변이 도착했어요.");
      }
    } catch (error) {
      if (error.status !== 401) console.warn(error);
    }
  }

  function renderOffice() {
    const list = $("#office-list");
    const items = Array.from(state.officeNotes.values()).sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at))
    );
    if (!items.length) {
      list.innerHTML = '<p class="empty">아직 보낸 지시가 없어요.</p>';
      return;
    }
    list.innerHTML = "";
    items.forEach((item) => {
      const who = sourcePerson(item.source);
      const card = document.createElement("article");
      card.className = "note";
      card.dataset.state = item.status === "done" ? "done" : "pending";

      const head = document.createElement("div");
      head.className = "note-head";
      const chip = document.createElement("span");
      chip.className = `note-chip chip-${who}`;
      chip.textContent = LABELS[who] || who;
      const statusSpan = document.createElement("span");
      statusSpan.textContent = item.status === "done" ? "답변 도착" : "대기 중";
      const time = document.createElement("span");
      time.textContent = escapeTime(item.created_at);
      head.append(chip, statusSpan, time);

      const question = document.createElement("div");
      question.className = "note-q";
      question.textContent = splitHeader(item.message).body || item.message;

      card.append(head, question);

      if (item.status === "done" && item.reply) {
        const answer = document.createElement("div");
        answer.className = "note-a";
        answer.textContent = item.reply;
        card.append(answer);
      } else {
        const wait = document.createElement("div");
        wait.className = "note-wait";
        wait.textContent =
          who === "pickle" ? "답변을 기다리는 중 — 다음 확인(최대 5분)" : "답변을 기다리는 중 — 약 1분";
        card.append(wait);
      }
      list.append(card);
    });
  }

  async function sendOffice(event) {
    event.preventDefault();
    const input = $("#office-input");
    const message = input.value.trim();
    if (!message || state.sending) return;
    state.sending = true;
    $("#office-send").disabled = true;
    try {
      const data = await api("/api/muse-chat/send", {
        method: "POST",
        body: { message, source: state.target, meeting_turns: 1 },
      });
      state.officeNotes.set(data.item.id, data.item);
      input.value = "";
      renderOffice();
      toast(`${LABELS[sourcePerson(state.target)]}에게 전달했어요.`);
    } catch (error) {
      toast(error.message || "보내지 못했어요.");
    } finally {
      state.sending = false;
      $("#office-send").disabled = false;
    }
  }

  // ────────────────────────────────────────────────────────── 채팅방
  function setMode(mode) {
    state.mode = mode === "meeting" ? "meeting" : "once";
    sessionStorage.setItem(MODE_KEY, state.mode);
    applyMode();
  }

  function setTurns(turns) {
    state.turns = [4, 6, 8].includes(Number(turns)) ? Number(turns) : 4;
    sessionStorage.setItem(TURNS_KEY, String(state.turns));
    applyMode();
  }

  function applyMode() {
    const meeting = state.mode === "meeting";
    $$(".mode").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.mode === state.mode);
    });
    $("#turn-pills").classList.toggle("hidden", !meeting);
    $$(".pill").forEach((button) => {
      button.classList.toggle("is-active", Number(button.dataset.turns) === state.turns);
    });
    const input = $("#room-input");
    const hint = $("#room-hint");
    if (meeting) {
      input.placeholder = "회의 주제나 첫 지시를 적어 주세요";
      hint.innerHTML = `메타 뮤즈가 먼저 답하고, 피클AI와 번갈아 <strong>${state.turns}턴</strong> 회의해요. 마지막 턴 답변이 오면 끝나요.`;
    } else {
      input.placeholder = "피클AI에게 한 번만 물어보기";
      hint.textContent = "피클AI가 다음 확인(최대 5분) 때 답해요.";
    }
  }

  async function refreshFeed({ initial = false } = {}) {
    try {
      const data = await api("/api/agent-chat/feed?limit=100");
      state.feed = data.items || [];
      renderFeed();
      ackRendered();
      updateRoomStatus();
    } catch (error) {
      if (error.status !== 401) {
        $("#room-status").textContent = "동기화 실패 · 다시 시도할게요";
        if (initial) console.warn(error);
      }
    }
  }

  function updateRoomStatus() {
    const pending = state.feed
      .filter((item) => item.status === "pending")
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const el = $("#room-status");
    if (!pending.length) {
      el.textContent = `동기화됨 · ${new Date().toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}`;
      return;
    }
    const next = pending[0];
    const who = LABELS[sourcePerson(next.source)];
    if (next.meeting_id && next.turn_index > 1) {
      el.textContent = `회의 ${next.turn_index}/${next.max_turns} · ${who} 답변을 기다려요`;
    } else {
      el.textContent = `다음 답변을 기다려요 · ${who}`;
    }
  }

  function chatBubble({ person, name, text, time, tag, avatarClass, avatarText }) {
    const wrap = document.createElement("div");
    wrap.className = `message ${person === "me" ? "me" : person}`;

    const avatar = document.createElement("span");
    avatar.className = `avatar avatar-sm ${avatarClass}`;
    avatar.textContent = avatarText;
    avatar.setAttribute("aria-hidden", "true");

    const body = document.createElement("div");
    body.className = "body";

    const nameEl = document.createElement("span");
    nameEl.className = "name";
    nameEl.textContent = name;

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (tag) {
      const tagEl = document.createElement("span");
      tagEl.className = "tag";
      tagEl.textContent = tag;
      bubble.append(tagEl);
    }
    bubble.append(document.createTextNode(text));

    const timeEl = document.createElement("span");
    timeEl.className = "time";
    timeEl.textContent = time || "";

    body.append(nameEl, bubble);
    if (time) body.append(timeEl);

    if (person === "me") wrap.append(body, avatar);
    else wrap.append(avatar, body);
    return wrap;
  }

  function relayBadge(item) {
    const wrap = document.createElement("div");
    wrap.className = `relay${item.status === "done" ? " is-done" : ""}`;
    const span = document.createElement("span");
    const who = LABELS[sourcePerson(item.source)];
    const count = item.max_turns ? `${item.turn_index}/${item.max_turns}` : "";
    span.textContent = `🤝 회의 ${count} · ${who}에게 ${item.status === "done" ? "전달 완료" : "전달 중"}`;
    wrap.append(span);
    return wrap;
  }

  function renderFeed() {
    const chat = $("#chat");
    const items = [...state.feed].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    if (!items.length) {
      chat.innerHTML = '<p class="empty">아직 대화가 없어요. 아래에서 회의를 열어 보세요.</p>';
      return;
    }

    // 화면에 보이지 않는 동안 렌더하면 scrollHeight 가 0 이 되므로, 그때는 항상 최신으로 따라간다.
    const wasHidden = chat.clientHeight === 0;
    const nearBottom =
      wasHidden || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 120;
    const firstRender = !state.rendered;
    chat.innerHTML = "";

    items.forEach((item) => {
      if (item.meeting_id && item.turn_index === 1) {
        const parsed = splitHeader(item.message);
        chat.append(
          chatBubble({
            person: "me",
            name: "나",
            text: parsed.body || item.message,
            time: escapeTime(item.created_at),
            tag: item.max_turns ? `회의 ${item.turn_index}/${item.max_turns}` : "",
            avatarClass: "avatar-me",
            avatarText: (state.name || "나").slice(0, 1),
          })
        );
      } else if (item.meeting_id) {
        chat.append(relayBadge(item));
      } else {
        chat.append(
          chatBubble({
            person: "me",
            name: "나",
            text: splitHeader(item.message).body || item.message,
            time: escapeTime(item.created_at),
            tag: "",
            avatarClass: "avatar-me",
            avatarText: (state.name || "나").slice(0, 1),
          })
        );
      }

      if (item.status === "done" && item.reply) {
        const person = sourcePerson(item.source);
        const meta = personMeta(item.source);
        chat.append(
          chatBubble({
            person,
            name: LABELS[person],
            text: item.reply,
            time: escapeTime(item.replied_at),
            tag: item.meeting_id && item.max_turns ? `${item.turn_index}/${item.max_turns}` : "",
            avatarClass: meta.avatarClass,
            avatarText: meta.avatar,
          })
        );
      }
    });

    if (state.tidy) applyTidy(chat);
    const shouldFollow = nearBottom || firstRender || wasHidden;
    if (!wasHidden) state.rendered = true;
    if (shouldFollow) scrollToLatest(chat);
  }

  function scrollToLatest(chat) {
    const go = () => {
      chat.scrollTo({ top: chat.scrollHeight, behavior: "auto" });
    };
    requestAnimationFrame(go);
    setTimeout(go, 80);
  }

  function applyTidy(chat) {
    const nodes = Array.from(chat.children).filter((node) => node.nodeType === 1);
    nodes.forEach((node, index) => {
      node.classList.toggle("hidden", index < nodes.length - 6);
    });
    const cut = document.createElement("div");
    cut.className = "relay";
    const span = document.createElement("span");
    span.textContent = "위 대화는 접어 두었어요 · 되돌리기로 펼칠 수 있어요";
    cut.append(span);
    if (nodes.length > 6) chat.prepend(cut);
  }

  function toggleTidy() {
    state.tidy = !state.tidy;
    $("#tidy-btn").textContent = state.tidy ? "↩️ 되돌리기" : "🧹 정리";
    renderFeed();
  }

  async function ackRendered() {
    const ids = state.feed
      .filter((item) => item.status === "done" && item.acked === false && !state.acked.has(item.id))
      .map((item) => item.id);
    if (!ids.length) return;
    ids.forEach((id) => state.acked.add(id));
    try {
      await api("/api/muse-chat/ack", { method: "POST", body: { ids } });
    } catch (error) {
      ids.forEach((id) => state.acked.delete(id));
    }
  }

  async function sendRoom(event) {
    event.preventDefault();
    const input = $("#room-input");
    const message = input.value.trim();
    if (!message || state.sending) return;
    state.sending = true;
    $("#room-send").disabled = true;

    const meeting = state.mode === "meeting";
    const body = meeting
      ? { message, meeting_turns: state.turns }
      : { message, source: "pickle", meeting_turns: 1 };

    try {
      await api("/api/muse-chat/send", { method: "POST", body });
      input.value = "";
      input.style.height = "auto";
      await refreshFeed();
      $("#chat").scrollTop = $("#chat").scrollHeight;
      toast(meeting ? `${state.turns}턴 회의를 열었어요.` : "피클AI에게 전달했어요.");
    } catch (error) {
      toast(error.message || "보내지 못했어요.");
    } finally {
      state.sending = false;
      $("#room-send").disabled = false;
    }
  }

  // ────────────────────────────────────────────────────────── 이벤트
  function bind() {
    $$(".tab").forEach((button) => button.addEventListener("click", () => switchTab(button.dataset.tab)));
    $$(".target").forEach((button) => button.addEventListener("click", () => setTarget(button.dataset.target)));
    $$(".mode").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
    $$(".pill").forEach((button) => button.addEventListener("click", () => setTurns(button.dataset.turns)));

    $("#office-form").addEventListener("submit", sendOffice);
    $("#office-refresh").addEventListener("click", () => {
      seedOffice();
      pollOffice();
      toast("새로 불러왔어요.");
    });
    $("#room-form").addEventListener("submit", sendRoom);
    $("#tidy-btn").addEventListener("click", toggleTidy);
    $("#logout").addEventListener("click", () => logout(""));

    const roomInput = $("#room-input");
    roomInput.addEventListener("input", () => {
      roomInput.style.height = "auto";
      roomInput.style.height = `${Math.min(roomInput.scrollHeight, 120)}px`;
    });
    roomInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        $("#room-form").requestSubmit();
      }
    });

    const officeInput = $("#office-input");
    officeInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        $("#office-form").requestSubmit();
      }
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || !token()) return;
      if (state.tab === "room") refreshFeed();
      else pollOffice();
    });
  }

  window.addEventListener("load", () => {
    bind();
    if (!hasConfig()) {
      showSetup();
      return;
    }
    restoreSession();
  });
})();
