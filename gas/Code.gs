/**
 * 부트캠프 운영 플랫폼 (문제 등록·심의, 기관 협약, 학생 선발, 팀 활동, 수료): 구글 시트 저장 프로그램
 * 처음 한 번 setup() 을 실행하면 시트와 부트캠프사업단 관리자 접속 열쇠가 만들어집니다(실행 로그에 표시).
 * 웹 앱 배포: 실행 계정 = 나, 액세스 권한 = 모든 사용자
 */
const TB = { P: '문제', R: '검토', S: '채점', U: '사용자', L: '이력', C: '설정', A: '협약', T: '학생신청', E: '학생심사', G: '팀', W: '활동', N: '멘토신청', F: '파일', B: '공지', H: '문의', V: '만족도' };
const HEAD = ['번호', '요약', '상태', '수정일시', '내용(JSON)'];
const STATES = ['접수', '검토중', '보완', '심의', '선정', '제외'];
const AREAS = ['보건', '사회', '정책', '공학·AI', '내부'];
const ROLES = ['admin', 'mentor', 'judge', 'picker', 'prof'];
const DEF_CRIT = [
  { t: '현장 필요성·기관 참여 의지', m: 25 }, { t: '학생 수행 가능성(15주, 4~6명)', m: 25 },
  { t: '현장 적용·후속 실증 가능성', m: 20 }, { t: 'AI 활용 적합성', m: 15 }, { t: '교육 적합성·전공 융합', m: 15 }];
// 접수 항목: s=글자, m=여러 개 선택. 여기 없는 항목은 저장하지 않음
const FIELDS = {
  title: ['s', 80, 1], prob: ['s', 2000, 1], kind: ['s', 60, 1], who: ['m', 60, 1], freq: ['s', 60, 1], worry: ['m', 60, 1], tried: ['s', 2000, 0],
  goal: ['s', 2000, 1], want: ['m', 60, 1], others: ['s', 60, 1], link: ['s', 80, 1], linkorg: ['s', 200, 0],
  open: ['m', 60, 1], care: ['m', 60, 0], dup: ['s', 30, 1], dupname: ['s', 200, 0], join: ['m', 60, 1], mou: ['s', 80, 1], pub: ['s', 40, 1],
  org: ['s', 80, 1], area: ['s', 60, 1], biz: ['s', 60, 1], agree: ['s', 10, 1], cname: ['s', 40, 0], cpos: ['s', 60, 0], ctel: ['s', 100, 0]
};
const REV = { def: 2000, major: 300, output: 1000, ai: 1000, risk: 1000, level: 20, verdict: 20, memo: 2000 };

function doGet() { return out_({ ok: 1, name: 'boot' }); }
function doPost(e) {
  let q; try { q = JSON.parse(e.postData.contents); } catch (x) { return out_({ err: '요청을 읽지 못했습니다.' }); }
  return out_(handle_(q));
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(m) { const e = new Error(m); e.user = 1; throw e; }

const PUBLIC = { info: info_, submit: submit_, status: status_, revise: revise_, agUp: agUp_, apply: apply_, sstatus: sstatus_, sconfirm: sconfirm_, work: work_, orgEval: orgEval_, upload: upload_, file: file_, mapply: mapply_, mstatus: mstatus_, mcancel: mcancel_, mkey: mkey_, login: login_, sigNew: sigNew_, sigPut: sigPut_, sigGet: sigGet_, after: after_, ask: ask_, askSee: askSee_, survey: survey_, pinSet: pinSet_ };
const AUTHED = { me: ['', me_], review: ['mentor', review_], score: ['judge', score_], all: ['admin', all_], assign: ['admin', assign_], state: ['admin', state_],
  publish: ['admin', publish_], userAdd: ['admin', userAdd_], userKey: ['admin', userKey_], userOff: ['admin', userOff_], crit: ['admin', crit_], open: ['admin', open_],
  agLink: ['admin', agLink_], fileDel: ['admin', fileDel_], agDone: ['admin', agDone_], rec: ['admin', rec_], sall: ['admin', sall_], evalS: ['picker', evalS_], decide: ['admin', decide_], announce: ['admin', announce_], paper: ['admin', paper_], propose: ['admin', propose_], teamSave: ['admin', teamSave_], probX: ['admin', probX_],
  check: ['', check_], pev: ['prof', pev_], expSet: ['admin', expSet_], finish: ['admin', finish_], drop: ['admin', drop_], sampleAdd: ['admin', sampleAdd_], sampleDel: ['admin', sampleDel_], fileOk: ['admin', fileOk_], codeSet: ['admin', codeSet_], mall: ['admin', mall_], mset: ['admin', mset_],
  oath: ['', oath_], wset: ['', wset_], coach: ['', coach_], ops: ['admin', ops_], note: ['admin', note_], askSet: ['admin', askSet_], resPub: ['admin', resPub_], oall: ['admin', oall_], pinReset: ['admin', pinReset_] };
const WRITES = ['submit', 'revise', 'review', 'score', 'assign', 'state', 'publish', 'userAdd', 'userKey', 'userOff', 'crit', 'open', 'agUp', 'agLink', 'fileDel', 'apply', 'sconfirm', 'agDone', 'rec', 'evalS', 'decide', 'announce', 'paper', 'teamSave', 'probX', 'work', 'orgEval', 'check', 'pev', 'expSet', 'finish', 'drop', 'sampleAdd', 'sampleDel', 'upload', 'fileOk', 'mapply', 'mcancel', 'mkey', 'mset', 'login', 'codeSet', 'after', 'ask', 'survey', 'oath', 'wset', 'coach', 'ops', 'note', 'askSet', 'resPub', 'pinSet', 'pinReset'];

function handle_(q) {
  let lock = null;
  try {
    const a = String(q && q.a || '');
    if (WRITES.indexOf(a) >= 0) { lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) fail_('접속이 몰려 있습니다. 잠시 뒤 다시 눌러 주십시오.'); }
    if (Object.prototype.hasOwnProperty.call(PUBLIC, a)) return Object.assign({ ok: 1 }, PUBLIC[a](q));
    if (!Object.prototype.hasOwnProperty.call(AUTHED, a)) fail_('알 수 없는 요청입니다.');
    const u = auth_(q.key), need = AUTHED[a][0];
    if (need && u.roles.indexOf(need) < 0) fail_('이 일을 할 권한이 없습니다.');
    return Object.assign({ ok: 1 }, AUTHED[a][1](q, u));
  } catch (x) {
    if (x && x.user) return { err: x.message };
    console.error(x && x.stack || x); return { err: '처리하지 못했습니다. 잠시 뒤 다시 시도해 주십시오.' };
  } finally { if (lock) { try { SpreadsheetApp.flush(); } catch (x) {} lock.releaseLock(); } }
}

/* ---------- 저장 ---------- */
let SS_ = null;
function sh_(t) {
  if (!SS_) SS_ = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  let s = SS_.getSheetByName(t); if (!s) { s = SS_.insertSheet(t); s.appendRow(HEAD); s.setFrozenRows(1); } // 나중에 늘어난 시트는 처음 쓸 때 만듦
  return s;
}
function rows_(t) { const v = sh_(t).getDataRange().getValues(); return v.slice(1).map((r, i) => ({ row: i + 2, id: String(r[0]), d: old_(JSON.parse(r[4])) })); }
// 예전 이름 '물리치료과'로 저장된 학과는 읽을 때 물리치료학과로 묶음
function dn_(v) { return String(v).replace(/물리치료과/g, '물리치료학과'); }
function old_(d) { if (d.a && d.a.dept) d.a.dept = dn_(d.a.dept); if (d.show && d.show.major) d.show.major = dn_(d.show.major); return d; }
function find_(t, id) { return rows_(t).filter(r => r.id === id)[0] || null; }
function safe_(s) { s = String(s == null ? '' : s).slice(0, 300); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; }
function put_(t, id, sum, st, d) {
  const j = JSON.stringify(d); if (j.length > 45000) fail_('내용이 너무 깁니다. 줄여서 다시 저장해 주십시오.');
  const v = [safe_(id), safe_(sum), safe_(st), now_(), j], f = find_(t, id), s = sh_(t);
  if (f) s.getRange(f.row, 1, 1, 5).setValues([v]); else s.appendRow(v);
}
function putP_(p) { put_(TB.P, p.no, p.a.title + ' / ' + p.a.org, p.st, p); }
function log_(who, what, no) { sh_(TB.L).appendRow([safe_(no || ''), safe_(what), safe_(who), now_(), '{}']); }
function now_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function hash_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s)).map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join(''); }
function rand_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); }
function s_(v, n) { return String(v == null ? '' : v).trim().slice(0, n); }
function norm_(s) { return String(s || '').replace(/주식회사|\(\s*주\s*\)|㈜/g, '').replace(/[\s()·.,]/g, '').toLowerCase(); }

/* ---------- 사용자 ---------- */
function auth_(key) {
  key = String(key || ''); if (key.length < 40) fail_('로그인이 필요합니다.');
  const h = hash_(key), ses = CacheService.getScriptCache().get('ses' + h), A = ses && codeGet_(); if (ses && A && ses === 'U001:' + A.gen) return getU_('U001');
  const f = rows_(TB.U).filter(r => r.d.h === h && r.d.on)[0];
  if (!f) fail_('로그인 시간이 지났거나 접속 열쇠가 맞지 않습니다. 다시 로그인해 주십시오.');
  return f.d;
}
function pubU_(u) { return { id: u.id, name: u.name, org: u.org, area: u.area, roles: u.roles, on: u.on, oath: u.oath || null }; }
function users_() { return rows_(TB.U).map(r => r.d); }
function userAdd_(q, me) {
  const name = s_(q.name, 40), org = s_(q.org, 80), area = s_(q.area, 20), roles = [].concat(q.roles || []).filter(r => ROLES.indexOf(r) >= 0);
  if (!name || !org || !roles.length || AREAS.indexOf(area) < 0) fail_('성명, 소속, 영역, 역할을 모두 입력해 주십시오.');
  if (roles.indexOf('prof') >= 0 && roles.indexOf('mentor') >= 0) fail_('지도교수와 멘토는 한 사람이 함께 맡을 수 없습니다. 하나만 골라 주십시오.');
  const all = users_();
  if (all.some(u => u.name === name && norm_(u.org) === norm_(org))) fail_('이미 등록된 분입니다. 한 분은 한 번만 등록하고 역할을 함께 지정합니다.');
  const key = rand_(), id = nextU_();
  put_(TB.U, id, name + ' / ' + org, roles.join(','), { id: id, name: name, org: org, area: area, roles: roles, on: 1, h: hash_(key) });
  log_(me.name, '사용자 등록 ' + id); return { key: key, id: id };
}
function getU_(id) { const f = find_(TB.U, String(id)); if (!f) fail_('사용자를 찾지 못했습니다.'); return f.d; }
function userKey_(q, me) { const u = getU_(q.id), key = rand_(); u.h = hash_(key); u.on = 1; put_(TB.U, u.id, u.name + ' / ' + u.org, u.roles.join(','), u); log_(me.name, '접속 열쇠 재발급 ' + u.id); return { key: key }; }
function userOff_(q, me) { const u = getU_(q.id); if (u.id === me.id) fail_('본인 계정은 중지할 수 없습니다.'); u.on = 0; put_(TB.U, u.id, u.name + ' / ' + u.org, '중지', u); log_(me.name, '사용 중지 ' + u.id); return {}; }

// 관리자 접속 코드: 원문은 저장하지 않고 소금을 친 해시만 둠. 5번 틀리면 10분 동안 막음
const AT = '관리자 접속';
function codeGet_() { return JSON.parse(PropertiesService.getScriptProperties().getProperty('ADMIN') || 'null'); }
function codePut_(c, first) { const old = codeGet_(), salt = rand_(); PropertiesService.getScriptProperties().setProperty('ADMIN', JSON.stringify({ salt: salt, h: hash_(salt + c), first: first ? 1 : 0, gen: (old ? old.gen : 0) + 1 })); }
function codeTry_(c) {
  const A = codeGet_(), k = CacheService.getScriptCache(), n = Number(k.get('bad') || 0); if (!A) fail_('관리자 접속 코드가 아직 만들어지지 않았습니다.');
  if (n >= 5) fail_('접속 코드를 여러 번 틀려 잠시 막혔습니다. 10분 뒤 다시 시도해 주십시오.');
  if (hash_(A.salt + String(c || '').trim()) !== A.h) { k.put('bad', String(n + 1), 600); log_('관리자 로그인', '접속 코드 틀림'); fail_('접속 코드가 맞지 않습니다. ' + (n + 1 >= 5 ? '10분 뒤 다시 시도해 주십시오.' : '남은 횟수는 ' + (4 - n) + '번입니다.')); }
  k.put('bad', '0', 600); return A;
}
function session_() { const key = rand_(); CacheService.getScriptCache().put('ses' + hash_(key), 'U001:' + codeGet_().gen, 21600); return key; }
function login_(q) { const A = codeTry_(q.code); log_('관리자 로그인', '로그인'); return { key: session_(), first: A.first }; }
function codeSet_(q, me) {
  const c = String(q.code || '').trim(); codeTry_(q.old);
  if (c.length < 10 || c.length > 60 || !/[A-Za-z]/.test(c) || !/\d/.test(c)) fail_('새 접속 코드는 영문과 숫자를 섞어 10자 이상으로 정해 주십시오.'); if (c === String(q.old).trim()) fail_('지금 쓰는 코드와 다르게 정해 주십시오.');
  codePut_(c, 0); sh_(AT).clearContents(); log_(me.name, '관리자 접속 코드 변경'); return { key: session_() };
}

/* ---------- 설정 ---------- */
function getCrit_() { const f = find_(TB.C, 'crit'); return f ? f.d : DEF_CRIT; }
// 시험 모드(기본값): 부트캠프사업단 관리자로 들어온 사람만 문제를 등록할 수 있음
// 점검 중이거나 접수 전이면 새로 들어온 자료에 표시를 붙여 나중에 한 번에 지움
let CHK = 0;
function vtNew_() { return CHK || !isOpen_() ? 1 : 0; }
function isOpen_() { const f = find_(TB.C, 'open'); return !!(f && f.d.on); }
function open_(q, me) { if (q.on && vtCount_(1)) fail_('시험 운영 중에 넣은 신청이 남아 있습니다. 먼저 시험 자료를 지워 주십시오.'); put_(TB.C, 'open', '실제 접수', q.on ? '열림' : '닫힘', { on: q.on ? 1 : 0 }); log_(me.name, q.on ? '실제 접수 열기' : '실제 접수 닫기'); return {}; }
function crit_(q, me) {
  const c = [].concat(q.crit || []).map(x => ({ t: s_(x.t, 60), m: Number(x.m) })).filter(x => x.t);
  if (!c.length || c.some(x => !(x.m > 0 && x.m <= 100)) || c.reduce((n, x) => n + x.m, 0) !== 100) fail_('배점의 합이 100점이어야 합니다.');
  if (rows_(TB.S).length) fail_('이미 채점이 시작되어 기준표를 바꿀 수 없습니다.');
  put_(TB.C, 'crit', '심의 기준표', '', c); log_(me.name, '심의 기준표 변경'); return {};
}

