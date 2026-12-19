/* receipt.js — 영수증 올리기 (2026-12-19 목사님: "영수증 같은 것은 폰으로 하게 되니까. 일단 내 폰에 시범적으로 깔아서 내 목회도구로 연결")
 * 휴대폰에서 찍거나 사진첩에서 고른 영수증을 비공개 보관함 receipts/<내 uid>/inbox/<날짜>/<해시>.jpg 에 넣는다.
 *   · 보관함 권한은 supabase/fin_claims_20261201.sql 그대로(넣기는 fin_can_claim() 인 사람이 자기 uid 폴더에만, 지우기는 아무도 못 함).
 *   · 사무실 PC 의 D:\클코저장소\영수증청구\폰영수증받기.py 가 10분마다 inbox 를 보고 새 사진을
 *     목회 작업실 7번 「영수증 청구」의 지금 묶음 원본\ 에 넣고 텔레그램으로 알린다.
 *   · 지금은 목사님만(fin_can_claim() = am_owner()). 회계·성도에게 열면 그분들 영수증은 재정부 청구(claims.html)로 가게 한다.
 *   · 안드로이드: 사진첩 「공유 → 노진교회」로 보낸 사진도 share.html 에서 [영수증으로 보내기] → 여기(?shared=1)로 넘어온다.
 */
