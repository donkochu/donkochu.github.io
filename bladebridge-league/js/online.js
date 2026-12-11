// 온라인 리그: Firebase(Firestore + Google 로그인)
// 리그 하나 = Firestore 문서 하나(leagues/{초대코드}). 상태는 JSON 문자열로 저장하고, 모든 변경은 트랜잭션으로 처리한다.
// 경기는 시드 기반 결정론 시뮬레이션이라 결과(시드+당시 능력치 스냅샷)만 저장하면 누구나 같은 경기를 다시 볼 수 있다.
(function (G) {
  const V = '13.5.0', BASE = `https://www.gstatic.com/firebasejs/${V}/`;
  const LAST_KEY = 'bladebridge_online_last';
  const O = (G.Online = { ready: false, user: null, m: null });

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
    await new Promise(res => auth.onAuthStateChanged(O.auth, u => { O.user = u; res(); }));
    auth.onAuthStateChanged(O.auth, u => { O.user = u; O.onAuth && O.onAuth(u); });
    O.ready = true;
  };

  O.signIn = () => O.m.auth.signInWithPopup(O.auth, new O.m.auth.GoogleAuthProvider());
  O.signOut = () => O.m.auth.signOut(O.auth);
  O.uid = () => O.user && O.user.uid;
  O.lastLeague = () => { try { return localStorage.getItem(LAST_KEY); } catch (e) { return null; } };
  const remember = id => { try { localStorage.setItem(LAST_KEY, id); } catch (e) { } };

  const ref = id => O.m.fs.doc(O.db, 'leagues', id);
  function newCode() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = ''; for (let i = 0; i < 6; i++) s += c[Math.floor(Math.random() * c.length)];
    return s;
  }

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
        owner: uid, members: { [uid]: 't0' }, names: { [uid]: O.user.displayName || '감독' },
        state: JSON.stringify(st), rev: 1, updatedAt: O.m.fs.serverTimestamp(),
      });
      remember(id);
      return id;
    }
    throw new Error('초대 코드 생성에 실패했습니다. 다시 시도하세요.');
  };

  O.joinLeague = async function (id, teamName) {
    const uid = O.uid(); if (!uid) throw new Error('먼저 로그인하세요.');
    id = id.trim().toUpperCase();
    await O.m.fs.runTransaction(O.db, async tx => {
      const snap = await tx.get(ref(id));
      if (!snap.exists()) throw new Error('없는 초대 코드입니다.');
      const d = snap.data();
      if (d.members[uid]) return;
      const st = JSON.parse(d.state);
      const t = st.teams.find(t => !t.human);
      if (!t) throw new Error('남은 구단이 없습니다.');
      t.human = true; t.owner = uid; t.tactic = 'balanced';
      if (teamName) t.name = teamName.slice(0, 16);
      st.news.push({ week: st.week, text: `${t.name} 감독이 리그에 합류했습니다.` });
      tx.update(ref(id), {
        [`members.${uid}`]: t.id, [`names.${uid}`]: O.user.displayName || '감독',
        state: JSON.stringify(st), rev: (d.rev || 0) + 1, updatedAt: O.m.fs.serverTimestamp(),
      });
    });
    remember(id);
    return id;
  };

  // fn(st, meta) 는 st를 직접 고친다. 트랜잭션이 재시도되면 여러 번 불릴 수 있으므로 같은 입력에 같은 결과를 내야 한다.
  O.mutate = async function (id, fn) {
    let out;
    await O.m.fs.runTransaction(O.db, async tx => {
      const snap = await tx.get(ref(id));
      const d = snap.data();
      const st = JSON.parse(d.state);
      out = fn(st, d);
      tx.update(ref(id), { state: JSON.stringify(st), rev: (d.rev || 0) + 1, updatedAt: O.m.fs.serverTimestamp() });
    });
    return out;
  };

  O.watch = function (id, cb, onErr) {
    return O.m.fs.onSnapshot(ref(id), snap => {
      if (!snap.exists()) return onErr && onErr(new Error('리그를 찾을 수 없습니다.'));
      const d = snap.data();
      cb({ id, owner: d.owner, members: d.members, names: d.names || {}, rev: d.rev, st: JSON.parse(d.state) });
    }, e => onErr && onErr(e));
  };
})(window.G);
