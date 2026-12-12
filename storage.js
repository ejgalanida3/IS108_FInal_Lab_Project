
const DB = {
  get: function (key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  },
  set: function (key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      alert('The browser storage is full. Try importing a smaller file.');
      return false;
    }
  }
};


const Users = {
  init: function () {
    if (!DB.get('gf_users', null)) {
      DB.set('gf_users', [
        { username: 'admin', password: 'admin123', role: 'Admin' },
        { username: 'staff', password: 'staff123', role: 'Staff' }
      ]);
    }
  },
  all: function () { return DB.get('gf_users', []); },
  save: function (list) { DB.set('gf_users', list); },
  login: function (username, password) {
    const u = this.all().find(function (x) {
      return x.username.toLowerCase() === username.toLowerCase() && x.password === password;
    });
    if (u) {
      sessionStorage.setItem('gf_session', JSON.stringify({ username: u.username, role: u.role }));
      return u;
    }
    return null;
  },
  current: function () {
    try { return JSON.parse(sessionStorage.getItem('gf_session')); } catch (e) { return null; }
  },
  logout: function () { sessionStorage.removeItem('gf_session'); }
};


const Sales = {
  all: function () { return DB.get('gf_sales', []); },
  save: function (list) { return DB.set('gf_sales', list); },
  nextId: function () {
    const n = DB.get('gf_nextid', 1);
    DB.set('gf_nextid', n + 1);
    return n;
  },
  reserveIds: function (count) {
    const n = DB.get('gf_nextid', 1);
    DB.set('gf_nextid', n + count);
    return n; // first id to use
  }
};

// ---------- IMPORT HISTORY ----------
const ImportHistory = {
  all: function () { return DB.get('gf_imports', []); },
  add: function (entry) {
    const list = this.all();
    list.unshift(entry);
    DB.set('gf_imports', list.slice(0, 100));
  }
};
