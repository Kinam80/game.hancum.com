/* ============================================================
   arcade-sdk.js — 추억의 오락실 공용 SDK
   ------------------------------------------------------------
   게임 HTML 에서 이 파일만 불러오면 끝:

       <script src="../../assets/js/arcade-sdk.js"></script>
       <script>
         // 게임이 끝났을 때 이 한 줄이면 이름 묻기 + 점수 저장 + 랭킹 표시까지 끝납니다.
         ArcadeSDK.gameOver(score, { onRestart: startGame });
       </script>

   직접 호출하고 싶을 때:
       ArcadeSDK.submitScore("내게임", "기남", 1200)
       ArcadeSDK.getScores("내게임", 10)
       ArcadeSDK.getGuestbook(5)
   ============================================================ */
(function (global) {
  "use strict";

  var LOCAL_HOSTS = { localhost: 1, "127.0.0.1": 1, "": 1 };

  function defaultApiBase() {
    if (LOCAL_HOSTS[location.hostname]) return "http://127.0.0.1:8000";
    return "https://api.hancum.com";
  }

  function detectGameId() {
    var match = location.pathname.match(/\/games\/([a-z0-9][a-z0-9-]*)\//i);
    return match ? match[1].toLowerCase() : "";
  }

  function readStore(key, fallback) {
    try {
      var value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { /* 저장 못 해도 게임은 계속 */ }
  }

  var settings = {
    apiBase: defaultApiBase(),
    gameId: detectGameId(),
    timeout: 9000
  };

  // --------------------------------------------------------------- 통신
  async function request(path, options) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, settings.timeout);
    try {
      var response = await fetch(settings.apiBase + path, Object.assign({ signal: controller.signal }, options || {}));
      var data = null;
      try { data = await response.json(); } catch (error) { data = null; }
      if (!response.ok) {
        var detail = data && (data.detail || data.error);
        if (Array.isArray(detail) && detail.length) detail = detail[0].msg || "입력값을 확인해 주세요";
        var error = new Error(typeof detail === "string" ? detail : "서버 오류(" + response.status + ")");
        error.status = response.status;
        throw error;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  function cleanName(value) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, 16);
  }

  // --------------------------------------------------------------- 이름
  function getPlayerName() {
    return readStore("arcade.playerName", "") || "";
  }

  function setPlayerName(name) {
    var clean = cleanName(name);
    if (clean) writeStore("arcade.playerName", clean);
    return clean;
  }

  // --------------------------------------------------------------- 점수
  async function submitScore(gameId, playerName, score) {
    var id = String(gameId || settings.gameId || "").toLowerCase();
    var name = cleanName(playerName || getPlayerName() || "이름없음");
    if (!id) throw new Error("gameId 가 없습니다. ArcadeSDK.init({ gameId: '내게임' }) 로 지정해 주세요.");
    var value = Math.max(0, Math.round(Number(score) || 0));

    var payload = { game_id: id, player_name: name, score: value };
    try {
      var data = await request("/api/arcade/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      setPlayerName(name);
      return data;
    } catch (error) {
      // 서버가 잠깐 꺼져 있어도 점수를 잃지 않게 큐에 쌓아 둔다.
      if (!error.status || error.status >= 500 || error.name === "AbortError" || error instanceof TypeError) {
        queueScore(payload);
      }
      throw error;
    }
  }

  function queueScore(payload) {
    var queue = readStore("arcade.pendingScores", []);
    if (!Array.isArray(queue)) queue = [];
    queue.push(Object.assign({ at: Date.now() }, payload));
    writeStore("arcade.pendingScores", queue.slice(-30));
  }

  async function flushPendingScores() {
    var queue = readStore("arcade.pendingScores", []);
    if (!Array.isArray(queue) || !queue.length) return 0;
    var remaining = [];
    var sent = 0;
    for (var i = 0; i < queue.length; i += 1) {
      var item = queue[i];
      try {
        await request("/api/arcade/scores", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            game_id: item.game_id,
            player_name: item.player_name,
            score: item.score
          })
        });
        sent += 1;
      } catch (error) {
        remaining.push(item);
      }
    }
    writeStore("arcade.pendingScores", remaining);
    return sent;
  }

  function getScores(gameId, limit) {
    var id = String(gameId || settings.gameId || "").toLowerCase();
    return request("/api/arcade/scores?game_id=" + encodeURIComponent(id) + "&limit=" + (limit || 10));
  }

  function getBest(gameId) {
    var id = String(gameId || settings.gameId || "").toLowerCase();
    return request("/api/arcade/best?game_ids=" + encodeURIComponent(id)).then(function (data) {
      return (data && data.best && data.best[id]) || null;
    });
  }

  function getGuestbook(limit) {
    return request("/api/arcade/guestbook?limit=" + (limit || 5));
  }

  function postGuestbook(name, message) {
    return request("/api/arcade/guestbook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: cleanName(name), message: String(message || "").trim().slice(0, 80) })
    });
  }

  // --------------------------------------------------------------- 오버레이 UI
  var STYLE_ID = "arcade-sdk-style";
  var CSS = [
    ".asdk{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:18px;",
    "background:radial-gradient(circle at 50% 30%,rgba(138,75,255,.35),rgba(3,2,10,.92) 60%);",
    "font-family:'Galmuri11','Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#eef0ff;}",
    ".asdk__box{width:min(420px,100%);max-height:92vh;overflow:auto;background:linear-gradient(180deg,#1a1538,#0b0820);",
    "border:3px solid #ff2e88;border-radius:12px;padding:20px;box-shadow:0 0 0 4px #0a0618,0 0 42px rgba(255,46,136,.55);}",
    ".asdk__kicker{font-family:'Press Start 2P',monospace;font-size:9px;letter-spacing:.18em;color:#08f7fe;margin:0 0 8px;}",
    ".asdk__title{font-size:20px;margin:0 0 4px;color:#fff;text-shadow:0 0 14px rgba(255,46,136,.8);}",
    ".asdk__score{font-family:'Press Start 2P',monospace;font-size:26px;color:#ffd23f;margin:12px 0;text-shadow:0 0 16px rgba(255,210,63,.7);}",
    ".asdk__score small{font-family:'Galmuri11',sans-serif;font-size:12px;color:#9d9bc4;margin-left:6px;text-shadow:none;}",
    ".asdk__label{display:block;font-size:12px;color:#9d9bc4;margin:14px 0 6px;}",
    ".asdk__input{width:100%;box-sizing:border-box;font-family:inherit;font-size:16px;padding:12px;border-radius:6px;",
    "border:2px solid #2c2554;background:#07061a;color:#eef0ff;outline:none;}",
    ".asdk__input:focus{border-color:#08f7fe;box-shadow:0 0 0 3px rgba(8,247,254,.18);}",
    ".asdk__btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-family:inherit;font-size:15px;font-weight:700;",
    "padding:13px 18px;border-radius:6px;border:0;cursor:pointer;background:linear-gradient(180deg,#ffd23f,#ff9f1c);color:#12081e;",
    "box-shadow:0 4px 0 #7a4a00;}",
    ".asdk__btn:active{transform:translateY(3px);box-shadow:0 1px 0 #7a4a00;}",
    ".asdk__btn--ghost{background:transparent;color:#08f7fe;border:2px solid rgba(8,247,254,.45);box-shadow:none;}",
    ".asdk__btn--wide{width:100%;margin-top:10px;}",
    ".asdk__row{display:flex;gap:8px;margin-top:12px;}",
    ".asdk__row .asdk__btn{flex:1;}",
    ".asdk__note{min-height:18px;margin:10px 0 0;font-size:12px;color:#9d9bc4;}",
    ".asdk__note--error{color:#ff7d9e;}",
    ".asdk__note--ok{color:#46ff8f;}",
    ".asdk__list{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:5px;font-size:13px;}",
    ".asdk__list li{display:flex;gap:10px;padding:7px 9px;border-radius:5px;background:rgba(255,255,255,.04);}",
    ".asdk__list li.is-top{background:rgba(255,210,63,.14);border:1px solid rgba(255,210,63,.45);}",
    ".asdk__rank{font-family:'Press Start 2P',monospace;font-size:9px;color:#9d9bc4;min-width:26px;}",
    ".asdk__list li.is-top .asdk__rank{color:#ffd23f;}",
    ".asdk__who{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}",
    ".asdk__pts{font-family:'Press Start 2P',monospace;font-size:9px;color:#08f7fe;}",
    ".asdk__badge{display:inline-block;font-size:11px;padding:3px 8px;border-radius:20px;background:rgba(70,255,143,.14);",
    "color:#46ff8f;border:1px solid rgba(70,255,143,.45);margin-top:6px;}",
    ".asdk__close{position:absolute;top:10px;right:12px;background:none;border:0;color:#9d9bc4;font-size:22px;cursor:pointer;line-height:1;}"
  ].join("");

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function fmt(value) {
    var n = Number(value);
    return isFinite(n) ? n.toLocaleString("ko-KR") : String(value);
  }

  /**
   * 게임 오버 화면 — 이름을 묻고 점수를 저장한 뒤 이 게임의 TOP 10 을 보여 준다.
   * @param {number} score 이번 판 점수
   * @param {object} [options] { gameId, title, scoreLabel, onRestart }
   */
  function gameOver(score, options) {
    options = options || {};
    injectStyle();
    var gameId = String(options.gameId || settings.gameId || "").toLowerCase();
    var label = options.scoreLabel || "점";

    var root = document.createElement("div");
    root.className = "asdk";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "게임 결과");
    root.innerHTML =
      '<div class="asdk__box" style="position:relative">' +
        '<button class="asdk__close" type="button" aria-label="닫기">×</button>' +
        '<p class="asdk__kicker">GAME OVER</p>' +
        '<h2 class="asdk__title">' + (options.title || "수고했어요!") + "</h2>" +
        '<p class="asdk__score">' + fmt(score) + "<small>" + label + "</small></p>" +
        '<label class="asdk__label" for="asdk-name">랭킹에 남길 이름 (최대 16자)</label>' +
        '<input class="asdk__input" id="asdk-name" type="text" maxlength="16" placeholder="예: 기남" autocomplete="off" ' +
          'value="' + (getPlayerName().replace(/"/g, "&quot;")) + '" />' +
        '<div class="asdk__row">' +
          '<button class="asdk__btn" type="button" data-act="save">기록 남기기</button>' +
          '<button class="asdk__btn asdk__btn--ghost" type="button" data-act="close">닫기</button>' +
        "</div>" +
        '<p class="asdk__note" data-role="note"></p>' +
        '<p class="asdk__kicker" style="margin-top:18px">TOP 10</p>' +
        '<ol class="asdk__list" data-role="board"><li><span class="asdk__rank">-</span><span class="asdk__who">불러오는 중…</span></li></ol>' +
        (options.onRestart ? '<button class="asdk__btn asdk__btn--wide" type="button" data-act="restart">다시 하기 ▶</button>' : "") +
      "</div>";
    document.body.appendChild(root);

    var input = root.querySelector("#asdk-name");
    var note = root.querySelector('[data-role="note"]');
    var board = root.querySelector('[data-role="board"]');
    var saveBtn = root.querySelector('[data-act="save"]');

    function close() { root.remove(); }

    function paintBoard(rows) {
      if (!rows || !rows.length) {
        board.innerHTML = '<li><span class="asdk__rank">-</span><span class="asdk__who">아직 기록이 없어요 — 첫 1위!</span></li>';
        return;
      }
      board.innerHTML = rows.map(function (row) {
        return '<li class="' + (row.rank === 1 ? "is-top" : "") + '">' +
          '<span class="asdk__rank">' + (row.rank === 1 ? "1st" : row.rank) + "</span>" +
          '<span class="asdk__who">' + String(row.player_name).replace(/[<>&]/g, "") + "</span>" +
          '<span class="asdk__pts">' + fmt(row.score) + "</span></li>";
      }).join("");
    }

    getScores(gameId, 10).then(function (data) { paintBoard(data.scores); }).catch(function () {
      board.innerHTML = '<li><span class="asdk__rank">!</span><span class="asdk__who">랭킹을 불러오지 못했어요</span></li>';
    });

    saveBtn.addEventListener("click", async function () {
      var name = cleanName(input.value);
      if (!name) {
        note.className = "asdk__note asdk__note--error";
        note.textContent = "이름을 한 글자 이상 적어 주세요";
        input.focus();
        return;
      }
      saveBtn.disabled = true;
      note.className = "asdk__note";
      note.textContent = "기록하는 중…";
      try {
        var result = await submitScore(gameId, name, score);
        setPlayerName(name);
        var badge = document.createElement("span");
        badge.className = "asdk__badge";
        badge.textContent = result.duplicate ? "이미 기록됐어요" : result.rank + "위 / " + result.total + "명 중";
        if (result.is_personal_best && !result.duplicate) {
          badge.textContent += " · 내 최고 기록!";
        }
        note.className = "asdk__note asdk__note--ok";
        note.textContent = "랭킹에 올랐어요!";
        note.appendChild(document.createElement("br"));
        note.appendChild(badge);
        paintBoard(result.top);
        saveBtn.textContent = "저장됨 ✓";
      } catch (error) {
        note.className = "asdk__note asdk__note--error";
        note.textContent = (error && error.message) || "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.";
        saveBtn.disabled = false;
      }
    });

    root.querySelector(".asdk__close").addEventListener("click", close);
    root.querySelector('[data-act="close"]').addEventListener("click", close);
    var restart = root.querySelector('[data-act="restart"]');
    if (restart) {
      restart.addEventListener("click", function () {
        close();
        options.onRestart();
      });
    }
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter") { event.preventDefault(); saveBtn.click(); }
    });
    setTimeout(function () { input.focus(); input.select(); }, 120);
  }

  // --------------------------------------------------------------- 공개
  var ArcadeSDK = {
    init: function (options) {
      options = options || {};
      if (options.apiBase) settings.apiBase = String(options.apiBase).replace(/\/$/, "");
      if (options.gameId) settings.gameId = String(options.gameId).toLowerCase();
      flushPendingScores();
      return ArcadeSDK;
    },
    get apiBase() { return settings.apiBase; },
    get gameId() { return settings.gameId; },
    submitScore: submitScore,
    getScores: getScores,
    getBest: getBest,
    getGuestbook: getGuestbook,
    postGuestbook: postGuestbook,
    getPlayerName: getPlayerName,
    setPlayerName: setPlayerName,
    flushPendingScores: flushPendingScores,
    gameOver: gameOver,
    formatScore: fmt
  };

  global.ArcadeSDK = ArcadeSDK;
  ArcadeSDK.init();
})(window);
