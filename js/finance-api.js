/* finance-api.js — 재정/교적 데이터 계층 (Supabase 어댑터)
 * 기존 Apps Script(WPF.call)를 그대로 대체: 같은 action 이름·반환 형태를 Supabase로 처리.
 * → finance.js / gyojeok.js / affairs.js 는 수정 없이 동작.
 * 콘솔: [finance-api.js] v20260701di (Supabase)
 */
console.log('[finance-api.js] v20260701lib14 (Supabase + exportSermonPdf→AppsScript)');

window.WPF = (function () {
  var SB = function () { return window.SUPABASE_URL || ''; };
  var AK = function () { return window.SUPABASE_ANON_KEY || ''; };
  function ref() { try { return SB().match(/https:\/\/([^.]+)\./)[1]; } catch (e) { return ''; } }
  function token() {
    try {
      var raw = sessionStorage.getItem('sb-' + ref() + '-auth-token');
      if (!raw) return null;
      var s = JSON.parse(raw);
      return (s && (s.access_token || (s.currentSession && s.currentSession.access_token))) || null;
    } catch (e) { return null; }
  }
  function loggedIn() { return !!token(); }
  function num(x) { return Number(String(x == null ? '' : x).replace(/[^\d.-]/g, '')) || 0; }

  // ── Supabase REST / RPC ──
  function headers(prefer) {
    var h = { apikey: AK(), 'Content-Type': 'application/json' };
    var t = token(); if (t) h.Authorization = 'Bearer ' + t;
    if (prefer) h.Prefer = prefer;
    return h;
  }
  // 로그인 열쇠(access token)는 1시간이면 끝난다. 오래 열어 둔 창에서 지난 열쇠로 부르면 'JWT expired'(PGRST303) 오류
  // → 끝났거나 1분 안에 끝나면 supabase-js(window.__sb, auth.js)에게 새로 받아 오게 한 뒤 부른다
  function fresh() {
    try {
      var raw = sessionStorage.getItem('sb-' + ref() + '-auth-token');
      var s = raw && JSON.parse(raw);
      var exp = s && (s.expires_at || (s.currentSession && s.currentSession.expires_at));
      if (!exp || exp * 1000 > Date.now() + 60000) return Promise.resolve();
    } catch (e) { return Promise.resolve(); }
    // auth.js는 layout.js가 나중에 불러오므로, 아직 없으면 'sb-ready'를 잠깐(최대 5초) 기다린다
    var ready = window.__sb ? Promise.resolve() : new Promise(function (res) {
      var t = setTimeout(res, 5000);
      window.addEventListener('sb-ready', function () { clearTimeout(t); res(); }, { once: true });
    });
    return ready.then(function () {
      var sb = window.__sb;
      return (sb && sb.auth) ? sb.auth.getSession().then(function () {}, function () {}) : null;
    });
  }
  function rest(method, path, body, prefer) {
    return fresh().then(function () {
      var opt = { method: method, headers: headers(prefer) };
      if (body != null) opt.body = JSON.stringify(body);
      return fetch(SB() + '/rest/v1/' + path, opt);
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(t || ('HTTP ' + r.status)); });
      return (r.status === 204) ? null : r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  function rpc(fn, params) {
    return fresh().then(function () {
      return fetch(SB() + '/rest/v1/rpc/' + fn, { method: 'POST', headers: headers(), body: JSON.stringify(params || {}) });
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        // DB가 직접 낸 오류(raise exception, P0001)는 문장만 보여 준다. 그 밖에는 원래대로(오류 번호로 판단하는 곳이 있어서)
        var j = null; try { j = JSON.parse(t); } catch (e) {}
        throw new Error(j && j.code === 'P0001' && j.message ? j.message : (t || ('HTTP ' + r.status)));
      });
      return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
  }
  // PostgREST는 요청당 최대 1000행 → offset 으로 전부 가져옴(안정 정렬: order=id 필요)
  function restAll(path) {
    var PAGE = 1000, all = [];
    function next(off) {
      var sep = path.indexOf('?') >= 0 ? '&' : '?';
      return rest('GET', path + sep + 'limit=' + PAGE + '&offset=' + off).then(function (rows) {
        rows = rows || []; all = all.concat(rows);
        return rows.length < PAGE ? all : next(off + PAGE);
      });
    }
    return next(0);
  }

  // ── Apps Script(/exec) 직접 호출 ──
  // Supabase로 대체 불가한 기능(구글드라이브 PDF 생성 등)은 기존 Apps Script 백엔드를 그대로 사용.
  // Content-Type: text/plain 으로 프리플라이트(OPTIONS) 회피. 토큰은 Supabase access_token.
  function appsScript(action, params) {
    var url = window.FINANCE_API_URL || '';
    if (!url) return Promise.reject(new Error('FINANCE_API_URL 미설정'));
    var payload = { action: action, token: token() };
    if (params) { for (var k in params) { if (Object.prototype.hasOwnProperty.call(params, k)) payload[k] = params[k]; } }
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.text(); })
      .then(function (t) {
        var j; try { j = JSON.parse(t); } catch (e) { throw new Error('서버 응답을 해석할 수 없습니다.'); }
        if (!j || !j.ok) throw new Error((j && j.error) || '요청이 실패했습니다.');
        return j;
      });
  }

  // ── 매핑 헬퍼 (Supabase 컬럼 ↔ 기존 한글 키) ──
  function gjOut(r) {
    return {
      '교적ID': r.id, '교적번호': r.gyojeok_id, '이름': r.name, '생년월일': r.birth, '매칭키': r.member_key,
      '세대주': r.head, '관계': r.relation, '배우자': r.spouse, '배우자매칭키': r.spouse_key,
      '그룹': r.groups, '직책': r.role, '신급': r.grade, '성별': r.sex, '휴대폰': r.phone,
      '주소': r.address, '회원상태': r.status, '사진': r.photo, '세례일': r.baptism_date,
      '임직일': r.ordination_date, '소속그룹': r.belong_groups, '부모세대': r.origin_head,
      '등록일': r.reg_date, '음력생일': !!r.birth_lunar, '직전교회': r.prev_church,
      '인도자': r.referrer, '심방여부': r.visited, '특이사항': r.note, '생성일': r.created_at,
      '집전화': r.home_phone, '직장주소': r.work_address, '직장전화': r.work_phone,
      '구역직분': r.district_role, '기관직책': r.org_role, '세례여부': !!r.baptized,
      '세례일메모': r.baptism_note, '세례받은교회': r.baptism_church, '집례자': r.baptism_by,
      '가족사항': r.family_note
    };
  }
  var GJ_MAP = { '이름': 'name', '생년월일': 'birth', '매칭키': 'member_key', '세대주': 'head', '관계': 'relation', '배우자': 'spouse', '배우자매칭키': 'spouse_key', '그룹': 'groups', '직책': 'role', '신급': 'grade', '성별': 'sex', '휴대폰': 'phone', '주소': 'address', '회원상태': 'status', '사진': 'photo', '세례일': 'baptism_date', '임직일': 'ordination_date', '소속그룹': 'belong_groups', '부모세대': 'origin_head', '등록일': 'reg_date', '음력생일': 'birth_lunar', '직전교회': 'prev_church', '인도자': 'referrer', '심방여부': 'visited', '특이사항': 'note',
    '집전화': 'home_phone', '직장주소': 'work_address', '직장전화': 'work_phone', '구역직분': 'district_role', '기관직책': 'org_role', '세례여부': 'baptized', '세례일메모': 'baptism_note', '세례받은교회': 'baptism_church', '집례자': 'baptism_by', '가족사항': 'family_note', '교적번호': 'gyojeok_id' };
  var GJ_DATECOLS = { birth: 1, baptism_date: 1, ordination_date: 1, reg_date: 1 };
  var GJ_BOOLCOLS = { birth_lunar: 1, baptized: 1 };
  var GJ_NUMCOLS = { gyojeok_id: 1 };   // 정수 컬럼 — 빈 칸은 '' 가 아니라 null 로 보내야 저장된다
  var GJ_MINISTER_BASE = 7000;          // 7000번대 = 담임목사·교역자 가정 전용(성도 번호와 분리)
  function gjVal(col, val) {
    if (GJ_DATECOLS[col] && (val === '' || val == null)) return null;
    if (GJ_BOOLCOLS[col]) return !!val;
    if (GJ_NUMCOLS[col]) { if (val === '' || val == null) return null; var n = Number(val); return isNaN(n) ? null : n; }
    return val;
  }
  function memOut(r) { return { name: r.name, key: r.member_key, birth: r.birth, group: r.groups, role: r.role, spouse: r.spouse, spouseKey: r.spouse_key, head: r.head, rel: r.relation, address: r.address || '', family: r.family_note || '' }; }
  function recOut(r) { return { id: r.id, no: r.receipt_no, fy: r.fy, key: r.member_key, name: r.donor_name, birth: r.donor_birth, rrn: r.donor_rrn, addr: r.donor_addr, includedKeys: r.included_keys || [], detail: r.detail, spouse: r.spouse, period: r.period_label, amount: r.amount, cnt: r.cnt, method: r.method, status: r.status, issuedBy: r.issued_by, issuedAt: r.issued_at, cancelledAt: r.cancelled_at }; }
  function accOut(r) { return { '구분': r.atype, '분류': (r.atype === '수입' ? '헌금' : (r.category || '')), '계정명': r.name, '계정코드': r.code, '상위': r.category }; }
  function offOut(r) { return { '전표ID': 'O' + r.id, '일자': r.offer_date, '구분': '수입', '종류': '헌금', '계정': r.category || '', '예배': r.service || '', '헌금자': r.giver || '', '매칭키': r.member_key || '', '금액': r.amount, '수단': r.method || '', '적요': r.memo || '', '입력자': r.created_by || '', '입력일': r.created_at || '', '수정자': r.updated_by || '', '수정일': r.updated_at || '' }; }
  function expOut(r) { return { '전표ID': 'E' + r.id, '일자': r.exp_date, '구분': '지출', '종류': '일반', '계정': r.account || '', '예배': '', '헌금자': r.payee || '', '매칭키': '', '금액': r.amount, '수단': r.method || '', '적요': r.memo || '', '입력자': r.created_by || '', '입력일': r.created_at || '', '수정자': r.updated_by || '', '수정일': r.updated_at || '' }; }
  function budOut(r) { return { '계정코드': r.code, '계정이름': r.name, '구분': r.atype, '예산': r.budget, '전년예산': r.prev_budget, '전년결산': r.prev_actual }; }
  function toOffering(v) { return { offer_date: v.date || null, category: v.account || null, service: v.service || null, giver: v.payer || null, member_key: v.memberKey || null, amount: num(v.amount), method: v.method || null, memo: v.memo || null }; }
  function toExpense(v) { return { exp_date: v.date || null, account: v.account || null, category: null, payee: v.payer || null, amount: num(v.amount), method: v.method || null, memo: v.memo || null }; }

  // ── 액션 라우팅 (Apps Script 호환) ──
  function call(action, params) {
    params = params || {};
    switch (action) {
      case 'me':
        return rpc('my_profile').then(function (m) { m = m || {}; m.ok = true; return m; });
      case 'match':
        return rpc('match_member', { p_name: params.name, p_birth: params.birth });
      case 'myOfferings':
        return rpc('my_profile').then(function (me) {
          me = me || {};
          var keys = [me.memberKey, me.spouseKey].filter(Boolean);
          if (!keys.length) return { ok: true, offerings: [], total: 0, spouse: me.spouse || '' };
          var inlist = keys.map(function (k) { return '"' + encodeURIComponent(k) + '"'; }).join(',');
          return restAll('offerings?select=offer_date,category,service,giver,member_key,amount&member_key=in.(' + inlist + ')&order=id').then(function (rows) {
            var list = (rows || []).map(function (o) { return { date: o.offer_date, account: o.category || '', service: o.service || '', amount: o.amount, giver: o.giver || '', who: (me.spouseKey && o.member_key === me.spouseKey) ? 'spouse' : 'self' }; });
            return { ok: true, offerings: list, total: list.reduce(function (s, o) { return s + (Number(o.amount) || 0); }, 0), spouse: me.spouse || '' };
          });
        });
      case 'memberOfferings': {
        // 교적 상세의 '가정 헌금 내역'(읽기 전용) — 가족의 매칭키로 찾고, 매칭키 없이 이름만 적힌 헌금도 함께.
        // 재정 권한이 없으면 DB 규칙(offerings_select)에 막혀 본인 것 말고는 오지 않는다.
        var mkeys = (params.keys || []).filter(Boolean), mnames = (params.names || []).filter(Boolean);
        var qv = function (s) { return '"' + encodeURIComponent(String(s).replace(/"/g, '')) + '"'; };
        var osel = 'offerings?select=id,offer_date,category,service,giver,member_key,amount&order=offer_date.desc,id.desc';
        var jobs = [];
        if (mkeys.length) jobs.push(restAll(osel + '&member_key=in.(' + mkeys.map(qv).join(',') + ')').then(function (r) { return { rows: r, byName: false }; }));
        if (mnames.length) jobs.push(restAll(osel + '&member_key=is.null&giver=in.(' + mnames.map(qv).join(',') + ')').then(function (r) { return { rows: r, byName: true }; }));
        return Promise.all(jobs).then(function (res) {
          var seen = {}, list = [];
          res.forEach(function (j) {
            (j.rows || []).forEach(function (o) {
              if (seen[o.id]) return; seen[o.id] = 1;
              list.push({ date: o.offer_date || '', account: o.category || '', service: o.service || '', giver: o.giver || '', key: o.member_key || '', amount: Number(o.amount) || 0, byName: j.byName });
            });
          });
          list.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
          return { ok: true, offerings: list };
        });
      }
      case 'myFamily':
        return rpc('my_family').then(function (rows) { return { ok: true, members: rows || [] }; });
      case 'masters':
        return Promise.all([
          rest('GET', 'gyojeok?select=*&order=name&limit=20000'),
          rest('GET', 'budget?select=code,name,atype&order=code&limit=5000'),
          rest('GET', 'services?select=*&order=sort&limit=500')
        ]).then(function (res) {
          // 계정과목(드롭다운)은 budget 테이블 단일 소스에서 파생: 0000(항)은 원래 제외하고 목만 쓴다.
          // 다만 "차량헌금(항)"처럼 하위 목을 하나도 안 만든 항은 그 자체를 계정으로 못 쓰게 되어
          // 버려지는 항목이 생기므로(목이 있는 "절기헌금"만 정상 동작), 하위 목이 하나도 없는 항은
          // 자기 자신을 계정으로 그대로 사용한다.
          var bud = res[1] || [], nameByCode = {};
          bud.forEach(function (b) { nameByCode[b.code] = b.name; });
          var hasChild = {};
          bud.forEach(function (b) {
            var code = String(b.code || '');
            if (code.slice(-4) !== '0000') hasChild[code.slice(0, 3) + '0000'] = true;
          });
          var accounts = bud.filter(function (b) {
            var code = String(b.code || '');
            return code.slice(-4) !== '0000' || !hasChild[code];
          }).map(function (b) {
            var code = String(b.code || '');
            var isGroupLeaf = code.slice(-4) === '0000'; // 목이 없어 자기 자신을 계정으로 쓰는 항
            var parent = code.slice(0, 3) + '0000';
            return { '구분': b.atype, '분류': (b.atype === '수입' ? '헌금' : (isGroupLeaf ? '' : (nameByCode[parent] || ''))), '계정명': b.name, '계정코드': b.code, '상위': isGroupLeaf ? '' : (nameByCode[parent] || '') };
          });
          return {
            ok: true,
            members: (res[0] || []).map(memOut),
            accounts: accounts,
            services: (res[2] || []).filter(function (s) { return s.active !== false; }).map(function (s) { return { '예배명': s.name }; })
          };
        });
      case 'addAccount':
        return rest('POST', 'budget', { code: params.code, name: params.name, atype: params.atype, budget: num(params.budget), prev_budget: 0, prev_actual: 0 }, 'return=minimal').then(function () { return { ok: true }; });
      case 'updateAccount':
        return rest('PATCH', 'budget?code=eq.' + encodeURIComponent(params.code), params.fields || {}, 'return=minimal').then(function () { return { ok: true }; });
      case 'deleteAccount':
        return rest('DELETE', 'budget?code=eq.' + encodeURIComponent(params.code), null, 'return=representation').then(function (rows) { return { ok: true, deleted: (rows || []).length }; });
      case 'deleteAccountTree': // 항 + 하위 목(같은 앞 3자리)을 한 번에 삭제
        return rest('DELETE', 'budget?code=like.' + String(params.code || '').slice(0, 3) + '*', null, 'return=representation').then(function (rows) { return { ok: true, deleted: (rows || []).length }; });
      case 'listGyojeok':
        return rest('GET', 'gyojeok?select=*&order=name&limit=20000').then(function (rows) { return { ok: true, members: (rows || []).map(gjOut) }; });
      case 'addGyojeok': {
        var nm = String(params.name || '').trim();
        var bd = String(params.birth || '').replace(/[^0-9]/g, '');
        var ins = { name: nm, member_key: nm + '|' + bd, status: '정회원후보' };
        if (bd.length === 8) ins.birth = bd.slice(0, 4) + '-' + bd.slice(4, 6) + '-' + bd.slice(6, 8);
        var xf = params.fields || {};
        Object.keys(xf).forEach(function (k) {
          var col = GJ_MAP[k]; if (!col) return;
          ins[col] = gjVal(col, xf[k]);
        });
        if (ins.gyojeok_id == null) delete ins.gyojeok_id;   // 빈 값이면 자동 발부에 맡긴다
        // 교인번호 자동 발부 — 성도 번호대(1001~6999) 안에서만 최대번호+1.
        // 7000번대는 담임목사·교역자 가정 전용이라 자동 발부가 넘어가면 안 된다.
        var pre = (ins.gyojeok_id != null && ins.gyojeok_id !== '')
          ? Promise.resolve(null)
          : rest('GET', 'gyojeok?select=gyojeok_id&gyojeok_id=lt.' + GJ_MINISTER_BASE + '&order=gyojeok_id.desc.nullslast&limit=1')
            .then(function (rows) {
              var top = rows && rows[0] && rows[0].gyojeok_id;
              ins.gyojeok_id = (Number(top) || 1000) + 1;
            })
            .catch(function () { /* 번호 조회 실패해도 등록 자체는 진행 */ });
        return pre.then(function () {
          return rest('POST', 'gyojeok', ins, 'return=representation');
        }).then(function (rows) {
          var row = (rows && rows[0]) || {};
          return { ok: true, key: nm + '|' + bd, name: nm, id: row.id, gyojeokId: row.gyojeok_id };
        });
      }
      case 'updateGyojeok': {
        var f = params.fields || {}, patch = {};
        Object.keys(f).forEach(function (k) {
          var col = GJ_MAP[k]; if (!col) return;
          patch[col] = gjVal(col, f[k]);
        });
        if (f['이름'] && f['생년월일']) patch.member_key = f['이름'] + '|' + String(f['생년월일']).replace(/[^0-9]/g, '').slice(0, 8);
        return rest('PATCH', 'gyojeok?id=eq.' + encodeURIComponent(params.id), patch, 'return=minimal').then(function () { return { ok: true }; });
      }
      case 'deleteGyojeok':
        return rest('DELETE', 'gyojeok?id=eq.' + encodeURIComponent(params.id), null, 'return=minimal').then(function () { return { ok: true }; });
      case 'listVouchers':
        return Promise.all([
          restAll('offerings?select=*&order=id'),
          restAll('expenses?select=*&order=id')
        ]).then(function (res) { return { ok: true, vouchers: (res[0] || []).map(offOut).concat((res[1] || []).map(expOut)) }; });
      case 'addVoucher': {
        var v = params.voucher || {};
        if (v.type === '지출') return rest('POST', 'expenses', toExpense(v), 'return=minimal').then(function () { return { ok: true }; });
        return rest('POST', 'offerings', toOffering(v), 'return=minimal').then(function () { return { ok: true }; });
      }
      case 'addVouchersBulk': {
        var vs = params.vouchers || [];
        var offs = vs.filter(function (v) { return v.type !== '지출'; }).map(toOffering);
        var exps = vs.filter(function (v) { return v.type === '지출'; }).map(toExpense);
        var tasks = [];
        if (offs.length) tasks.push(rest('POST', 'offerings', offs, 'return=minimal'));
        if (exps.length) tasks.push(rest('POST', 'expenses', exps, 'return=minimal'));
        return Promise.all(tasks).then(function () { return { ok: true, count: vs.length }; });
      }
      case 'updateVoucher': {
        var id = String(params.id || ''), vv = params.voucher || {};
        if (id.charAt(0) === 'E') return rest('PATCH', 'expenses?id=eq.' + id.slice(1), toExpense(vv), 'return=minimal').then(function () { return { ok: true }; });
        return rest('PATCH', 'offerings?id=eq.' + id.slice(1), toOffering(vv), 'return=minimal').then(function () { return { ok: true }; });
      }
      case 'deleteVoucher': {
        var did = String(params.id || '');
        var tbl = did.charAt(0) === 'E' ? 'expenses' : 'offerings';
        return rest('DELETE', tbl + '?id=eq.' + did.slice(1), null, 'return=minimal').then(function () { return { ok: true }; });
      }
      case 'clearVouchers': {
        var tbl2 = params.type === '지출' ? 'expenses' : 'offerings';
        return fetch(SB() + '/rest/v1/' + tbl2 + '?id=gt.0', { method: 'DELETE', headers: headers('return=representation') })
          .then(function (r) { if (!r.ok) return r.text().then(function (t) { throw new Error(t); }); return r.text().then(function (t) { return t ? JSON.parse(t) : []; }); })
          .then(function (rows) { return { ok: true, deleted: (rows || []).length }; });
      }
      case 'budget':
        return rest('GET', 'budget?select=*&order=code&limit=5000').then(function (rows) { return { ok: true, budget: (rows || []).map(budOut) }; });
      case 'updateBudget':
        return rest('PATCH', 'budget?code=eq.' + encodeURIComponent(params.code), { budget: num(params.amount) }, 'return=minimal').then(function () { return { ok: true }; });
      case 'listAccess':
        return rpc('list_access').then(function (arr) { return { ok: true, users: arr || [] }; });
      case 'setAccess': {
        // 넘기지 않은 항목은 null → DB 에서 기존 값을 유지한다(체크박스 하나만 바꿔도 되도록)
        var b = function (v) { return (typeof v === 'boolean') ? v : null; };
        return rpc('set_access', {
          p_uid: params.targetUid,
          p_is_admin: b(params.isAdmin),
          p_can_finance: b(params.canFinance),
          p_can_gyojeok: b(params.canGyojeok),
          p_can_homepage: b(params.canHomepage),
          p_can_worship: b(params.canWorship),
          p_can_affairs: b(params.canAffairs),
          p_can_board: b(params.canBoard),
          p_can_district: b(params.canDistrict),
          p_can_district_all: b(params.canDistrictAll)
        }).then(function (r) {
          if (r && r.ok === false) throw new Error(r.error || '저장하지 못했습니다.');
          return r;
        });
      }
      case 'listClaimAccess':   // 재정 청구 권한(부서 회계·위원장) 받은 사람 [{uid, role, dept}] (supabase/fin_claim_roles_20261219.sql)
        return rpc('list_claim_access').then(function (arr) { return { ok: true, list: arr || [] }; });
      case 'setClaimAccess':
        return rpc('set_claim_access', { p_uid: params.targetUid, p_role: params.role || null, p_dept: params.dept || null }).then(function (r) {
          if (r && r.ok === false) throw new Error(r.error || '저장하지 못했습니다.');
          return r;
        });
      case 'listScoreAccess':   // 악보 권한을 받은 사람 uid 목록(관리자만)
        return rpc('list_score_access').then(function (arr) { return { ok: true, uids: arr || [] }; });
      case 'setScoreAccess':
        return rpc('set_score_access', { p_uid: params.targetUid, p_on: !!params.on }).then(function (r) {
          if (r && r.ok === false) throw new Error(r.error || '저장하지 못했습니다.');
          return r;
        });
      case 'amOwner':          // 내가 최고 운영자인지(supabase/owner_guard_20261003.sql)
        return rpc('am_owner').then(function (v) { return { ok: true, owner: v === true }; });
      case 'listAccessLog':    // 권한 변경 기록(관리자만)
        return rpc('list_access_log', { p_limit: params.limit || 50 }).then(function (arr) { return { ok: true, log: arr || [] }; });
      case 'listLoginLog':     // 로그인·접속 기록(최고 운영자만, 열람이 권한 변경 기록에 남음 — supabase/login_log_view_20261005.sql)
        return rpc('list_login_log', { p_days: params.days || 30 }).then(function (r) { r = r || {}; return { ok: true, sessions: r.sessions || [], logins: r.logins || [] }; });
      case 'myPerms':
        return rpc('my_perms').then(function (p) { return { ok: true, perms: p || {} }; });
      case 'gyojeokSignups':
        // 교적 명단의 '홈페이지 가입' 칸에 쓸 최소 정보(매칭키·이메일·회원상태)
        return rpc('gyojeok_signups').then(function (arr) { return { ok: true, signups: arr || [] }; });
      case 'getSettings':
        return rest('GET', 'app_settings?select=key,value&limit=2000').then(function (rows) {
          var s = {}; (rows || []).forEach(function (r) { s[r.key] = r.value; }); return { ok: true, settings: s };
        });
      case 'setSetting':
        return rest('POST', 'app_settings?on_conflict=key', { key: params.key, value: String(params.value == null ? '' : params.value), updated_at: new Date().toISOString() }, 'resolution=merge-duplicates,return=minimal').then(function () { return { ok: true }; });
      case 'adminSetMember':
        return rpc('admin_set_member', { p_uid: params.uid, p_status: params.status, p_member_key: params.memberKey || '', p_member_name: params.memberName || '' });
      case 'setSuspend':        // 승인 거절·계정 정지/되돌리기(supabase/suspend.sql, 2026-10-10 승인란 거절 단추)
        return rpc('admin_set_suspend', { target: params.uid, suspend: !!params.suspend, note: params.note || null }).then(function () { return { ok: true }; });
      case 'adminSetSpecial':   // 특별 승인(교적 없이 정회원, 2026-10-08)
        return rpc('admin_set_special', { p_uid: params.uid, p_note: params.note || '' });
      // 특별 승인 신청서·점검표·추천인 보증·1년 기한(2026-10-08, supabase/special_apply_20261008.sql)
      case 'submitSpecial':
        return rpc('submit_special_request', { p_real_name: params.name || '', p_church: params.church || '', p_region: params.region || '',
          p_denomination: params.denomination || '', p_office: params.office || '', p_referrer: params.referrer || '', p_phone: params.phone || '', p_reason: params.reason || '' });
      case 'mySpecial':
        return rpc('my_special_request').then(function (r) { return { ok: true, request: r || null }; });
      case 'myVouch':
        return rpc('my_vouch_requests').then(function (r) { return { ok: true, list: r || [] }; });
      case 'vouchSpecial':
        return rpc('vouch_special_request', { p_id: params.id, p_yes: !!params.yes });
      case 'adminSpecialRequests':
        return rpc('admin_special_requests').then(function (r) { return { ok: true, list: r || [] }; });
      case 'decideSpecial':
        return rpc('decide_special_request', { p_id: params.id, p_approve: !!params.approve, p_note: params.note || null });
      case 'extendSpecial':
        return rpc('admin_extend_special', { p_uid: params.uid });
      case 'listReceipts':
        return restAll('donation_receipts?select=*&order=id').then(function (rows) { return { ok: true, receipts: (rows || []).map(recOut) }; });
      case 'addReceipt': {
        var rc = params.receipt || {};
        var body = {
          receipt_no: rc.no, fy: rc.fy, member_key: rc.key || null, donor_name: rc.name,
          donor_birth: rc.birth || null, donor_rrn: rc.rrn || null, donor_addr: rc.addr || null,
          included_keys: rc.includedKeys || [], detail: rc.detail || 'sum', spouse: !!rc.spouse,
          period_label: rc.period || null, amount: num(rc.amount), cnt: Number(rc.cnt) || 0,
          method: rc.method || 'print', status: 'issued'
        };
        return rest('POST', 'donation_receipts', body, 'return=representation').then(function (rows) { return { ok: true, receipt: recOut((rows || [])[0] || body) }; });
      }
      case 'cancelReceipt':
        return rest('PATCH', 'donation_receipts?id=eq.' + encodeURIComponent(params.id), { status: 'cancelled', cancelled_at: new Date().toISOString() }, 'return=minimal').then(function () { return { ok: true }; });
      case 'exportSermonPdf':
        return appsScript('exportSermonPdf', params);
      default:
        return Promise.reject(new Error('unknown action: ' + action));
    }
  }

  return { token: token, loggedIn: loggedIn, call: call };
})();
