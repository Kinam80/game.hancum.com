/* ============================================================
   추억의 오락실 대문 — games.json 을 읽어 게임기를 그리고,
   사무실 서버(api.hancum.com)의 랭킹·방명록을 붙인다.
   ============================================================ */
(function () {
  "use strict";

  var API_BASE =
    location.hostname === "localhost" || location.hostname === "127.0.0.1"
      ? "http://127.0.0.1:8000"
      : "https://api.hancum.com";

  var el = {
    grid: document.getElementById("cabinetGrid"),
    empty: document.getElementById("cabinetEmpty"),
    meta: document.getElementById("cabinetMeta"),
    coin: document.getElementById("coinBtn"),
    credit: document.getElementById("creditValue"),
    ticker: document.getElementById("tickerTrack"),
    rankSelect: document.getElementById("rankSelect"),
    rankBoard: document.getElementById("rankBoard"),
    rankRefresh: document.getElementById("rankRefresh"),
    guestForm: document.getElementById("guestForm"),
    guestName: document.getElementById("guestName"),
    guestMessage: document.getElementById("guestMessage"),
    guestCount: document.getElementById("guestCount"),
    guestNote: document.getElementById("guestNote"),
    guestSubmit: document.getElementById("guestSubmit"),
    guestList: document.getElementById("guestList"),
    apiDot: document.getElementById("apiDot"),
    apiState: document.getElementById("apiState"),
    toast: document.getElementById("toast")
  };

  var state = { games: [], best: {}, selected: null };

  // ---------------------------------------------------------------- 도구
  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function numberText(value) {
    var n = Number(value);
    if (!isFinite(n)) return "—";
    return n.toLocaleString("ko-KR");
  }

  function timeText(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    var diff = (Date.now() - d.getTime()) / 1000;
    if (diff < 60) return "방금";
    if (diff < 3600) return Math.floor(diff / 60) + "분 전";
    if (diff < 86400) return Math.floor(diff / 3600) + "시간 전";
    if (diff < 86400 * 7) return Math.floor(diff / 86400) + "일 전";
    return d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate();
  }

  var toastTimer = null;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.toast.classList.remove("is-show");
    }, 2600);
  }

  function beep(freq, duration) {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
      setTimeout(function () { ctx.close(); }, (duration + 0.1) * 1000);
    } catch (error) {
      /* 소리는 없어도 게임은 돈다 */
    }
  }

  async function api(path, options) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 9000);
    try {
      var response = await fetch(API_BASE + path, Object.assign({ signal: controller.signal }, options || {}));
      var data = null;
      try { data = await response.json(); } catch (error) { data = null; }
      if (!response.ok) {
        var detail = (data && (data.detail || data.error)) || "서버 응답 " + response.status;
        throw new Error(typeof detail === "string" ? detail : "잘못된 요청이에요");
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---------------------------------------------------------------- 동전
  var credit = Number(localStorage.getItem("arcade.credit") || 0);
  el.credit.textContent = String(credit % 100).padStart(2, "0");

  el.coin.addEventListener("click", function () {
    credit = (credit + 1) % 100;
    try { localStorage.setItem("arcade.credit", String(credit)); } catch (error) { /* 사생활 보호 모드 */ }
    el.credit.textContent = String(credit).padStart(2, "0");
    el.coin.classList.add("is-inserting");
    setTimeout(function () { el.coin.classList.remove("is-inserting"); }, 400);
    beep(880, 0.08);
    setTimeout(function () { beep(1320, 0.1); }, 90);

    var coin = document.createElement("div");
    coin.className = "falling-coin";
    coin.textContent = "🪙";
    document.body.appendChild(coin);
    var flash = document.createElement("div");
    flash.className = "coin-flash";
    document.body.appendChild(flash);
    setTimeout(function () {
      coin.remove();
      flash.remove();
      document.getElementById("cabinets").scrollIntoView({ behavior: "smooth", block: "start" });
    }, 950);

    toast(credit === 0 ? "동전이 가득 찼어요! 놀러 가요 🕹️" : "철컥 — 동전이 들어갔어요!");
  });

  // ---------------------------------------------------------------- games.json
  function normalizeGames(raw) {
    var list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.games) ? raw.games : []);
    return list
      .filter(function (game) { return game && (game.slug || game.id); })
      .map(function (game) {
        return {
          slug: String(game.slug || game.id).toLowerCase(),
          title: game.title || game.name || String(game.slug || game.id),
          emoji: game.emoji || "🎮",
          genre: game.genre || "아케이드",
          maker: game.maker || game.author || "오락실",
          description: game.description || game.desc || "",
          thumbnail: game.thumbnail || "",
          scoreLabel: game.scoreLabel || "점",
          released: game.released || ""
        };
      });
  }

  function cabinetNode(game) {
    var best = state.best[game.slug];
    var link = document.createElement("a");
    link.className = "cabinet";
    link.href = "games/" + encodeURIComponent(game.slug) + "/";
    link.setAttribute("aria-label", game.title + " 플레이");

    var thumb = game.thumbnail
      ? '<img class="cabinet__thumb" src="' + escapeHtml(game.thumbnail) + '" alt="" loading="lazy" />'
      : '<span class="cabinet__emoji" aria-hidden="true">' + escapeHtml(game.emoji) + "</span>";

    link.innerHTML =
      '<div class="cabinet__marquee">' +
        thumb +
        '<span class="cabinet__maker">' + escapeHtml(game.maker) + " 제작</span>" +
      "</div>" +
      '<div class="cabinet__screen">' +
        '<div class="cabinet__title">' + escapeHtml(game.title) + "</div>" +
        '<p class="cabinet__desc">' + (game.description ? escapeHtml(game.description) : "설명이 아직 없어요") + "</p>" +
        '<div class="cabinet__tags">' +
          '<span class="tag tag--genre">' + escapeHtml(game.genre) + "</span>" +
          '<span class="tag">NEW</span>' +
        "</div>" +
      "</div>" +
      '<div class="cabinet__foot">' +
        '<div class="cabinet__best">' +
          "<span>최고 점수</span>" +
          "<b>" + (best ? numberText(best.score) + escapeHtml(game.scoreLabel) + " · " + escapeHtml(best.player_name) : "아직 기록 없음") + "</b>" +
        "</div>" +
        '<span class="cabinet__play">PLAY ▶</span>' +
      "</div>";
    return link;
  }

  function renderCabinets() {
    el.grid.innerHTML = "";
    el.grid.setAttribute("aria-busy", "false");
    if (!state.games.length) {
      el.empty.hidden = false;
      el.meta.textContent = "게임기 0대";
      return;
    }
    el.empty.hidden = true;
    state.games.forEach(function (game) { el.grid.appendChild(cabinetNode(game)); });
    var scoreCount = Object.keys(state.best).filter(function (key) { return state.best[key]; }).length;
    el.meta.textContent = "게임기 " + state.games.length + "대 · 기록 있는 게임 " + scoreCount + "대";
  }

  function renderTicker() {
    if (!state.games.length) return;
    var names = state.games.map(function (game) { return game.emoji + " " + game.title; });
    var text = "★ 오늘의 게임기 ★ " + names.join("  ·  ") + "  ·  최고 점수를 노려 보세요!";
    el.ticker.innerHTML = '<span>' + escapeHtml(text) + "</span><span>" + escapeHtml(text) + "</span>";
  }

  function fillRankSelect() {
    el.rankSelect.innerHTML = "";
    if (!state.games.length) {
      el.rankSelect.innerHTML = '<option value="">게임 없음</option>';
      return;
    }
    state.games.forEach(function (game) {
      var option = document.createElement("option");
      option.value = game.slug;
      option.textContent = game.emoji + " " + game.title;
      el.rankSelect.appendChild(option);
    });
    state.selected = state.games[0].slug;
    el.rankSelect.value = state.selected;
  }

  // ---------------------------------------------------------------- 랭킹
  function renderBoard(rows, label) {
    el.rankBoard.innerHTML = "";
    if (!rows || !rows.length) {
      el.rankBoard.innerHTML =
        '<li class="board__empty">' + escapeHtml(label) + " — 아직 기록이 없어요. 첫 1위를 차지해 보세요!</li>";
      return;
    }
    rows.forEach(function (row) {
      var li = document.createElement("li");
      li.className = "board__row" + (row.rank === 1 ? " board__row--top" : "");
      var medal = row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : row.rank + "위";
      li.innerHTML =
        '<span class="board__rank">' + medal + "</span>" +
        '<span class="board__name">' + escapeHtml(row.player_name) + "</span>" +
        '<span class="board__score">' + numberText(row.score) + "</span>";
      el.rankBoard.appendChild(li);
    });
  }

  async function loadRanking(slug) {
    if (!slug) return;
    el.rankBoard.innerHTML = '<li class="board__empty">기록을 불러오는 중…</li>';
    try {
      var data = await api("/api/arcade/scores?game_id=" + encodeURIComponent(slug) + "&limit=10");
      renderBoard(data.scores, "이 게임");
    } catch (error) {
      el.rankBoard.innerHTML =
        '<li class="board__empty">랭킹 서버에 연결하지 못했어요.<br />잠시 뒤 [새로고침]을 눌러 주세요.</li>';
    }
  }

  el.rankSelect.addEventListener("change", function () {
    state.selected = el.rankSelect.value;
    loadRanking(state.selected);
  });
  el.rankRefresh.addEventListener("click", function () { loadRanking(state.selected); });

  // ---------------------------------------------------------------- 방명록
  function renderGuestbook(messages) {
    el.guestList.innerHTML = "";
    if (!messages || !messages.length) {
      el.guestList.innerHTML = '<li class="guestlist__empty">첫 번째 방명록의 주인공이 되어 주세요!</li>';
      return;
    }
    messages.forEach(function (item) {
      var li = document.createElement("li");
      li.className = "guestitem";
      li.innerHTML =
        '<div class="guestitem__head">' +
          "<b>" + escapeHtml(item.name) + "</b>" +
          '<span class="guestitem__time">' + escapeHtml(timeText(item.created_at)) + "</span>" +
        "</div>" +
        '<p class="guestitem__body">' + escapeHtml(item.message) + "</p>";
      el.guestList.appendChild(li);
    });
  }

  async function loadGuestbook() {
    try {
      var data = await api("/api/arcade/guestbook?limit=8");
      renderGuestbook(data.messages);
    } catch (error) {
      el.guestList.innerHTML = '<li class="guestlist__empty">방명록을 불러오지 못했어요.</li>';
    }
  }

  el.guestMessage.addEventListener("input", function () {
    el.guestCount.textContent = el.guestMessage.value.length + "/80";
  });

  el.guestForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    var name = el.guestName.value.trim();
    var message = el.guestMessage.value.trim();
    if (!name || !message) return;

    el.guestSubmit.disabled = true;
    el.guestNote.className = "formnote";
    el.guestNote.textContent = "남기는 중…";
    try {
      await api("/api/arcade/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name, message: message })
      });
      el.guestMessage.value = "";
      el.guestCount.textContent = "0/80";
      el.guestNote.className = "formnote is-ok";
      el.guestNote.textContent = "방명록에 남겼어요. 고마워요!";
      beep(1046, 0.08);
      loadGuestbook();
    } catch (error) {
      el.guestNote.className = "formnote is-error";
      el.guestNote.textContent = error.message || "남기지 못했어요. 잠시 뒤 다시 시도해 주세요.";
    } finally {
      el.guestSubmit.disabled = false;
    }
  });

  // ---------------------------------------------------------------- 서버 상태
  async function pingServer() {
    try {
      var data = await api("/api/arcade/health");
      el.apiDot.classList.add("is-up");
      el.apiDot.classList.remove("is-down");
      el.apiState.textContent = "랭킹 서버 연결됨 · 기록 " + numberText(data.scores) + "개";
    } catch (error) {
      el.apiDot.classList.add("is-down");
      el.apiDot.classList.remove("is-up");
      el.apiState.textContent = "랭킹 서버 연결 끊김 — 게임은 그대로 즐길 수 있어요";
    }
  }

  // ---------------------------------------------------------------- 시작
  async function boot() {
    fillRankSelect();
    loadGuestbook();
    pingServer();

    try {
      var response = await fetch("games.json", { cache: "no-cache" });
      if (!response.ok) throw new Error("games.json " + response.status);
      state.games = normalizeGames(await response.json());
    } catch (error) {
      state.games = [];
      el.meta.textContent = "games.json 을 읽지 못했어요";
      el.grid.innerHTML = "";
      el.grid.setAttribute("aria-busy", "false");
      el.empty.hidden = false;
      return;
    }

    if (!state.games.length) {
      renderCabinets();
      return;
    }

    fillRankSelect();
    renderTicker();

    try {
      var ids = state.games.map(function (game) { return game.slug; }).join(",");
      var best = await api("/api/arcade/best?game_ids=" + encodeURIComponent(ids));
      state.best = (best && best.best) || {};
    } catch (error) {
      state.best = {};
    }

    renderCabinets();
    loadRanking(state.selected);
  }

  boot();
})();