/* ---------- 기업·기관 ---------- */
function answers_(d) {
  const o = {}; d = d || {};
  Object.keys(FIELDS).forEach(k => {
    const f = FIELDS[k]; let v = d[k];
    if (f[0] === 'm') { v = [].concat(v || []).map(x => s_(x, f[1])).filter(String).slice(0, 12); if (f[2] && !v.length) fail_('필수 항목이 비어 있습니다.'); }
    else { v = s_(v, f[1]); if (f[2] && !v) fail_('필수 항목이 비어 있습니다.'); }
    o[k] = v;
  });
  if (o.agree !== '예') { o.agree = '아니오'; o.cname = o.cpos = o.ctel = ''; }
  else if (!o.cname || !o.ctel) fail_('연락에 동의하신 경우 성명과 연락처를 적어 주십시오.');
  o.ctel = tel_(o.ctel);
  if (/\d{6}\s*-\s*[1-8]\d{6}/.test(JSON.stringify(o))) fail_('주민등록번호로 보이는 숫자가 있습니다. 지우고 다시 제출해 주십시오.');
  return o;
}
function info_() {
  const rec = getRec_(), nos = recNos_(rec);
  return { v: 6, notes: notes_(), results: results_(), ops: getOps_(), rep: REP, safe: SAFE, peer: PEER, after: AFTER, askk: ASK, svq: SVQ, open: isOpen_(), up: fsReady_(), areas: AREAS.slice(0, 4), rec: { on: recOpen_(rec), term: rec.term, from: rec.from, to: rec.to }, depts: DEPTS, scrit: SCRIT_T.map((t, i) => ({ t: t, a: SCRIT['1학기'][i], b: SCRIT['2학기'][i] })), crit: getCrit_(), fields: FLD, list: rows_(TB.P).map(r => r.d).filter(p => p.show && p.st === '선정').map(p => ({ no: p.no, title: p.show.title, sum: p.show.sum, major: p.show.major, goal: p.show.goal || '', out: p.show.out || '', field: p.show.field || '', level: p.show.level || '', rec: recOpen_(rec) && nos.indexOf(p.no) >= 0 ? 1 : 0, org: p.a.pub === '기관명과 내용 모두 가능' ? p.a.org : '' })) };
}
function submit_(q) {
  if (q.hp) return { no: '-', code: '-' };
  if (!isOpen_()) { let ok = 0; try { ok = auth_(q.key).roles.indexOf('admin') >= 0; } catch (x) {} if (!ok) fail_('아직 접수를 시작하지 않아 문제를 접수하지 않습니다.'); }
  const c = CacheService.getScriptCache(), n = Number(c.get('sub') || 0); if (n >= 60) fail_('접수가 몰려 있습니다. 한 시간 뒤 다시 제출해 주십시오.');
  const a = answers_(q.d), sig = a.agree === '예' ? sigChk_(q.sig) : '', code = rand_().slice(0, 12).toUpperCase();
  c.put('sub', String(n + 1), 3600);
  const last = rows_(TB.P).reduce((m, r) => Math.max(m, Number(r.id.split('-')[1]) || 0), 0), no = 'P27-' + String(last + 1).padStart(3, '0');
  putP_({ no: no, st: '접수', a: a, ch: hash_(code), at: now_(), mentors: [], ver: 1, memo: '', vt: vtNew_(), sg: sig ? sigSave_(sig, no, a.cname, vtNew_()) : '' });
  log_('제안 기관', '문제 접수', no); return { no: no, code: code };
}
// 확인번호: 같은 번호로 5번 틀리거나 같은 확인번호를 여러 번호에 5번 넣어 틀리면 10분 동안 막음
const PINT = { P: 'P', S: 'T', M: 'N', Q: 'H' };
function pin_(t, q, what) {
  const c = CacheService.getScriptCache(), no = s_(q.no, 20).toUpperCase(), v = s_(q.code, 20).toUpperCase(), ks = ['pn' + no, 'pc' + hash_(v).slice(0, 24)], n = ks.map(k => Number(c.get(k) || 0));
  if (n.some(x => x >= 5)) fail_('번호를 여러 번 틀려 잠시 막혔습니다. 10분 뒤 다시 시도해 주십시오.');
  const f = find_(t, no); if (f && [v, v.replace(/[\s-]/g, '')].some(x => f.d.ch === hash_((f.d.cs || '') + x))) { if (n[0]) c.put(ks[0], '0', 600); return f.d; }
  ks.forEach((k, i) => c.put(k, String(n[i] + 1), 600)); fail_(what + ' 또는 확인번호가 맞지 않습니다.' + (no.charAt(0) === 'S' ? ' 확인번호를 바꾸지 않았다면 학번을 입력해 주십시오.' : ''));
}
function pinPut_(d, v, first) { d.cs = rand_(); d.ch = hash_(d.cs + String(v).toUpperCase()); if (first) d.first = 1; else delete d.first; return d; }
function pinSave_(k, d) { if (k === 'P') putP_(d); else if (k === 'S') putT_(d); else if (k === 'M') putM_(d); else put_(TB.H, d.no, d.title, d.st, d); }
function pinSet_(q) {
  const no = s_(q.no, 20).toUpperCase(), k = no.charAt(0), v = s_(q.pin, 40).toUpperCase(); if (!PINT[k]) fail_('번호를 확인해 주십시오.');
  const d = pin_(TB[PINT[k]], q, k === 'P' ? '접수번호' : k === 'Q' ? '문의번호' : '신청번호'), tel = String(d.a && (d.a.tel || d.a.ctel) || '').replace(/\D/g, '');
  if (d.first) { // 학번은 남도 알 수 있어, 처음 바꿀 때는 신청서의 전화번호로 본인인지 확인함
    const c = CacheService.getScriptCache(), ck = 'pt' + no, n = Number(c.get(ck) || 0); if (n >= 5) fail_('전화번호를 여러 번 틀려 잠시 막혔습니다. 10분 뒤 다시 시도해 주십시오.');
    if (tel.length < 9 || s_(q.tel, 10) !== tel.slice(-4)) { c.put(ck, String(n + 1), 600); fail_('신청서에 적은 휴대전화 끝 네 자리와 다릅니다. 번호를 잘못 적었다면 부트캠프사업단(052-270-0331)으로 연락해 주십시오.'); }
  }
  if (!/^[0-9A-Z]{6,20}$/.test(v)) fail_('새 확인번호는 영문이나 숫자로 6자 이상 20자까지 정해 주십시오.');
  if ((d.a && d.a.sid && v === d.a.sid.toUpperCase()) || (tel && v.length >= 6 && tel.indexOf(v) >= 0) || /^(.)\1*$/.test(v) || '01234567890123456789'.indexOf(v) >= 0 || v === s_(q.code, 20).toUpperCase()) fail_('학번, 전화번호, 이어지는 숫자, 지금 쓰는 번호는 쓸 수 없습니다. 다른 번호로 정해 주십시오.');
  pinPut_(d, v, 0); pinSave_(k, d); log_({ P: '제안 기관', S: '학생', M: '멘토 신청자', Q: '문의자' }[k], '확인번호 변경', no); return {};
}
// 관리자: 학생은 학번으로 되돌리고, 학번이 없는 쪽은 새 번호를 만들어 한 번 보여 줌
function pinReset_(q, me) {
  const no = s_(q.no, 20).toUpperCase(), k = no.charAt(0), f = PINT[k] && find_(TB[PINT[k]], no); if (!f) fail_('신청서를 찾지 못했습니다.');
  const v = k === 'S' ? f.d.a.sid : rand_().slice(0, 12).toUpperCase(); pinPut_(f.d, v, k === 'S'); pinSave_(k, f.d);
  const c = CacheService.getScriptCache(); ['pn', 'pt'].forEach(x => c.put(x + no, '0', 600)); log_(me.name, '확인번호 되돌리기', no); return { code: k === 'S' ? '' : v };
}
function own_(q) {
  return pin_(TB.P, q, '접수번호');
}
function status_(q) { const p = own_(q); return { no: p.no, st: p.st, at: p.at, ver: p.ver, memo: p.st === '보완' || p.st === '제외' ? p.memo : '', a: p.a, sg: p.sg ? 1 : 0, ag: agOrg_(p), teams: orgTeams_(p), files: files_(p.no).filter(f => f.kind !== 'sign').map(fpub_) }; }
function orgTeams_(p) { const gs = rows_(TB.G).map(r => r.d).filter(g => g.pno === p.no && g.st !== '작성'); if (!gs.length) return []; const x = ctx_(); return gs.map(g => { const v = tview_(g, x), s6 = v.stages[5].my; return { id: v.id, st: v.st, dir: v.dir, n: v.mem.length, prof: v.prof, stages: v.stages.map(s => ({ t: s.t, w: s.w, st: s.my ? s.my.st : '' })), res: s6 ? { text: s6.text, link: s6.link } : null, org: v.org }; }); }
function agOrg_(p) { const g = getA_(p.no); return g && g.st === '등록' ? { st: g.st, reg: { day: g.reg.day } } : null; }
function revise_(q) {
  const p = own_(q); if (['접수', '보완'].indexOf(p.st) < 0) fail_('지금은 내용을 고칠 수 없는 단계입니다.');
  const a = answers_(q.d), sig = a.agree === '예' && !p.sg ? sigChk_(q.sig) : ''; if (sig) p.sg = sigSave_(sig, p.no, a.cname, p.vt); if (a.agree !== '예') p.sg = '';
  sh_(TB.L).appendRow([p.no, '수정 전 내용(' + p.ver + '판)', '제안 기관', now_(), JSON.stringify(p.a)]);
  p.a = a; p.ver++;
  if (p.st === '보완') { p.st = p.mentors.length ? '검토중' : '접수'; rows_(TB.R).filter(r => r.d.no === p.no).forEach(r => { r.d.done = 0; put_(TB.R, r.id, r.d.no, '재검토', r.d); }); }
  putP_(p); return { st: p.st };
}

/* ---------- 멘토와 위원 ---------- */
function strip_(p) { const a = Object.assign({}, p.a); delete a.cname; delete a.cpos; delete a.ctel; delete a.agree; return { no: p.no, st: p.st, ver: p.ver, at: p.at, a: a }; }
function blocked_(p, u, revs) {
  if (norm_(p.a.org) === norm_(u.org)) return '소속 기관의 문제';
  if (p.mentors.indexOf(u.id) >= 0 || revs.some(r => r.no === p.no && r.by === u.id)) return '직접 검토한 문제';
  return '';
}
function me_(q, u) {
  const o = { me: pubU_(u), oath: u.oath ? u.oath.at : '', first: u.id === 'U001' && codeGet_() ? codeGet_().first : 0 }, ps = rows_(TB.P).map(r => r.d), revs = rows_(TB.R).map(r => r.d);
  if (u.roles.indexOf('mentor') >= 0) o.reviews = ps.filter(p => p.mentors.indexOf(u.id) >= 0).map(p => Object.assign(strip_(p), { my: revs.filter(r => r.no === p.no && r.by === u.id)[0] || null }));
  if (u.roles.indexOf('judge') >= 0) {
    const sc = rows_(TB.S).map(r => r.d); o.crit = getCrit_();
    o.judges = ps.filter(p => p.st === '심의').map(p => {
      const b = blocked_(p, u, revs); if (b) return { no: p.no, a: { title: p.a.title }, blocked: b };
      return Object.assign(strip_(p), { revs: revs.filter(r => r.no === p.no && r.done).map(r => r.d), my: sc.filter(s => s.no === p.no && s.by === u.id)[0] || null });
    });
  }
  if (u.roles.indexOf('picker') >= 0) { const T = titles_(), ev = rows_(TB.E).map(r => r.d); o.picks = rows_(TB.T).map(r => r.d).filter(t => t.st === '접수').map(t => Object.assign(sview_(t, T), { crit: scrit_(t.term), my: ev.filter(e => e.id === t.id && e.by === u.id)[0] || null })); }
  if (u.roles.indexOf('prof') >= 0 || u.roles.indexOf('mentor') >= 0) { const gs = rows_(TB.G).map(r => r.d).filter(g => g.st !== '작성' && (g.prof === u.id || g.mentor === u.id)); if (gs.length) { const x = ctx_(); o.teams = gs.map(g => Object.assign(tview_(g, x), { can: ['prof', 'mentor'].filter(r => g[r] === u.id) })); } else o.teams = []; o.pcrit = PCRIT; }
  if (u.roles.indexOf('admin') < 0) delete o.me.oath; return o;
}
function getP_(no) { const f = find_(TB.P, String(no)); if (!f) fail_('문제를 찾지 못했습니다.'); return f.d; }
function review_(q, u) {
  const p = getP_(q.no); if (p.mentors.indexOf(u.id) < 0) fail_('배정된 문제가 아닙니다.');
  if (p.st !== '검토중') fail_('지금은 검토 의견을 저장할 수 없는 단계입니다.');
  const d = {}; Object.keys(REV).forEach(k => d[k] = s_((q.d || {})[k], REV[k]));
  if (q.done && (!d.def || !d.output || !d.level || ['적합', '보완 필요', '부적합'].indexOf(d.verdict) < 0)) fail_('문제 정의, 15주 결과물, 난이도, 종합 의견은 꼭 적어 주십시오.');
  put_(TB.R, p.no + ':' + u.id, u.name + ' ' + d.verdict, q.done ? '제출' : '임시저장', { no: p.no, by: u.id, name: u.name, area: u.area, done: q.done ? 1 : 0, ver: p.ver, d: d, at: now_() });
  if (q.done) log_(u.name, '검토 의견 제출', p.no); return {};
}
function score_(q, u) {
  const p = getP_(q.no); if (p.st !== '심의') fail_('심의 중인 문제가 아닙니다.');
  const b = blocked_(p, u, rows_(TB.R).map(r => r.d)); if (b) fail_(b + '라 채점할 수 없습니다.');
  const c = getCrit_(); let v = [];
  if (!q.avoid) { v = [].concat(q.v || []).map(Number); if (v.length !== c.length || v.some((x, i) => !Number.isInteger(x) || x < 0 || x > c[i].m)) fail_('모든 항목의 점수를 배점 안에서 입력해 주십시오.'); }
  put_(TB.S, p.no + ':' + u.id, u.name, q.avoid ? '회피' : String(v.reduce((n, x) => n + x, 0)), { no: p.no, by: u.id, name: u.name, v: v, avoid: q.avoid ? 1 : 0, memo: s_(q.memo, 1000), at: now_() });
  log_(u.name, q.avoid ? '심의 회피 신고' : '채점 저장', p.no); return {};
}

/* ---------- 부트캠프사업단 ---------- */
function grams_(s) { s = String(s).replace(/\s+/g, ''); const o = {}; for (let i = 0; i < s.length - 1; i++) o[s.substr(i, 2)] = 1; return o; }
function sim_(a, b) { const x = Object.keys(a), y = Object.keys(b); if (!x.length || !y.length) return 0; const n = x.filter(k => b[k]).length; return n / (x.length + y.length - n); }
function all_() {
  const ps = rows_(TB.P).map(r => r.d), revs = rows_(TB.R).map(r => r.d), sc = rows_(TB.S).map(r => r.d);
  const g = ps.map(p => grams_(p.a.title + p.a.prob));
  const list = ps.map((p, i) => {
    const s = sc.filter(x => x.no === p.no), t = s.filter(x => !x.avoid).map(x => x.v.reduce((n, y) => n + y, 0)), o = Object.assign({}, p); delete o.ch; delete o.cs;
    o.revs = revs.filter(r => r.no === p.no); o.scores = s; o.avg = t.length ? Math.round(t.reduce((n, x) => n + x, 0) / t.length * 10) / 10 : null;
    o.like = ps.map((z, k) => ({ no: z.no, t: z.a.title, s: k === i ? 0 : sim_(g[i], g[k]) })).filter(z => z.s >= 0.25).sort((a, b) => b.s - a.s).slice(0, 3);
    return o;
  });
  const rk = list.filter(p => p.avg != null && (p.st === '심의' || p.st === '선정')); rk.forEach(p => p.rank = 1 + rk.filter(z => z.avg > p.avg).length);
  return { list: list, ags: rows_(TB.A).map(r => r.d), files: rows_(TB.F).map(r => r.d).filter(f => DOCS.indexOf(f.kind) >= 0).map(f => Object.assign(fpub_(f), { ref: f.ref, org: f.org || '' })), napply: rows_(TB.N).filter(r => r.d.st === '접수').length, users: users_().map(pubU_), crit: getCrit_(), locked: sc.length > 0, vt: vtCount_(), vts: vtStu_(), fields: FLD, lv: LV, depts: DEPTS, open: isOpen_() };
}
function assign_(q, me) {
  const p = getP_(q.no); if (['접수', '검토중'].indexOf(p.st) < 0) fail_('접수 또는 검토 중인 문제만 배정할 수 있습니다.');
  const ids = [].concat(q.ids || []).map(String).filter((x, i, a) => a.indexOf(x) === i), us = ids.map(getU_);
  if (us.length < 2) fail_('멘토를 2명 이상 골라 주십시오.');
  us.forEach(u => { if (!u.on || u.roles.indexOf('mentor') < 0) fail_(u.name + ' 님은 멘토로 등록되어 있지 않습니다.'); if (norm_(u.org) === norm_(p.a.org)) fail_(u.name + ' 님은 제안 기관 소속이라 배정할 수 없습니다.'); });
  if (!us.some(u => u.area === '공학·AI') || !us.some(u => ['보건', '사회', '정책'].indexOf(u.area) >= 0)) fail_('현장 영역(보건·사회·정책) 1명과 공학·AI 1명이 함께 있어야 합니다.');
  p.mentors = ids; p.st = '검토중'; putP_(p); log_(me.name, '멘토 배정 ' + ids.join(','), p.no); return {};
}
function state_(q, me) {
  const p = getP_(q.no), to = String(q.st), memo = s_(q.memo, 1000);
  const NEXT = { '접수': ['보완', '제외'], '검토중': ['심의', '보완', '제외'], '심의': ['선정', '보완', '제외'], '보완': ['제외'], '선정': ['심의'], '제외': ['접수'] };
  if (STATES.indexOf(to) < 0 || NEXT[p.st].indexOf(to) < 0) fail_(p.st + ' 단계에서 바로 ' + to + ' 단계로 바꿀 수 없습니다.');
  if ((to === '보완' || to === '제외') && !memo) fail_('제안 기관에 보일 사유를 적어 주십시오.');
  if (to === '심의') { const n = rows_(TB.R).filter(r => r.d.no === p.no && r.d.done && p.mentors.indexOf(r.d.by) >= 0).length; if (n < 2) fail_('검토 의견이 2건 이상 제출되어야 심의에 올릴 수 있습니다.'); }
  if (to === '선정') {
    if (!rows_(TB.S).some(r => r.d.no === p.no && !r.d.avoid)) fail_('채점 결과가 없습니다.');
    if (!(q.chk && q.chk.join && q.chk.dup && q.chk.irb && q.chk.cmt)) fail_('필수 확인 4가지를 모두 확인해야 선정할 수 있습니다.');
    p.chk = { by: me.name, at: now_() };
  }
  if (p.st === '선정' && to !== '선정') { const g = getA_(p.no); if (g && g.st === '등록' || used_(p.no)) fail_('협약이 등록되었거나 학생이 고른 문제라 되돌릴 수 없습니다.'); if (g) { sh_(TB.L).appendRow([p.no, '협약서 폐기', safe_(me.name), now_(), JSON.stringify(g)]); sh_(TB.A).deleteRow(find_(TB.A, p.no).row); } }
  if (to === '보완') rows_(TB.S).filter(r => r.d.no === p.no).sort((a, b) => b.row - a.row).forEach(r => { sh_(TB.L).appendRow([p.no, '보완 전 채점', safe_(r.d.name), now_(), JSON.stringify(r.d)]); sh_(TB.S).deleteRow(r.row); });
  if (to !== '선정') p.show = null;
  log_(me.name, p.st + ' → ' + to + (memo ? ': ' + memo : ''), p.no); p.st = to; p.memo = memo; putP_(p); return {};
}
// 중앙검증위원회 결과와 다른 대학의 수행 팀 수 기록
const CV = ['제출 전', '검증 중', '보완 요청', '검증 완료'];
function probX_(q, me) {
  const p = getP_(q.no), n = Number(q.ext || 0), s = String(q.cv || CV[0]), day = s_(q.cvd, 10), memo = s_(q.cvm, 1000); if (p.st !== '선정') fail_('선정된 문제만 기록할 수 있습니다.');
  if (!Number.isInteger(n) || n < 0 || n > SAME) fail_('다른 대학의 팀 수는 0에서 5 사이로 적어 주십시오.'); if (CV.indexOf(s) < 0 || day && !DATE_RE.test(day)) fail_('검증 상태와 날짜를 확인해 주십시오.');
  p.ext = n; p.cv = { st: s, day: day, memo: memo }; putP_(p); log_(me.name, '중앙검증 ' + s + ', 다른 대학 ' + n + '팀', p.no); return {};
}
function publish_(q, me) {
  const p = getP_(q.no);
  if (!q.on) { if (used_(p.no)) fail_('학생이 고른 문제라 공개를 중지할 수 없습니다.'); p.show = null; }
  else {
    if (p.st !== '선정') fail_('선정된 문제만 공개할 수 있습니다.');
    const g = getA_(p.no); if (!g || g.st !== '등록') fail_('협약을 등록한 뒤 공개할 수 있습니다. [기관 협약] 화면에서 먼저 등록해 주십시오.');
    if (!q.ok) fail_('제안 기관과 공개 내용을 확인해야 합니다.');
    p.show = { title: s_(q.title, 80), sum: s_(q.sum, 500), major: s_(q.major, 200), goal: s_(q.goal, 500), out: s_(q.out, 200), field: FLD.indexOf(q.field) >= 0 ? q.field : '', level: LV.indexOf(q.level) >= 0 ? q.level : '' }; if (!p.show.title || !p.show.sum) fail_('공개할 제목과 설명을 적어 주십시오.');
  }
  putP_(p); log_(me.name, q.on ? '홈페이지 공개' : '공개 중지', p.no);
  // 모집 중에 공개한 문제는 바로 신청을 받음
  const rec = getRec_(); if (q.on && rec.on && rec.nos.indexOf(p.no) < 0) { rec.nos.push(p.no); put_(TB.C, 'rec', '학생 모집', '모집', rec); } return {};
}

