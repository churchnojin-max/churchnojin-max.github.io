/* 재정부 파일 문지기 (2026-12-29 목사님: "정해진 파일이 아닌 다른 파일이 들어오면 거절")
 *  · 이름 끝(확장자)이 아니라 파일 속 첫머리를 읽어 진짜 종류를 알아낸다. 이름과 속이 다르면 거절한다.
 *  · 헌금 칸: 사진과 PDF만. PDF는 쪽마다 사진으로 새로 그려서 쓰므로 속에 숨은 것이 남지 않는다.
 *  · 매크로가 든(들 수 있는) 엑셀·워드, 프로그램 파일은 받지 않는다.
 *  FinGuard.look(file, only) → {kind, ext, type}   only = "사진PDF" 이면 사진과 PDF만
 *  FinGuard.pages(file)      → [사진 파일…]        PDF 쪽마다
 */
(function () {
  "use strict";
  var MB = 1048576, NAMES = { image: ["jpg", "jpeg", "jfif", "png", "webp", "heic", "heif"], pdf: ["pdf"], xlsx: ["xlsx"], docx: ["docx"], hwpx: ["hwpx"], rtf: ["rtf", "doc"], text: ["csv", "xls"] };
  var OUT = { pdf: ["pdf", "application/pdf"], xlsx: ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], docx: ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], hwpx: ["hwpx", "application/hwp+zip"], rtf: ["rtf", "application/rtf"], text: ["txt", "text/plain"], image: ["jpg", "image/jpeg"] };
  function no(m) { var e = new Error(m); e.guard = true; return e; }
  function latin(u, a, b) { var s = "", i; for (i = a; i < b; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, Math.min(b, i + 32768))); return s; }
  function kindOf(u) {
    var h = latin(u, 0, Math.min(u.length, 1024));
    if (h.slice(0, 3) === "\xFF\xD8\xFF" || h.slice(0, 8) === "\x89PNG\r\n\x1A\n" || (h.slice(0, 4) === "RIFF" && h.slice(8, 12) === "WEBP") || (h.slice(4, 8) === "ftyp" && /^(heic|heix|hevc|heim|heis|mif1|msf1)/.test(h.slice(8, 12)))) return "image";
    if (h.indexOf("%PDF-") >= 0) return "pdf";
    if (h.slice(0, 4) === "PK\x03\x04") {
      var z = latin(u, 0, u.length);
      if (/vbaProject|vbaData|macrosheets\//i.test(z)) return "macro";
      return z.indexOf("xl/workbook.xml") >= 0 ? "xlsx" : z.indexOf("word/document.xml") >= 0 ? "docx" : /Contents\/section\d+\.xml/.test(z) ? "hwpx" : "zip";
    }
    if (h.slice(0, 5) === "{\\rtf") return /\\obj(ect|data|emb|link|autlink)/i.test(latin(u, 0, u.length)) ? "macro" : "rtf";
    if (h.slice(0, 4) === "\xD0\xCF\x11\xE0") return "old";
    if (h.slice(0, 2) === "MZ" || h.slice(0, 4) === "\x7FELF" || h.slice(0, 2) === "#!") return "program";
    if (h.indexOf("\0") >= 0 || /^[\s\xEF\xBB\xBF]*</.test(h)) return "other";
    return /(^|[\t,"\n])\s*[=@+-]\s*[A-Za-z]+\s*\|/.test(latin(u, 0, u.length)) ? "macro" : "text";
  }
  function look(f, only) {
    var ext = (f.name.indexOf(".") >= 0 ? f.name.split(".").pop() : "").toLowerCase(), two = only === "사진PDF", can = two ? "사진(JPG·PNG)과 PDF만 받습니다." : "사진, PDF, 엑셀(xlsx), 워드(docx), 한글(hwpx)만 받습니다.";
    if (!f.size) return Promise.reject(no("빈 파일입니다."));
    if (f.size > 25 * MB) return Promise.reject(no("파일이 너무 큽니다. 25MB까지 올릴 수 있습니다."));
    return f.arrayBuffer().then(function (b) {
      var k = kindOf(new Uint8Array(b));
      if (k === "program") throw no("프로그램 파일이라 받지 않습니다. " + can);
      if (two && k !== "image" && k !== "pdf") throw no(can);
      if (k === "macro" || ext === "xlsm" || ext === "docm" || ext === "xlsb") throw no("매크로(자동으로 도는 프로그램)가 들어 있거나 들어갈 수 있는 파일이라 받지 않습니다. PDF로 저장해 올려 주세요.");
      if (k === "old") throw no(ext === "hwp" ? "옛 한글(.hwp) 파일입니다. 한글에서 PDF로 저장해 올려 주세요." : "옛 엑셀·워드 형식은 매크로가 숨을 수 있어 받지 않습니다. 엑셀은 xlsx, 워드는 docx 또는 PDF로 다시 저장해 올려 주세요.");
      if (!NAMES[k]) throw no(can);
      if (NAMES[k].indexOf(ext) < 0) throw no("파일 이름과 속 내용이 서로 달라 받지 않습니다. " + can);
      return { kind: k, ext: OUT[k][0], type: OUT[k][1] };
    }, function () { throw no("파일을 읽지 못했습니다. 다시 골라 주세요."); });
  }
  // ── PDF 열기: 홈페이지에 넣어 둔 도구(pdf.js)로. 속에 든 스크립트는 돌지 않는다 ──
  var BASE = new URL("vendor/pdfjs-4.10.38/", document.currentScript.src).href, LIB = null;
  function open(f) {
    LIB = LIB || import(BASE + "pdf.min.mjs").then(function (L) { L.GlobalWorkerOptions.workerSrc = BASE + "pdf.worker.min.mjs"; return L; }).catch(function () { LIB = null; throw no("PDF 읽는 도구를 불러오지 못했습니다. 인터넷을 확인하고 다시 해 주세요."); });
    return LIB.then(function (L) { return f.arrayBuffer().then(function (b) { return L.getDocument({ data: b, isEvalSupported: false, enableXfa: false, disableFontFace: false }).promise; }); }).catch(function (e) {
      throw e.guard ? e : no(e.name === "PasswordException" ? "비밀번호가 걸린 PDF입니다. 비밀번호를 풀어 다시 저장해 주세요." : "PDF가 깨졌거나 진짜 PDF가 아닙니다."); });
  }
  function clean(f) {   // 자료 올리기의 PDF: 스크립트나 숨은 첨부가 있으면 거절
    return open(f).then(function (d) { return Promise.all([d.getJSActions(), d.getAttachments(), d.getOpenAction(), f.arrayBuffer()]).then(function (r) {
      d.destroy(); if (r[0] || r[1] || (r[2] && r[2].action) || /\/(Launch|JavaScript|RichMedia)\b/.test(latin(new Uint8Array(r[3]), 0, f.size))) throw no("이 PDF에는 자동으로 도는 기능이나 숨은 첨부 파일이 들어 있어 받지 않습니다. 종이를 다시 스캔하거나 사진으로 올려 주세요."); }); });
  }
  function pages(f, max) {
    return open(f).then(function (d) {
      if (d.numPages > max) { var n = d.numPages; d.destroy(); throw no(n + "쪽짜리 PDF입니다. 헌금 내역서는 한 번에 " + max + "쪽까지입니다."); }
      var out = [], base = f.name.replace(/\.[^.]+$/, ""), p = Promise.resolve();
      for (var i = 1; i <= d.numPages; i++) (function (i) { p = p.then(function () { return d.getPage(i); }).then(function (g) {
        var v = g.getViewport({ scale: 1 }), w = g.getViewport({ scale: 2400 / Math.max(v.width, v.height) }), c = document.createElement("canvas"); c.width = Math.round(w.width); c.height = Math.round(w.height);
        return g.render({ canvasContext: c.getContext("2d", { alpha: false }), viewport: w, background: "#fff" }).promise.then(function () { return new Promise(function (ok, bad) { c.toBlob(function (b) { b ? ok(b) : bad(new Error("그림")); }, "image/jpeg", 0.92); }); }).then(function (b) { out.push(new File([b], base + " " + i + "쪽.jpg", { type: "image/jpeg" })); });
      }); })(i);
      return p.then(function () { d.destroy(); return out; }, function () { d.destroy(); throw no("PDF를 그림으로 바꾸지 못했습니다. 사진으로 올려 주세요."); });
    });
  }
  window.FinGuard = { look: look, pages: pages, clean: clean };
})();