(function () {
  "use strict";
  var SB = function () { return (window.SUPABASE_URL || "").replace(/\/$/, ""); };
  var AK = function () { return window.SUPABASE_ANON_KEY || ""; };
  var root = document.getElementById("rcpRoot");
  if (!root) return;
  var $ = function (s) { return root.querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var today = function () { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  var MAX_EDGE = 2400, MAX_BYTES = 2800000;   // 보관함 한 장 한도 3MB — 청구서에 붙여도 글씨가 보이는 크기

  function tok() { return (window.WPF && WPF.token && WPF.token()) || ""; }
  function refresh() { var sb = window.__sb; return (sb && sb.auth) ? sb.auth.getSession().then(function () {}, function () {}) : Promise.resolve(); }
  function call(url, opt, retried) {
    opt = opt || {}; opt.headers = Object.assign({ apikey: AK(), Authorization: "Bearer " + tok() }, opt.headers || {});
    return fetch(url, opt).then(function (r) {
      if (r.status === 401 && !retried) return refresh().then(function () { return call(url, opt, true); });
      if (!r.ok) return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) {} var err = new Error((j && (j.message || j.error)) || t || ("HTTP " + r.status)); err.status = r.status; err.body = t; throw err; });
      return r.status === 204 ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  function rpc(fn, params) { return call(SB() + "/rest/v1/rpc/" + fn, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(params || {}) }); }
  function myUid() { try { return JSON.parse(atob(tok().split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; } catch (e) { return ""; } }

  var P = {}, UID = "", ITEMS = [];   // ITEMS: {file, url, state: ""|"up"|"ok"|"dup"|"err", msg}

  // ── 사진 줄이기(가로·세로 2400 안, 3MB 안 JPEG). 사진 방향은 찍힌 대로 바로 세운다 ──
  function decodeImage(file) {
    return (window.createImageBitmap ? createImageBitmap(file, { imageOrientation: "from-image" }) : Promise.reject()).catch(function () {
      return new Promise(function (res, rej) { var u = URL.createObjectURL(file), im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error("사진을 열지 못했습니다")); }; im.src = u; });
    });
  }
  function shrink(file) {
    return decodeImage(file).then(function (bmp) {
      var W = bmp.width, H = bmp.height, k = Math.min(1, MAX_EDGE / Math.max(W, H));
      var c = document.createElement("canvas"); c.width = Math.round(W * k); c.height = Math.round(H * k);
      var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (res) {
        var q = 0.88;
        (function go() {
          c.toBlob(function (b) {
            if (b && b.size > MAX_BYTES && q > 0.5) { q -= 0.08; go(); return; }
            if (b && b.size > MAX_BYTES) { c.width = Math.round(c.width * 0.75); c.height = Math.round(c.height * 0.75); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height); q = 0.85; go(); return; }
            res(b);
          }, "image/jpeg", q);
        })();
      });
    });
  }
  function hashOf(blob) {
    return blob.arrayBuffer().then(function (buf) { return crypto.subtle.digest("SHA-256", buf); })
      .then(function (b) { return Array.from(new Uint8Array(b)).slice(0, 12).map(function (x) { return x.toString(16).padStart(2, "0"); }).join(""); });
  }
  function put(path, blob) {
    return fetch(SB() + "/storage/v1/object/receipts/" + path, { method: "POST", headers: { apikey: AK(), Authorization: "Bearer " + tok(), "Content-Type": "image/jpeg", "x-upsert": "false" }, body: blob })
      .then(function (r) {
        if (r.ok) return "ok";
        return r.text().then(function (t) { if (r.status === 409 || /exists|Duplicate/i.test(t)) return "dup"; throw new Error(t || ("HTTP " + r.status)); });
      });
  }

  // ── 안드로이드 공유(share.html → ?shared=1): 서비스워커가 넣어 둔 사진 받기 ──
  function idb(mode, fn) {
    return new Promise(function (resolve) {
      try {
        var req = indexedDB.open("wpc-share", 1);
        req.onupgradeneeded = function () { var db = req.result; if (!db.objectStoreNames.contains("pending")) db.createObjectStore("pending", { keyPath: "id" }); };
        req.onsuccess = function () { try { var tx = req.result.transaction("pending", mode); fn(tx.objectStore("pending"), resolve); tx.onerror = function () { resolve(null); }; } catch (e) { resolve(null); } };
        req.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }
  function takeShared() {
    if (!/[?&]shared=1/.test(location.search)) return Promise.resolve([]);
    return idb("readonly", function (st, done) { var g = st.get(1); g.onsuccess = function () { done(g.result || null); }; g.onerror = function () { done(null); }; })
      .then(function (p) {
        var files = ((p && p.files) || []).filter(function (f) { return f && f.size && /^image\//.test(f.type || ""); });
        return idb("readwrite", function (st, done) { st.delete(1); done(); }).then(function () { return files; });
      });
  }

  function boot() {
    if (!tok()) {
      root.innerHTML = '<div class="rcp-card"><h3>로그인이 필요합니다</h3><p class="rcp-note">영수증을 올리려면 먼저 홈페이지에 로그인해 주세요.</p>' +
        '<p style="margin:12px 0 0"><a class="btn btn-solid" href="story.html">로그인하러 가기</a></p></div>';
      return;
    }
    rpc("my_perms").then(function (p) {
      P = p || {}; UID = myUid();
      if (!P.canClaims) { root.innerHTML = '<div class="rcp-card"><h3>권한이 필요합니다</h3><p class="rcp-note">영수증 청구는 <b>부서 회계·위원장</b>만 쓸 수 있습니다. 맡으신 분은 담임목사님께 권한을 받으세요(교적관리 ▸ 권한 관리 ▸ 재정 청구).</p></div>'; return; }
      // 부서 회계·위원장(2026-12-19): 영수증은 재정부 청구서(claims.html)로 — 예산 항목·받을 계좌를 적어 재정부 확인 → 담임목사 결재 → 지급
      if (!P.isOwner) {
        return rpc("fin_my_claim_role").catch(function () { return {}; }).then(function (me) {
          me = me || {};
          var who = ((me.dept || "") + " " + (me.role || "")).trim();
          root.innerHTML = '<div class="rcp-card"><h3>' + (who ? esc(who) + "님, " : "") + "영수증 청구</h3>" +
            '<p class="rcp-note">영수증 사진을 찍어 <b>재정부 청구서</b>로 내 주세요. 예산 항목과 받으실 계좌를 고르면 재정부 확인 → 담임목사 결재 → 지급 순서로 처리됩니다.</p>' +
            '<a class="rcp-go" style="text-align:center;text-decoration:none" href="claims.html">📷 재정부 청구서 쓰기</a></div>';
        });
      }
      return takeShared().then(function (files) { render(); addFiles(files); loadRecent(); });
    }).catch(function (e) { root.innerHTML = '<div class="rcp-card"><p class="rcp-msg err">불러오지 못했습니다: ' + esc(e.message) + "</p></div>"; });
  }

  function render() {
    root.innerHTML =
      '<div class="rcp-card">' +
        "<h3>영수증 찍어 올리기</h3>" +
        '<p class="rcp-note">한 번에 여러 장 올릴 수 있습니다. 긴 영수증은 나눠 찍어도 됩니다.</p>' +
        '<div class="rcp-pick">' +
          '<button type="button" class="cam" id="rcCam"><b>📷</b>사진 찍기</button>' +
          '<button type="button" class="gal" id="rcGal"><b>🖼️</b>사진첩에서</button>' +
        "</div>" +
        '<input type="file" id="rcCamIn" accept="image/*" capture="environment" hidden>' +
        '<input type="file" id="rcGalIn" accept="image/*" multiple hidden>' +
        '<div class="rcp-thumbs" id="rcThumbs"></div>' +
        '<div class="rcp-dest">🖥️ <span>올리면 <b>사무실 PC 목회 작업실 「영수증 청구」</b>로 들어갑니다 (10분 안, 받으면 텔레그램 알림)</span></div>' +
        '<button type="button" class="rcp-go" id="rcGo" disabled>올리기</button>' +
        '<div class="rcp-msg" id="rcMsg"></div>' +
      "</div>" +
      '<div class="rcp-card"><h3>최근 올린 영수증</h3><ul class="rcp-list" id="rcRecent"><li><span>불러오는 중…</span><span></span></li></ul></div>' +
      '<div class="rcp-card"><h3>더 편하게 쓰는 법</h3><ol class="rcp-steps">' +
        "<li>이 화면을 휴대폰 홈 화면에 두면 앱처럼 바로 열립니다 (크롬 ⋮ → <b>홈 화면에 추가</b>).</li>" +
        "<li>갤러리에 이미 있는 영수증은 사진을 열고 <b>공유 → 노진교회</b> → [영수증으로 보내기].</li>" +
        "<li>카드 앱 결제 화면은 캡처해서 그대로 올리셔도 됩니다.</li>" +
      "</ol></div>";
    $("#rcCam").onclick = function () { $("#rcCamIn").click(); };
    $("#rcGal").onclick = function () { $("#rcGalIn").click(); };
    $("#rcCamIn").onchange = function (e) { addFiles(Array.from(e.target.files || [])); e.target.value = ""; };
    $("#rcGalIn").onchange = function (e) { addFiles(Array.from(e.target.files || [])); e.target.value = ""; };
    $("#rcGo").onclick = uploadAll;
  }
  function addFiles(files) {
    (files || []).forEach(function (f) { if (f && /^image\//.test(f.type || "image/")) ITEMS.push({ file: f, url: URL.createObjectURL(f), state: "", msg: "" }); });
    drawThumbs();
  }
  function drawThumbs() {
    var box = $("#rcThumbs"); if (!box) return;
    var LBL = { up: "올리는 중…", ok: "✔ 올림", dup: "✔ 이미 올린 사진", err: "다시 시도" };
    box.innerHTML = ITEMS.map(function (it, i) {
      return '<div class="rcp-th"><img src="' + it.url + '" alt="영수증 ' + (i + 1) + '">' +
        (it.state === "" || it.state === "err" ? '<button type="button" class="x" data-i="' + i + '" aria-label="빼기">×</button>' : "") +
        (it.state ? '<div class="st' + (it.state === "err" ? " err" : "") + '">' + LBL[it.state] + "</div>" : "") + "</div>";
    }).join("");
    box.querySelectorAll(".x").forEach(function (b) { b.onclick = function () { var i = +b.dataset.i; URL.revokeObjectURL(ITEMS[i].url); ITEMS.splice(i, 1); drawThumbs(); }; });
    var left = ITEMS.filter(function (it) { return it.state === "" || it.state === "err"; }).length, go = $("#rcGo");
    go.disabled = !left; go.textContent = left ? "영수증 " + left + "장 올리기" : "올리기";
  }
  function uploadAll() {
    var go = $("#rcGo"), msg = $("#rcMsg"), day = today(), okN = 0, dupN = 0, errN = 0;
    go.disabled = true; msg.className = "rcp-msg"; msg.textContent = "";
    var todo = ITEMS.filter(function (it) { return it.state === "" || it.state === "err"; });
    return todo.reduce(function (p, it, k) {
      return p.then(function () {
        it.state = "up"; drawThumbs(); msg.textContent = "올리는 중… " + (k + 1) + "/" + todo.length;
        return shrink(it.file).then(function (blob) {
          return hashOf(blob).then(function (h) { return put(UID + "/inbox/" + day + "/" + h + ".jpg", blob); });
        }).then(function (r) { it.state = r; if (r === "ok") okN++; else dupN++; }, function (e) { it.state = "err"; it.msg = e.message; errN++; });
      }).then(drawThumbs);
    }, Promise.resolve()).then(function () {
      var parts = [];
      if (okN) parts.push(okN + "장 올렸습니다");
      if (dupN) parts.push(dupN + "장은 이미 올린 사진이라 건너뛰었습니다");
      if (errN) parts.push(errN + "장은 실패했습니다 — [올리기]를 다시 눌러 주세요");
      msg.className = "rcp-msg " + (errN ? "err" : "ok");
      msg.textContent = parts.join(" · ") + (okN && !errN ? ". 사무실 PC 가 10분 안에 받아 갑니다." : "");
      if (errN) { var e1 = ITEMS.filter(function (it) { return it.state === "err"; })[0]; if (e1 && e1.msg) msg.textContent += " (" + e1.msg.slice(0, 120) + ")"; }
      loadRecent();
    });
  }
  // 최근 올린 것: inbox 아래 날짜 폴더별 장수(최근 7개 날짜)
  function list(prefix) { return call(SB() + "/storage/v1/object/list/receipts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefix: prefix, limit: 200, sortBy: { column: "name", order: "desc" } }) }); }
  function loadRecent() {
    var ul = $("#rcRecent"); if (!ul) return;
    list(UID + "/inbox/").then(function (days) {
      days = (days || []).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d.name); }).slice(0, 7);
      if (!days.length) { ul.innerHTML = "<li><span>아직 올린 영수증이 없습니다</span><span></span></li>"; return; }
      return Promise.all(days.map(function (d) { return list(UID + "/inbox/" + d.name + "/").then(function (fs) { return { day: d.name, n: (fs || []).filter(function (f) { return /\.jpg$/i.test(f.name); }).length }; }, function () { return { day: d.name, n: 0 }; }); }))
        .then(function (rows) { ul.innerHTML = rows.map(function (r) { return "<li><span>" + esc(r.day) + "</span><span>" + r.n + "장</span></li>"; }).join(""); });
    }).catch(function () { ul.innerHTML = "<li><span>목록을 불러오지 못했습니다</span><span></span></li>"; });
  }

  // 로그인 정보가 늦게 깔리는 경우를 위해 조금 기다렸다 시작
  var tries = 0;
  (function wait() { if (tok() || tries++ > 15) boot(); else setTimeout(wait, 200); })();
})();