/* ---------- 기관 협약 ---------- */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function pick_(def, d) {
  const o = {}; d = d || {};
  Object.keys(def).forEach(k => { const f = def[k]; let v = d[k];
    if (f[0] === 'm') { v = [].concat(v || []).map(x => s_(x, f[1])).filter(String).slice(0, 12); if (f[2] && !v.length) fail_('필수 항목이 비어 있습니다.'); }
    else { v = s_(v, f[1]); if (f[2] && !v) fail_('필수 항목이 비어 있습니다.'); }
    o[k] = v; });
  if (/\d{6}\s*-\s*[1-8]\d{6}/.test(JSON.stringify(o))) fail_('주민등록번호로 보이는 숫자가 있습니다. 지우고 다시 제출해 주십시오.');
  return o;
}
function getA_(no) { const f = find_(TB.A, String(no)); return f ? f.d : null; }
function putA_(g) { put_(TB.A, g.no, g.org, g.st, g); }
// 기관은 번호 없이 기관명만 적고 서류를 올림. 어느 문제의 서류인지는 관리자가 연결함
function agUp_(q) {
  if (q.hp) return {};
  if (!isOpen_()) { let ok = 0; try { ok = auth_(q.key).roles.indexOf('admin') >= 0; } catch (x) {} if (!ok) fail_('아직 접수를 시작하지 않아 서류를 받지 않습니다.'); }
  if (!fsReady_()) fail_('파일 받기를 아직 연결하지 않았습니다. 부트캠프사업단에 문의해 주십시오.');
  const org = s_(q.org, 80), kind = String(q.kind); if (!org) fail_('기관명을 적어 주십시오.'); if (DOCS.indexOf(kind) < 0) fail_('제출할 수 없는 자료입니다.');
  if (q.pi !== '예') fail_('개인정보 수집·이용 동의를 확인해 주십시오.');
  const day = now_().slice(0, 10); if (rows_(TB.F).filter(r => r.d.org && norm_(r.d.org) === norm_(org) && r.d.at.slice(0, 10) === day).length >= 10) fail_('하루에 올릴 수 있는 파일 수를 넘었습니다. 부트캠프사업단에 문의해 주십시오.');
  const c = CacheService.getScriptCache(), n = Number(c.get('agup') || 0); if (n >= 40) fail_('제출이 몰려 있습니다. 한 시간 뒤 다시 제출해 주십시오.');
  const f = save_(q, kind, '', org, vtNew_(), org); c.put('agup', String(n + 1), 3600);
  log_('제출 기관', FK[kind][0] + ' 파일 제출: ' + org, f.id); return { name: f.name };
}
function agDoc_(id) { const f = getF_(id); if (DOCS.indexOf(f.kind) < 0) fail_('기관 서류가 아닙니다.'); return f; }
function agLink_(q, me) {
  const f = agDoc_(q.id), no = String(q.no || '');
  if (f.ref) { const g = getA_(f.ref); if (g && g.st === '등록') fail_('협약 등록이 끝난 서류입니다. 등록을 취소한 뒤 바꿔 주십시오.'); }
  if (no && getP_(no).st !== '선정') fail_('선정된 문제에만 연결할 수 있습니다.');
  f.ref = no; put_(TB.F, f.id, (no || f.org) + ' ' + FK[f.kind][0], f.st, f); log_(me.name, no ? '서류 연결 ' + f.id : '서류 연결 해제 ' + f.id, no); return {};
}
function fileDel_(q, me) {
  const f = agDoc_(q.id); if (f.ref) fail_('문제에 연결된 서류는 연결을 해제한 뒤 지울 수 있습니다.');
  fsTrash_(f.drive); delRows_(TB.F, r => r.id === f.id); log_(me.name, '서류 삭제 ' + f.id + ' ' + f.org, ''); return {};
}
function agDone_(q, me) {
  const p = getP_(q.no), g = getA_(p.no);
  if (q.undo) { if (!g || g.st !== '등록') fail_('등록된 협약이 아닙니다.'); if (used_(p.no)) fail_('이 문제를 고른 학생이나 팀이 있어 등록을 취소할 수 없습니다.'); if (p.show) fail_('홈페이지 공개를 중지한 뒤 협약 등록을 취소할 수 있습니다.'); g.st = '취소'; g.reg = null; putA_(g); log_(me.name, '협약 등록 취소', p.no); return {}; }
  if (p.st !== '선정') fail_('선정된 문제만 협약을 등록할 수 있습니다.'); if (g && g.st === '등록') fail_('이미 등록된 협약입니다.');
  const day = s_(q.day, 10); if (!DATE_RE.test(day)) fail_('체결일을 적어 주십시오.');
  const lack = DOCS.filter(k => !files_(p.no, k).some(f => f.st === '확인')); if (lack.length && !q.paper) fail_(lack.map(k => FK[k][0]).join(', ') + ' 확인이 필요합니다. 서류를 따로 받았으면 확인란을 표시해 주십시오.');
  putA_({ no: p.no, org: p.a.org, title: p.a.title, st: '등록', reg: { day: day, doc: lack.length ? '따로 받은 서류 있음' : '홈페이지 제출본', by: me.name, at: now_() } }); log_(me.name, '협약 등록', p.no); return {};
}
function used_(no) { return rows_(TB.T).some(r => ['취소', '포기', '미선발'].indexOf(r.d.st) < 0 && r.d.a.wish.indexOf(no) >= 0) || rows_(TB.G).some(r => r.d.pno === no); }

/* ---------- 학생 모집 ---------- */
// 가나다순. 물리치료학과는 대학알리미에 '물리치료과'로 공시됨
const DEPTS = ['간호학과', '글로벌뷰티과', '글로벌케어과', '물리치료학과', '방사선과', '보건행정과', '사회복지케어과', '산림조경비즈니스과', '안경광학과', '언어치료과', '요가과', '웰니스문화관광과', '유아교육과', '응급구조과', '작업치료과', '치위생과', '평생교육상담과'];
const TERMS = ['1학기', '2학기'];
const SCRIT = { '1학기': [40, 10, 20, 30], '2학기': [20, 30, 20, 30] };
const SCRIT_T = ['참여의지', '문제해결 계획', '전공·경험', '협업태도'];
const SF = { name: ['s', 40, 1], sid: ['s', 20, 1], dept: ['s', 20, 1], year: ['s', 10, 1], tel: ['s', 40, 1], wish: ['m', 20, 1], why: ['s', 1000, 1], plan: ['s', 1000, 1], exp: ['s', 1000, 1], coop: ['s', 1000, 1], role: ['m', 40, 1], ai: ['s', 30, 1], time: ['m', 30, 1], prac: ['s', 300, 0], once: ['s', 10, 1], ug: ['s', 10, 1], pi: ['s', 10, 1], pv: ['s', 10, 1] };
function scrit_(t) { return SCRIT_T.map((x, i) => ({ t: x, m: SCRIT[t][i] })); }
function getRec_() { const f = find_(TB.C, 'rec'); return f ? f.d : { on: 0, year: 2027, term: '1학기', from: '', to: '', nos: [] }; }
function recNos_(rec) { const ok = rows_(TB.A).filter(r => r.d.st === '등록').map(r => r.id), ps = rows_(TB.P).filter(r => r.d.st === '선정' && r.d.show).map(r => r.id); return rec.nos.filter(n => ok.indexOf(n) >= 0 && ps.indexOf(n) >= 0); }
function rec_(q, me) {
  const r = { on: q.on ? 1 : 0, year: 2027, term: String(q.term), from: s_(q.from, 10), to: s_(q.to, 10), nos: [].concat(q.nos || []).map(String) };
  if (TERMS.indexOf(r.term) < 0) fail_('학기를 골라 주십시오.');
  const old = getRec_(); if (old.term !== r.term && rows_(TB.T).some(x => x.d.term === old.term && x.d.st === '접수')) fail_('발표하지 않은 신청이 남아 있어 학기를 바꿀 수 없습니다.');
  if (r.on) { if (!DATE_RE.test(r.from) || !DATE_RE.test(r.to) || r.from > r.to) fail_('모집 기간을 바르게 입력해 주십시오.'); if (!r.nos.length) fail_('모집할 문제를 골라 주십시오.');
    if (recNos_(r).length !== r.nos.length) fail_('협약 등록과 홈페이지 공개가 모두 끝난 문제만 모집할 수 있습니다.'); }
  put_(TB.C, 'rec', '학생 모집', r.on ? '모집' : '닫힘', r); log_(me.name, r.on ? '학생 모집 열기 ' + r.term : '학생 모집 설정 저장'); return {};
}
function recOpen_(r) { const d = now_().slice(0, 10); return !!(r.on && d >= r.from && d <= r.to); }
function getT_(id) { const f = find_(TB.T, String(id)); if (!f) fail_('신청서를 찾지 못했습니다.'); return f.d; }
function putT_(t) { put_(TB.T, t.id, t.a.dept + ' / ' + t.a.year, t.st, t); }
function sform_(d, rec) {
  const a = pick_(SF, d); a.wish = a.wish.filter((x, i, l) => l.indexOf(x) === i).slice(0, 3); const nos = recNos_(rec);
  if (!a.wish.length || a.wish.some(n => nos.indexOf(n) < 0)) fail_('모집 중인 문제에서 희망 순위를 골라 주십시오.');
  a.dept = dn_(a.dept); if (DEPTS.indexOf(a.dept) < 0) fail_('학과를 골라 주십시오.');
  a.sid = a.sid.replace(/[\s-]/g, ''); if (!/^[0-9A-Za-z]{5,15}$/.test(a.sid)) fail_('학번을 확인해 주십시오.');
  if (a.ug !== '예') fail_('학부 재학생인지 확인해 주십시오. 대학원생은 학생팀원이 아니라 멘토로 참여할 수 있습니다.');
  a.tel = tel_(a.tel); if (a.once !== '예' || a.pi !== '예' || a.pv !== '예') fail_('연간 1개 팀 참여와 개인정보 동의를 확인해 주십시오.');
  return a;
}
function apply_(q) {
  if (q.hp) return { no: '-', code: '-' };
  const rec = getRec_(); let ok = 0; if (!isOpen_()) { try { ok = auth_(q.key).roles.indexOf('admin') >= 0; } catch (x) {} if (!ok) fail_('아직 접수를 시작하지 않아 학생 신청을 받지 않습니다.'); }
  if (!recOpen_(rec)) fail_('지금은 학생 모집 기간이 아닙니다.');
  const c = CacheService.getScriptCache(), n = Number(c.get('sap') || 0); if (n >= 200) fail_('신청이 몰려 있습니다. 한 시간 뒤 다시 제출해 주십시오.');
  const a = sform_(q.d, rec), all = rows_(TB.T);
  if (all.some(r => r.d.year === rec.year && r.d.a.sid === a.sid && ['취소', '포기', '미선발'].indexOf(r.d.st) < 0)) fail_('이미 신청한 학번입니다. 학생 1인은 한 해에 한 팀에만 참여할 수 있습니다.');
  const sig = sigChk_(q.sig); c.put('sap', String(n + 1), 3600);
  const id = 'S27-' + String(all.reduce((m, r) => Math.max(m, Number(r.id.split('-')[1]) || 0), 0) + 1).padStart(3, '0');
  putT_(pinPut_({ id: id, year: rec.year, term: rec.term, st: '접수', a: a, at: now_(), res: '', paper: 0, vt: vtNew_(), sg: sigSave_(sig, id, a.name, vtNew_()) }, a.sid, 1));
  log_('학생', '참여 신청', id); return { no: id, code: a.sid };
}
// 처음 확인번호(학번)를 바꾸기 전에는 결과만 볼 수 있음
function sown_(q, view) { const t = pin_(TB.T, q, '신청번호'); if (t.first && !view) fail_('먼저 확인번호를 바꿔 주십시오. 신청 결과 화면에서 바꿀 수 있습니다.'); return t; }
function titles_() { const o = {}; rows_(TB.P).forEach(r => { o[r.id] = r.d.show ? r.d.show.title : r.d.a.title; }); return o; }
function sstatus_(q) {
  const t = sown_(q, 1), T = titles_();
  if (t.first) return { no: t.id, st: t.st, at: t.at, term: t.term, paper: t.paper, first: 1, a: { name: t.a.name, dept: t.a.dept, year: t.a.year, wish: t.a.wish.map(n => T[n] || n) }, team: null, fin: null, after: null };
  const g = rows_(TB.G).map(r => r.d).filter(x => x.st !== '작성' && x.mem.indexOf(t.id) >= 0)[0]; let team = null;
  if (g) { const x = ctx_(); team = tview_(g, x); team.refl = (x.W.filter(w => w.key === g.id + ':r:' + t.id)[0] || {}).text || ''; team.myPeer = x.W.filter(w => w.team === g.id && w.kind === 'peer' && w.by === t.id).map(w => w.round); delete team.pev; delete team.peer; delete team.care; delete team.mreps; team.exp = EXP; const ag = getA_(g.pno); team.orgName = ag ? ag.org : ''; }
  const a = Object.assign({}, t.a, { wish: t.a.wish.map(n => T[n] || n) });
  return { no: t.id, st: t.st, at: t.at, term: t.term, paper: t.paper, a: a, team: team, fin: t.fin || null, after: t.after || null };
}
function sconfirm_(q) {
  const t = sown_(q);
  if (q.act === 'cancel') { if (t.st !== '접수' && t.st !== '예비') fail_('지금은 신청을 취소할 수 없는 단계입니다.'); t.st = '취소'; }
  else { if (t.st !== '선발') fail_('선발된 뒤에 참여 여부를 정할 수 있습니다.'); t.st = q.act === 'yes' ? '참여확정' : '포기'; }
  putT_(t); log_('학생', '참여 신청 ' + t.st, t.id); return { st: t.st };
}
function sview_(t, T) { return { id: t.id, term: t.term, at: t.at, a: { name: t.a.name, dept: t.a.dept, year: t.a.year, wish: t.a.wish.map(n => T[n] || n), why: t.a.why, plan: t.a.plan, exp: t.a.exp, coop: t.a.coop, role: t.a.role } }; }
function evalS_(q, u) {
  const t = getT_(q.id); if (t.st !== '접수') fail_('이미 발표했거나 취소된 신청입니다.');
  const m = SCRIT[t.term]; let v = [];
  if (!q.avoid) { v = [].concat(q.v || []).map(Number); if (v.length !== 4 || v.some((x, i) => !Number.isInteger(x) || x < 0 || x > m[i])) fail_('모든 항목의 점수를 배점 안에서 입력해 주십시오.'); }
  put_(TB.E, t.id + ':' + u.id, u.name, q.avoid ? '회피' : String(v.reduce((n, x) => n + x, 0)), { id: t.id, by: u.id, name: u.name, v: v, avoid: q.avoid ? 1 : 0, memo: s_(q.memo, 1000), at: now_() });
  log_(u.name, q.avoid ? '학생 심사 회피' : '학생 심사 저장', t.id); return {};
}
function sall_() {
  const ev = rows_(TB.E).map(r => r.d), T = titles_(), gs = rows_(TB.G).map(r => r.d);
  const list = rows_(TB.T).map(r => { const o = Object.assign({}, r.d); delete o.ch; delete o.cs; o.ev = ev.filter(e => e.id === o.id); const t = o.ev.filter(e => !e.avoid).map(e => e.v.reduce((n, x) => n + x, 0)); o.avg = t.length ? Math.round(t.reduce((n, x) => n + x, 0) / t.length * 10) / 10 : null; const g = gs.filter(x => x.mem.indexOf(o.id) >= 0)[0]; o.team = g ? g.id : ''; return o; });
  const rec = getRec_(), ready = rows_(TB.A).filter(r => r.d.st === '등록').map(r => r.id).filter(n => rows_(TB.P).some(p => p.id === n && p.d.st === '선정' && p.d.show));
  const x = ctx_();
  return { list: list, teams: gs.map(g => Object.assign(tview_(g, x), { profId: g.prof, mentorId: g.mentor, lead: g.lead })), pcrit: PCRIT, users: users_().map(pubU_), rec: rec, recNow: recOpen_(rec), ready: ready, titles: T, scrit: scrit_(rec.term), depts: DEPTS };
}
function decide_(q, me) {
  const want = [].concat(q.set || []); if (!want.length) fail_('바꿀 내용이 없습니다.');
  const ev = rows_(TB.E).map(r => r.d), done = want.map(w => {
    const t = getT_(w.id), res = String(w.res || ''); if (['', '선발', '예비', '미선발'].indexOf(res) < 0) fail_('선발 결과를 바르게 골라 주십시오.');
    if (t.st === '예비') { if (res !== '선발') fail_('예비 학생은 선발로만 바꿀 수 있습니다.'); t.st = '선발'; t.res = res; return t; }
    if (t.st !== '접수') fail_(t.id + ' 신청은 이미 발표했거나 취소되었습니다.');
    if (res && !ev.some(e => e.id === t.id && !e.avoid)) fail_(t.id + ' 신청은 아직 심사 점수가 없습니다.');
    t.res = res; return t; });
  done.forEach(t => { putT_(t); log_(me.name, '선발 판정 ' + (t.res || '비움'), t.id); }); return {};
}
function announce_(q, me) {
  const L = rows_(TB.T).map(r => r.d).filter(t => t.st === '접수' && t.res); if (!L.length) fail_('발표할 결과가 없습니다.');
  if (!q.ok) fail_('선발위원회 결정을 확인했다는 표시가 필요합니다.');
  L.forEach(t => { t.st = t.res; putT_(t); }); log_(me.name, '선발 결과 발표 ' + L.length + '명'); return { n: L.length };
}
function paper_(q, me) { const t = getT_(q.id); if (['선발', '참여확정'].indexOf(t.st) < 0) fail_('선발된 학생만 표시할 수 있습니다.'); t.paper = q.on ? 1 : 0; putT_(t); log_(me.name, '자필 동의서 ' + (q.on ? '수령' : '수령 취소'), t.id); return {}; }

