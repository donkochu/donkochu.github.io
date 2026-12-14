// 온라인 리그: Firebase(Firestore + Google 로그인)
// leagues/{초대코드}        : 방장만 쓰는 리그 상태(state, JSON 문자열), 주차 번호(clock), 마감(deadline), 멤버 목록
// leagues/{코드}/acts/{id}  : 멤버의 행동 기록(영입·방출·훈련 등). 모두가 같은 순서로 상태에 적용해서 화면을 만든다
// leagues/{코드}/prep/{uid} : 밴·픽 우선순위와 전술. 마감 전엔 본인만 보고, 마감 뒤에는 잠겨서 방장이 경기에 반영한다
// 규칙(firestore.rules)이 이 구조를 강제한다: 멤버는 남의 구단이나 경기 결과를 고칠 수 없고, 방장도 마감 전엔 남의 준비 내용을 못 본다.
(function (G) {
  const V = '13.5.0', BASE = window.__FB_BASE || `https://www.gstatic.com/firebasejs/${V}/`;
  const LAST_KEY = 'bladebridge_online_last';
  const O = (G.Online = { ready: false, user: null, m: null });
  const HOUR = 3600e3;
  // 리그 규칙 버전. 경기·행동 해석이 바뀌면 올린다. 2 = v0.20(5대5), 3 = 3대3·'준비 완료' 원하는 상태(on)·참가 구단 5명.
  // 버전이 다른 게임은 같은 리그에 들어가지 못한다(v0.20 게임은 v !== 2 이면 스스로 막는다)
  const LV = 3; O.LV = LV;
  const vErr = v => v > LV ? '더 새 버전의 게임으로 만든 리그입니다. 페이지를 새로 고쳐 최신 버전을 받은 뒤 다시 들어오세요.'
    : v === 2 ? '이전 버전(5대5)으로 만든 리그입니다. 방장이 새 버전으로 옮긴 뒤 들어올 수 있습니다.' : '이 버전에서 열 수 없는 리그입니다.';

  O.configured = () => !!(window.FIREBASE_CONFIG && window.FIREBASE_CONFIG.apiKey) && /^https?:$/.test(location.protocol);

  O.init = async function () {
    if (O.ready) return;
    const [app, auth, fs] = await Promise.all([
      import(BASE + 'firebase-app.js'), import(BASE + 'firebase-auth.js'), import(BASE + 'firebase-firestore.js'),
    ]);
    O.m = { app, auth, fs };
    O.app = app.initializeApp(window.FIREBASE_CONFIG);
    O.auth = auth.getAuth(O.app);
    O.db = fs.getFirestore(O.app);
    if (window.__FB_EMU) { fs.connectFirestoreEmulator(O.db, '127.0.0.1', 8080); auth.connectAuthEmulator(O.auth, 'http://127.0.0.1:9099', { disableWarnings: true }); } // 로컬 시험용
    await new Promise(res => auth.onAuthStateChanged(O.auth, u => { O.user = u; res(); }));
    auth.onAuthStateChanged(O.auth, u => { O.user = u; O.onAuth && O.onAuth(u); });
    O.ready = true;
  };

  O.signIn = () => window.__FB_EMU
    ? O.m.auth.signInWithCredential(O.auth, O.m.auth.GoogleAuthProvider.credential(JSON.stringify(window.__FB_EMU)))
    : O.m.auth.signInWithPopup(O.auth, new O.m.auth.GoogleAuthProvider());
  O.signOut = () => O.m.auth.signOut(O.auth);
  O.uid = () => O.user && O.user.uid;
  O.lastLeague = () => { try { return localStorage.getItem(LAST_KEY); } catch (e) { return null; } };
  const remember = id => { try { localStorage.setItem(LAST_KEY, id); } catch (e) { } };

  const ref = id => O.m.fs.doc(O.db, 'leagues', id);
  const actsCol = id => O.m.fs.collection(O.db, 'leagues', id, 'acts');
  const prepCol = id => O.m.fs.collection(O.db, 'leagues', id, 'prep');
  const ts = ms => O.m.fs.Timestamp.fromMillis(ms);
  function newCode() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = ''; for (let i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)];
    return s;
  }
  const myName = () => ((O.user && O.user.displayName) || '감독').slice(0, 40);

  O.createLeague = async function (teamName) {
    const uid = O.uid(); if (!uid) throw new Error('먼저 로그인하세요.');
    const st = G.newLeague({ teamName, humans: 1 });
    st.teams[0].owner = uid;
    for (let i = 0; i < 5; i++) {
      const id = newCode();
      const r = ref(id);
      const snap = await O.m.fs.getDoc(r);
      if (snap.exists()) continue;
      await O.m.fs.setDoc(r, {
        v: LV, owner: uid, members: { [uid]: true }, names: { [uid]: myName() },
        state: JSON.stringify(st), clock: 0, closedClock: -1, deadline: ts(Date.now() + 48 * HOUR), rev: 1, updatedAt: O.m.fs.serverTimestamp(),
      });
      remember(id);
      return id;
    }
    throw new Error('초대 코드 생성에 실패했습니다. 다시 시도하세요.');
  };

  O.joinLeague = async function (id, teamName) {
    const uid = O.uid(); if (!uid) throw new Error('먼저 로그인하세요.');
    id = id.trim().toUpperCase();
    const snap = await O.m.fs.getDoc(ref(id));
    if (!snap.exists()) throw new Error('없는 초대 코드입니다.');
    const d = snap.data();
    if (d.v !== LV) throw new Error(vErr(d.v));
    if (!d.members[uid]) {
      if (Object.keys(d.members).length >= 6) throw new Error('리그 인원이 다 찼습니다(최대 6명).');
      const st = JSON.parse(d.state);
      if (!st.teams.some(t => !t.human)) throw new Error('남은 구단이 없습니다.');
      await O.m.fs.updateDoc(ref(id), { [`members.${uid}`]: true, [`names.${uid}`]: myName() });
      await O.m.fs.addDoc(actsCol(id), { by: uid, at: O.m.fs.serverTimestamp(), clock: d.clock, type: 'join', args: { name: (teamName || '').slice(0, 16) } });
    }
    remember(id);
    return id;
  };

  // 행동 보내기: 서버 규칙이 '내 이름, 지금 주차, 마감 전'인지 확인한다
  O.send = function (id, type, args) {
    const L = O.cur; if (!L || L.id !== id) return Promise.reject(new Error('리그 정보를 불러오는 중입니다.'));
    return O.m.fs.addDoc(actsCol(id), { by: O.uid(), at: O.m.fs.serverTimestamp(), clock: L.clock, type, args: args || {} })
      .catch(e => { throw new Error(/permission/i.test(e.code || e.message) ? '마감이 지나 이번 주에는 더 바꿀 수 없습니다. 방장이 경기를 진행하면 다시 열립니다.' : e.message); });
  };
  O.savePrep = function (id, prep) {
    return O.m.fs.setDoc(O.m.fs.doc(O.db, 'leagues', id, 'prep', O.uid()), {
      bans: (prep.bans || []).slice(0, 3).map(x => x || ''), picks: (prep.picks || []).slice(0, 8).map(x => x || ''), tactic: prep.tactic || 'balanced', at: O.m.fs.serverTimestamp(),
      clock: Number.isInteger(prep.clock) ? prep.clock : -1, absent: prep.absent === 'ai' ? 'ai' : 'last', // 12-14 GPT 27차: 이번 주(clock) 준비를 안 냈을 때 처리 = 지난 설정(last) 또는 AI 코치(ai)
    }).catch(e => { throw new Error(/permission/i.test(e.code || e.message) ? '마감이 지나 준비 내용을 바꿀 수 없습니다.' : e.message); });
  };
  // 마감 확정: 마감 전이면 마감 시각을 지금으로 당기고, 이미 지났으면 확정만 한다. 확정 뒤에는 모두의 준비 내용이 잠기고 공개된다
  O.closeNow = id => { const L = O.cur; const past = L && L.deadline <= Date.now();
    return O.m.fs.updateDoc(ref(id), past ? { closedClock: L.clock } : { deadline: O.m.fs.serverTimestamp(), closedClock: L.clock }); };
  O.extend = (id, ms) => O.m.fs.updateDoc(ref(id), { deadline: ts(ms) });
  O.leave = id => O.m.fs.updateDoc(ref(id), { [`members.${O.uid()}`]: O.m.fs.deleteField() });
  O.kick = (id, uid) => O.m.fs.updateDoc(ref(id), { [`members.${uid}`]: O.m.fs.deleteField() });
  O.setOwner = (id, uid) => O.m.fs.updateDoc(ref(id), { owner: uid });
  // 방장: 이전 버전(v 2) 리그를 새 버전으로 옮긴다. 상태는 읽을 때마다 G.migrate 로 바뀌므로 버전 표시만 올린다.
  // 옮긴 뒤에는 v0.20 게임이 이 리그를 열지 못한다(되돌릴 수 없음)
  O.upgrade = id => O.m.fs.updateDoc(ref(id), { v: LV });

  const sortActs = list => list.sort((a, b) => (a.at - b.at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  function fold(st, acts, clock) { return acts.map(a => ({ id: a.id, by: a.by, type: a.type, args: a.args, pending: a.pending, ...G.applyAct(st, a, { clock }) })); }
  const actData = d => { const x = d.data({ serverTimestamps: 'estimate' }); return { id: d.id, by: x.by, type: x.type, args: x.args, clock: x.clock, at: x.at ? x.at.toMillis() : Date.now(), pending: d.metadata.hasPendingWrites }; };

  // 방장: 마감이 지난 뒤 다음 단계로(주간 경기 / 여름 시즌 / 다음 시즌). 같은 주차를 두 번 진행하지 않도록 주차 번호를 확인한다
  O.step = async function (id, expectClock, nextDeadlineMs) {
    const fs = O.m.fs;
    const first = await fs.getDoc(ref(id)); const d0 = first.data();
    if (d0.v !== LV) throw new Error(vErr(d0.v));
    if (d0.clock !== expectClock) throw new Error('이미 진행된 주차입니다.');
    if (d0.owner !== O.uid()) throw new Error('방장만 진행할 수 있습니다.');
    if (d0.closedClock !== expectClock) await O.m.fs.updateDoc(ref(id), d0.deadline.toMillis() > Date.now() ? { deadline: fs.serverTimestamp(), closedClock: expectClock } : { closedClock: expectClock });
    const actsSnap = await fs.getDocs(fs.query(actsCol(id), fs.where('clock', '==', expectClock)));
    const prepSnap = await fs.getDocs(prepCol(id));
    const preps = {}; prepSnap.forEach(s => { preps[s.id] = s.data(); });
    let summary = '';
    await fs.runTransaction(O.db, async tx => {
      const snap = await tx.get(ref(id)); const d = snap.data();
      if (d.v !== LV) throw new Error(vErr(d.v));
      if (d.clock !== expectClock) throw new Error('이미 진행된 주차입니다.');
      const st = G.migrate(JSON.parse(d.state));
      fold(st, sortActs(actsSnap.docs.map(actData)), expectClock);
      G.releaseAbsent(st, Object.keys(d.members));
      const keys = Object.keys(preps).sort();
      for (const t of st.teams) if (t.human) {
        let p = preps[t.owner];
        // 이번 주 준비를 안 냈으면(문서 없음 또는 예전 주차 문서): 고른 처리대로 지난 설정 또는 AI 코치. 처리 내역은 그 감독에게만 보이는 소식으로
        const away = !p || p.clock !== expectClock, ai = !p || p.absent === 'ai';
        if (away && !st.seasonOver && !st.splitOver) st.news.push({ week: st.week, tid: t.id, text: !p ? '이번 주 경기 준비를 내지 않아 AI 코치가 밴픽과 전술을 대신 정했습니다.' : ai ? '이번 주 경기 준비를 내지 않아, 정해 둔 대로 AI 코치가 밴픽과 전술을 대신 정했습니다.' : '이번 주 경기 준비를 내지 않아 지난 준비(밴·픽 우선순위·전술)를 그대로 썼습니다. 쓸 수 없는 영웅은 코치가 채웠습니다.' });
        if (away && ai) p = null;
        t.prefs = p ? { bans: (p.bans || []).filter(x => G.HERO_BY_ID[x]), picks: (p.picks || []).filter(x => G.HERO_BY_ID[x]) } : { bans: [], picks: [] };
        t.tactic = p && G.TACTICS[p.tactic] ? p.tactic : 'balanced';
      }
      st.salt = String(G.hashStr(expectClock + ':' + keys.map(k => k + JSON.stringify([preps[k].bans, preps[k].picks, preps[k].tactic])).join('|')));
      if (st.seasonOver) { G.newSeason(st); summary = `시즌 ${st.season} 개막`; }
      else if (st.splitOver) { G.nextStage(st); summary = '다음 단계 시작'; }
      else { const recs = G.playWeek(st); G.endWeek(st); summary = `${recs.length}경기 진행`; }
      for (const t of st.teams) if (t.human) { delete t.prefs; t.tactic = 'balanced'; } // 준비 내용은 상태에 남기지 않는다(다음 주 상대가 못 보게)
      // 이적 기간이 열리는 주와 비시즌(재계약 기간)은 최소 이틀을 준다
      const dl = (G.marketOpen(st) || st.seasonOver) ? Math.max(nextDeadlineMs, Date.now() + 48 * HOUR) : nextDeadlineMs;
      tx.update(ref(id), { state: JSON.stringify(st), clock: expectClock + 1, deadline: ts(dl), rev: (d.rev || 0) + 1, updatedAt: fs.serverTimestamp() });
    });
    return summary;
  };

  // 구독: 리그 문서 + 이번 주차 행동 + 내 준비 내용. 바뀔 때마다 상태를 다시 계산해서 cb로 넘긴다
  O.watch = function (id, cb, onErr) {
    const fs = O.m.fs; let doc = null, acts = [], actsClock = -1, unActs = null, prep = null;
    const emit = () => {
      if (!doc || actsClock !== doc.clock) return;
      let st; try { st = G.migrate(JSON.parse(doc.state)); } catch (e) { return onErr && onErr(new Error('리그 상태를 읽을 수 없습니다.')); }
      if (!st || !Array.isArray(st.teams)) return; // 서버가 거절할 잘못된 쓰기가 잠깐 반영된 경우 등
      const results = fold(st, sortActs(acts.slice()), doc.clock);
      const deadline = doc.deadline ? doc.deadline.toMillis() : 0, closed = doc.closedClock === doc.clock;
      O.cur = { id, clock: doc.clock, deadline, closed };
      cb({ id, owner: doc.owner, members: Object.keys(doc.members || {}), names: doc.names || {}, clock: doc.clock, deadline, closed, st, acts: results, prep });
    };
    const unDoc = fs.onSnapshot(ref(id), snap => {
      if (!snap.exists()) return onErr && onErr(new Error('리그를 찾을 수 없습니다.'));
      const d = snap.data();
      if (d.v !== LV) { const e = new Error(vErr(d.v)); e.legacy = d.v === 2; e.owner = d.owner; e.league = id; return onErr && onErr(e); }
      doc = d;
      if (actsClock !== d.clock) {
        if (unActs) unActs();
        const c = d.clock; acts = [];
        unActs = fs.onSnapshot(fs.query(actsCol(id), fs.where('clock', '==', c)), { includeMetadataChanges: true }, s => { acts = s.docs.map(actData); actsClock = c; emit(); }, e => onErr && onErr(e));
      } else emit();
    }, e => onErr && onErr(e));
    const unPrep = fs.onSnapshot(fs.doc(O.db, 'leagues', id, 'prep', O.uid()), s => { prep = s.exists() ? s.data() : null; emit(); }, () => { });
    return () => { unDoc(); unPrep(); if (unActs) unActs(); };
  };
})(window.G);
