/* Operaciones compartidas: las usa la app (navegador) y la función de Netlify.
   Cada cambio viaja como una operación pequeña, así dos teléfonos pueden trabajar a la vez sin pisarse. */
(function (g) {
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function r2(x) { return Math.round(x * 100) / 100; }
  function sortCounts(S) { S.counts.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; }); }
  function norm(S) {
    S.items = S.items || []; S.counts = S.counts || []; S.buys = S.buys || [];
    S.cfg = Object.assign({ cover: 7, safety: 20, mode: 'auto' }, S.cfg || {});
    S.sups = S.sups || {}; S.orders = S.orders || [];
    return S;
  }
  function applyOp(S, op) {
    if (!op || !op.type) return S;
    if (op.type === 'init') return S ? S : norm(clone(op.state));
    if (op.type === 'restore') return norm(clone(op.state));
    if (!S) return S;
    norm(S);
    switch (op.type) {
      case 'count': {
        var c = S.counts.find(function (x) { return x.d === op.d; });
        if (!c) { c = { d: op.d, q: {}, loc: {} }; S.counts.push(c); sortCounts(S); }
        c.loc = c.loc || {}; c.by = c.by || {};
        if (op.v === 2) {
          /* conteo por lugar: solo cambia los lugares que la persona contó; "add" suma a lo ya guardado */
          Object.keys(op.items || {}).forEach(function (id) {
            var e = op.items[id] || {}, add = e.mode === 'add', locs = e.locs || {};
            if (e.bar) {
              var arr = (c.loc[id] || []).slice(); Object.keys(locs).forEach(function (k) { while (arr.length <= +k) arr.push(null); });
              var who = Object.assign({}, c.by[id] || {});
              Object.keys(locs).forEach(function (k) {
                var v = Number(locs[k]); if (!isFinite(v)) return;
                var had = arr[k] != null;
                arr[k] = add && had ? r2(arr[k] + v) : v;
                who[k] = add && had && who[k] && who[k] !== (op.by || '') ? who[k] + ' + ' + (op.by || '') : (op.by || '');
              });
              c.loc[id] = arr; c.by[id] = who;
              c.q[id] = r2(arr.reduce(function (s, x) { return s + (Number(x) || 0); }, 0));
            } else if (locs[0] != null && isFinite(Number(locs[0]))) {
              var v0 = Number(locs[0]);
              var had0 = c.q[id] != null, w0 = (c.by[id] || {})[0];
              c.q[id] = add && had0 ? r2(c.q[id] + v0) : v0;
              c.by[id] = { 0: add && had0 && w0 && w0 !== (op.by || '') ? w0 + ' + ' + (op.by || '') : (op.by || '') };
            }
          });
          break;
        }
        Object.keys(op.q || {}).forEach(function (id) { c.q[id] = op.q[id]; });
        Object.keys(op.loc || {}).forEach(function (id) { c.loc[id] = op.loc[id]; });
        break;
      }
      case 'delcount': S.counts = S.counts.filter(function (x) { return x.d !== op.d; }); break;
      case 'countdate': {
        if (S.counts.some(function (x) { return x.d === op.nv; })) break;
        var cc = S.counts.find(function (x) { return x.d === op.old; });
        if (cc) { cc.d = op.nv; sortCounts(S); }
        break;
      }
      case 'buy': {
        if (!op.buy || S.buys.some(function (b) { return b.id === op.buy.id; })) break;
        S.buys.push(op.buy);
        Object.keys(op.costs || {}).forEach(function (id) {
          var it = S.items.find(function (i) { return i.id === id; });
          if (it && op.costs[id] > 0) it.cost = op.costs[id];
        });
        break;
      }
      case 'delbuy': S.buys = S.buys.filter(function (b) { return b.id !== op.id; }); break;
      case 'item': {
        var k = S.items.findIndex(function (i) { return i.id === op.item.id; });
        if (k >= 0) S.items[k] = Object.assign(S.items[k], op.item);
        else S.items.unshift(op.item);
        break;
      }
      case 'delitem': S.items = S.items.filter(function (i) { return i.id !== op.id; }); break;
      case 'cfg': S.cfg = Object.assign(S.cfg, op.cfg); break;
      /* suplidores: número de WhatsApp y contacto, por clave de grupo (ej. "Ballester" o "Ballester@@Barra") */
      case 'sup': {
        if (!op.key) break;
        S.sups[op.key] = Object.assign(S.sups[op.key] || {}, op.sup || {});
        break;
      }
      /* pedidos con aprobación */
      case 'order': {
        if (!op.order || S.orders.some(function (o) { return o.id === op.order.id; })) break;
        var o = clone(op.order); o.status = 'pendiente'; S.orders.unshift(o);
        if (S.orders.length > 300) S.orders.length = 300;
        break;
      }
      case 'ordercancel': {
        var oc = S.orders.find(function (x) { return x.id === op.id; });
        if (oc && oc.status === 'pendiente') { oc.status = 'cancelado'; oc.doneAt = op.at || Date.now(); }
        break;
      }
      case 'orderrecv': {
        var orr = S.orders.find(function (x) { return x.id === op.id; });
        if (orr) { orr.recvBuy = op.buyId; orr.recvAt = op.at || Date.now(); }
        break;
      }
      /* solo lo aplica el servidor (función /api/order) al aprobar, rechazar o enviar */
      case 'orderset': {
        var os = S.orders.find(function (x) { return x.id === op.id; });
        if (os) Object.assign(os, op.patch || {});
        break;
      }
    }
    return S;
  }
  g.InvOps = { applyOp: applyOp, norm: norm };
})(typeof globalThis !== 'undefined' ? globalThis : this);