/* ---------- 팀 구성 ---------- */
// 희망 40, 전공 30, 공통시간 20, 역량 균형 10 (사업계획서 초안의 매칭 기준)
function fit_(t, p, team) {
  const w = [40, 25, 10][t.a.wish.indexOf(p.no)] || 0, dep = t.a.dept.replace(/(학과|과)$/, ''), mj = String(p.show && p.show.major || ''), m = mj.indexOf(dep) >= 0 ? 30 : 10;
  let c = 20, b = 10;
  if (team.length) { const cm = common_(team), n = t.a.time.filter(x => cm.indexOf(x) >= 0).length; c = Math.min(20, n * 10); b = (team.some(x => x.a.dept === t.a.dept) ? 0 : 5) + (team.some(x => x.a.ai === t.a.ai) ? 0 : 5); }
  return { w: w, m: m, c: c, b: b, sum: w + m + c + b };
}
function common_(team) { return team.reduce((o, t) => o === null ? t.a.time.slice() : o.filter(x => t.a.time.indexOf(x) >= 0), null) || []; }
function propose_() {
  const rec = getRec_(), gs = rows_(TB.G).map(r => r.d), used = [].concat.apply([], gs.map(g => g.mem));
  let pool = rows_(TB.T).map(r => r.d).filter(t => t.st === '참여확정' && t.term === rec.term && used.indexOf(t.id) < 0);
  const ps = recNos_(rec).map(getP_), out = [], cnt = {}; gs.forEach(g => cnt[g.pno] = (cnt[g.pno] || 0) + 1);
  for (;;) {
    let best = null;
    ps.filter(p => (cnt[p.no] || 0) < 2 && (cnt[p.no] || 0) + Number(p.ext || 0) < SAME).forEach(p => {
      const c = pool.filter(t => t.a.wish.indexOf(p.no) >= 0); if (c.length < 4) return;
      const size = pool.length === 4 || c.length === 4 || pool.length - 5 > 0 && pool.length - 5 < 4 && pool.length % 4 === 0 ? 4 : 5, team = []; let sum = 0;
      while (team.length < size) { const r = c.filter(t => team.indexOf(t) < 0).map(t => ({ t: t, f: fit_(t, p, team) })).sort((a, b) => b.f.sum - a.f.sum || (a.t.id < b.t.id ? -1 : 1))[0]; if (!r) break; team.push(r.t); sum += r.f.sum; }
      if (!best || sum / team.length > best.avg) best = { p: p, team: team, avg: sum / team.length };
    });
    if (!best) break;
    out.push({ pno: best.p.no, mem: best.team.map(t => t.id), avg: Math.round(best.avg), common: common_(best.team) }); cnt[best.p.no] = (cnt[best.p.no] || 0) + 1; pool = pool.filter(t => best.team.indexOf(t) < 0);
  }
  return { list: out, rest: pool.map(t => t.id) };
}
function role_(id, r) { if (!id) return ''; const u = getU_(id); if (!u.on || u.roles.indexOf(r) < 0) fail_(u.name + ' 님은 ' + (r === 'prof' ? '지도교수' : '멘토') + '로 등록되어 있지 않습니다.'); return u.id; }
function bud_(v) { const n = v == null || v === '' ? CAP : Number(v); if (!Number.isInteger(n) || n < 0 || n > CAP) fail_('팀 활동비는 500만 원 이내로 정해 주십시오.'); return n; }
// 설명회 질의응답 기준: 지도교수와 멘토는 각각 한 해 4팀까지(1·2학기 합산, Q10·Q26), 겸직 불가(Q20), 같은 문제는 전체 사업단을 합쳐 5팀까지(Q37)
const LOAD = 4, SAME = 5;
function load_(g, others) {
  [['prof', 'mentor', '지도교수'], ['mentor', 'prof', '멘토']].forEach(x => {
    const id = g[x[0]]; if (!id) return; const nm = getU_(id).name;
    if (id === g[x[1]] || others.some(o => o[x[1]] === id)) fail_(nm + ' 님은 지도교수와 멘토를 함께 맡을 수 없습니다.');
    if (others.filter(o => o[x[0]] === id).length >= LOAD) fail_(nm + ' 님은 올해 이미 ' + LOAD + '팀을 맡았습니다. ' + x[2] + '는 1·2학기를 합쳐 한 해 ' + LOAD + '팀까지 맡을 수 있습니다.');
  });
}
function teamSave_(q, me) {
  const all = rows_(TB.G).map(r => r.d), old = q.id ? all.filter(g => g.id === q.id)[0] : null; if (q.id && !old) fail_('팀을 찾지 못했습니다.');
  if (q.del) { if (!old) fail_('팀을 찾지 못했습니다.'); if (works_(old.id).length) fail_('활동 기록이 있는 팀은 지울 수 없습니다.'); if (old.st === '확정') fail_('확정된 팀은 확정을 취소한 뒤 지울 수 있습니다.'); sh_(TB.G).deleteRow(find_(TB.G, old.id).row); sh_(TB.L).appendRow([old.id, '팀 삭제', safe_(me.name), now_(), JSON.stringify(old)]); return {}; }
  if (old && old.st !== '작성' && !q.undo) fail_('확정된 팀입니다. 확정을 취소한 뒤 고쳐 주십시오.');
  if (q.undo) { if (!old || old.st !== '확정') fail_('활동 중인 팀만 확정을 취소할 수 있습니다.'); old.st = '작성'; put_(TB.G, old.id, old.pno, old.st, old); log_(me.name, '팀 확정 취소', old.id); return {}; }
  const rec = getRec_(), pno = String(q.pno), mem = [].concat(q.mem || []).map(String).filter((x, i, a) => a.indexOf(x) === i), ts = mem.map(getT_), g = old || { id: 'T27-' + String(all.reduce((m, x) => Math.max(m, Number(x.id.split('-')[1]) || 0), 0) + 1).padStart(2, '0') };
  const ag = getA_(pno), p = getP_(pno); if (!ag || ag.st !== '등록' || p.st !== '선정') fail_('협약이 등록된 문제만 팀을 연결할 수 있습니다.');
  if (mem.length < 4 || mem.length > 6) fail_('한 팀은 4~6명이어야 합니다.');
  ts.forEach(t => { if (t.st !== '참여확정') fail_(t.a.name + ' 학생은 참여를 확정하지 않았습니다.'); const o = all.filter(x => x.id !== g.id && x.mem.indexOf(t.id) >= 0)[0]; if (o) fail_(t.a.name + ' 학생은 이미 ' + o.id + ' 팀에 있습니다.'); });
  const others = all.filter(x => x.id !== g.id), ext = Number(p.ext || 0);
  if (others.filter(x => x.pno === pno).length + ext >= SAME) fail_('같은 문제는 전체 사업단을 합쳐 최대 5팀까지 맡을 수 있습니다.' + (ext ? ' 다른 대학에서 ' + ext + '팀이 맡고 있습니다.' : ''));
  Object.assign(g, { pno: pno, term: ts[0].term || rec.term, mem: mem, lead: mem.indexOf(String(q.lead)) >= 0 ? String(q.lead) : '', prof: role_(q.prof, 'prof'), mentor: role_(q.mentor, 'mentor'), bud: bud_(q.bud), dir: s_(q.dir, 500), st: '작성' });
  load_(g, others);
  if (ts.some(t => t.term !== g.term)) fail_('같은 학기에 모집한 학생끼리 팀을 만들 수 있습니다.');
  if (q.fix) {
    if (!g.lead || !g.prof || !g.mentor || !g.dir) fail_('팀장, 지도교수, 현직자 멘토, 해결 방향을 모두 정해야 확정할 수 있습니다.');
    const np = ts.filter(t => !t.paper).map(t => t.a.name); if (np.length) fail_('자필 개인정보 동의서를 받지 않은 학생이 있습니다: ' + np.join(', '));
    if (all.some(x => x.id !== g.id && x.pno === pno && x.dir && x.dir.replace(/\s/g, '') === g.dir.replace(/\s/g, ''))) fail_('같은 문제를 맡은 다른 팀과 해결 방향이 같습니다. 서로 다르게 정해 주십시오.');
    g.st = '확정'; g.at = now_();
  }
  put_(TB.G, g.id, pno + ' / ' + mem.length + '명', g.st, g); log_(me.name, '팀 ' + g.st, g.id); return { id: g.id };
}

/* ---------- 활동, 점검, 활동비, 평가, 수료 ---------- */
const STG = [
  { t: '과제선택·팀 매칭', w: '1주', o: '역할분담표', c: ['admin'] }, { t: '현장방문 ①', w: '2~3주', o: '문제정의서', c: ['prof'] },
  { t: '설계·전문가 점검 ①', w: '4~7주', o: '수행계획서와 예산안', c: ['mentor', 'admin'] }, { t: '운영·현장방문 ②', w: '8~12주', o: '시제품과 사용자 의견', c: ['prof'] },
  { t: '전문가 점검 ②', w: '13~14주', o: '개선 전후 비교표', c: ['mentor'] }, { t: '결과보고', w: '15주', o: '결과보고서와 발표자료', c: ['prof'] }];
const EXP = ['연구재료 구입비', '연구재료 제작비', '시험·분석비', '데이터·SW·AI 활용비', '현장활동비', '인쇄·제작비', '성과확산비', '회의비', '기타 활동비'];
const PCRIT = [{ t: '문제 이해와 정의', m: 25 }, { t: '해결안의 타당성', m: 25 }, { t: '현장 활용 가능성', m: 25 }, { t: '협업과 발표', m: 25 }];
const USE = ['바로 활용할 수 있음', '보완하면 활용할 수 있음', '활용하기 어려움'], CAP = 5000000;
function url_(v, ref) { v = s_(v, 500); if (ref && /^file:F\d+$/.test(v)) { if (getF_(v.slice(5)).ref !== ref) fail_('이 팀의 파일이 아닙니다.'); return v; } if (v && !/^https:\/\/[^\s"'<>]+$/.test(v)) fail_('자료 주소는 https:// 로 시작하는 주소만 넣을 수 있습니다.'); return v; }
function works_(tid) { return rows_(TB.W).map(r => r.d).filter(w => w.team === tid); }
function putW_(w) { put_(TB.W, w.key, w.kind, w.st || '', w); }
function getW_(key) { const f = find_(TB.W, key); return f ? f.d : null; }
function getG_(id) { const f = find_(TB.G, String(id)); if (!f) fail_('팀을 찾지 못했습니다.'); return f.d; }
function pad_(n) { return String(n).padStart(2, '0'); }
function ctx_() { const S = {}, U = {}; rows_(TB.T).forEach(r => S[r.id] = r.d); rows_(TB.U).forEach(r => U[r.id] = r.d); return { S: S, U: U, T: titles_(), W: rows_(TB.W).map(r => r.d) }; }
function tview_(g, x) {
  const W = x.W.filter(w => w.team === g.id), k = s => W.filter(w => w.kind === s), logs = k('log').sort((a, b) => a.week - b.week), refl = k('refl');
  return Object.assign(moreV_(g, W), { id: g.id, pno: g.pno, title: x.T[g.pno], dir: g.dir, st: g.st, term: g.term, bud: g.bud || CAP, prof: (x.U[g.prof] || {}).name || '', mentor: (x.U[g.mentor] || {}).name || '', mentorOrg: (x.U[g.mentor] || {}).org || '',
    mem: g.mem.map(m => ({ id: m, name: x.S[m].a.name, dept: x.S[m].a.dept, lead: m === g.lead ? 1 : 0, att: logs.filter(l => l.att.indexOf(m) >= 0).length, refl: refl.some(r => r.by === m) ? 1 : 0, st: x.S[m].st })),
    stages: STG.map((s, i) => Object.assign({ n: i + 1 }, s, { my: W.filter(w => w.key === g.id + ':s' + (i + 1))[0] || null })), logs: logs, exps: k('exp').sort((a, b) => a.key < b.key ? -1 : 1), org: k('org')[0] || null, pev: k('pev')[0] || null });
}
// 항목별 한도와 팀 한도를 넘는지 확인
function room_(g, L, item, amt) {
  const on = L.filter(w => ['반려', '취소'].indexOf(w.st) < 0), sum = l => l.reduce((n, w) => n + (w.real || w.amt), 0), used = sum(on), ui = sum(on.filter(w => w.item === item)), lim = getOps_().lim[item], cap = g.bud || CAP;
  if (lim != null && ui + amt > lim) fail_(item + ' 한도를 넘습니다. 남은 금액은 ' + Math.max(0, lim - ui).toLocaleString('ko-KR') + '원입니다.');
  if (used + amt > cap) fail_('팀 활동비 한도를 넘습니다. 남은 금액은 ' + Math.max(0, cap - used).toLocaleString('ko-KR') + '원입니다.');
}
function work_(q) {
  const t = sown_(q), g = rows_(TB.G).map(r => r.d).filter(x => x.mem.indexOf(t.id) >= 0)[0];
  if (!g || g.st !== '확정' || t.st !== '참여확정') fail_('활동 중인 팀의 학생만 저장할 수 있습니다.');
  const by = t.a.name, d = q.d || {}; if (['rep', 'visit', 'vres', 'safe', 'pact', 'pactok', 'ai', 'peer', 'expx', 'expc'].indexOf(q.kind) >= 0) return workX_(q, t, g, by, d);
  if (q.kind === 'stage') {
    const n = Number(q.n); if (!STG[n - 1]) fail_('단계를 확인해 주십시오.');
    if (n > 1) { const pv = getW_(g.id + ':s' + (n - 1)); if (!pv || pv.st !== '확인') fail_('앞 단계의 확인이 끝난 뒤 제출할 수 있습니다.'); }
    const key = g.id + ':s' + n, old = getW_(key); if (old && old.st === '확인') fail_('확인이 끝난 단계는 고칠 수 없습니다.');
    const text = s_(d.text, 5000), link = url_(d.link, g.id); if (!text) fail_('제출할 내용을 적어 주십시오.');
    if (old) sh_(TB.L).appendRow([key, '수정 전 제출', safe_(old.by), now_(), JSON.stringify(old)]);
    putW_({ key: key, team: g.id, kind: 'stage', n: n, text: text, link: link, by: by, at: now_(), st: '제출', chk: {} }); log_(by, STG[n - 1].o + ' 제출', g.id);
  } else if (q.kind === 'log') {
    const w = Number(d.week); if (!Number.isInteger(w) || w < 1 || w > 15 || !DATE_RE.test(String(d.date))) fail_('주차와 활동일을 확인해 주십시오.');
    const att = [].concat(d.att || []).map(String).filter(m => g.mem.indexOf(m) >= 0), text = s_(d.text, 2000); if (!att.length || !text) fail_('참여한 사람과 활동 내용을 적어 주십시오.');
    const ol = getW_(g.id + ':w' + pad_(w)); if (ol && ol.chk && ol.chk.ok) fail_('확인이 끝난 활동일지는 고칠 수 없습니다.'); if (ol) hist_(ol.key, ol.by, ol);
    putW_({ key: g.id + ':w' + pad_(w), team: g.id, kind: 'log', week: w, date: d.date, place: s_(d.place, 100), att: att, text: text, next: s_(d.next, 1000), link: url_(d.link, g.id), by: by, at: now_() }); log_(by, w + '주 활동일지', g.id);
  } else if (q.kind === 'exp') {
    const item = String(d.item), amt = Number(d.amt), what = s_(d.what, 200), why = s_(d.why, 500), L = works_(g.id).filter(w => w.kind === 'exp');
    if (EXP.indexOf(item) < 0 || !Number.isInteger(amt) || amt <= 0 || !what || !why) fail_('항목, 금액, 내용, 필요한 까닭을 모두 적어 주십시오.');
    room_(g, L, item, amt);
    putW_({ key: g.id + ':e' + pad_(L.length + 1), team: g.id, kind: 'exp', item: item, amt: amt, what: what, why: why, shop: s_(d.shop, 100), qty: s_(d.qty, 40), day: DATE_RE.test(String(d.day)) ? d.day : '', link: url_(d.link, g.id), by: by, at: now_(), st: '신청', memo: '' }); log_(by, '활동비 신청', g.id);
  } else if (q.kind === 'proof') {
    const w = getW_(String(q.wk)); if (!w || w.team !== g.id || w.kind !== 'exp' || w.st !== '승인') fail_('승인된 활동비만 증빙을 낼 수 있습니다.'); if (w.chg) fail_('사용계획 변경을 심사하고 있습니다. 결과가 나온 뒤 증빙을 내 주십시오.');
    const real = Number(d.real), proof = url_(d.proof, g.id); if (!Number.isInteger(real) || real <= 0 || real > w.amt || !proof) fail_('승인 금액 안에서 쓴 금액과 증빙 자료를 넣어 주십시오.');
    w.real = real; w.proof = proof; w.st = '증빙제출'; putW_(w); log_(by, '활동비 증빙 제출', g.id);
  } else if (q.kind === 'refl') {
    const text = s_(d.text, 3000); if (!text) fail_('성찰 내용을 적어 주십시오.');
    putW_({ key: g.id + ':r:' + t.id, team: g.id, kind: 'refl', by: t.id, text: text, at: now_() }); log_(by, '개인 성찰지 제출', g.id);
  } else fail_('알 수 없는 요청입니다.');
  return {};
}
function check_(q, u) {
  const g = getG_(q.team), n = Number(q.n), w = getW_(g.id + ':s' + n); if (g.st !== '확정' || !w || w.st === '확인') fail_('확인할 제출물이 없습니다.');
  const mine = STG[n - 1].c.filter(r => r === 'admin' ? u.roles.indexOf('admin') >= 0 : g[r] === u.id); if (!mine.length) fail_('이 단계를 확인할 권한이 없습니다.');
  if (w.st === '보완') fail_('학생팀이 보완해서 다시 제출한 뒤 확인할 수 있습니다.');
  const memo = s_(q.memo, 1000); if (!q.ok && !memo) fail_('보완할 내용을 적어 주십시오.');
  mine.forEach(r => w.chk[r] = { ok: q.ok ? 1 : 0, memo: memo, by: u.name, at: now_() });
  w.st = !q.ok ? '보완' : STG[n - 1].c.every(r => w.chk[r] && w.chk[r].ok) ? '확인' : '제출'; putW_(w); log_(u.name, n + '단계 ' + (q.ok ? '확인' : '보완 요청'), g.id); return { st: w.st };
}
function expSet_(q, me) {
  const w = getW_(String(q.wk)), to = String(q.to), memo = s_(q.memo, 500); if (!w || w.kind !== 'exp') fail_('활동비 신청을 찾지 못했습니다.');
  if (to === '변경승인' || to === '변경반려') {
    if (w.st !== '승인' || !w.chg) fail_('심사할 변경 신청이 없습니다.'); if (to === '변경반려' && !memo) fail_('학생팀에 보일 사유를 적어 주십시오.');
    if (to === '변경승인') { room_(getG_(w.team), works_(w.team).filter(x => x.kind === 'exp' && x.key !== w.key), w.item, w.chg.amt); hist_(w.key, w.chg.by, w); w.amt = w.chg.amt; w.what = w.chg.what; w.why = w.chg.why; w.chn = (w.chn || 0) + 1; }
    w.chg = null; w.memo = memo; putW_(w); log_(me.name, '활동비 사용계획 ' + to, w.key); return {};
  }
  const NX = { '신청': ['승인', '반려'], '승인': ['반려'], '증빙제출': ['정산', '승인'] }; if (!(NX[w.st] || []).some(x => x === to)) fail_('지금 단계에서 바꿀 수 없습니다.');
  if ((to === '반려' || w.st === '증빙제출' && to === '승인') && !memo) fail_('학생팀에 보일 사유를 적어 주십시오.');
  if (w.st === '신청' && to === '승인' && getOps_().pf && !(w.pf && w.pf.ok)) fail_('지도교수의 확인이 끝난 뒤 승인할 수 있습니다.');
  if (to === '승인') { w.real = 0; w.proof = ''; } w.chg = null; w.st = to; w.memo = memo; putW_(w); log_(me.name, '활동비 ' + to, w.key); return {};
}
function pev_(q, u) {
  const g = getG_(q.team); if (g.prof !== u.id) fail_('이 팀의 지도교수만 평가할 수 있습니다.'); if (g.st !== '확정') fail_('활동 중인 팀만 평가할 수 있습니다.');
  const s6 = getW_(g.id + ':s6'); if (!s6) fail_('결과보고서가 제출된 뒤 평가할 수 있습니다.');
  const v = [].concat(q.v || []).map(Number); if (v.length !== PCRIT.length || v.some((x, i) => !Number.isInteger(x) || x < 0 || x > PCRIT[i].m)) fail_('모든 항목의 점수를 배점 안에서 입력해 주십시오.');
  putW_({ key: g.id + ':pev', team: g.id, kind: 'pev', v: v, memo: s_(q.memo, 1000), by: u.name, at: now_() }); log_(u.name, '최종 평가', g.id); return {};
}
function orgEval_(q) {
  const p = own_(q), g = getG_(q.team); if (g.pno !== p.no) fail_('이 문제를 맡은 팀이 아닙니다.'); if (g.st !== '확정') fail_('활동 중인 팀만 평가할 수 있습니다.');
  const s6 = getW_(g.id + ':s6'); if (!s6) fail_('결과보고서가 제출된 뒤 의견을 낼 수 있습니다.');
  const memo = s_(q.memo, 2000); if (USE.indexOf(String(q.use)) < 0 || !memo) fail_('활용 여부와 의견을 적어 주십시오.');
  putW_({ key: g.id + ':org', team: g.id, kind: 'org', use: String(q.use), memo: memo, at: now_() }); log_('제안 기관', '활용의견서 제출', g.id); return {};
}
function finish_(q, me) {
  const g = getG_(q.team);
  if (q.undo) { if (g.st !== '종료') fail_('수료 처리된 팀이 아닙니다.'); if (!s_(q.memo, 300)) fail_('취소 사유를 적어 주십시오.'); g.mem.map(getT_).forEach(t => { log_(me.name, '수료 취소 ' + (t.fin && t.fin.no || '') + ': ' + s_(q.memo, 200), t.id); t.st = '참여확정'; t.fin = null; putT_(t); }); g.st = '확정'; put_(TB.G, g.id, g.pno, g.st, g); return {}; }
  if (g.st !== '확정') fail_('활동 중인 팀만 수료 처리할 수 있습니다.');
  const W = works_(g.id), miss = STG.filter((s, i) => !W.some(w => w.key === g.id + ':s' + (i + 1) && w.st === '확인')).map(s => s.t);
  if (miss.length) fail_('확인이 끝나지 않은 단계가 있습니다: ' + miss.join(', '));
  if (!W.some(w => w.kind === 'pev')) fail_('지도교수의 최종 평가가 없습니다.'); if (!W.some(w => w.kind === 'org')) fail_('제안 기관의 활용의견서가 없습니다.');
  if (W.some(w => w.kind === 'exp' && ['정산', '반려', '취소'].indexOf(w.st) < 0)) fail_('정산하지 않은 활동비가 있습니다.');
  const set = {}; [].concat(q.set || []).forEach(x => set[String(x.id)] = x);
  g.mem.forEach(m => { const x = set[m], t = getT_(m); if (!x || ['수료', '미수료'].indexOf(x.res) < 0) fail_('팀원 모두의 수료 여부를 골라 주십시오.'); if (x.res === '수료' && !W.some(w => w.kind === 'refl' && w.by === m)) fail_(t.a.name + ' 학생이 개인 성찰지를 내지 않았습니다.'); if (x.res === '미수료' && !s_(x.memo, 300)) fail_(t.a.name + ' 학생의 미수료 사유를 적어 주십시오.'); });
  const pr = PropertiesService.getScriptProperties(); let n = Number(pr.getProperty('CERT') || 0);
  g.mem.forEach(m => { const t = getT_(m), x = set[m]; t.st = x.res; t.fin = { res: x.res, memo: s_(x.memo, 300), at: now_(), no: x.res === '수료' ? '제2027-부트-' + String(++n).padStart(3, '0') + '호' : '' }; putT_(t); log_(me.name, x.res + ' 처리', m); });
  pr.setProperty('CERT', String(n)); g.st = '종료'; put_(TB.G, g.id, g.pno, g.st, g); return {};
}
function drop_(q, me) {
  const t = getT_(q.id), memo = s_(q.memo, 300); if (['선발', '참여확정'].indexOf(t.st) < 0) fail_('참여 중인 학생만 처리할 수 있습니다.'); if (!memo) fail_('중도포기 사유를 적어 주십시오.');
  rows_(TB.G).map(r => r.d).filter(g => g.mem.indexOf(t.id) >= 0).forEach(g => { g.mem = g.mem.filter(m => m !== t.id); g.out = (g.out || []).concat(t.id); if (g.lead === t.id) { g.lead = ''; g.st = '작성'; } put_(TB.G, g.id, g.pno, g.st, g); });
  t.st = '중도포기'; t.fin = { memo: memo, at: now_() }; putT_(t); log_(me.name, '중도포기: ' + memo, t.id); return {};
}

/* ---------- 제출 파일: 구글 드라이브 부트캠프 폴더에 비공개로 저장 ---------- */
const FT = { pdf: ['application/pdf', '25504446'], jpg: ['image/jpeg', 'ffd8ff'], jpeg: ['image/jpeg', 'ffd8ff'], png: ['image/png', '89504e47'], hwpx: ['application/octet-stream', '504b0304'], docx: ['application/octet-stream', '504b0304'], pptx: ['application/octet-stream', '504b0304'], xlsx: ['application/octet-stream', '504b0304'], hwp: ['application/octet-stream', 'd0cf11e0'] };
const FK = { pledge: ['참여기업·기관 대표 확약서', '1_확약서와 협약서', ['pdf', 'jpg', 'jpeg', 'png']], agree: ['기관 협약서', '1_확약서와 협약서', ['pdf', 'jpg', 'jpeg', 'png']], resume: ['멘토 이력 자료', '2_멘토 신청', null], stage: ['단계 제출물', '3_팀 활동', null], est: ['견적 자료', '3_팀 활동', null], proof: ['활동비 증빙', '3_팀 활동', null], report: ['활동 보고서', '3_팀 활동', null], photo: ['활동 자료', '3_팀 활동', null], sign: ['동의 서명', '4_동의 서명', ['png']] };
const DOCS = ['agree', 'pledge'];
const FMAX = 10 * 1024 * 1024;
function fsDirs_() { return JSON.parse(PropertiesService.getScriptProperties().getProperty('DIRS') || 'null'); }
// 나중에 늘어난 폴더는 처음 쓸 때 만듦
function fsDir_(n) { const o = fsDirs_(); if (!o[n]) { o[n] = JSON.parse(fsReq_('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ name: n, mimeType: 'application/vnd.google-apps.folder', parents: [o.root] }) }).getContentText()).id; PropertiesService.getScriptProperties().setProperty('DIRS', JSON.stringify(o)); } return o[n]; }
function fsReady_() { return !!fsDirs_(); }
function fsReq_(url, o) {
  const r = UrlFetchApp.fetch(url, Object.assign({ headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true }, o || {}));
  if (r.getResponseCode() >= 300) throw new Error('드라이브 응답 ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300)); return r;
}
function fsPut_(name, mime, b64, dir) {
  const b = 'boot' + rand_().slice(0, 20), meta = JSON.stringify({ name: name, parents: [fsDir_(dir)] });
  const head = Utilities.newBlob('--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + b + '\r\nContent-Type: ' + mime + '\r\n\r\n').getBytes(), tail = Utilities.newBlob('\r\n--' + b + '--').getBytes();
  return JSON.parse(fsReq_('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'post', contentType: 'multipart/related; boundary=' + b, payload: head.concat(Utilities.base64Decode(b64), tail) }).getContentText()).id;
}
function fsGet_(id) { return Utilities.base64Encode(fsReq_('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media').getContent()); }
function fsTrash_(id) { fsReq_('https://www.googleapis.com/drive/v3/files/' + id, { method: 'patch', contentType: 'application/json', payload: '{"trashed":true}' }); }
// 편집기에서 한 번 실행: 드라이브에 제출자료 폴더를 만들고 파일 받기를 켬
function connectDrive() {
  const pr = PropertiesService.getScriptProperties(); if (fsReady_()) { console.log('이미 연결되어 있습니다.'); return; }
  const mk = (name, up) => JSON.parse(fsReq_('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'post', contentType: 'application/json', payload: JSON.stringify(Object.assign({ name: name, mimeType: 'application/vnd.google-apps.folder' }, up ? { parents: [up] } : {})) }).getContentText()).id;
  const root = mk('부트캠프 홈페이지 제출자료'), o = { root: root }; ['1_확약서와 협약서', '2_멘토 신청', '3_팀 활동', '4_동의 서명'].forEach(n => o[n] = mk(n, root));
  pr.setProperty('DIRS', JSON.stringify(o)); console.log('제출자료 폴더를 만들었습니다: https://drive.google.com/drive/folders/' + root);
}
function files_(ref, kind) { return rows_(TB.F).map(r => r.d).filter(f => f.ref === ref && (!kind || f.kind === kind)); }
function fpub_(f) { return { id: f.id, kind: f.kind, name: f.name, size: f.size, at: f.at, st: f.st, memo: f.memo }; }
// 번호의 첫 글자로 제출한 쪽을 가림: P=기관, S=학생, M=멘토 신청자
function who_(q) {
  const c = s_(q.no, 20).toUpperCase().charAt(0);
  if (c === 'P') { const p = own_(q); return { c: c, ref: p.no, label: p.a.org, vt: p.vt, p: p }; }
  if (c === 'S') { const t = sown_(q), g = rows_(TB.G).map(r => r.d).filter(x => x.st !== '작성' && x.mem.indexOf(t.id) >= 0)[0]; if (!g) fail_('팀이 확정된 뒤 파일을 올릴 수 있습니다.'); return { c: c, ref: g.id, label: g.id, vt: t.vt, t: t, g: g }; }
  const m = mown_(q); return { c: 'M', ref: m.no, label: m.a.name, vt: m.vt, m: m };
}
function upload_(q) {
  if (!fsReady_()) fail_('파일 받기를 아직 연결하지 않았습니다. 부트캠프사업단에 문의해 주십시오.');
  const w = who_(q);
  const kind = String(q.kind), K = { P: [], S: ['stage', 'est', 'proof', 'report', 'photo'], M: ['resume'] }[w.c];
  if (K.indexOf(kind) < 0) fail_('제출할 수 없는 자료입니다.');
  if (w.c === 'S' && (w.g.st !== '확정' || w.t.st !== '참여확정')) fail_('활동 중인 팀의 학생만 제출할 수 있습니다.');
  if (w.c === 'M' && w.m.st !== '접수') fail_('심사 중인 신청에만 자료를 더할 수 있습니다.');
  if (rows_(TB.F).filter(r => r.d.ref === w.ref).length >= 200) fail_('제출할 수 있는 파일 수를 넘었습니다. 부트캠프사업단에 문의해 주십시오.');
  const f = save_(q, kind, w.ref, w.label, w.vt ? 1 : 0); log_({ S: '학생', M: '멘토 신청자' }[w.c], FK[kind][0] + ' 파일 제출', w.ref); return { file: fpub_(f) };
}
// 형식, 크기, 내용을 확인하고 드라이브에 비공개로 저장
function save_(q, kind, ref, label, vt, org) {
  const name = s_(q.name, 120).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_'), ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1], T = FT[String(ext).toLowerCase()], okx = FK[kind][2];
  if (!T || okx && okx.indexOf(String(ext).toLowerCase()) < 0) fail_(okx ? 'PDF, JPG, PNG 파일만 제출할 수 있습니다.' : 'PDF, 한글, 워드, 파워포인트, 엑셀, JPG, PNG 파일만 제출할 수 있습니다.');
  const b64 = String(q.data || ''), size = Math.floor(b64.length * 3 / 4); if (!b64 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) fail_('파일을 읽지 못했습니다. 다시 골라 주십시오.'); if (size > FMAX) fail_('파일은 10MB까지 제출할 수 있습니다.');
  const hd = Utilities.base64Decode(b64.slice(0, 16)).map(x => ((x + 256) % 256).toString(16).padStart(2, '0')).join(''); if (hd.indexOf(T[1]) !== 0) fail_('파일 내용이 확장자와 맞지 않습니다. 원본 파일을 다시 골라 주십시오.');
  const all = rows_(TB.F);
  const c = CacheService.getScriptCache(), n = Number(c.get('upl') || 0); if (n >= 500) fail_('제출이 몰려 있습니다. 한 시간 뒤 다시 제출해 주십시오.'); c.put('upl', String(n + 1), 3600);
  const id = 'F' + String(all.reduce((m, r) => Math.max(m, Number(r.id.slice(1)) || 0), 0) + 1).padStart(5, '0');
  const drive = fsPut_((ref ? ref + '_' : '') + s_(label, 40).replace(/[\\/:*?"<>|]/g, '_') + '_' + FK[kind][0] + '_' + id + '.' + String(ext).toLowerCase(), T[0], b64, FK[kind][1]);
  const f = { id: id, kind: kind, ref: ref, name: name, mime: T[0], size: size, drive: drive, at: now_(), st: DOCS.indexOf(kind) >= 0 ? '제출' : '', memo: '', vt: vt }; if (org) f.org = org;
  put_(TB.F, id, (ref || label) + ' ' + FK[kind][0], f.st, f); return f;
}
function getF_(id) { const f = find_(TB.F, String(id)); if (!f) fail_('파일을 찾지 못했습니다.'); return f.d; }
function file_(q) {
  const f = getF_(q.id); let ok = false;
  if (!q.no) { const u = auth_(q.key); ok = u.roles.indexOf('admin') >= 0; if (!ok && f.ref.charAt(0) === 'T') { const g = getG_(f.ref); ok = g.st !== '작성' && (g.prof === u.id || g.mentor === u.id); } }
  else { const w = who_(q); ok = f.ref === w.ref; if (!ok && w.c === 'P' && f.kind === 'stage') { const g = find_(TB.G, f.ref), s6 = getW_(f.ref + ':s6'); ok = !!(g && g.d.pno === w.ref && g.d.st !== '작성' && s6 && s6.link === 'file:' + f.id); } }
  if (!ok) fail_('이 파일을 볼 권한이 없습니다.'); return { name: f.name, mime: f.mime, data: fsGet_(f.drive) };
}
function fileOk_(q, me) {
  const f = getF_(q.id), memo = s_(q.memo, 500); if (DOCS.indexOf(f.kind) < 0) fail_('확인할 수 있는 서류가 아닙니다.'); if (!f.ref) fail_('먼저 어느 문제의 서류인지 연결해 주십시오.'); if (!q.ok && !memo) fail_('기관에 보일 보완 사유를 적어 주십시오.');
  f.st = q.ok ? '확인' : '보완'; f.memo = memo; f.by = me.name; put_(TB.F, f.id, f.ref + ' ' + FK[f.kind][0], f.st, f); log_(me.name, FK[f.kind][0] + ' ' + f.st, f.ref); return {};
}

/* ---------- 멘토 신청 ---------- */
const MF = { name: ['s', 40, 1], org: ['s', 80, 1], pos: ['s', 60, 1], tel: ['s', 40, 1], mail: ['s', 80, 1], area: ['s', 20, 1], field: ['s', 200, 1], edu: ['s', 200, 1], lic: ['s', 500, 0], career: ['s', 3000, 1], work: ['s', 2000, 0], ment: ['s', 1000, 0], how: ['m', 30, 1], time: ['m', 30, 1], why: ['s', 1000, 1], wish: ['m', 20, 0], pi: ['s', 10, 1] };
function mapply_(q) {
  if (q.hp) return { no: '-', code: '-' };
  if (!isOpen_()) { let ok = 0; try { ok = auth_(q.key).roles.indexOf('admin') >= 0; } catch (x) {} if (!ok) fail_('아직 접수를 시작하지 않아 멘토 신청을 받지 않습니다.'); }
  const a = pick_(MF, q.d); if (a.pi !== '예') fail_('개인정보 수집·이용 동의를 확인해 주십시오.'); if (AREAS.slice(0, 4).indexOf(a.area) < 0) fail_('영역을 골라 주십시오.'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.mail)) fail_('전자우편 주소를 확인해 주십시오.');
  const pubs = rows_(TB.P).filter(r => r.d.show).map(r => r.id); a.wish = a.wish.filter(n => pubs.indexOf(n) >= 0).slice(0, 3);
  const all = rows_(TB.N); if (all.some(r => ['접수', '승인'].indexOf(r.d.st) >= 0 && r.d.a.name === a.name && norm_(r.d.a.org) === norm_(a.org))) fail_('이미 신청하셨습니다. 신청번호로 결과를 확인해 주십시오.');
  const sig = sigChk_(q.sig); a.tel = tel_(a.tel); const c = CacheService.getScriptCache(), n = Number(c.get('map') || 0); if (n >= 60) fail_('신청이 몰려 있습니다. 한 시간 뒤 다시 제출해 주십시오.'); c.put('map', String(n + 1), 3600);
  const code = rand_().slice(0, 12).toUpperCase(), no = 'M27-' + String(all.reduce((m, r) => Math.max(m, Number(r.id.split('-')[1]) || 0), 0) + 1).padStart(3, '0');
  putM_({ no: no, st: '접수', a: a, ch: hash_(code), at: now_(), memo: '', uid: '', vt: vtNew_(), sg: sigSave_(sig, no, a.name, vtNew_()) }); log_('멘토 신청자', '멘토 신청', no); return { no: no, code: code };
}
function putM_(m) { put_(TB.N, m.no, m.a.name + ' / ' + m.a.org, m.st, m); }
function mown_(q) { return pin_(TB.N, q, '신청번호'); }
function mstatus_(q) { const m = mown_(q), T = titles_(); return { no: m.no, st: m.st, at: m.at, memo: m.st === '접수' ? '' : m.memo, a: Object.assign({}, m.a, { wish: m.a.wish.map(n => T[n] || n) }), files: files_(m.no).filter(f => f.kind !== 'sign').map(fpub_) }; }
function mcancel_(q) { const m = mown_(q); if (m.st !== '접수') fail_('심사 중인 신청만 취소할 수 있습니다.'); m.st = '취소'; putM_(m); log_('멘토 신청자', '멘토 신청 취소', m.no); return {}; }
// 승인된 신청자가 본인의 접속 주소를 직접 만듦. 다시 만들면 이전 주소는 쓸 수 없음
function mkey_(q) { const m = mown_(q); if (m.st !== '승인') fail_('승인된 뒤에 만들 수 있습니다.'); const u = getU_(m.uid); if (!u.on || u.apply !== m.no) fail_('사용이 중지되었습니다. 부트캠프사업단에 문의해 주십시오.'); const key = rand_(); u.h = hash_(key); putU_(u); log_(u.name, '접속 주소 만들기', m.no); return { key: key }; }
function mall_() { const T = titles_(); return { list: rows_(TB.N).map(r => { const o = Object.assign({}, r.d, { a: Object.assign({}, r.d.a, { wish: r.d.a.wish.map(n => T[n] || n) }), files: files_(r.d.no).filter(f => f.kind !== 'sign').map(fpub_) }); delete o.ch; delete o.cs; return o; }) }; }
function mset_(q, me) {
  const f = find_(TB.N, String(q.no)); if (!f) fail_('신청서를 찾지 못했습니다.'); const m = f.d, memo = s_(q.memo, 500); if (m.st !== '접수') fail_('이미 처리한 신청입니다.');
  if (!q.ok) { if (!memo) fail_('신청자에게 보일 사유를 적어 주십시오.'); m.st = '미승인'; m.memo = memo; putM_(m); log_(me.name, '멘토 미승인', m.no); return {}; }
  if (users_().some(u => u.name === m.a.name && norm_(u.org) === norm_(m.a.org))) fail_('이미 등록된 분과 성명, 소속이 같습니다. [사람] 화면에서 확인해 주십시오.');
  const id = nextU_(); putU_({ id: id, name: m.a.name, org: m.a.org, area: m.a.area, roles: ['mentor'], on: 1, h: hash_(rand_()), apply: m.no, vt: m.vt ? 1 : 0 });
  m.st = '승인'; m.memo = memo; m.uid = id; putM_(m); log_(me.name, '멘토 승인 ' + id, m.no); return { id: id };
}
function putU_(u) { put_(TB.U, u.id, u.name + ' / ' + u.org, u.on ? u.roles.join(',') : '중지', u); }
function nextU_() { return 'U' + String(rows_(TB.U).reduce((m, r) => Math.max(m, Number(r.id.slice(1)) || 0), 0) + 1).padStart(3, '0'); }

/* ---------- 서명: 화면에 바로 쓰거나 휴대폰으로 써서 보냄 ---------- */
// 휴대폰 연결 번호는 10분 동안만 쓸 수 있고, 서명을 한 번 받아 가면 닫힘
function sigNew_() { const c = CacheService.getScriptCache(), n = Number(c.get('sgn') || 0); if (n >= 500) fail_('서명 요청이 몰려 있습니다. 화면에 바로 서명해 주십시오.'); c.put('sgn', String(n + 1), 3600); const id = rand_().slice(0, 24); c.put('sg' + id, '0', 600); return { id: id }; }
function sigPut_(q) {
  const c = CacheService.getScriptCache(), id = s_(q.id, 40); if (!/^[0-9a-f]{24}$/.test(id) || c.get('sg' + id) !== '0') fail_('시간이 지났거나 이미 서명한 주소입니다. PC 화면에서 [휴대폰으로 서명]을 다시 눌러 주십시오.');
  c.put('sg' + id, sigChk_(q.sig), 600); return {};
}
function sigGet_(q) { const c = CacheService.getScriptCache(), k = 'sg' + s_(q.id, 40), v = c.get(k); if (v == null || v === '1') return { st: '끝남' }; if (v === '0') return { st: '대기' }; c.put(k, '1', 600); return { st: '도착', sig: v }; }
function sigChk_(v) { v = String(v || ''); if (!v) fail_('서명란에 서명해 주십시오.'); if (v.length > 90000 || !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(v)) fail_('서명을 읽지 못했습니다. 지우고 다시 서명해 주십시오.'); return v; }
function sigSave_(v, ref, label, vt) { return save_({ name: '서명.png', data: v }, 'sign', ref, label, vt ? 1 : 0).id; }
// 전화번호는 한 가지 모양(010-1234-5678)으로 맞춰 저장
function tel_(v) { const d = String(v || '').replace(/\D/g, ''); return /^02\d{7,8}$/.test(d) ? d.replace(/^(02)(\d{3,4})(\d{4})$/, '$1-$2-$3') : /^0\d{9,10}$/.test(d) ? d.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : v; }
// 멘토, 교수, 위원의 이해충돌·비밀유지 서약
function oath_(q, u) { if (q.yes !== '예') fail_('서약 내용을 확인해 주십시오.'); const f = sigSave_(sigChk_(q.sig), u.id, u.name, CHK); u.oath = { at: now_(), f: f }; putU_(u); log_(u.name, '비밀유지·이해충돌 서약'); return {}; }

/* ---------- 운영 설정 ---------- */
function getOps_() { const f = find_(TB.C, 'ops'); return Object.assign({ s1: '2027-03-02', s2: '2027-09-01', pf: 1, att: 70, lim: {} }, f ? f.d : {}); }
function ops_(q, me) {
  const o = { s1: s_(q.s1, 10), s2: s_(q.s2, 10), pf: q.pf ? 1 : 0, att: Number(q.att), lim: {} }; if (!DATE_RE.test(o.s1) || !DATE_RE.test(o.s2)) fail_('학기 시작일을 입력해 주십시오.'); if (!Number.isInteger(o.att) || o.att < 0 || o.att > 100) fail_('참여율 기준은 0에서 100 사이로 적어 주십시오.');
  EXP.forEach(k => { const v = (q.lim || {})[k]; if (v === '' || v == null) return; const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > CAP) fail_('항목별 한도는 500만 원 이내로 적어 주십시오.'); o.lim[k] = n; });
  put_(TB.C, 'ops', '운영 설정', '', o); log_(me.name, '운영 설정 변경'); return {};
}

/* ---------- 팀 활동 더하기: 보고서, 현장방문, 안전교육, 약속서, AI 기록, 동료평가 ---------- */
const REP = ['월간 활동 보고서', '중간 보고서', '최종 결과보고서', '회의록', '중간 발표자료', '성과발표회 자료', '그 밖의 자료'];
const SAFE = ['방문할 곳의 안전교육을 받거나 안내를 확인했습니다.', '필요한 보호구를 준비했습니다.', '두 명 이상 함께 움직입니다.', '비상연락망을 팀원과 지도교수에게 알렸습니다.', '보험 가입 여부를 확인했습니다.'];
const PEER = ['맡은 일을 제때 해냈다', '의견을 나누고 협력했다', '문제 해결에 이바지했다'];
const AFTER = ['취업', '진학', '재학', '창업', '그 밖'];
function seq_(tid, c) { return tid + ':' + c + pad_(works_(tid).reduce((m, w) => { const x = w.key.match(new RegExp(':' + c + '(\\d+)$')); return x ? Math.max(m, Number(x[1])) : m; }, 0) + 1); }
function hist_(key, by, d) { sh_(TB.L).appendRow([key, '수정 전 제출', safe_(by), now_(), JSON.stringify(d)]); }
function workX_(q, t, g, by, d) {
  const K = String(q.kind), base = { team: g.id, kind: K, by: by, at: now_() }, date = () => { const v = String(d.date || ''); if (!DATE_RE.test(v)) fail_('날짜를 골라 주십시오.'); return v; }, all = (o, m) => { Object.keys(o).forEach(k => { if (!o[k]) fail_(m); }); return o; };
  if (K === 'rep') {
    const type = String(d.type), title = s_(d.title, 100), link = url_(d.link, g.id); if (REP.indexOf(type) < 0 || !title || !link) fail_('보고서 종류와 제목을 적고 파일을 올려 주십시오.');
    let key = seq_(g.id, 'p'); if (q.wk) { const o = getW_(String(q.wk)); if (!o || o.team !== g.id || o.kind !== 'rep' || o.st === '확인') fail_('다시 낼 수 있는 보고서가 아닙니다.'); hist_(o.key, o.by, o); key = o.key; }
    putW_(Object.assign(base, { key: key, type: type, title: title, text: s_(d.text, 2000), link: link, st: '제출', memo: '' })); log_(by, type + ' 제출', g.id);
  } else if (K === 'visit') {
    const o = all({ place: s_(d.place, 100), purpose: s_(d.purpose, 500), tel: s_(tel_(d.tel), 60) }, '방문할 곳, 목적, 비상연락처를 적어 주십시오.'), att = [].concat(d.att || []).map(String).filter(m => g.mem.indexOf(m) >= 0);
    if (att.length < 2) fail_('현장방문은 두 명 이상 함께 가야 합니다.'); if ([].concat(d.safe || []).length < SAFE.length) fail_('안전 확인 항목을 모두 확인해 주십시오.');
    putW_(Object.assign(base, o, { key: seq_(g.id, 'q'), date: date(), att: att, safe: 1, st: '신청', memo: '', res: '' })); log_(by, '현장방문 신청', g.id);
  } else if (K === 'vres') {
    const w = getW_(String(q.wk)), text = s_(d.text, 2000); if (!w || w.team !== g.id || w.kind !== 'visit' || ['승인', '완료'].indexOf(w.st) < 0) fail_('승인된 현장방문만 결과를 적을 수 있습니다.'); if (!text) fail_('방문 결과를 적어 주십시오.');
    w.res = text; w.link = url_(d.link, g.id); w.st = '완료'; putW_(w); log_(by, '현장방문 결과', g.id);
  } else if (K === 'safe') {
    const o = all({ org: s_(d.org, 100), hrs: Number(d.hrs) > 0 && Number(d.hrs) <= 100 ? Number(d.hrs) : 0 }, '교육 이름과 시간을 적어 주십시오.'); putW_(Object.assign(base, o, { key: g.id + ':f:' + t.id, by: t.id, date: date(), link: url_(d.link, g.id) })); log_(by, '안전교육 이수 등록', g.id);
  } else if (K === 'pact') {
    const o = all({ meet: s_(d.meet, 500), rule: s_(d.rule, 1000), solve: s_(d.solve, 1000) }, '모임 시간, 지킬 약속, 의견 조정 방법을 적어 주십시오.'), R = {}; g.mem.forEach(m => { R[m] = s_((d.role || {})[m], 100); if (!R[m]) fail_('팀원 모두의 역할을 적어 주십시오.'); });
    const old = getW_(g.id + ':pact'); if (old) hist_(old.key, old.by, old); putW_(Object.assign(base, o, { key: g.id + ':pact', role: R, ok: [t.id] })); log_(by, '팀 약속서 저장', g.id);
  } else if (K === 'pactok') {
    const w = getW_(g.id + ':pact'); if (!w) fail_('팀 약속서가 아직 없습니다.'); if (w.ok.indexOf(t.id) < 0) w.ok.push(t.id); putW_(w);
  } else if (K === 'ai') {
    const o = all({ tool: s_(d.tool, 100), first: s_(d.first, 1000), ask: s_(d.ask, 1000), err: s_(d.err, 1000), fix: s_(d.fix, 1000) }, '모든 칸을 적어 주십시오.'); putW_(Object.assign(base, o, { key: seq_(g.id, 'a'), date: date() })); log_(by, 'AI 활용기록', g.id);
  } else if (K === 'peer') {
    const r = Number(d.round), S = {}; if ([1, 2].indexOf(r) < 0) fail_('평가 시기를 골라 주십시오.');
    g.mem.filter(m => m !== t.id).forEach(m => { const v = [].concat((d.set || {})[m] || []).map(Number); if (v.length !== PEER.length || v.some(x => !Number.isInteger(x) || x < 1 || x > 5)) fail_('팀원 모두에게 모든 항목의 점수를 주십시오.'); S[m] = v; });
    putW_(Object.assign(base, { key: g.id + ':v' + r + ':' + t.id, by: t.id, round: r, set: S, memo: s_(d.memo, 1000) }));
  } else if (K === 'expc') {
    const w = getW_(String(q.wk)), amt = Number(d.amt), what = s_(d.what, 200), why = s_(d.why, 500); if (!w || w.team !== g.id || w.kind !== 'exp' || w.st !== '승인') fail_('승인된 활동비만 사용계획을 바꿀 수 있습니다.'); if (w.chg) fail_('이미 변경을 신청했습니다.');
    if (!Number.isInteger(amt) || amt <= 0 || !what || !why) fail_('바꿀 내용, 금액, 까닭을 모두 적어 주십시오.');
    room_(g, works_(g.id).filter(x => x.kind === 'exp' && x.key !== w.key), w.item, amt); w.chg = { amt: amt, what: what, why: why, by: by, at: now_() }; w.memo = ''; putW_(w); log_(by, '활동비 사용계획 변경 신청', w.key);
  } else if (K === 'expx') {
    const w = getW_(String(q.wk)); if (!w || w.team !== g.id || w.kind !== 'exp' || w.st !== '신청') fail_('심사 중인 활동비 신청만 취소할 수 있습니다.'); w.st = '취소'; putW_(w); log_(by, '활동비 신청 취소', g.id);
  } else fail_('알 수 없는 요청입니다.');
  return {};
}
// 수료 뒤 진로: 본인이 동의한 경우에만 저장
function after_(q) {
  const t = sown_(q), d = q.d || {}; if (t.st !== '수료') fail_('수료한 학생만 적을 수 있습니다.'); if (d.ok !== '예') fail_('제공 동의를 확인해 주십시오.'); if (AFTER.indexOf(String(d.now)) < 0) fail_('지금의 진로를 골라 주십시오.');
  t.after = { now: String(d.now), text: s_(d.text, 500), at: now_() }; putT_(t); log_('학생', '수료 뒤 진로 입력', t.id); return {};
}
// 지도교수, 멘토, 관리자의 확인
function wset_(q, u) {
  const w = getW_(String(q.wk)); if (!w) fail_('자료를 찾지 못했습니다.'); const g = getG_(w.team), adm = u.roles.indexOf('admin') >= 0, prof = g.prof === u.id, ment = g.mentor === u.id, memo = s_(q.memo, 1000), ok = q.ok ? 1 : 0;
  if (g.st !== '확정') fail_('활동 중인 팀의 자료만 확인할 수 있습니다.'); if (!ok && !memo) fail_('학생팀이나 작성자에게 보일 사유를 적어 주십시오.');
  const need = b => { if (!b) fail_('이 자료를 확인할 권한이 없습니다.'); };
  if (w.kind === 'log') { need(adm || prof || ment); w.chk = { ok: ok, memo: memo, by: u.name, at: now_() }; }
  else if (w.kind === 'rep') { need(adm || prof); if (w.st !== '제출') fail_('새로 제출된 보고서만 확인할 수 있습니다.'); w.st = ok ? '확인' : '보완'; w.memo = memo; w.cby = u.name; }
  else if (w.kind === 'visit') { need(adm || prof); if (w.st !== '신청') fail_('이미 처리한 현장방문입니다.'); w.st = ok ? '승인' : '반려'; w.memo = memo; w.cby = u.name; }
  else if (w.kind === 'exp') { need(prof); if (w.st !== '신청') fail_('심사 중인 활동비만 확인할 수 있습니다.'); w.pf = { ok: ok, memo: memo, by: u.name, at: now_() }; if (!ok) { w.st = '반려'; w.memo = memo; } }
  else if (w.kind === 'mrep') { need(adm); if (w.st !== '제출') fail_('새로 제출된 보고서만 확인할 수 있습니다.'); w.st = ok ? '확인' : '보완'; w.memo = memo; w.cby = u.name; }
  else fail_('확인할 수 있는 자료가 아닙니다.');
  putW_(w); log_(u.name, (ok ? '확인 ' : '되돌림 ') + w.key, g.id); return {};
}
// 지도·멘토링 일지, 활동결과보고서, 참여 부진 학생 면담
function coach_(q, u) {
  const g = getG_(q.team), d = q.d || {}, K = String(q.kind), role = g.prof === u.id ? 'prof' : g.mentor === u.id ? 'mentor' : u.roles.indexOf('admin') >= 0 ? 'admin' : ''; if (!role) fail_('맡은 팀이 아닙니다.'); if (g.st !== '확정') fail_('활동 중인 팀에만 적을 수 있습니다.');
  const base = { team: g.id, kind: K, uid: u.id, by: u.name, role: role, at: now_() }, text = s_(d.text, 3000); if (!text) fail_('내용을 적어 주십시오.');
  if (K === 'mlog') { const h = Number(d.hrs); if (role === 'admin') fail_('지도교수와 멘토만 적을 수 있습니다.'); if (!DATE_RE.test(String(d.date)) || !(h > 0 && h <= 12)) fail_('날짜와 시간을 확인해 주십시오.'); putW_(Object.assign(base, { key: seq_(g.id, 'm'), date: d.date, hrs: h, how: s_(d.how, 40), text: text, next: s_(d.next, 1000) })); }
  else if (K === 'mrep') { if (role === 'admin') fail_('지도교수와 멘토만 낼 수 있습니다.'); const key = g.id + ':n:' + u.id, o = getW_(key); if (o && o.st === '확인') fail_('확인이 끝난 보고서입니다.'); putW_(Object.assign(base, { key: key, text: text, st: '제출', memo: '' })); }
  else if (K === 'care') { if (role === 'mentor') fail_('지도교수와 부트캠프사업단만 적을 수 있습니다.'); const who = String(d.who); if (g.mem.indexOf(who) < 0) fail_('학생을 골라 주십시오.'); putW_(Object.assign(base, { key: seq_(g.id, 'c'), who: who, date: DATE_RE.test(String(d.date)) ? d.date : now_().slice(0, 10), text: text, plan: s_(d.plan, 1000) })); }
  else fail_('알 수 없는 요청입니다.');
  log_(u.name, { mlog: '지도 일지', mrep: '활동결과보고서', care: '학생 면담 기록' }[K], g.id); return {};
}
function moreV_(g, W) {
  const k = s => W.filter(w => w.kind === s).sort((a, b) => a.key < b.key ? -1 : 1), P = k('peer'), peer = {};
  [1, 2].forEach(r => { const L = P.filter(p => p.round === r); peer[r] = { n: L.length, avg: {}, memo: L.map(p => p.memo).filter(String) }; g.mem.forEach(m => { const v = [].concat.apply([], L.filter(p => p.set[m]).map(p => p.set[m])); if (v.length) peer[r].avg[m] = Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10; }); });
  return { reps: k('rep'), visits: k('visit'), safes: k('safe'), pact: k('pact')[0] || null, ais: k('ai'), mlogs: k('mlog'), mreps: k('mrep'), care: k('care'), peer: peer, pub: g.pub || null };
}

/* ---------- 공지·일정, 문의, 만족도, 성과 공유 ---------- */
function note_(q, me) {
  if (q.del) { delRows_(TB.B, r => r.id === String(q.id)); log_(me.name, '공지 삭제 ' + s_(q.id, 10)); return {}; }
  const d = { kind: q.kind === '일정' ? '일정' : '공지', title: s_(q.title, 100), text: s_(q.text, 5000), day: s_(q.day, 10), end: s_(q.end, 10) }; if (!d.title) fail_('제목을 적어 주십시오.'); if (d.kind === '일정' && !DATE_RE.test(d.day)) fail_('일정 날짜를 골라 주십시오.'); if (d.end && (!DATE_RE.test(d.end) || d.end < d.day)) fail_('끝나는 날을 확인해 주십시오.');
  const L = rows_(TB.B), old = q.id && L.filter(r => r.id === String(q.id))[0]; d.id = old ? old.id : 'B' + String(L.reduce((m, r) => Math.max(m, Number(r.id.slice(1)) || 0), 0) + 1).padStart(3, '0'); d.at = old ? old.d.at : now_(); put_(TB.B, d.id, d.title, d.kind, d); log_(me.name, '공지 저장 ' + d.id); return { id: d.id };
}
const ASK = ['문제 등록·협약', '학생 신청·선발', '팀 활동·활동비', '멘토', '학생 고충 상담', '그 밖'];
function ask_(q) {
  if (q.hp) return { no: '-', code: '-' }; const kind = String(q.kind), title = s_(q.title, 100), text = s_(q.text, 3000); if (ASK.indexOf(kind) < 0 || !title || !text) fail_('분류, 제목, 내용을 모두 적어 주십시오.'); if (/\d{6}\s*-\s*[1-8]\d{6}/.test(text)) fail_('주민등록번호로 보이는 숫자를 지워 주십시오.');
  const c = CacheService.getScriptCache(), n = Number(c.get('ask') || 0); if (n >= 60) fail_('문의가 몰려 있습니다. 잠시 뒤 다시 보내 주십시오.'); c.put('ask', String(n + 1), 3600);
  const code = rand_().slice(0, 12).toUpperCase(), no = 'Q27-' + String(rows_(TB.H).reduce((m, r) => Math.max(m, Number(r.id.split('-')[1]) || 0), 0) + 1).padStart(3, '0'); put_(TB.H, no, title, '접수', { no: no, st: '접수', kind: kind, title: title, text: text, ch: hash_(code), at: now_(), reply: '', vt: vtNew_() }); return { no: no, code: code };
}
function askSee_(q) { const o = Object.assign({}, pin_(TB.H, q, '문의번호')); delete o.ch; delete o.cs; delete o.vt; return { ask: o }; }
function askSet_(q, me) { const f = find_(TB.H, String(q.no)), r = s_(q.reply, 3000); if (!f) fail_('문의를 찾지 못했습니다.'); if (!r) fail_('답변을 적어 주십시오.'); f.d.reply = r; f.d.rat = now_(); f.d.st = '답변'; put_(TB.H, f.id, f.d.title, '답변', f.d); log_(me.name, '문의 답변', f.id); return {}; }
const SVQ = { S: ['문제를 해결하는 데 필요한 것을 배웠다', '지도교수와 멘토의 조언이 도움이 되었다', '활동비와 시설 지원이 알맞았다', '홈페이지에서 신청하고 기록하기 쉬웠다', '다른 학생에게 권하고 싶다'], P: ['학생팀이 문제를 잘 이해했다', '결과물이 현장에 도움이 된다', '진행 상황을 알기 쉬웠다', '홈페이지를 쓰기 쉬웠다', '다음에도 참여하고 싶다'], U: ['맡은 역할과 기준이 분명했다', '학생팀이 조언을 잘 반영했다', '활동 시간과 횟수가 알맞았다', '홈페이지를 쓰기 쉬웠다', '다음에도 참여하고 싶다'] };
// 누가 냈는지는 남기지 않고 같은 사람이 다시 내면 새 답으로 바꿈
function survey_(q) {
  let c, ref, vt = CHK; if (q.no) { const w = who_(q); c = w.c; if (c === 'M') fail_('접속 주소로 들어와 답해 주십시오.'); ref = c === 'S' ? w.t.id : w.ref; vt = vt || w.vt; if (c === 'P' && !rows_(TB.G).some(r => r.d.pno === w.ref && r.d.st !== '작성')) fail_('학생팀 활동이 시작된 뒤 답할 수 있습니다.'); } else { const u = auth_(q.key); c = 'U'; ref = u.id; }
  const v = [].concat(q.v || []).map(Number); if (v.length !== 5 || v.some(x => !Number.isInteger(x) || x < 1 || x > 5)) fail_('모든 문항에 답해 주십시오.');
  const id = 'V' + hash_('survey:' + fsSalt_() + ref).slice(0, 16); put_(TB.V, id, c, '', { c: c, v: v, memo: s_(q.memo, 1000), vt: vt ? 1 : 0 }); return {};
}
function fsSalt_() { const p = PropertiesService.getScriptProperties(); let s = p.getProperty('SVS'); if (!s) { s = rand_(); p.setProperty('SVS', s); } return s; }
function resPub_(q, me) {
  const g = getG_(q.team); if (!q.on) { g.pub = null; } else { if (g.st !== '종료') fail_('수료 처리를 마친 팀만 공개할 수 있습니다.'); if (!q.ok) fail_('제안 기관과 학생팀의 공개 동의를 확인해 주십시오.'); g.pub = { title: s_(q.title, 100), sum: s_(q.sum, 1000), out: s_(q.out, 300), at: now_() }; if (!g.pub.title || !g.pub.sum) fail_('제목과 소개를 적어 주십시오.'); }
  put_(TB.G, g.id, g.pno, g.st, g); log_(me.name, q.on ? '성과 공개' : '성과 공개 중지', g.id); return {};
}
function oall_() {
  const V = rows_(TB.V).map(r => r.d), sv = {}; Object.keys(SVQ).forEach(c => { const L = V.filter(v => v.c === c); sv[c] = { n: L.length, q: SVQ[c].map((t, i) => ({ t: t, a: L.length ? Math.round(L.reduce((n, v) => n + v.v[i], 0) / L.length * 10) / 10 : null })), memo: L.map(v => v.memo).filter(String) }; });
  return { ops: getOps_(), notes: notes_(), asks: rows_(TB.H).map(r => { const o = Object.assign({}, r.d); delete o.ch; delete o.cs; return o; }), sv: sv, exp: EXP };
}
function notes_() { return rows_(TB.B).map(r => r.d).sort((a, b) => a.id < b.id ? 1 : -1); }
function results_() { const S = {}; const gs = rows_(TB.G).map(r => r.d).filter(g => g.pub); if (!gs.length) return []; rows_(TB.T).forEach(r => S[r.id] = r.d.a.dept); return gs.map(g => ({ id: g.id, term: g.term, title: g.pub.title, sum: g.pub.sum, out: g.pub.out, dept: g.mem.map(m => S[m]).filter((x, i, a) => x && a.indexOf(x) === i) })); }

/* ---------- 시험 자료(vt 표시): 한 번에 넣고 한 번에 지움 ---------- */
const FLD = ['병원·의료', '재활·치료', '돌봄·복지', '교육·아동', '산업안전·건강', '관광·환경·웰니스', '뷰티·생활'];
const LV = ['집중해결형', '종합설계형', '혁신탐험형'];
// 제목, 분야, 기관(유형만), 관련 학과(첫째가 중심), 현장 상황, 바라는 모습, 결과물, 난이도
const SAMPLE = [
  ['신규 간호사가 처치 준비물과 순서를 바로 찾는 방법', 0, '울산 소재 종합병원', '간호학과,보건행정과', '신규 간호사는 처음 맡는 처치마다 준비물과 순서를 확인하려고 선배를 찾거나 두꺼운 지침서를 뒤진다. 바쁜 시간대에는 물어볼 사람이 없어 준비물을 두세 번 가지러 가는 일이 생긴다.', '병동에서 필요한 절차를 바로 찾아보고 준비물을 한 번에 챙긴다.', '처치별 준비물·순서 검색 도구 시제품', 1],
  ['입원환자 양치 뒤 덜 닦인 부위 확인', 0, '울산 소재 재활병원', '치위생과,간호학과', '스스로 양치하기 어려운 입원환자는 간병인이 도와도 어디가 덜 닦였는지 확인하기 어렵다. 입안 상태가 나빠진 뒤에야 알게 되는 경우가 있다.', '간병인이 양치 뒤 남은 부위를 눈으로 확인하고 다시 닦는다.', '구강 관리 점검 화면과 간병인용 안내 자료', 1],
  ['뇌졸중 환자가 집에서 이어 가는 일상 동작 훈련', 1, '울산 소재 재활의원', '작업치료과,물리치료학과', '퇴원한 환자는 병원에서 배운 옷 입기, 식사, 세면 동작을 집에서 이어 가기 어렵다. 보호자도 어디까지 도와야 하는지 몰라 대신 해 주는 일이 많다.', '환자가 집에서 할 수 있는 동작을 골라 매일 연습하고 기록한다.', '가정용 일상 동작 훈련 꾸러미와 기록지', 1],
  ['구급차 안 응급 장비를 빨리 찾는 수납 체계', 0, '울산 소재 응급이송 기관', '응급구조과,간호학과', '구급차마다 장비를 넣은 칸이 달라 교대한 대원이 필요한 물품을 바로 찾지 못한다. 쓰고 난 물품을 채우지 않은 채 다음 출동을 나가는 일도 있다.', '누가 타더라도 같은 자리에서 장비를 찾고 부족한 물품을 바로 안다.', '수납 배치안과 출동 전 점검 도구', 0],
  ['작업장에 맞는 보안경 고르기와 착용 불편 줄이기', 4, '울산 소재 제조업체', '안경광학과,산림조경비즈니스과', '도수 안경을 쓰는 근로자는 보안경을 겹쳐 쓰면 김이 서리고 눌려서 자주 벗는다. 작업마다 어떤 보안경이 맞는지 알려 주는 자료도 없다.', '작업과 시력에 맞는 보안경을 고르고 작업하는 동안 계속 쓴다.', '작업별 보안경 선택 안내와 착용 점검표', 0],
  ['외국인 환자를 위한 촬영 자세와 호흡 안내', 0, '울산 소재 영상의학과의원', '방사선과,글로벌케어과', '우리말이 서툰 환자에게 촬영 자세와 숨을 참는 때를 설명하기 어려워 다시 촬영하는 일이 생긴다. 직원이 손짓으로 설명하느라 대기 시간도 길어진다.', '환자가 화면을 보고 자세와 호흡을 한 번에 맞춘다.', '여러 언어 촬영 안내 화면 시제품', 1],
  ['오래 서서 일하는 근로자의 허리 통증 줄이기', 4, '울산 소재 자동차 부품업체', '물리치료학과,요가과', '조립 작업자는 같은 자세로 오래 일해 허리와 어깨 통증을 자주 호소한다. 쉬는 시간에 할 운동을 안내받아도 자세가 맞는지 몰라 금방 그만둔다.', '작업 사이 짧은 시간에 알맞은 운동을 하고 통증 변화를 스스로 확인한다.', '작업 동작 분석 자료와 5분 운동 프로그램', 1],
  ['말하기 어려운 환자를 위한 병실 의사소통 도구', 1, '울산 소재 요양병원', '언어치료과,간호학과', '실어증 환자는 아프거나 화장실에 가고 싶을 때 바로 전하지 못한다. 간호사와 간병인이 뜻을 짐작하느라 시간이 걸리고 환자도 답답해한다.', '환자가 그림이나 화면을 짚어 필요한 것을 바로 전한다.', '개인별 의사소통 그림판과 화면 시제품', 1],
  ['진료 예약 부도와 검사 당일 취소 줄이기', 0, '울산 소재 병원', '보건행정과,간호학과', '금식을 지키지 않거나 날짜를 잊어 검사가 당일에 취소된다. 직원이 전날 일일이 전화하지만 받지 않는 환자가 많다.', '환자가 준비 사항을 제때 확인하고 취소된 자리를 다른 환자에게 돌린다.', '예약 확인 절차 개선안과 안내 문구 묶음', 1],
  ['어린이집 안전교육에 쓰는 놀이형 자료', 3, '울산 소재 어린이집', '유아교육과,응급구조과', '영아와 유아가 함께 듣는 안전교육은 말로만 설명해 아이들이 금방 흥미를 잃는다. 교사마다 가르치는 내용도 조금씩 다르다.', '아이들이 놀이로 대피와 신고 방법을 익히고 교사가 같은 내용으로 가르친다.', '나이별 안전 놀이 교구와 교사용 안내서', 0],
  ['혼자 사는 어르신의 위급 상황을 일찍 알아채기', 2, '울산 소재 노인복지관', '사회복지케어과,간호학과', '생활지원사 한 사람이 여러 가정을 맡아 매일 안부를 확인하기 어렵다. 연락이 닿지 않을 때 누구에게 먼저 알려야 하는지도 정해져 있지 않다.', '이상이 있는 가정을 먼저 알아보고 정해진 순서로 대응한다.', '안부 확인 도구와 단계별 대응표', 1],
  ['치유정원 이용자에게 맞는 산책길과 활동 안내', 5, '울산 소재 공공 정원', '산림조경비즈니스과,웰니스문화관광과', '정원을 찾은 어르신과 휠체어 이용자는 어느 길이 다니기 쉬운지 알기 어렵다. 식물 안내판은 이름만 적혀 있어 활동으로 이어지지 않는다.', '이용자가 몸 상태에 맞는 길과 활동을 골라 즐긴다.', '이용자별 산책 지도와 활동 안내 카드', 1],
  ['걷기와 쉼을 묶은 반나절 건강 여행 코스', 5, '울산 소재 관광 관련 기관', '웰니스문화관광과,요가과', '바닷가와 숲을 찾는 방문객은 많지만 한 곳만 보고 돌아간다. 건강 관리에 관심 있는 사람이 참여할 반나절 활동이 부족하다.', '방문객이 걷기, 스트레칭, 휴식을 묶은 코스에 참여하고 다시 찾는다.', '반나절 코스 기획안과 시범 운영 결과', 1],
  ['외국인 유학생과 근로자의 첫 병원 이용 돕기', 2, '울산 소재 외국인 지원기관', '글로벌케어과,보건행정과', '처음 병원에 가는 외국인은 접수, 진료과 선택, 약국 이용 순서를 몰라 아파도 참는다. 상담 직원은 같은 설명을 여러 언어로 되풀이한다.', '외국인이 증상에 맞는 진료과를 찾고 이용 순서를 미리 안다.', '여러 언어 병원 이용 안내 화면', 1],
  ['교대근무자를 위한 수면과 회복 요가', 4, '울산 소재 석유화학 업체', '요가과,간호학과', '교대근무자는 야간근무 뒤 잠들기 어렵고 피로가 쌓인다. 회사에서 운동 프로그램을 열어도 근무 시간이 달라 참여가 어렵다.', '근무 시간에 상관없이 짧은 회복 활동을 하고 수면 변화를 기록한다.', '근무조별 회복 프로그램과 수면 기록지', 0],
  ['어르신 손발톱과 피부 관리를 안전하게 돕기', 6, '울산 소재 주간보호센터', '글로벌뷰티과,간호학과', '센터 이용 어르신은 손발톱이 두껍거나 피부가 약해 집에서 관리하기 어렵다. 종사자는 어디까지 도와도 되는지 기준이 없어 망설인다.', '종사자가 안전한 범위에서 돕고 진료가 필요한 때를 알아본다.', '관리 순서 안내서와 상태 점검표', 0],
  ['늦은 나이에 배우는 사람의 학습 중단 줄이기', 3, '울산 소재 평생학습기관', '평생교육상담과,사회복지케어과', '일과 돌봄을 함께하는 성인 학습자는 몇 번 빠지면 그대로 그만두는 일이 많다. 기관은 그만둔 뒤에야 까닭을 듣는다.', '어려움을 겪는 학습자를 일찍 알아보고 상담으로 잇는다.', '학습 어려움 점검지와 상담 연결 절차', 1],
  ['주간보호센터 보호자 알림장 작성 시간 줄이기', 2, '울산 소재 주간보호센터', '사회복지케어과,작업치료과,유아교육과', '직원이 어르신마다 하루 상태를 손으로 적느라 퇴근이 늦어진다. 쓰는 사람마다 내용이 달라 보호자가 다시 전화로 묻는다.', '빠지는 항목 없이 짧은 시간에 알림장을 쓴다.', '음성 입력을 활용한 알림장 작성 도구 시제품', 1],
  ['치과 재료 유효기간과 재고 한눈에 보기', 0, '울산 소재 치과의원', '치위생과,보건행정과', '재료 종류가 많아 유효기간이 지난 재료를 늦게 발견한다. 재고를 종이에 적어 누가 언제 썼는지도 알기 어렵다.', '유효기간이 가까운 재료를 먼저 쓰고 부족한 재료를 미리 주문한다.', '재고·유효기간 관리표와 표시 방법', 0],
  ['작업장에서 넘어지기 쉬운 곳 찾기', 4, '울산 소재 조선 협력업체', '응급구조과,물리치료학과,안경광학과', '바닥의 전선과 턱에 걸려 넘어지는 일이 되풀이되지만 어디가 위험한지 모아 둔 기록이 없다. 조명이 어두운 통로도 있다.', '위험한 곳을 지도로 보고 먼저 고칠 곳을 정한다.', '넘어짐 위험 지도와 개선 우선순위표', 1],
  ['발달이 느린 아이의 보호자를 위한 지역 서비스 찾기', 3, '울산 소재 발달지원 기관', '언어치료과,유아교육과,작업치료과', '보호자는 아이 나이에 맞는 치료와 지원 서비스를 여러 기관에 따로 물어야 한다. 신청 시기를 놓쳐 기다리는 기간이 길어지기도 한다.', '아이의 나이와 필요에 맞는 서비스를 한곳에서 찾는다.', '나이별 지역 서비스 안내 화면', 2],
  ['뷰티숍 종사자의 손 피부 질환과 손목 통증 예방', 6, '울산 소재 미용 업체', '글로벌뷰티과,물리치료학과', '약품과 물을 자주 만지는 종사자는 손이 트고 손목이 아파도 참고 일한다. 보호 장갑은 감각이 둔해져 잘 쓰지 않는다.', '작업에 맞는 보호 방법을 알고 증상을 일찍 관리한다.', '작업별 보호 안내와 스트레칭 자료', 0],
  ['방사선 구역 직원의 안전 수칙을 쉽게 익히기', 0, '울산 소재 건강검진기관', '방사선과,평생교육상담과', '새로 온 직원과 청소 직원은 방사선 구역에서 지킬 일을 글로만 배운다. 표시가 어려운 말로 되어 있어 물어보는 사람이 많다.', '처음 온 직원도 그림을 보고 지킬 일을 바로 안다.', '쉬운 말 안전 표지와 짧은 교육 자료', 0],
  ['지역 축제 의료부스의 대기와 안내 개선', 5, '울산 소재 축제 운영기관', '웰니스문화관광과,응급구조과,글로벌케어과', '축제 의료부스는 위치를 찾기 어렵고 한꺼번에 사람이 몰린다. 가벼운 증상과 급한 증상이 섞여 기다리는 순서를 정하기 어렵다.', '방문객이 부스를 쉽게 찾고 급한 사람이 먼저 도움을 받는다.', '부스 배치안과 증상별 안내표', 2]];
function vtCount_(lv) { return [TB.P, TB.T, TB.N, TB.H].reduce((n, t) => n + rows_(t).filter(r => lv ? r.d.vt === lv : r.d.vt).length, 0) + rows_(TB.F).filter(r => !r.d.ref && r.d.vt && (!lv || r.d.vt === lv)).length; }
function vtStu_() { const P = {}; rows_(TB.P).forEach(r => { if (r.d.vt) P[r.id] = 1; }); return rows_(TB.T).filter(r => r.d.vt || r.d.a.wish.every(n => P[n])).length; }
function sampleAdd_(q, me) {
  if (isOpen_()) fail_('실제 접수를 받는 동안에는 시험 자료를 넣을 수 없습니다.');
  const had = rows_(TB.P); if (had.some(r => r.d.vt === 2)) fail_('시험 문제가 이미 들어 있습니다.');
  let n = had.reduce((m, r) => Math.max(m, Number(r.id.split('-')[1]) || 0), 0); const nos = [], pr = [], ar = [], t = now_();
  SAMPLE.forEach(x => { const no = 'P27-' + String(++n).padStart(3, '0'), dep = x[3].split(','); nos.push(no);
    const a = { title: x[0], prob: x[4], kind: FLD[x[1]], who: ['직원·실무자'], freq: '자주', worry: [], tried: '', goal: x[5], want: [x[6]], others: '', link: '', linkorg: '', open: ['현장 방문·관찰'], care: [], dup: '아니다', dupname: '', join: ['문제 제시', '결과 확인·평가'], mou: '', pub: '기관명과 내용 모두 가능', org: x[2], area: '울산', biz: FLD[x[1]], agree: '아니오', cname: '', cpos: '', ctel: '' };
    const p = { no: no, st: '선정', a: a, ch: hash_(rand_()), at: t, mentors: [], ver: 1, memo: '', vt: 2, show: { title: x[0], sum: x[4], major: dep.join(', '), goal: x[5], out: x[6], field: FLD[x[1]], level: LV[x[7]] } };
    const g = { no: no, org: x[2], title: x[0], st: '등록', vt: 2, reg: { day: '2027-02-01', doc: '시험 자료', by: me.name, at: t } };
    pr.push([no, safe_('[시험] ' + x[0]), '선정', t, JSON.stringify(p)]); ar.push([no, safe_('[시험] ' + x[2]), '등록', t, JSON.stringify(g)]); });
  [[TB.P, pr], [TB.A, ar]].forEach(z => { const s = sh_(z[0]); z[1].forEach(r => s.appendRow(r)); });
  put_(TB.C, 'rec', '학생 모집', '모집', { on: 1, year: 2027, term: '1학기', from: t.slice(0, 10), to: '2027-03-05', nos: nos, vt: 2 });
  log_(me.name, '시험 자료 넣기 ' + nos.length + '건'); return { n: nos.length };
}
function delRows_(t, f) { const L = rows_(t).filter(f).sort((a, b) => b.row - a.row), s = sh_(t); L.forEach(r => s.deleteRow(r.row)); return L.length; }
function sampleDel_(q, me) { if (q.word !== '모두 지우기') fail_('확인 문구를 그대로 입력해 주십시오.'); return wipe_(0, me); }
// lv 1: 점검하면서 넣은 자료만, 0: 학과별 시험 문제까지 모두
function wipe_(lv, me) {
  const hit = d => !!d.vt && (!lv || d.vt === lv);
  const P = {}, T = {}, G = {}; rows_(TB.P).forEach(r => { if (hit(r.d)) P[r.id] = 1; }); rows_(TB.T).forEach(r => { if (hit(r.d) || r.d.a.wish.every(n => P[n])) T[r.id] = 1; });
  rows_(TB.G).forEach(r => { if (P[r.d.pno] || r.d.mem.some(m => T[m])) G[r.id] = 1; });
  const N = {}; rows_(TB.N).forEach(r => { if (hit(r.d)) N[r.id] = 1; });
  const fh = r => P[r.d.ref] || T[r.d.ref] || G[r.d.ref] || N[r.d.ref] || DOCS.indexOf(r.d.kind) >= 0 && hit(r.d);
  rows_(TB.F).filter(fh).forEach(r => { try { fsTrash_(r.d.drive); } catch (x) { console.error(x); } });
  const FI = {}; rows_(TB.F).filter(fh).forEach(r => FI[r.id] = 1); const nf = rows_(TB.F).filter(r => !r.d.ref && fh(r)).length; delRows_(TB.F, fh); delRows_(TB.U, r => hit(r.d));
  const n = nf + delRows_(TB.H, r => hit(r.d)) + delRows_(TB.V, r => hit(r.d)) + delRows_(TB.N, r => N[r.id]) + delRows_(TB.W, r => G[r.d.team]) + delRows_(TB.G, r => G[r.id]) + delRows_(TB.E, r => T[r.d.id]) + delRows_(TB.T, r => T[r.id]) + delRows_(TB.A, r => P[r.id]) + delRows_(TB.S, r => P[r.d.no]) + delRows_(TB.R, r => P[r.d.no]) + delRows_(TB.P, r => P[r.id]);
  // 이력에는 수정 전 신청 내용이 들어 있을 수 있어 함께 지움
  delRows_(TB.L, r => P[r.id] || FI[r.id] || N[r.id] || T[r.id] || G[r.id.split(':')[0]]);
  // 실제 문제도 함께 고른 신청은 남기고 지운 문제만 희망에서 뺌
  [TB.T, TB.N].forEach(t => rows_(t).filter(r => r.d.a.wish.some(n => P[n])).forEach(r => { r.d.a.wish = r.d.a.wish.filter(n => !P[n]); sh_(t).getRange(r.row, 5, 1, 1).setValues([[JSON.stringify(r.d)]]); }));
  const rec = getRec_(); rec.nos = rec.nos.filter(x => !P[x]); if (!rec.nos.length) rec.on = 0; if (!rec.nos.length) delete rec.vt; put_(TB.C, 'rec', '학생 모집', rec.on ? '모집' : '닫힘', rec);
  log_(me.name, '시험 자료 모두 지우기 ' + n + '건'); return { n: n };
}
// 편집기에서 실행: 초기 관리자 접속 코드를 새로 만들어 비공개 시트의 '관리자 접속' 탭에만 적음(코드를 잊었을 때도 사용)
function adminCode() {
  const L = 'abcdefghjkmnpqrstuvwxyz23456789', h = hash_(rand_()); let c = ''; for (let i = 0; i < 12; i++) c += (i && i % 4 === 0 ? '-' : '') + L[parseInt(h.substr(i * 4, 4), 16) % L.length];
  const u = getU_('U001'); u.h = hash_(rand_()); u.on = 1; putU_(u); codePut_(c, 1); const s = sh_(AT); s.clearContents(); [['초기 관리자 접속 코드'], [c], ['https://boot.eyefun.org/#/admin 에서 로그인한 뒤 새 코드로 바꿔 주십시오. 바꾸면 이 칸은 지워집니다.'], ['만든 때: ' + now_()]].forEach(x => s.appendRow(x)); console.log('시트의 관리자 접속 탭에 적었습니다.');
}
// 편집기에서 실행: 실제 시트와 드라이브로 등록부터 수료까지 한 번 돌려 보고 넣은 자료만 모두 지움. 접수 중에도 실행할 수 있음
function checkFlow() {
  const live = isOpen_(), cert0 = PropertiesService.getScriptProperties().getProperty('CERT') || '0';
  if (vtCount_(1)) { console.log('시험 운영 중에 넣은 자료가 있어 실행하지 않았습니다.'); return; }
  const me = { name: '점검' }, rec0 = getRec_(), had = {}, ann0 = rows_(TB.T).filter(r => r.d.st === '접수' && r.d.res).length; users_().forEach(u => had[u.id] = 1);
  const key = rand_(), aid = nextU_(); putU_({ id: aid, name: '점검 관리자', org: '점검', area: '내부', roles: ['admin'], on: 1, h: hash_(key) });
  let step = ''; const no = []; const h = (n, q) => { step = n; const r = handle_(q); if (r.err) throw new Error(r.err); return r; }, k = (n, a, o) => h(n, Object.assign({ a: a, key: key }, o)), bad = (n, q) => { step = n; const r = handle_(q); if (!r.err) throw new Error('막히지 않음'); };
  CHK = 1; const SG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  try {
    if (ann0) throw new Error('발표하지 않은 선발 결과가 있어 중단');
    const pdf = Utilities.base64Encode('%PDF-1.4 check'), U = (n, r, ar) => k('사용자 등록', 'userAdd', { name: '점검 ' + n, org: '점검' + n, area: ar || '보건', roles: r });
    const m1 = U('멘토1', ['mentor']), m2 = U('멘토2', ['mentor'], '공학·AI'), j = U('위원', ['judge']), pf = U('교수', ['prof']), p1 = U('심사1', ['picker']);
    const D = { title: '점검용 문제', prob: '점검', kind: '점검', who: ['점검'], freq: '점검', worry: ['점검'], goal: '점검', want: ['점검'], others: '점검', link: '점검', open: ['점검'], dup: '아니다', join: ['점검'], mou: '점검', pub: '기관명을 빼면 가능', org: '점검 기관', area: '점검', biz: '점검', agree: '예', cname: '점검', ctel: '점검' };
    if (!live) bad('외부 문제 등록 차단', { a: 'submit', d: D, sig: SG }); const s = k('문제 등록', 'submit', { d: D, sig: SG }), cr = { no: s.no, code: s.code };
    k('검토자 배정', 'assign', { no: s.no, ids: [m1.id, m2.id] }); [m1, m2].forEach(m => h('멘토 검토', { a: 'review', key: m.key, no: s.no, done: 1, d: { def: '점검', output: '점검', level: '점검', verdict: '적합' } })); k('심의 상정', 'state', { no: s.no, st: '심의' });
    h('위원 채점', { a: 'score', key: j.key, no: s.no, v: getCrit_().map(() => 1) }); k('선정', 'state', { no: s.no, st: '선정', chk: { join: 1, dup: 1, irb: 1, cmt: 1 } });
    const up = (n, c, kind) => h(n, Object.assign({ a: 'upload', kind: kind, name: '점검.pdf', data: pdf }, c)).file, au = o => Object.assign({ a: 'agUp', org: '점검 기관', name: '점검.pdf', data: pdf, pi: '예' }, o);
    if (!live) bad('접수 전 외부 서류 차단', au({ kind: 'agree' })); bad('동의 없는 서류 차단', au({ kind: 'agree', key: key, pi: '' })); DOCS.forEach(x => h('기관 서류 올리기', au({ kind: x, key: key })));
    const fs = k('받은 서류 보기', 'all').files.filter(f => !f.ref && f.org === '점검 기관'); if (fs.length !== 2) throw new Error('받은 서류 수가 다름');
    if (k('제출 파일 열기', 'file', { id: fs[0].id }).data !== pdf) throw new Error('내용이 다름'); bad('외부의 파일 열람 차단', { a: 'file', id: fs[0].id }); bad('멘토의 서류 열람 차단', { a: 'file', id: fs[0].id, key: m1.key });
    fs.forEach(f => { k('문제와 연결', 'agLink', { id: f.id, no: s.no }); k('서류 확인', 'fileOk', { id: f.id, ok: 1 }); }); k('협약 등록', 'agDone', { no: s.no, day: '2027-02-01' }); k('중앙검증 기록', 'probX', { no: s.no, ext: 0, cv: CV[3], cvd: '2027-02-01' }); k('문제 공개', 'publish', { no: s.no, on: 1, ok: 1, title: '점검', sum: '점검', major: '간호학과' });
    if (getRec_().nos.indexOf(s.no) < 0 || !recOpen_(getRec_())) k('학생 모집 설정', 'rec', { on: 1, term: rec0.term, from: '2026-01-01', to: '2099-12-31', nos: recNos_(rec0).concat(s.no) });
    const S = [1, 2, 3, 4].map(i => k('학생 신청', 'apply', { d: { name: '점검' + i, sid: 'CHECK' + i, dept: '간호학과', year: '2학년', tel: '000-0000-0000', wish: [s.no], why: '점검', plan: '점검', exp: '점검', coop: '점검', role: ['점검'], ai: '점검', time: ['월 저녁'], once: '예', ug: '예', pi: '예', pv: '예' }, sig: SG }));
    bad('처음 번호로 신청 취소 차단', { a: 'sconfirm', no: S[0].no, code: S[0].code, act: 'cancel' }); bad('전화번호가 다른 확인번호 변경 차단', { a: 'pinSet', no: S[0].no, code: S[0].code, pin: 'CHKPIN0', tel: '9999' });
    S.forEach((t, i) => { h('확인번호 변경', { a: 'pinSet', no: t.no, code: t.code, pin: 'CHKPIN' + i, tel: '0000' }); t.code = 'CHKPIN' + i; });
    k('확인번호 되돌리기', 'pinReset', { no: S[3].no }); h('확인번호 다시 변경', { a: 'pinSet', no: S[3].no, code: 'CHECK4', pin: 'CHKPIN3', tel: '0000' });
    S.forEach(t => h('학생 심사', { a: 'evalS', key: p1.key, id: t.no, v: [1, 1, 1, 1] })); k('선발', 'decide', { set: S.map(t => ({ id: t.no, res: '선발' })) }); k('발표', 'announce', { ok: 1 });
    S.forEach(t => { h('참여 확정', { a: 'sconfirm', no: t.no, code: t.code, act: 'yes' }); k('동의서 확인', 'paper', { id: t.no, on: 1 }); });
    const g = k('팀 확정', 'teamSave', { pno: s.no, mem: S.map(t => t.no), lead: S[0].no, prof: pf.id, mentor: m2.id, dir: '점검', fix: 1 }), c0 = { no: S[0].no, code: S[0].code }, sf = up('팀 자료 제출', c0, 'stage'), wk = (n, o) => h(n, Object.assign({ a: 'work' }, o, c0));
    STG.forEach((x, i) => { wk((i + 1) + '단계 제출', { kind: 'stage', n: i + 1, d: { text: '점검', link: i ? '' : 'file:' + sf.id } }); x.c.forEach(c => h((i + 1) + '단계 확인', { a: 'check', key: { admin: key, prof: pf.key, mentor: m2.key }[c], team: g.id, n: i + 1, ok: 1 })); });
    wk('활동일지', { kind: 'log', d: { week: 1, date: '2027-03-08', att: S.map(t => t.no), text: '점검' } }); wk('활동비 신청', { kind: 'exp', d: { item: EXP[0], amt: 1000, what: '점검', why: '점검' } });
    const ek = g.id + ':e01'; h('활동비 교수 확인', { a: 'wset', key: pf.key, wk: ek, ok: 1 }); k('활동비 승인', 'expSet', { wk: ek, to: '승인' }); wk('활동비 변경 신청', { kind: 'expc', wk: ek, d: { amt: 1200, what: '점검', why: '점검' } }); k('활동비 변경 승인', 'expSet', { wk: ek, to: '변경승인' }); wk('활동비 증빙', { kind: 'proof', wk: ek, d: { real: 900, proof: 'https://example.com/check' } }); k('활동비 정산', 'expSet', { wk: ek, to: '정산' });
    const rf = up('활동 보고서 파일', c0, 'report'); wk('활동 보고서', { kind: 'rep', d: { type: REP[0], title: '점검', link: 'file:' + rf.id } }); h('활동 보고서 확인', { a: 'wset', key: pf.key, wk: g.id + ':p01', ok: 1 });
    wk('현장방문 신청', { kind: 'visit', d: { place: '점검', purpose: '점검', tel: '점검', date: '2027-03-08', att: S.map(t => t.no), safe: SAFE } }); h('현장방문 승인', { a: 'wset', key: pf.key, wk: g.id + ':q01', ok: 1 }); wk('현장방문 결과', { kind: 'vres', wk: g.id + ':q01', d: { text: '점검' } });
    h('멘토링 일지', { a: 'coach', key: m2.key, team: g.id, kind: 'mlog', d: { date: '2027-03-08', hrs: 1, text: '점검' } });
    const sn = h('휴대폰 서명 번호', { a: 'sigNew' }).id; h('휴대폰 서명 보내기', { a: 'sigPut', id: sn, sig: SG }); if (h('휴대폰 서명 받기', { a: 'sigGet', id: sn }).sig !== SG) throw new Error('서명이 다름'); bad('서명 주소 다시 쓰기 차단', { a: 'sigPut', id: sn, sig: SG });
    S.forEach(t => h('개인 성찰지', { a: 'work', kind: 'refl', no: t.no, code: t.code, d: { text: '점검' } })); h('활용의견서', Object.assign({ a: 'orgEval', team: g.id, use: USE[0], memo: '점검' }, cr)); h('교수 평가', { a: 'pev', key: pf.key, team: g.id, v: PCRIT.map(() => 1) });
    k('수료 처리', 'finish', { team: g.id, set: S.map(t => ({ id: t.no, res: '수료' })) }); const cf = h('수료 확인', Object.assign({ a: 'sstatus' }, c0)); if (cf.st !== '수료' || !cf.fin.no) throw new Error('수료증이 나오지 않음'); h('만족도', Object.assign({ a: 'survey', v: [5, 5, 5, 5, 5] }, c0));
    const m = k('멘토 신청', 'mapply', { d: { name: '점검 신청자', org: '점검', pos: '점검', tel: '점검', mail: 'check@example.com', area: '보건', field: '점검', edu: '점검', career: '점검', how: ['점검'], time: ['월 저녁'], why: '점검', pi: '예' }, sig: SG });
    up('멘토 이력 자료 제출', m, 'resume'); k('멘토 승인', 'mset', { no: m.no, ok: 1 }); h('멘토 접속 주소', { a: 'mkey', no: m.no, code: m.code });
    console.log('점검 통과: 문제 등록부터 수료, 멘토 신청, 파일 제출까지');
  } catch (x) { console.log('점검 실패 [' + step + '] ' + x.message); }
  finally {
    CHK = 0; const lock = LockService.getScriptLock(); lock.waitLock(30000); PropertiesService.getScriptProperties().setProperty('CERT', cert0);
    const n = wipe_(1, me).n; put_(TB.C, 'rec', '학생 모집', rec0.on ? '모집' : '닫힘', rec0); delRows_(TB.U, r => !had[r.id]); const lg = sh_(TB.L).getDataRange().getValues(); delRows_(TB.L, r => /^점검/.test(String(lg[r.row - 1][2])));
    SpreadsheetApp.flush(); lock.releaseLock(); console.log('지운 자료 ' + n + '건, 남은 점검 자료 ' + vtCount_(1) + '건, 공개 문제 ' + info_().list.length + '건');
  }
}
// 편집기에서 실행: 외부 접수를 엶
function startIntake() { open_({ on: 1 }, { name: '부트캠프사업단 관리자' }); console.log('외부 접수: ' + (isOpen_() ? '열림' : '닫힘')); }
// 편집기에서 실행: 접수를 연 뒤 홈페이지에서 직접 제출해 본 점검 자료만 지움. 기관명(소속)이 PROBE 와 똑같은 자료만 대상
const PROBE = '접수점검용(자동)';
function checkClean() {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  const mark = (t, own) => rows_(t).filter(r => own(r.d) === PROBE).forEach(r => { r.d.vt = 1; sh_(t).getRange(r.row, 5, 1, 1).setValues([[JSON.stringify(r.d)]]); });
  mark(TB.P, d => d.a.org); mark(TB.N, d => d.a.org); mark(TB.F, d => d.org); SpreadsheetApp.flush();
  const n = wipe_(1, { name: '점검' }).n, lg = sh_(TB.L).getDataRange().getValues(); delRows_(TB.L, r => /^점검/.test(String(lg[r.row - 1][2])) || String(lg[r.row - 1][4]).indexOf(PROBE) >= 0 || String(lg[r.row - 1][1]).indexOf(PROBE) >= 0);
  SpreadsheetApp.flush(); lock.releaseLock(); console.log('지운 점검 자료 ' + n + '건, 외부 접수: ' + (isOpen_() ? '열림' : '닫힘') + ', 남은 접수: 문제 ' + rows_(TB.P).filter(r => !r.d.vt).length + '건, 멘토 ' + rows_(TB.N).length + '건, 서류 ' + rows_(TB.F).filter(r => r.d.kind !== 'sign').length + '건');
}
// 편집기에서 바로 실행하는 단추용
function loadSample() { console.log(JSON.stringify(sampleAdd_({}, { name: '부트캠프사업단 관리자' }))); }

/* ---------- 처음 한 번만 실행 ---------- */
function setup() {
  const pr = PropertiesService.getScriptProperties();
  if (pr.getProperty('SHEET_ID')) { console.log('이미 설치되어 있습니다.'); return ''; }
  const ss = SpreadsheetApp.create('부트캠프 운영 플랫폼 저장소');
  Object.keys(TB).forEach(k => { const s = ss.insertSheet(TB[k]); s.appendRow(HEAD); s.setFrozenRows(1); });
  pr.setProperty('SHEET_ID', ss.getId()); SS_ = ss;
  const key = rand_(); put_(TB.U, 'U001', '부트캠프사업단 관리자', 'admin', { id: 'U001', name: '부트캠프사업단 관리자', org: '춘해보건대학교', area: '내부', roles: ['admin'], on: 1, h: hash_(key) });
  console.log('부트캠프사업단 관리자 접속 주소: https://boot.eyefun.org/#/in/' + key); return key;
}
