/* =====================================================================
   Moon Shop — Consola de Administración · script.js
   Contenido: aplicación (se inicia al cargar el DOM) — secciones: acciones del HTML, navegación, productos,
   pedidos, usuarios, categorías, banners, cuenta y selects personalizados.
   Django: static/Administrador/script.js. Lo cargan las 4 plantillas (panel,
   usuarios, productos y pedidos) con {% static %}; cada página inicializa
   solo lo que contiene.
   ===================================================================== */

/* ---------- Productos: talles, categorías, borrado, filtros y SKU automático (movido desde productos.html) ---------- */
document.addEventListener('DOMContentLoaded', () => {
  (function () {
    'use strict';
    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
    var on = function (el, ev, fn) { if (el) el.addEventListener(ev, fn); };

    /* ================= Talles en todos los productos ================= */
    // Talles que siempre se muestran; además se suman los que aparezcan en cualquier producto.
    var TALLES_BASE = ['XS', 'S', 'M', 'L', 'XL', 'ÚNICO'];
    var ORDEN = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '3XL', '4XL'];
    var norm = function (t) { return String(t == null ? '' : t).trim().toUpperCase(); };
    var fold = function (s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
    var rank = function (t) {
      var i = ORDEN.indexOf(t);
      if (i >= 0) return [0, i, ''];
      var n = parseFloat(t);
      return isNaN(n) ? [2, 0, t] : [1, n, ''];
    };
    var cmp = function (a, b) {
      var x = rank(a), y = rank(b);
      return (x[0] - y[0]) || (x[1] - y[1]) || x[2].localeCompare(y[2]);
    };
    // Talle único: un producto no puede tener unidades en talle único y en otros talles a la vez.
    // El conflicto existe solo mientras haya stock cargado: si el talle único queda en 0 se pueden cargar otros talles (y al revés).
    var esUnico = function (t) {
      var f = fold(t).replace(/\s+/g, ' ');
      return f === 'unico' || f === 'talle unico';
    };
    var MSG_UNICO = 'Este producto tiene stock en talle único. Dejalo en 0 para cargar otros talles.';
    var MSG_OTROS = 'Para cargar talle único, dejá primero en 0 los demás talles.';
    var stockDe = function (b) { return parseInt(b.dataset.variantStock, 10) || 0; };
    function conflictoChip(b) {
      var list = b.closest('[data-sizes-list]');
      if (!list) return '';
      var chips = $$('button[data-product-variant]', list);
      if (esUnico(b.textContent)) {
        return chips.some(function (c) { return !esUnico(c.textContent) && stockDe(c) > 0; }) ? MSG_OTROS : '';
      }
      return chips.some(function (c) { return esUnico(c.textContent) && stockDe(c) > 0; }) ? MSG_UNICO : '';
    }
    function bloquearTalleUnico(list) {
      $$('button[data-product-variant]', list).forEach(function (b) {
        var msg = (stockDe(b) === 0 && b.getAttribute('aria-pressed') !== 'true') ? conflictoChip(b) : '';
        b.disabled = !!msg;
        b.classList.toggle('is-locked', !!msg);
        b.title = msg || (stockDe(b) === 0 ? 'Sin stock · tocá para cargar' : '');
      });
    }
    window.mpConflictoChip = conflictoChip;
    window.mpRefrescarTalles = function (card) {
      var list = card && card.querySelector('[data-sizes-list]');
      if (list) bloquearTalleUnico(list);
    };
    function todosLosTalles() {
      var set = {};
      TALLES_BASE.forEach(function (t) { set[t] = 1; });
      $$('[data-sizes-list] button').forEach(function (b) { var t = norm(b.textContent); if (t) set[t] = 1; });
      return Object.keys(set).sort(cmp);
    }
    function completarTalles() {
      var todos = todosLosTalles();
      $$('[data-sizes-list]').forEach(function (list) {
        $$(':scope > span', list).forEach(function (s) { s.remove(); });
        var presentes = {};
        $$('button', list).forEach(function (b) { presentes[norm(b.textContent)] = 1; });
        todos.forEach(function (t) {
          if (presentes[t]) return;
          var b = document.createElement('button');
          b.type = 'button';
          b.title = 'Sin stock · tocá para cargar';
          b.className = 'w-8 h-8 rounded-lg bg-surface-container-lowest text-primary font-label-sm text-label-sm font-bold shadow-sm is-empty';
          b.setAttribute('aria-pressed', 'false');
          b.setAttribute('data-product-variant', '');
          b.setAttribute('data-placeholder', '1');
          b.dataset.variantId = '';
          b.dataset.variantStock = '0';
          b.textContent = t;
          list.appendChild(b);
        });
        Array.prototype.slice.call(list.children)
          .sort(function (a, b) { return cmp(norm(a.textContent), norm(b.textContent)); })
          .forEach(function (el) { list.appendChild(el); });
        bloquearTalleUnico(list);
      });
    }
    completarTalles();
    var lista = $('#product-list');
    if (lista) {
      var tmr;
      new MutationObserver(function () { clearTimeout(tmr); tmr = setTimeout(completarTalles, 30); }).observe(lista, { childList: true });
    }

    /* ================= Modal de producto: talles, colores y stock ================= */
    var pform = $('#productForm'), box = $('#variantRows'), tpl = $('#variantTemplate'), quick = $('#variantQuick');
    if (pform && box && tpl) {
      var total = function () { return $('input[name$="TOTAL_FORMS"]', pform); };
      var rows = function () { return $$('[data-variant-row]', box); };
      var field = function (row, n) { return $('[name$="-' + n + '"]', row); };
      var val = function (row, n) { var el = field(row, n); return el ? el.value : ''; };
      var gone = function (row) { return row.classList.contains('is-removed') || row.hidden; };
      var isBlank = function (row) { return !val(row, 'id') && !norm(val(row, 'talle')); };
      var fire = function (el) { el.dispatchEvent(new Event('input', { bubbles: true })); };
      var setField = function (row, n, v) { var el = field(row, n); if (el) { el.value = v; fire(el); } };
      var focusStock = function (row) { var s = field(row, 'stock'); if (s) { s.focus(); s.select(); } };
      var lastColor = function () {
        var r = rows().filter(function (x) { return !gone(x) && norm(val(x, 'color')); }).pop();
        return r ? val(r, 'color') : '';
      };
      var activas = function () { return rows().filter(function (r) { return !gone(r) && norm(val(r, 'talle')); }); };
      var conStock = function (r) { return (parseInt(val(r, 'stock'), 10) || 0) > 0; };
      var hayUnico = function (salvo) { return activas().some(function (r) { return r !== salvo && esUnico(val(r, 'talle')) && conStock(r); }); };
      var hayOtros = function (salvo) { return activas().some(function (r) { return r !== salvo && !esUnico(val(r, 'talle')) && conStock(r); }); };
      var conflicto = function (talle, salvo) {
        if (!norm(talle)) return '';
        if (esUnico(talle)) return hayOtros(salvo) ? MSG_OTROS : '';
        return hayUnico(salvo) ? MSG_UNICO : '';
      };
      var notice = null, noticeTimer;
      if (quick) {
        notice = document.createElement('p');
        notice.id = 'variantNotice';
        notice.className = 'mp-error';
        notice.hidden = true;
        quick.parentNode.insertBefore(notice, quick.nextSibling);
      }
      var setNotice = function (m) { if (notice) { notice.textContent = m || ''; notice.hidden = !m; } };
      var flash = function (m) {
        setNotice(m);
        if (notice) notice.scrollIntoView({ block: 'nearest' });
        clearTimeout(noticeTimer);
        noticeTimer = setTimeout(function () { refreshQuick(); }, 6000);
      };

      var enhanceRow = function (row) {
        if (row.dataset.enhanced) return;
        row.dataset.enhanced = '1';
        var talle = field(row, 'talle');
        if (talle && talle.tagName === 'INPUT') {
          talle.setAttribute('list', 'talleOptions');
          talle.autocomplete = 'off';
          talle.placeholder = 'Ej: M';
          on(talle, 'change', function () {
            talle.value = norm(talle.value);
            var cf = conflicto(talle.value, row);
            if (cf) talle.value = '';
            refreshQuick();
            if (cf) flash(cf);
          });
        }
        var stock = field(row, 'stock');
        if (stock) {
          stock.type = 'number';
          stock.min = '0';
          stock.step = '1';
          stock.inputMode = 'numeric';
          if (stock.value === '') stock.value = '0';
          var st = document.createElement('div');
          st.className = 'mp-stepper';
          var mk = function (d, icon, label) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'mp-step';
            b.dataset.variantStep = d;
            b.setAttribute('aria-label', label);
            b.innerHTML = '<span class="material-symbols-outlined text-sm font-bold">' + icon + '</span>';
            return b;
          };
          stock.parentNode.insertBefore(st, stock);
          st.appendChild(mk(-1, 'remove', 'Reducir stock'));
          st.appendChild(stock);
          st.appendChild(mk(1, 'add', 'Aumentar stock'));
        }
      };

      var addRow = function (talle) {
        var cf = talle ? conflicto(talle) : (hayUnico() ? MSG_UNICO : '');
        if (cf) { flash(cf); return null; }
        var row = rows().filter(function (r) { return !gone(r) && isBlank(r); })[0];
        if (!row) {
          var t = total();
          var i = parseInt(t.value, 10) || 0;
          var tmp = document.createElement('div');
          tmp.innerHTML = tpl.innerHTML.replace(/__prefix__/g, i);
          row = tmp.firstElementChild;
          row.dataset.isNew = '1';
          box.appendChild(row);
          t.value = i + 1;
        }
        enhanceRow(row);
        var color = lastColor();
        if (talle) setField(row, 'talle', talle);
        if (!val(row, 'color')) setField(row, 'color', color || 'Único');
        refreshQuick();
        return row;
      };

      var quitar = function (row, btn) {
        var isNew = row.dataset.isNew === '1';
        var all = rows();
        if (isNew && all[all.length - 1] === row) {
          row.remove();
          total().value = Math.max(0, (parseInt(total().value, 10) || 1) - 1);
        } else {
          var del = $('input[type=checkbox][name$="-DELETE"]', row);
          var removed = !row.classList.contains('is-removed');
          if (!removed) {
            var cf = conflicto(val(row, 'talle'), row);
            if (cf) { flash(cf); return; }
          }
          row.classList.toggle('is-removed', removed);
          if (del) del.checked = removed;
          else $$('input:not([type=hidden]), select', row).forEach(function (i) { i.disabled = removed; });
          if (isNew && del) row.hidden = removed;
          var ic = $('.material-symbols-outlined', btn);
          if (ic) ic.textContent = removed ? 'undo' : 'delete';
        }
        refreshQuick();
      };

      var refreshQuick = function () {
        if (!quick) return;
        if (!quick.dataset.ready) {
          quick.dataset.ready = '1';
          todosLosTalles().forEach(function (t) {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'mp-chip';
            b.dataset.quickSize = t;
            b.textContent = t;
            quick.appendChild(b);
          });
          var all = document.createElement('button');
          all.type = 'button';
          all.className = 'mp-chip mp-chip-all';
          all.dataset.quickAll = '1';
          all.textContent = 'Todos';
          quick.appendChild(all);
        }
        var activos = {};
        rows().filter(function (r) { return !gone(r); }).forEach(function (r) { activos[norm(val(r, 'talle'))] = 1; });
        $$('[data-quick-size]', quick).forEach(function (c) {
          var isOn = !!activos[c.dataset.quickSize];
          c.classList.toggle('is-on', isOn);
          c.setAttribute('aria-pressed', isOn ? 'true' : 'false');
          c.disabled = esUnico(c.dataset.quickSize) ? (hayOtros() && !isOn) : (hayUnico() && !isOn);
        });
        var todos = $('[data-quick-all]', quick);
        if (todos) todos.disabled = hayUnico();
        var agregar = $('#addVariantRow');
        if (agregar) agregar.disabled = hayUnico();
        setNotice(hayUnico() ? MSG_UNICO : '');
      };

      on(pform, 'click', function (e) {
        var step = e.target.closest('[data-variant-step]');
        if (step) {
          var inp = $('input', step.parentNode);
          if (inp) { inp.value = Math.max(0, (parseInt(inp.value, 10) || 0) + Number(step.dataset.variantStep)); fire(inp); }
          return;
        }
        var rm = e.target.closest('[data-variant-remove]');
        if (rm) { quitar(rm.closest('[data-variant-row]'), rm); return; }
        var q = e.target.closest('[data-quick-size]');
        if (q) {
          var t = q.dataset.quickSize;
          var ex = rows().filter(function (r) { return !gone(r) && norm(val(r, 'talle')) === t; })[0];
          var nueva = ex || addRow(t);
          if (nueva) focusStock(nueva);
          return;
        }
        if (e.target.closest('[data-quick-all]')) {
          var have = {};
          rows().filter(function (r) { return !gone(r); }).forEach(function (r) { have[norm(val(r, 'talle'))] = 1; });
          if (hayUnico()) { flash(MSG_UNICO); return; }
          todosLosTalles().forEach(function (t2) { if (!have[t2] && !esUnico(t2)) addRow(t2); });
          return;
        }
        if (e.target.closest('#addVariantRow')) {
          var r = addRow('');
          var tl = r && field(r, 'talle');
          if (tl) tl.focus();
        }
      });
      on(box, 'input', function (e) {
        var t = e.target, cf = '';
        if (t && /-stock$/.test(t.name || '') && (parseInt(t.value, 10) || 0) > 0) {
          var row = t.closest('[data-variant-row]');
          cf = row ? conflicto(val(row, 'talle'), row) : '';
          if (cf) t.value = '0';
        }
        refreshQuick();
        if (cf) flash(cf);
      });
      on(box, 'change', refreshQuick);
      new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          Array.prototype.forEach.call(m.addedNodes, function (n) {
            if (n.nodeType === 1 && n.matches('[data-variant-row]')) enhanceRow(n);
          });
        });
        refreshQuick();
      }).observe(box, { childList: true });
      var initial = function () { return $('input[name$="INITIAL_FORMS"]', pform); };
      var modalEl = $('#product-modal');
      var abiertoAlCargar = !!modalEl && modalEl.dataset.open === 'true';
      var pristine = abiertoAlCargar
        ? { html: '', total: '0', initial: '0' }
        : { html: box.innerHTML, total: total() ? total().value : '0', initial: initial() ? initial().value : '0' };
      // Al abrir el editor se cargan los talles y unidades que el producto ya tiene (con su id, para que se actualicen y no se dupliquen).
      on(pform, 'mp:load-variants', function (e) {
        var vars = e.detail && e.detail.variants;
        var t = total(), ini = initial();
        box.innerHTML = '';
        if (!vars) {
          box.innerHTML = pristine.html;
          if (t) t.value = pristine.total;
          if (ini) ini.value = pristine.initial;
        } else {
          vars = vars.filter(function (v) { return v.id; }).concat(vars.filter(function (v) { return !v.id; }));
          vars.forEach(function (v, i) {
            var tmp = document.createElement('div');
            tmp.innerHTML = tpl.innerHTML.replace(/__prefix__/g, i);
            var row = tmp.firstElementChild;
            if (!v.id) row.dataset.isNew = '1';
            box.appendChild(row);
            enhanceRow(row);
            var put = function (n, x) { var el = field(row, n); if (el) el.value = x; };
            if (v.id) put('id', v.id);
            put('talle', v.talle);
            put('stock', v.stock);
            put('color', v.color || 'Único');
          });
          if (t) t.value = vars.length;
          if (ini) ini.value = vars.filter(function (v) { return v.id; }).length;
        }
        setNotice('');
        refreshQuick();
      });
      rows().forEach(enhanceRow);
      refreshQuick();
      // El stock total del producto sale de la suma de sus talles; el color es único.
      on(pform, 'submit', function (e) {
        if (hayUnico() && hayOtros()) {
          e.preventDefault();
          e.stopImmediatePropagation();
          flash('Un producto en talle único no puede tener otros talles. Quitá el talle único o los demás talles.');
          return;
        }
        var sum = 0;
        rows().forEach(function (r) {
          if (gone(r)) return;
          sum += parseInt(val(r, 'stock'), 10) || 0;
          if (norm(val(r, 'talle')) && !val(r, 'color')) setField(r, 'color', lastColor() || 'Único');
        });
        var ps = $('[name="stock"]', pform);
        if (ps) ps.value = sum;
      });
    }

    /* ================= Categorías: agregar productos ================= */
    on(document, 'click', function (e) {
      var add = e.target.closest('[data-category-add]');
      if (add) {
        // Abre la categoría con la lista de TODAS las prendas para tildar las que quiera sumar.
        var card = add.closest('.category-card');
        var editBtn = card && $('[data-on-click="openCategoryModal"]', card);
        if (editBtn) {
          editBtn.click();
          setTimeout(function () {
            var f = $('#categoryProductFilter');
            if (f) { f.scrollIntoView({ block: 'nearest' }); f.focus({ preventScroll: true }); }
          }, 90);
        }
        return;
      }
      var cat = e.target.closest('[data-on-click="openCategoryModal"]');
      if (cat) {
        var pk = cat.dataset.arg;
        setTimeout(function () {
          $$('#categoryProducts input[type=checkbox]').forEach(function (cb) { cb.checked = pk !== 'new' && cb.dataset.categoryId === pk; });
          var f = $('#categoryProductFilter');
          if (f) { f.value = ''; fire(f); }
        }, 0);
      }
    });
    // Si la lista de la categoría no trae alguna prenda real de la página, se suma.
    (function () {
      var cl = $('#categoryProducts');
      if (!cl) return;
      $$('#product-list > article[data-edit-url]').forEach(function (a) {
        var id = a.dataset.productId;
        if (cl.querySelector('input[value="' + id + '"]')) return;
        var lab = document.createElement('label');
        lab.className = 'mp-cat-item';
        lab.dataset.name = (a.dataset.name || '').toLowerCase();
        var cb = document.createElement('input');
        cb.type = 'checkbox'; cb.name = 'productos'; cb.value = id; cb.dataset.categoryId = a.dataset.categoryId || '';
        var im = document.createElement('span'); im.className = 'mp-cat-img';
        if (a.dataset.imageUrl) { var img = document.createElement('img'); img.src = a.dataset.imageUrl; img.alt = ''; im.appendChild(img); }
        var nm = document.createElement('span'); nm.className = 'mp-cat-name'; nm.textContent = a.dataset.name || '';
        lab.append(cb, im, nm);
        cl.appendChild(lab);
      });
    })();
    on($('#categoryProductFilter'), 'input', function (e) {
      var q = fold(e.target.value);
      $$('.mp-cat-item').forEach(function (l) { l.style.display = !q || fold(l.dataset.name).indexOf(q) >= 0 ? '' : 'none'; });
    });

    /* ================= Confirmación de borrado ================= */
    var dlg = $('#modal-delete');
    if (dlg) {
      var dTitle = $('#deleteTitle'), dText = $('#deleteText'), dForm = $('#deleteForm');
      var hide = function () { dlg.classList.remove('is-open'); };
      var show = function (title, text) {
        dTitle.textContent = title;
        dText.textContent = text;
        dlg.dataset.source = 'js';
        dlg.classList.add('is-open');
        var ok = $('.mp-del-confirm', dlg);
        if (ok) ok.focus();
      };
      on(document, 'click', function (e) {
        var a = e.target.closest('[data-confirm-delete]');
        if (a) {
          e.preventDefault();
          var nombre = a.dataset.deleteName || '';
          dForm.action = a.href;
          if (a.dataset.deleteKind === 'categoria') {
            var n = parseInt(a.dataset.deleteCount, 10) || 0;
            show('Eliminar categoría', '¿Querés eliminar la categoría «' + nombre + '»? ' +
              (n === 0 ? 'No tiene productos asociados.'
                : n === 1 ? 'Su producto se conservará en el catálogo, pero quedará sin categoría.'
                : 'Sus ' + n + ' productos se conservarán en el catálogo, pero quedarán sin categoría.'));
          } else {
            show('Eliminar producto', '¿Querés eliminar «' + nombre + '»? Esta acción no se puede deshacer.');
          }
          return;
        }
        if (dlg.dataset.source !== 'js') return;
        if (e.target.closest('[data-delete-cancel]')) { e.preventDefault(); hide(); }
        else if (e.target === dlg) hide();
      });
      on(document, 'keydown', function (e) { if (e.key === 'Escape' && dlg.dataset.source === 'js') hide(); });
    }

    /* ================= Filtros del catálogo ================= */
    (function () {
      var plist = $('#product-list');
      if (!plist) return;
      var real = plist.dataset.real === '1';
      var urlp = new URLSearchParams(location.search);
      var searchInput = $('#productSearchInput');
      var chipValue = function (kind) {
        var c = $('[data-product-filter="' + kind + '"].selected');
        return c ? (c.dataset.value || '') : '';
      };
      var state = {
        q: urlp.has('q') ? urlp.get('q') : (searchInput ? searchInput.value : ''),
        estado: urlp.has('estado') ? urlp.get('estado') : chipValue('estado'),
        categoria: urlp.has('categoria') ? urlp.get('categoria') : chipValue('categoria')
      };
      var slug = function (s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, '-'); };

      var empty = document.createElement('p');
      empty.className = 'admin-empty';
      empty.id = 'productNoResults';
      empty.textContent = 'No hay productos que coincidan con esos filtros.';
      empty.style.display = 'none';
      plist.appendChild(empty);

      var matches = function (a) {
        if (state.estado && slug(a.dataset.status) !== state.estado) return false;
        if (state.categoria && (a.dataset.categoryId || '') !== state.categoria) return false;
        var q = fold(state.q);
        if (q) {
          var hay = fold([a.dataset.name, a.dataset.sku, a.dataset.description, a.dataset.category].join(' '));
          if (hay.indexOf(q) < 0) return false;
        }
        return true;
      };
      var apply = function () {
        var arts = $$('#product-list > article'), visibles = 0;
        arts.forEach(function (a) {
          var ok = matches(a);
          a.style.display = ok ? '' : 'none';
          if (ok) visibles++;
        });
        empty.style.display = arts.length && !visibles ? '' : 'none';
      };
      var sync = function () {
        $$('[data-product-filter]').forEach(function (c) {
          var on_ = (c.dataset.value || '') === (state[c.dataset.productFilter] || '');
          c.classList.toggle('selected', on_);
          c.setAttribute('aria-pressed', on_ ? 'true' : 'false');
        });
        $$('input[name="estado"]').forEach(function (i) { i.value = state.estado; });
        $$('input[name="categoria"]').forEach(function (i) { i.value = state.categoria; });
        $$('#productFilters input[name="q"]').forEach(function (i) { i.value = state.q; });
      };
      var go = function () {
        var p = new URLSearchParams();
        if (state.q) p.set('q', state.q);
        if (state.estado) p.set('estado', state.estado);
        if (state.categoria) p.set('categoria', state.categoria);
        var qs = p.toString();
        location.href = location.pathname + (qs ? '?' + qs : '');
      };
      var viaServer = function () { return real; };

      on(document, 'click', function (e) {
        var chip = e.target.closest('[data-product-filter]');
        if (chip) {
          state[chip.dataset.productFilter] = chip.dataset.value || '';
          if (viaServer()) go(); else { sync(); apply(); }
          return;
        }
        if (e.target.closest('#resetProductFilters')) {
          state = { q: '', estado: '', categoria: '' };
          if (searchInput) searchInput.value = '';
          if (real) go(); else { sync(); apply(); }
        }
      });
      on(searchInput, 'input', function () { state.q = searchInput.value; $$('#productFilters input[name="q"]').forEach(function (i) { i.value = state.q; }); apply(); });
      on($('#productSearchForm'), 'submit', function (e) {
        if (real) return;
        e.preventDefault();
        state.q = searchInput ? searchInput.value : '';
        apply();
      });
      on($('#productFilters'), 'submit', function (e) { e.preventDefault(); });

      sync();
      apply();
    })();

    /* ================= Mantener la posición al filtrar ================= */
    (function () {
      var KEY = 'mpScroll';
      var left = function (sel) { var el = $(sel); return el ? el.scrollLeft : 0; };
      // Tarjeta que está arriba de la pantalla: se usa de "mira" para volver exactamente al mismo punto.
      var anchorOf = function () {
        var c = $$('#product-list [data-product-id]').filter(function (x) { return !x.hidden && x.getBoundingClientRect().bottom > 0; })[0];
        return c ? { id: c.getAttribute('data-product-id'), top: c.getBoundingClientRect().top } : null;
      };
      var save = function () {
        try {
          sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), n: anchorOf(), y: window.scrollY, p: location.pathname, a: left('#productCategoryChips'), b: left('#productStatusChips'), c: left('#category-list') }));
        } catch (_) {}
      };
      document.addEventListener('click', function (e) {
        if (e.target.closest('[data-product-filter],#resetProductFilters')) save();
      }, true);
      on($('#productSearchForm'), 'submit', save);
      // Guardado desde el editor de producto o desde el guardado rápido: recordar dónde estaba la pantalla.
      document.addEventListener('submit', function (e) {
        var f = e.target;
        if (!f || !f.matches || !f.matches('#productForm,[data-stock-form]')) return;
        save();
        setTimeout(function () { if (e.defaultPrevented) { try { sessionStorage.removeItem(KEY); } catch (_) {} } }, 0);
      }, true);
      var raw = null;
      try { raw = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch (_) {}
      if (!raw) return;
      var s; try { s = JSON.parse(raw); } catch (_) { return; }
      if (!s || s.p !== location.pathname || (s.t && Date.now() - s.t > 30000)) return;
      try { history.scrollRestoration = 'manual'; } catch (_) {}
      var restore = function () {
        [['#productCategoryChips', s.a], ['#productStatusChips', s.b], ['#category-list', s.c]].forEach(function (x) {
          var el = $(x[0]); if (el) el.scrollLeft = x[1] || 0;
        });
        var card = s.n && document.querySelector('#product-list [data-product-id="' + CSS.escape(String(s.n.id)) + '"]');
        if (card) window.scrollTo(0, Math.max(0, window.scrollY + card.getBoundingClientRect().top - s.n.top));
        else window.scrollTo(0, s.y || 0);
      };
      restore();
      window.addEventListener('load', restore);
      setTimeout(restore, 150);
    })();

    /* ================= Flechas de categorías ================= */
    (function () {
      var list = $('#category-list');
      if (!list) return;
      var nav = list.parentNode, l = $('[data-category-direction="left"]'), r = $('[data-category-direction="right"]');
      var upd = function () {
        var max = list.scrollWidth - list.clientWidth - 2;
        if (l) l.disabled = list.scrollLeft <= 2;
        if (r) r.disabled = list.scrollLeft >= max;
        nav.classList.toggle('can-left', list.scrollLeft > 2);
        nav.classList.toggle('can-right', list.scrollLeft < max);
      };
      on(list, 'scroll', upd);
      window.addEventListener('resize', upd);
      upd(); setTimeout(upd, 300);
    })();

    /* ================= SKU automático al crear ================= */
    (function () {
      var modal = $('#product-modal');
      var form = $('#productForm');
      var sku = form && form.elements.namedItem('sku');
      if (!modal || !sku) return;
      var hint = document.createElement('p');
      hint.className = 'admin-modal-subtitle mt-1';
      hint.hidden = true;
      hint.textContent = 'Se asigna automáticamente. Podés cambiarlo una vez creado el producto.';
      sku.parentNode.appendChild(hint);
      // Último SKU numérico + 1 (1 si todavía no hay productos).
      var siguienteSku = function () {
        var max = 0;
        $$('#product-list > article[data-edit-url]').forEach(function (a) {
          var s = String(a.dataset.sku || '').trim();
          if (/^\d+$/.test(s)) max = Math.max(max, parseInt(s, 10));
        });
        return String(max + 1);
      };
      var aplicar = function (forzar) {
        var crear = modal.dataset.mode !== 'edit';
        sku.readOnly = crear;
        hint.hidden = !crear;
        if (crear && (forzar || !sku.value)) sku.value = siguienteSku();
      };
      on(document, 'click', function (e) {
        if (e.target.closest('[data-on-click="openProductModal"]')) setTimeout(function () { aplicar(true); }, 0);
      });
      aplicar(false);
    })();
  })();
});

/* ---------- Aplicación ---------- */
document.addEventListener('DOMContentLoaded', () => {
  /* ---------- Acciones declaradas en el HTML ----------
     El HTML no lleva código: los botones usan data-on-click="nombre" (+ data-arg)
     y los formularios data-on-submit="nombre". Aquí se resuelve cada nombre. */
  const CLICK_ACTIONS = {
    backdropClose: (el, arg, event) => { if (event.target === el) closeModal(arg); },
    openModal: (el, arg) => openModal(arg),
    closeModal: (el, arg) => closeModal(arg),
    closeAdminModal: (el, arg) => closeAdminModal(arg),
    switchAccount: () => switchAccount(),
    logout: () => logout(),
    confirmSessionUI: (el, arg) => confirmSessionUI(arg),
    authStep: (el, arg) => authStep(arg),
    openUserModal: () => openUserModal(),
    requestDeleteUser: el => requestDeleteUser(el),
    showUserCart: el => showUserCart(el),
    openCategoryModal: (el, arg) => openCategoryModal(arg, el),
    openProductModal: (el, arg) => openProductModal(arg),
    confirmStockSave: () => confirmStockSave(),
    openBannerManager: () => openBannerManager(),
    switchOrderTab: (el, arg) => switchOrderTab(arg),
    exportReport: el => exportReport(el),
    confirmDeleteSuccess: () => confirmDeleteSuccess(),
    openRecoveryModal: (el, arg) => openRecoveryModal(el, arg),
    setRecoveryMode: (el, arg) => setRecoveryMode(arg),
    setRecoveryScope: (el, arg) => setRecoveryScope(arg),
    resetRecoveryMessage: () => resetRecoveryMessage(),
    stepRecoveryDiscount: (el, arg) => stepRecoveryDiscount(Number(arg)),
    recoveryPick: (el, arg) => recoveryPick(arg),
    sendRecovery: () => sendRecovery(),
  };
  const SUBMIT_ACTIONS = { saveUser, submitAuth };
  document.addEventListener('click', event => {
    const el = event.target.closest('[data-on-click]');
    if (el) CLICK_ACTIONS[el.dataset.onClick]?.(el, el.dataset.arg, event);
  });
  document.addEventListener('submit', event => {
    const form = event.target.closest('[data-on-submit]');
    if (form) SUBMIT_ACTIONS[form.dataset.onSubmit]?.(event, form.dataset.arg);
  });

  /* ---------- Vista actual y navegación entre páginas ----------
     Cada vista es una página de Django (panel, usuarios, productos y pedidos). El servidor ya marca
     la pestaña activa, el título y body[data-view]; las URLs de las otras vistas llegan en los
     atributos data-url-* del <body>. */
  const VIEW_NAME = document.body.dataset.view || 'bienvenida';
  const hasView = name => document.getElementById('view-' + name) !== null;
  function goToView(name, accion) {
    const url = document.body.dataset['url' + name.charAt(0).toUpperCase() + name.slice(1)];
    if (!url) return;
    location.href = accion ? url + '?accion=' + encodeURIComponent(accion) : url;
  }

  /* ---------- Bienvenida: feedback de carga en los atajos ---------- */
  document.querySelectorAll('#view-bienvenida button:not([aria-label])').forEach(btn => {
    btn.addEventListener('click', () => {
      const label = btn.querySelector('span:not(.material-symbols-outlined)');
      const text = label.textContent;
      if (text === 'Cargando...') return;
      label.textContent = 'Cargando...';
      setTimeout(() => { label.textContent = text; }, 800);
    });
  });

  let pendingProductStockForm = null;

  function initializeProductManagement() {
    const root = document.getElementById('view-productos');
    if (!root) return;

    const productModal = root.querySelector('#product-modal');
    const productForm = root.querySelector('#productForm');
    const categoryModal = root.querySelector('#category-modal');
    const categoryForm = root.querySelector('#categoryForm');
    const skuField = productForm.elements.namedItem('sku');
    const filterForm = root.querySelector('#productFilters');
    const searchForm = root.querySelector('#productSearchForm');
    const categoryList = root.querySelector('#category-list');
    skuField.addEventListener('input', () => {
      skuField.value = skuField.value.replace(/[^0-9]/g, '');
    });
    function showProductImage(imageUrl) {
      const preview = productForm.querySelector('#productImagePreview');
      const clearButton = productForm.querySelector('#clearProductImage');
      preview.replaceChildren();
      if (imageUrl) {
        const image = document.createElement('img');
        image.alt = 'Vista previa de imagen';
        image.src = imageUrl;
        preview.appendChild(image);
        clearButton.hidden = false;
      } else {
        const icon = document.createElement('span');
        icon.className = 'material-symbols-outlined';
        icon.textContent = 'add_photo_alternate';
        const label = document.createElement('span');
        label.textContent = 'Sin imagen seleccionada';
        preview.append(icon, label);
        clearButton.hidden = true;
      }
    }

    function openProductModal(productId) {
      productForm.reset();
      const product = productId === 'new'
        ? null
        : root.querySelector(`[data-product-id="${CSS.escape(String(productId))}"]`);
      const isRealProduct = Boolean(product);
      productForm.action = isRealProduct ? product.dataset.editUrl : productForm.dataset.createUrl;
      productModal.dataset.mode = isRealProduct ? 'edit' : 'create';
      productForm.querySelector('#productIdInput').value = isRealProduct ? product.dataset.productId : '';
      productModal.querySelector('#productModalTitle').textContent = isRealProduct ? 'Editar producto' : 'Añadir producto';
      productForm.querySelector('#saveProductButton').textContent = isRealProduct ? 'Guardar producto' : 'Guardar producto';

      if (product) {
        productForm.elements.namedItem('sku').value = product.dataset.sku || '';
        productForm.elements.namedItem('nombre').value = product.dataset.name || product.querySelector('h3').textContent.trim();
        const categoryField = productForm.elements.namedItem('categoria');
        categoryField.value = isRealProduct
          ? product.dataset.categoryId
          : [...categoryField.options].find(option => option.textContent.trim() === product.dataset.category)?.value || '';
        productForm.elements.namedItem('precio').value = product.dataset.priceValue || product.dataset.price || '';
        productForm.elements.namedItem('descripcion').value = product.dataset.description || '';
        const stockField = productForm.elements.namedItem('stock');
        if (stockField) stockField.value = product.dataset.stockTotal || '0';
        const status = (product.dataset.status || '').toLocaleLowerCase('es');
        productForm.elements.namedItem('estado').value = status === 'poco stock'
          ? 'Poco Stock'
          : status === 'agotado' ? 'Agotado' : 'En Venta';
      }

      productForm.querySelector('#productImageFile').value = '';
      productForm.querySelector('#clearProductImageFlag').checked = false;
      showProductImage(product?.dataset.imageUrl || '');
      productForm.querySelector('#imagePickerTitle').textContent = isRealProduct && product.dataset.imageUrl
        ? 'Imagen actual del producto'
        : 'Imagen del producto';
      productForm.querySelector('#imagePickerButtonText').textContent = product?.dataset.imageUrl
        ? 'Cambiar imagen'
        : 'Añadir imagen';
      const variantRows = product
        ? [...product.querySelectorAll('[data-product-variant]:not([data-placeholder])')].map(chip => ({
            id: isRealProduct ? (chip.dataset.variantId || '') : '',
            talle: chip.textContent.trim(),
            stock: chip.dataset.variantStock || '0',
            color: chip.dataset.variantColor || '',
          }))
        : null;
      productForm.dispatchEvent(new CustomEvent('mp:load-variants', { detail: { variants: variantRows } }));
      openAdminModal('product-modal');
      productForm.elements.namedItem('nombre').focus();
    }

    function applyProductFilters() {
      const query = searchForm.querySelector('#productSearchInput').value.trim().toLocaleLowerCase('es');
      const selectedStatus = filterForm.elements.namedItem('estado').value;
      const selectedCategory = filterForm.elements.namedItem('categoria').value;
      const selectedCategoryButton = filterForm.querySelector('[data-product-filter="categoria"].selected');
      const selectedCategoryName = selectedCategoryButton?.textContent.trim() || '';
      root.querySelectorAll('#product-list [data-product-id]').forEach(card => {
        const searchable = [
          card.dataset.name,
          card.dataset.sku,
          card.dataset.description,
          card.textContent,
        ].join(' ').toLocaleLowerCase('es');
        const status = (card.dataset.status || '').toLocaleLowerCase('es').replace(/\s+/g, '-');
        const matchesStatus = !selectedStatus || status === selectedStatus;
        const matchesCategory = !selectedCategory || (
          card.dataset.categoryId === selectedCategory || card.dataset.category === selectedCategoryName
        );
        card.hidden = !searchable.includes(query) || !matchesStatus || !matchesCategory;
      });
    }

    function openStockConfirmation(form) {
      pendingProductStockForm = form;
      const description = document.getElementById('confirm-changes-desc');
      description.textContent = `¿Deseas confirmar las modificaciones de stock para ${form.dataset.productName}?`;
      openModal('modal-confirm-changes');
    }

    root.addEventListener('click', event => {
      const filterButton = event.target.closest('[data-product-filter]');
      if (filterButton) {
        const filterName = filterButton.dataset.productFilter;
        const filterValue = filterButton.dataset.value;
        filterForm.querySelector(`[name="${filterName}"]`).value = filterValue;
        searchForm.querySelector(`[name="${filterName}"]`).value = filterValue;
        filterForm.querySelectorAll(`[data-product-filter="${filterName}"]`).forEach(chip => {
          const selected = chip === filterButton;
          chip.classList.toggle('selected', selected);
          chip.setAttribute('aria-pressed', String(selected));
        });
        applyProductFilters();
        return;
      }

      const categoryDirection = event.target.closest('[data-category-direction]');
      if (categoryDirection) {
        const distance = categoryList.clientWidth * 0.8;
        categoryList.scrollBy({
          left: categoryDirection.dataset.categoryDirection === 'left' ? -distance : distance,
          behavior: 'smooth',
        });
        return;
      }

      const variantButton = event.target.closest('[data-product-variant]');
      if (variantButton) {
        const card = variantButton.closest('[data-product-id]');
        card.querySelectorAll('[data-product-variant]').forEach(button => {
          const selected = button === variantButton;
          button.setAttribute('aria-pressed', String(selected));
          button.classList.remove('bg-primary', 'text-on-primary', 'bg-surface-container-lowest', 'text-primary');
          button.classList.remove('hover:bg-secondary-container');
          if (selected) {
            button.classList.add('bg-primary', 'text-on-primary');
          } else {
            button.classList.add('bg-surface-container-lowest', 'text-primary', 'hover:bg-secondary-container');
          }
        });
        const form = card.querySelector('[data-stock-form]');
        form.querySelector('[data-selected-variant]').value = variantButton.dataset.variantId || '';
        const talleInput = form.querySelector('[data-selected-talle]');
        if (talleInput) talleInput.value = variantButton.textContent.trim();
        form.querySelector('[data-selected-stock]').value = variantButton.dataset.variantStock;
        form.querySelector('[data-stock-value]').textContent = variantButton.dataset.variantStock;
        window.mpRefrescarTalles?.(card);
        return;
      }

      const stockStep = event.target.closest('[data-stock-step]');
      if (stockStep) {
        const form = stockStep.closest('[data-stock-form]');
        const chip = form.closest('[data-product-id]').querySelector('[data-product-variant][aria-pressed="true"]');
        if (!chip) return;
        const input = form.querySelector('[data-selected-stock]');
        const delta = Number(stockStep.dataset.stockStep);
        if (delta > 0 && Number(input.value) === 0) {
          const conflicto = window.mpConflictoChip?.(chip);
          if (conflicto) { triggerToast(conflicto); return; }
        }
        const nextStock = Math.max(0, Number(input.value) + delta);
        input.value = String(nextStock);
        form.querySelector('[data-stock-value]').textContent = String(nextStock);
        chip.dataset.variantStock = String(nextStock);
        chip.classList.toggle('is-empty', nextStock === 0);
        chip.title = nextStock === 0 ? 'Sin stock · tocá para cargar' : '';
        window.mpRefrescarTalles?.(form.closest('[data-product-id]'));
        return;
      }

      const saveStock = event.target.closest('[data-save-stock]');
      if (saveStock) {
        openStockConfirmation(saveStock.closest('[data-stock-form]'));
        return;
      }

    });

    // Cada tarjeta arranca con un talle elegido (incluso si tiene 0 de stock) para poder cargar unidades.
    root.querySelectorAll('#product-list [data-product-id]').forEach(card => {
      if (card.querySelector('[data-product-variant][aria-pressed="true"]')) return;
      const first = card.querySelector('[data-product-variant]:not([data-placeholder])') || card.querySelector('[data-product-variant]');
      if (first) first.click();
    });

    root.addEventListener('open-product-editor', event => {
      openProductModal(event.detail.productId);
    });

    searchForm.querySelector('#productSearchInput').addEventListener('input', applyProductFilters);
    searchForm.addEventListener('submit', event => {
      filterForm.elements.namedItem('q').value = searchForm.elements.namedItem('q').value;
      searchForm.elements.namedItem('estado').value = filterForm.elements.namedItem('estado').value;
      searchForm.elements.namedItem('categoria').value = filterForm.elements.namedItem('categoria').value;
    });
    root.querySelector('#resetProductFilters').addEventListener('click', () => {
      if (location.search) {
        location.href = location.pathname;
        return;
      }
      searchForm.querySelector('#productSearchInput').value = '';
      ['q', 'estado', 'categoria'].forEach(name => {
        filterForm.elements.namedItem(name).value = '';
        searchForm.elements.namedItem(name).value = '';
      });
      filterForm.querySelectorAll('[data-product-filter]').forEach(chip => {
        const selected = chip.dataset.value === '';
        chip.classList.toggle('selected', selected);
        chip.setAttribute('aria-pressed', String(selected));
      });
      applyProductFilters();
    });

    productForm.querySelector('#productImageFile').addEventListener('change', event => {
      const file = event.target.files[0];
      if (file) showProductImage(URL.createObjectURL(file));
    });
    productForm.querySelector('#clearProductImage').addEventListener('click', () => {
      productForm.querySelector('#productImageFile').value = '';
      productForm.querySelector('#clearProductImageFlag').checked = true;
      showProductImage('');
    });

    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      closeAdminModal('product-modal');
      closeAdminModal('category-modal');
      closeModal('modal-confirm-changes');
    });

    [productModal, categoryModal].forEach(modal => {
      if (modal.dataset.open !== 'true') return;
      openAdminModal(modal.id);
      if (modal.dataset.mode === 'edit') {
        modal.querySelector('[id$="ModalTitle"]').textContent = modal === productModal ? 'Editar producto' : 'Editar categoría';
      }
    });
    applyProductFilters();
    const message = root.querySelector('#product-message')?.dataset.message;
    if (message) triggerToast(message);
  }
  initializeProductManagement();

  function openProductModal(productId) {
    const root = document.getElementById('view-productos');
    if (!root) return;
    root.dispatchEvent(new CustomEvent('open-product-editor', { detail: { productId } }));
  }

  function openCategoryModal(categoryId, button) {
    const root = document.getElementById('view-productos');
    if (!root) return;
    const categoryForm = root.querySelector('#categoryForm');
    const categoryModal = root.querySelector('#category-modal');
    if (!categoryForm || !categoryModal) return;
    const category = categoryId && categoryId !== 'new'
      ? root.querySelector(`[data-category-id="${CSS.escape(String(categoryId))}"]`)
      : null;
    categoryForm.reset();
    const isRealCategory = Boolean(category);
    categoryForm.action = isRealCategory ? button.dataset.editUrl : categoryForm.dataset.createUrl;
    categoryModal.dataset.mode = isRealCategory ? 'edit' : 'create';
    categoryModal.querySelector('#categoryModalTitle').textContent = isRealCategory ? 'Editar categoría' : 'Nueva categoría';
    categoryForm.querySelector('#categoryNameInput').value = category
      ? button.dataset.name || category.dataset.category || category.querySelector('h3')?.textContent.trim() || ''
      : button?.dataset.name || '';
    openAdminModal('category-modal');
    categoryForm.querySelector('#categoryNameInput').focus();
  }

  function confirmStockSave() {
    if (!pendingProductStockForm) return;
    const form = pendingProductStockForm;
    pendingProductStockForm = null;
    closeModal('modal-confirm-changes');
    form.querySelector('[name="q"]').value = document.getElementById('productSearchInput').value;
    form.querySelector('[name="estado"]').value = document.querySelector('#productFilters [name="estado"]').value;
    form.querySelector('[name="categoria"]').value = document.querySelector('#productFilters [name="categoria"]').value;
    form.requestSubmit();
  }

  function triggerToast(msg) {
    const toast = document.getElementById('toast');
    const icon = toast.querySelector('.material-symbols-outlined');
    toast.classList.remove('bg-error', 'text-on-error');
    toast.classList.add('bg-primary', 'text-on-primary');
    icon.textContent = 'check_circle';
    icon.classList.remove('text-on-error');
    icon.classList.add('text-secondary-fixed');
    document.getElementById('toast-text').innerText = msg;
    toast.classList.remove('opacity-0');
    toast.classList.add('opacity-100');
    setTimeout(() => {
      toast.classList.remove('opacity-100');
      toast.classList.add('opacity-0');
    }, 2400);
  }
  function triggerErrorToast(msg) {
    triggerToast(msg);
    const toast = document.getElementById('toast');
    toast.classList.remove('bg-primary', 'text-on-primary');
    toast.classList.add('bg-error', 'text-on-error');
    const icon = toast.querySelector('.material-symbols-outlined');
    icon.textContent = 'error';
    icon.classList.remove('text-secondary-fixed');
    icon.classList.add('text-on-error');
  }

  /* ---------- Pedidos: pestañas y exportación ---------- */
  const TAB_ON = ['bg-surface-container-lowest', 'text-primary', 'font-bold', 'shadow-sm'];
  const TAB_OFF = ['text-on-surface-variant', 'hover:text-primary'];

  function switchOrderTab(target) {
    const success = target === 'success';
    [['tabSuccess', success], ['tabFailed', !success]].forEach(([id, on]) => {
      const tab = document.getElementById(id);
      TAB_ON.forEach(c => tab.classList.toggle(c, on));
      TAB_OFF.forEach(c => tab.classList.toggle(c, !on));
    });
    [['sectionSuccess', success], ['sectionFailed', !success]].forEach(([id, on]) => {
      const section = document.getElementById(id);
      section.classList.toggle('hidden', !on);
      section.classList.toggle('flex', on);
    });
    /* Cada pestaña tiene sus propios filtros */
    const fs = document.getElementById('filtersSuccess'), ff = document.getElementById('failedFilters');
    if (fs) fs.classList.toggle('hidden', !success);
    if (ff) { ff.classList.toggle('hidden', success); ff.classList.toggle('flex', !success); }
    const search = document.getElementById('orderSearchInput');
    if (search) search.placeholder = success ? 'Buscar por código, cliente o prenda...' : 'Buscar por código, cliente o artículo...';
  }

  function exportReport(btn) {
    btn.innerHTML = '<span class="material-symbols-outlined text-sm animate-spin">sync</span> Generando...';
    setTimeout(() => {
      btn.innerHTML = 'Descargar Reporte';
      closeModal('exportModal');
    }, 900);
  }

  /* ---------- Estado compartido y utilidades (modales, escape de HTML) ---------- */
  const adminPendingDelete = { current: null };

  function adminEscape(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  }
  function closeAdminModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('is-open'); modal.setAttribute('aria-hidden','true');
  }
  function openAdminModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('is-open'); modal.setAttribute('aria-hidden','false');
  }
  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    if (modal.classList.contains('admin-modal')) { closeAdminModal(id); return; }
    modal.classList.add('hidden'); modal.classList.remove('flex');
  }
  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    if (modal.classList.contains('admin-modal')) { openAdminModal(id); return; }
    modal.classList.remove('hidden'); modal.classList.add('flex');
  }

  /* ---------- Animación de botones ---------- */
  /* Animaciones: no se toca ningún botón que ya declare transición o animación. */
  function addMotionOnlyToButtons(root = document) {
    root.querySelectorAll('button').forEach(btn => {
      const classes = [...btn.classList];
      const hasOwnMotion = classes.some(c => c.startsWith('transition') || c.startsWith('animate-') || c.startsWith('active:scale') || c.startsWith('hover:scale') || c.startsWith('hover:translate') || c.startsWith('active:translate') || c.startsWith('hover:shadow') || c === 'button-motion-added') || Boolean(btn.style.transition || btn.style.animation || btn.style.transform);
      if (!hasOwnMotion) btn.classList.add('button-motion-added');
    });
  }
  addMotionOnlyToButtons();
  new MutationObserver(records => records.forEach(r => r.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches?.('button')) addMotionOnlyToButtons(n.parentElement || document); else addMotionOnlyToButtons(n); } }))).observe(document.body, {childList:true,subtree:true});

  /* ---------- Cuenta de administrador ---------- */
  function switchAccount(){closeModal('admin-account-modal');openAuthModal();}
  function openAuthModal() {
    document.querySelectorAll('#auth-modal form').forEach(f => f.reset());
    authStep('choose');
    openAdminModal('auth-modal');
  }
  function authStep(name) {
    document.querySelectorAll('#auth-modal [data-auth-step]').forEach(el => el.classList.toggle('is-active', el.dataset.authStep === name));
    document.querySelector('#auth-modal .auth-card').scrollTop = 0;
  }
  async function submitAuth(event, kind) {
    event.preventDefault();
    const form = event.target;
    const payload = {
      username: form.elements.namedItem('name')?.value.trim() || '',
      email: form.elements.namedItem('email')?.value.trim() || '',
      password: form.elements.namedItem('password')?.value || '',
    };
    let url = kind === 'admin' ? '/administrador/login/' : '/cliente/login/';
    if (kind === 'crear') {
      if (payload.password !== (form.elements.namedItem('repeat')?.value || '')) {
        triggerToast('Las contraseñas no coinciden');
        return;
      }
      payload.password2 = form.elements.namedItem('repeat')?.value || '';
      url = '/cliente/registro/';
    }
    try {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRFToken': getCsrfToken(),
        },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No se pudo completar la operación.');
      if (result.redirect_url) {
        window.location.href = result.redirect_url;
        return;
      }
      closeAdminModal('auth-modal');
      triggerToast(result.message || 'Cuenta creada correctamente.');
    } catch (error) {
      triggerToast(error.message);
    }
  }
  function logout(){closeModal('admin-account-modal');openAdminModal('logout-confirm-modal');}
  async function confirmSessionUI(id) {
    closeAdminModal(id);
    try {
      const response = await fetch('/administrador/logout/', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'X-CSRFToken': getCsrfToken()},
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No se pudo cerrar la sesión.');
      window.location.href = result.redirect_url;
    } catch (error) {
      triggerToast(error.message);
    }
  }

  /* ---------- Usuarios ---------- */
  function openUserModal() {
    document.getElementById('userForm').reset();
    const error = document.getElementById('userFormError');
    error.hidden = true;
    error.textContent = '';
    openAdminModal('user-modal');
    setTimeout(() => document.getElementById('userName')?.focus(), 40);
  }
  function getCsrfToken() {
    return document.querySelector('#csrf-token-form [name="csrfmiddlewaretoken"]')?.value || '';
  }
  async function postAdminForm(url, formData) {
    const response = await fetch(url, {
      method: 'POST',
      body: formData,
      credentials: 'same-origin',
      headers: {
        'Accept': 'application/json',
        'X-CSRFToken': getCsrfToken(),
      },
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `La solicitud falló (${response.status}).`);
    return result;
  }
  function getUserCards() { return [...document.querySelectorAll('#userList [data-user-card]')]; }
  function applyUserFilters() {
    const selected = document.querySelector('.filter-chip.is-selected')?.dataset.userFilter || 'all';
    const q = (document.getElementById('userSearchInput')?.value || '').trim().toLocaleLowerCase('es');
    getUserCards().forEach(card => {
      const status = card.dataset.userStatus || 'active';
      const cart = card.dataset.userCart === 'true';
      const statusPass = selected === 'all' || (selected === 'active' && status === 'active') || (selected === 'inactive' && status === 'inactive') || (selected === 'cart' && cart);
      const name = card.querySelector('.font-headline-sm')?.textContent || '';
      const email = card.dataset.userEmail || '';
      const id = card.dataset.userId || '';
      const searchableFields = [name, email, id].map(value => value.toLocaleLowerCase('es'));
      const searchPass = q.length === 1
        ? [
            ...name.toLocaleLowerCase('es').split(/\s+/),
            ...email.split('@')[0].toLocaleLowerCase('es').split(/[._+-]/),
            id.toLocaleLowerCase('es'),
          ].some(value => value.startsWith(q))
        : searchableFields.some(value => value.includes(q));
      card.style.display = statusPass && searchPass ? '' : 'none';
    });
    document.querySelectorAll('.filter-chip').forEach(chip => {
      const on = chip.dataset.userFilter === selected;
      chip.classList.toggle('is-selected', on);
      chip.setAttribute('aria-pressed', String(on));
    });
  }
  document.querySelectorAll('.filter-chip[data-user-filter]').forEach(chip => {
    chip.addEventListener('click', () => { document.querySelectorAll('.filter-chip[data-user-filter]').forEach(c => c.classList.remove('is-selected')); chip.classList.add('is-selected'); applyUserFilters(); });
  });
  document.getElementById('userSearchInput')?.addEventListener('input', applyUserFilters);
  function requestDeleteUser(button) {
    const card = button.closest('[data-user-card]');
    if (!card) return;
    if (!button.dataset.userDeleteUrl) {
      triggerErrorToast('No se pudo determinar la acción para eliminar este usuario.');
      return;
    }
    const name = card.querySelector('.font-headline-sm')?.textContent || 'usuario';
    adminPendingDelete.current = {
      kind:'user',
      element:card,
      name,
      deleteUrl:button.dataset.userDeleteUrl,
    };
    document.getElementById('userDeleteLabel').innerHTML = `¿Confirmás que querés eliminar al usuario <strong class="text-primary">${adminEscape(name)}</strong>?`;
    openModal('user-delete-confirm-modal');
  }

  function buildUserCard(user) {
    const card = document.createElement('div');
    const initials = user.name.split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase();
    const deleteUrl = document.body.dataset.urlUserDeleteTemplate.replace('/0/', `/${encodeURIComponent(user.id)}/`);
    card.className = 'flex flex-col p-space-md rounded-2xl bg-surface-container-lowest shadow-sm transition-all';
    card.dataset.userCard = '';
    card.dataset.userId = user.id;
    card.dataset.userEmail = user.email;
    card.dataset.userStatus = 'inactive';
    card.dataset.userCart = 'false';
    card.innerHTML = `<div class="flex items-start justify-between"><div class="flex items-center gap-3"><div class="w-12 h-12 rounded-full bg-[#f7dce6] text-[#884563] flex items-center justify-center font-bold">${adminEscape(initials)}</div><div class="flex flex-col min-w-0"><div class="flex items-center gap-1.5"><span class="font-headline-sm text-headline-sm text-primary font-bold truncate">${adminEscape(user.name)}</span><span class="font-label-sm text-label-sm text-on-surface-variant font-mono">#${adminEscape(user.id)}</span></div><span class="font-body-sm text-body-sm text-on-surface-variant truncate">${adminEscape(user.email)}</span><span class="font-body-sm text-body-sm text-outline mt-0.5">Registrada: hoy</span></div></div><button type="button" aria-label="Eliminar usuario ${adminEscape(user.name)}" class="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-error hover:bg-error-container transition-all" data-on-click="requestDeleteUser" data-user-delete-url="${adminEscape(deleteUrl)}"><span class="material-symbols-outlined text-lg">delete</span></button></div><div class="mt-space-md p-space-sm rounded-xl bg-surface-container-low flex items-center justify-between"><div class="flex items-center gap-2 text-outline"><span class="material-symbols-outlined text-sm">remove_shopping_cart</span><span class="font-body-sm text-body-sm">Sin artículos en carrito</span></div></div>`;
    return card;
  }
  async function saveUser(event) {
   event.preventDefault();
   const name=document.getElementById('userName').value.trim(), email=document.getElementById('userEmail').value.trim();
   const pass=document.getElementById('userPassword').value, confPass=document.getElementById('userConfirmPassword').value;
   const error = document.getElementById('userFormError');
   error.hidden = true;
   error.textContent = '';
   if(!name||!email||!pass||!confPass) { error.textContent='Completá todos los campos obligatorios.'; error.hidden=false; return; }
   if(pass !== confPass) { error.textContent='Las contraseñas no coinciden.'; error.hidden=false; return; }
   try {
     const result = await postAdminForm(event.target.action, new FormData(event.target));
     const card = buildUserCard(result);
     document.getElementById('userList').prepend(card);
     redesignCart(card);
     closeAdminModal('user-modal');
     applyUserFilters();
     triggerToast('Usuario guardado correctamente');
   } catch (requestError) {
     error.textContent = requestError.message;
     error.hidden = false;
   }
  }

  /* Carritos en tarjetas consistentes: sin subrayados, productos separados y precios legibles. */
  function redesignCart(card){
   if(card.dataset.cartRedesigned)return;card.dataset.cartRedesigned='yes';
   const cartBlock=[...card.querySelectorAll('div.mt-space-md')].find(n=>/Carrito|producto guardado|Sin artículos/i.test(n.textContent) && !n.querySelector('[data-user-card]'));
   if(!cartBlock)return;
   const label=cartBlock.textContent;
   const hasCart=card.dataset.userCart==='true'&&!/Sin artículos en carrito/i.test(label);
   if(!hasCart){cartBlock.className='cart-summary';cartBlock.innerHTML='<div class="cart-head"><div class="flex gap-2 items-center"><div class="cart-icon"><span class="material-symbols-outlined">remove_shopping_cart</span></div><div><strong class="text-sm text-[#76405c]">Carrito vacío</strong><p class="text-xs text-[#987287]">No hay productos en este carrito</p></div></div></div>';return;}
   const items=[];
   cartBlock.querySelectorAll('.bg-surface-container-lowest').forEach(row=>{
    const texts=[...row.querySelectorAll('span')].map(e=>e.textContent.trim()).filter(Boolean);
    if(texts.length>=2)items.push({name:texts[texts.length-2],price:texts[texts.length-1]});
   });
   if(!items.length){const match=label.match(/([^\n]+)\s*\((\$[^)]+)\)/);if(match)items.push({name:match[1].trim(),price:match[2]});}
   card.dataset.cartDetails=JSON.stringify(items);
   cartBlock.className='cart-summary';cartBlock.innerHTML=`<div class="cart-head"><div class="flex gap-2 items-center"><div class="cart-icon"><span class="material-symbols-outlined">shopping_bag</span></div><div><strong class="text-sm text-[#76405c]">Carrito con productos</strong><p class="text-xs text-[#987287]">${items.length||1} artículo(s) registrado(s)</p></div></div><button type="button" class="cart-open" data-on-click="showUserCart">Ver carrito</button></div>${items.map(i=>`<div class="cart-row"><span>${adminEscape(i.name)}</span><b>${adminEscape(i.price)}</b></div>`).join('')}`;
  }
  document.querySelectorAll('#userList [data-user-card]').forEach(redesignCart);
  function showUserCart(button){
   const card=button.closest('[data-user-card]'),name=card?.querySelector('.font-headline-sm')?.textContent||'Usuario';
   let items=[];try{items=JSON.parse(card?.dataset.cartDetails||'[]')}catch(e){}
   const content=items.length?items.map(i=>`<div class="cart-modal-item"><div class="cart-icon"><span class="material-symbols-outlined">styler</span></div><div class="cart-modal-info"><strong>${adminEscape(i.name)}</strong><p class="cart-modal-note">Producto en el carrito</p></div><b>${adminEscape(i.price)}</b></div>`).join(''):'<div class="admin-empty">Este carrito no tiene artículos detallados para mostrar.</div>';
   showAdminInfo('Carrito de compra',name,content,[{label:'Cerrar',action:()=>closeAdminModal('order-action-modal')}]);
  }

  /* ---------- Confirmación de borrado (usuarios, categorías y productos) ---------- */
  async function confirmDeleteSuccess() {
    const pending = adminPendingDelete.current;
    if (pending?.kind === 'user' && pending.element?.isConnected) {
      try {
        await postAdminForm(pending.deleteUrl, new FormData());
      } catch (requestError) {
        triggerErrorToast(requestError.message);
        return;
      }
      pending.element.remove();
      applyUserFilters();
      closeModal('user-delete-confirm-modal');
      triggerToast('Usuario eliminado correctamente');
    }
    adminPendingDelete.current = null;
  }

  /* ---------- Pedidos: filtros, búsqueda y acciones ---------- */
  function initializeOrderDates() {
    const success = document.getElementById('sectionSuccess');
    if (!success) return;
    [...success.querySelectorAll('[data-order-card]')].forEach(card => {
      const text = card.textContent;
      const dt = text.match(/\b(Hoy|Ayer),?\s*(\d{1,2}):(\d{2})/i);
      if (dt && !card.dataset.orderTimestamp) {
        const date = new Date(); if (dt[1].toLowerCase() === 'ayer') date.setDate(date.getDate()-1);
        date.setHours(Number(dt[2]),Number(dt[3]),0,0);
        card.dataset.orderDate = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
        card.dataset.orderTimestamp = String(date.getTime());
      }
      const status = text.match(/\b(Enviado|Preparando|Entregado)\b/i);
      if (status) card.dataset.orderStatus = status[1].toLowerCase();
    });
  }
  function getOrderCards() { return [...document.querySelectorAll('#sectionSuccess [data-order-card]')]; }
  function applyOrderFilters() {
    initializeOrderDates();
    const status = document.getElementById('orderStatusFilter')?.value || 'all';
    document.querySelectorAll('[data-order-status-chip]').forEach(chip => { const on = chip.dataset.orderStatusChip === status; chip.classList.toggle('selected', on); chip.setAttribute('aria-pressed', String(on)); });
    const sort = document.getElementById('orderSortFilter')?.value || 'newest';
    const chosenDate = document.getElementById('orderDateFilter')?.value || '';
    const query = (document.getElementById('orderSearchInput')?.value || '').trim().toLocaleLowerCase('es');
    const cards = getOrderCards();
    cards.sort((a,b) => {
      const diff = (Number(a.dataset.orderTimestamp)||0) - (Number(b.dataset.orderTimestamp)||0);
      return sort === 'oldest' ? diff : -diff;
    }).forEach(card => document.getElementById('sectionSuccess').appendChild(card));
    let count = 0;
    cards.forEach(card => {
      const s = card.dataset.orderStatus || '';
      const statusOk = status === 'all' || s === status;
      const dateOk = sort !== 'date' || !chosenDate || card.dataset.orderDate === chosenDate;
      const searchOk = card.textContent.toLocaleLowerCase('es').includes(query);
      const ok = statusOk && dateOk && searchOk;
      card.style.display = ok ? 'flex' : 'none'; if(ok) count++;
    });
    const wrap = document.getElementById('orderDateFieldWrap');
    if (wrap) { wrap.classList.toggle('hidden', sort !== 'date'); wrap.classList.toggle('flex', sort === 'date'); }
    const summary = document.getElementById('orderSortSummary');
    if (summary) summary.textContent = sort === 'oldest' ? 'Mostrando los más antiguos' : sort === 'date' ? (chosenDate ? `Fecha: ${chosenDate}` : 'Elegí una fecha') : 'Mostrando las más recientes';
    let empty = document.getElementById('ordersEmptyState');
    if (!empty) { empty = document.createElement('div'); empty.id='ordersEmptyState'; empty.className='admin-empty'; empty.textContent='No hay pedidos que coincidan con esos filtros.'; document.getElementById('sectionSuccess')?.appendChild(empty); }
    empty.style.display = count ? 'none' : 'block';
  }
  document.getElementById('orderStatusFilter')?.addEventListener('change', applyOrderFilters);
  document.getElementById('orderSortFilter')?.addEventListener('change', applyOrderFilters);
  document.getElementById('orderDateFilter')?.addEventListener('change', applyOrderFilters);
  document.getElementById('orderSearchInput')?.addEventListener('input', () => {
    const query = (document.getElementById('orderSearchInput').value || '').trim().toLocaleLowerCase('es');
    applyFailedFilters();
    applyOrderFilters();
  });
  document.getElementById('resetOrderFilters')?.addEventListener('click', () => {
    document.getElementById('orderStatusFilter').value = 'all'; document.getElementById('orderDateFilter').value = ''; document.getElementById('orderSearchInput').value = '';
    applyFailedFilters();
    const sort = document.getElementById('orderSortFilter'); sort.value = 'newest';
    sort.dispatchEvent(new Event('change')); /* actualiza el texto del selector y reaplica los filtros */
  });
  /* ---------- Pedidos no concretados: filtros propios ---------- */
  const failedFilterState = { type: 'all', sort: 'newest' };
  function getFailedCards() { return [...document.querySelectorAll('#sectionFailed [data-failed-card]')]; }
  function getFailedTimestamp(card) {
    if (card.dataset.failedTimestamp) return Number(card.dataset.failedTimestamp);
    const dt = card.textContent.match(/\b(Hoy|Ayer),?\s*(\d{1,2}):(\d{2})/i);
    let ts = 0;
    if (dt) { const d = new Date(); if (dt[1].toLowerCase() === 'ayer') d.setDate(d.getDate()-1); d.setHours(Number(dt[2]), Number(dt[3]), 0, 0); ts = d.getTime(); }
    card.dataset.failedTimestamp = String(ts);
    return ts;
  }
  function applyFailedFilters() {
    const section = document.getElementById('sectionFailed');
    if (!section) return;
    const { type, sort } = failedFilterState;
    const query = (document.getElementById('orderSearchInput')?.value || '').trim().toLocaleLowerCase('es');
    document.querySelectorAll('[data-failed-type-chip]').forEach(chip => { const on = chip.dataset.failedTypeChip === type; chip.classList.toggle('selected', on); chip.setAttribute('aria-pressed', String(on)); });
    document.querySelectorAll('[data-failed-sort-chip]').forEach(chip => { const on = chip.dataset.failedSortChip === sort; chip.classList.toggle('selected', on); chip.setAttribute('aria-pressed', String(on)); });
    const cards = getFailedCards();
    cards.sort((a, b) => {
      if (sort === 'value') return (Number(b.dataset.failedValue) || 0) - (Number(a.dataset.failedValue) || 0);
      const diff = getFailedTimestamp(a) - getFailedTimestamp(b);
      return sort === 'oldest' ? diff : -diff;
    }).forEach(card => section.appendChild(card));
    let count = 0;
    cards.forEach(card => {
      const ok = (type === 'all' || card.dataset.failedType === type) && card.textContent.toLocaleLowerCase('es').includes(query);
      card.style.display = ok ? 'flex' : 'none'; if (ok) count++;
    });
    let empty = document.getElementById('failedEmptyState');
    if (!empty) { empty = document.createElement('div'); empty.id = 'failedEmptyState'; empty.className = 'admin-empty'; empty.textContent = 'No hay pedidos no concretados que coincidan con esos filtros.'; section.appendChild(empty); }
    section.appendChild(empty);
    empty.style.display = count ? 'none' : 'block';
  }
  document.querySelectorAll('[data-failed-type-chip]').forEach(chip => chip.addEventListener('click', () => { failedFilterState.type = chip.dataset.failedTypeChip; applyFailedFilters(); }));
  document.querySelectorAll('[data-failed-sort-chip]').forEach(chip => chip.addEventListener('click', () => { failedFilterState.sort = chip.dataset.failedSortChip; applyFailedFilters(); }));
  document.getElementById('resetFailedFilters')?.addEventListener('click', () => {
    failedFilterState.type = 'all'; failedFilterState.sort = 'newest';
    const search = document.getElementById('orderSearchInput'); if (search) search.value = '';
    applyFailedFilters(); applyOrderFilters();
  });
  function getOrderStatus(card) { return card?.dataset.orderStatus || 'sin estado'; }
  function getOrderInfo(card) {
    const name = card?.querySelector('.font-headline-sm')?.textContent.trim() || 'Cliente';
    const code = card?.querySelector('.font-mono')?.textContent.trim() || 'Pedido';
    const totalEls = card ? [...card.querySelectorAll('.font-headline-sm')] : [];
    const total = totalEls.length ? totalEls[totalEls.length-1].textContent.trim() : 'No indicado';
    const date = card?.querySelector('.font-mono')?.parentElement?.textContent.replace(code,'').replace(/[•·]/g,'').trim() || 'Fecha no disponible';
    return {name, code, total, date, status:getOrderStatus(card)};
  }
  function showAdminInfo(title, subtitle, bodyHtml, buttons = []) {
    document.getElementById('orderActionTitle').textContent = title;
    document.getElementById('orderActionSubtitle').textContent = subtitle || '';
    document.getElementById('orderActionBody').innerHTML = bodyHtml;
    const buttonWrap = document.getElementById('orderActionButtons'); buttonWrap.innerHTML='';
    buttons.forEach(config => {
      const b = document.createElement('button'); b.type='button'; b.className = config.primary ? 'admin-btn-primary flex-1' : 'admin-btn-secondary flex-1'; b.textContent=config.label; b.addEventListener('click', config.action); buttonWrap.appendChild(b);
    });
    openAdminModal('order-action-modal');
  }
  function makeRemito(card) {
    const info=getOrderInfo(card);
    const itemLines=[...card.querySelectorAll('[class~="bg-surface-container-low/70"] .font-label-md')].map(x=>x.textContent.trim()).filter(Boolean);
    const orderItems=[...card.querySelectorAll('[class~="bg-surface-container-low/70"]')].map(x=>x.innerText.trim()).join('\n');
    const documentHtml=`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Remito ${adminEscape(info.code)}</title><style>body{font-family:Arial,sans-serif;color:#402631;margin:40px}h1{color:#a65378}table{border-collapse:collapse;width:100%;margin-top:20px}td,th{border:1px solid #e5c6d3;padding:10px;text-align:left}footer{margin-top:28px;color:#8b6977;font-size:12px}</style></head><body onload="window.print()"><h1>Moon Shop · Remito</h1><p><b>Pedido:</b> ${adminEscape(info.code)}</p><p><b>Cliente:</b> ${adminEscape(info.name)}</p><p><b>Estado:</b> ${adminEscape(info.status)}</p><p><b>Fecha:</b> ${adminEscape(info.date)}</p><h2>Detalle de artículos</h2><pre>${adminEscape(orderItems || itemLines.join('\n') || 'Ver artículos del pedido en la consola.')}</pre><h2>Total: ${adminEscape(info.total)}</h2><footer>Documento generado desde la consola de administración de Moon Shop.</footer></body></html>`;
    const blob = new Blob([documentHtml], {type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=`remito-${info.code.replace(/[^a-z0-9_-]/gi,'-')}.html`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000);
    triggerToast('Remito descargado');
  }
  async function updateOrderStatus(card, nextStatus) {
    if (!card?.dataset.orderStatusUrl) return false;
    const formData = new FormData();
    formData.set('estado', nextStatus.toLowerCase());
    try {
      const result = await postAdminForm(card.dataset.orderStatusUrl, formData);
      card.dataset.orderStatus = result.estado;
      const badges=[...card.querySelectorAll('span.rounded-full')];
      const badge=badges.find(b => /Enviado|Preparando|Pendiente|Entregado/i.test(b.textContent));
      if (badge) {
        const icons={enviado:'local_shipping',pendiente:'inventory_2',entregado:'done_all'};
        const colors={enviado:['bg-[#ecfdf5]','text-[#065f46]'],pendiente:['bg-[#fffbeb]','text-[#92400e]'],entregado:['bg-[#f0eaff]','text-[#65449b]']};
        badge.className='px-2.5 py-1 rounded-full font-label-sm text-label-sm font-semibold flex items-center gap-1 '+(colors[result.estado]||[]).join(' ');
        badge.innerHTML=`<span class="material-symbols-outlined text-xs">${icons[result.estado]||'info'}</span>${adminEscape(result.estado_display)}`;
      }
      if (result.estado === 'enviado') {
        const dispatch=[...card.querySelectorAll('button')].find(b=>/Despachar/i.test(b.textContent));
        if (dispatch) dispatch.innerHTML='<span class="material-symbols-outlined text-base">receipt_long</span><span>Remito</span>';
      }
      applyOrderFilters();
      triggerToast(`Pedido actualizado: ${result.estado_display}`);
      return true;
    } catch (error) {
      triggerErrorToast(error.message);
      return false;
    }
  }
  function openOrderDetails(card) {
    const info=getOrderInfo(card);
    const details=card.querySelector('[class~="bg-surface-container-low/70"]')?.innerText.trim() || 'No hay detalle de artículos disponible.';
    const bodyHtml = document.getElementById('orderDetailContentTemplate').innerHTML
      .replace('__ORDER_STATUS__', adminEscape(info.status))
      .replace('__ORDER_DATE__', adminEscape(info.date))
      .replace('__ORDER_TOTAL__', adminEscape(info.total))
      .replace('__ORDER_DETAILS__', adminEscape(details));
    showAdminInfo('Detalle del pedido', `${info.code} · ${info.name}`, bodyHtml, [
      {label:'Cerrar', action:()=>closeAdminModal('order-action-modal')},
      ...(info.status.toLowerCase()==='enviado' ? [{label:'Marcar entregado',primary:true,action:async()=>{if(await updateOrderStatus(card,'Entregado'))closeAdminModal('order-action-modal');}}] : [])
    ]);
  }
  function openInvoiceTracking(card) {
    const info=getOrderInfo(card); const status=info.status.toLowerCase();
    const hasBeenDispatched = ['enviado','entregado'].includes(status);
    const invoiceHtml = document.getElementById('invoiceTrackingContentTemplate').innerHTML
      .replace('__INVOICE_CODE__', adminEscape(info.code.replace('#PED','FAC')))
      .replace('__INVOICE_CLIENT__', adminEscape(info.name))
      .replace('__INVOICE_TOTAL__', adminEscape(info.total))
      .replace('__INVOICE_STATUS__', adminEscape(info.status))
      .replace('__PREPARATION_STATUS__', hasBeenDispatched ? '✓' : '○')
      .replace('__DISPATCH_STATUS__', hasBeenDispatched ? '✓' : '○')
      .replace('__DELIVERY_STATUS__', status==='entregado' ? '✓' : '○');
    showAdminInfo('Factura y seguimiento', `${info.code} · ${info.name}`, invoiceHtml, [
      {label:'Descargar factura',primary:true,action:()=>downloadInvoice(card)},
      ...(status==='enviado' ? [{label:'Marcar entregado',primary:false,action:async()=>{if(await updateOrderStatus(card,'Entregado'))closeAdminModal('order-action-modal');}}] : []),
      {label:'Cerrar',action:()=>closeAdminModal('order-action-modal')}
    ]);
  }
  function downloadInvoice(card) {
    const info=getOrderInfo(card);
    const blob=new Blob([`MOON SHOP - FACTURA\nFactura: ${info.code.replace('#PED','FAC')}\nPedido: ${info.code}\nCliente: ${info.name}\nEstado: ${info.status}\nFecha: ${info.date}\nTotal: ${info.total}\n`],{type:'text/plain;charset=utf-8'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`factura-${info.code.replace(/[^a-z0-9_-]/gi,'-')}.txt`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);triggerToast('Factura descargada');
  }
  document.querySelectorAll('#sectionSuccess [data-order-card] button').forEach(button => {
    button.addEventListener('click', event => {
      const card=button.closest('[data-order-card]'); if(!card) return;
      const label=button.textContent.toLocaleLowerCase('es');
      if(label.includes('ver detalle')) { event.preventDefault(); openOrderDetails(card); }
      else if(label.includes('remito')) { event.preventDefault(); makeRemito(card); }
      else if(label.includes('despachar')) { event.preventDefault(); updateOrderStatus(card,'Enviado'); }
      else if(label.includes('factura') || label.includes('seguimiento')) { event.preventDefault(); openInvoiceTracking(card); }
    });
  });

  // El estado del pedido se cambia directamente con píldoras horizontales.
  document.querySelectorAll('[data-order-status-chip]').forEach(chip=>chip.addEventListener('click',()=>{
   document.getElementById('orderStatusFilter').value=chip.dataset.orderStatusChip;
   applyOrderFilters();
  }));

  /* ---------- Pedidos no concretados: recordatorio o descuento de recuperación ---------- */
  const RECOVERY_DEFAULT_DISCOUNT = 10;
  const recovery = { mode: 'recordatorio', scope: 'all', name: '' };
  const recoveryMessage = name => `Hola ${name}, vimos que dejaste tu compra sin terminar. Tus prendas siguen esperándote: ¿querés completar tu pedido? Si necesitás ayuda con talles o tenés alguna duda, escribinos y te asesoramos.`;
  const recoveryModal = document.getElementById('recovery-modal');

  function openRecoveryModal(button, mode) {
    recovery.name = button.dataset.recoveryName || getOrderInfo(button.closest('.bg-surface-container-lowest')).name;
    document.getElementById('recoverySubtitle').textContent = `Para ${recovery.name}. Elegí si querés enviar un recordatorio o un descuento.`;
    document.getElementById('recoveryMessage').value = recoveryMessage(recovery.name);
    document.getElementById('recoveryDiscount').value = RECOVERY_DEFAULT_DISCOUNT;
    renderRecoveryPicker();
    setRecoveryScope('all');
    setRecoveryMode(mode === 'descuento' ? 'descuento' : 'recordatorio');
    updateRecoveryCount();
    openAdminModal('recovery-modal');
  }
  function toggleRecoveryTabs(selector, activeValue, attr) {
    recoveryModal.querySelectorAll(selector).forEach(tab => {
      const on = tab.dataset[attr] === activeValue;
      TAB_ON.forEach(c => tab.classList.toggle(c, on));
      TAB_OFF.forEach(c => tab.classList.toggle(c, !on));
    });
  }
  function setRecoveryMode(mode) {
    recovery.mode = mode;
    toggleRecoveryTabs('[data-recovery-mode]', mode, 'recoveryMode');
    recoveryModal.querySelectorAll('[data-recovery-panel]').forEach(panel => {
      const on = panel.dataset.recoveryPanel === mode;
      panel.classList.toggle('hidden', !on); panel.classList.toggle('flex', on);
    });
    document.getElementById('recoverySend').textContent = mode === 'descuento' ? 'Enviar descuento' : 'Enviar recordatorio';
  }
  function setRecoveryScope(scope) {
    recovery.scope = scope;
    toggleRecoveryTabs('[data-recovery-scope]', scope, 'recoveryScope');
    const wrap = document.getElementById('recoveryPickerWrap');
    wrap.classList.toggle('hidden', scope !== 'custom'); wrap.classList.toggle('flex', scope === 'custom');
  }
  function resetRecoveryMessage() {
    document.getElementById('recoveryMessage').value = recoveryMessage(recovery.name);
    updateRecoveryCount();
  }
  function stepRecoveryDiscount(delta) {
    const input = document.getElementById('recoveryDiscount');
    const current = Number.parseInt(input.value, 10);
    input.value = Math.min(100, Math.max(1, (Number.isNaN(current) ? RECOVERY_DEFAULT_DISCOUNT : current) + delta));
  }
  /* Mismo selector agrupado por categoría que usan los banners: marcar la categoría incluye todos sus productos. */
  function renderRecoveryPicker() {
    const groups = {};
    getCatalogProducts().forEach(p => (groups[p.category] ||= []).push(p));
    document.getElementById('recoveryPicker').innerHTML = Object.entries(groups).map(([cat, prods], gi) => `<div class="banner-group"><label class="banner-group-head"><input data-r-group-toggle="${gi}" type="checkbox"><span>${adminEscape(cat)}</span><small>${prods.length}</small></label>${prods.map(p => `<label class="banner-prod"><input data-r-group="${gi}" type="checkbox" value="${adminEscape(p.id)}"><span>${adminEscape(p.name)}</span><small>#${adminEscape(p.id)}</small></label>`).join('')}</div>`).join('') || '<div class="admin-empty">No hay productos en el catálogo.</div>';
  }
  function syncRecoveryPicker() {
    const picker = document.getElementById('recoveryPicker');
    picker.querySelectorAll('[data-r-group-toggle]').forEach(toggle => {
      const boxes = [...picker.querySelectorAll(`[data-r-group="${toggle.dataset.rGroupToggle}"]`)];
      const checked = boxes.filter(b => b.checked).length;
      toggle.checked = checked === boxes.length; toggle.indeterminate = checked > 0 && checked < boxes.length;
    });
    const total = picker.querySelectorAll('[data-r-group]:checked').length;
    document.getElementById('recoveryPickCount').textContent = total === 1 ? '1 seleccionado' : total + ' seleccionados';
  }
  function recoveryPick(which) {
    document.querySelectorAll('#recoveryPicker input').forEach(b => { b.checked = which === 'all'; });
    syncRecoveryPicker();
  }
  function updateRecoveryCount() {
    const area = document.getElementById('recoveryMessage');
    document.getElementById('recoveryMessageCount').textContent = `${area.value.length}/${area.maxLength} caracteres`;
    syncRecoveryPicker();
  }
  recoveryModal?.addEventListener('input', event => { if (event.target.id === 'recoveryMessage') updateRecoveryCount(); });
  recoveryModal?.addEventListener('change', event => {
    const t = event.target;
    if (t.id === 'recoveryDiscount') {
      const value = Number.parseInt(t.value, 10);
      t.value = Number.isNaN(value) ? RECOVERY_DEFAULT_DISCOUNT : Math.min(100, Math.max(1, value));
    }
    if (t.dataset.rGroupToggle !== undefined) document.querySelectorAll(`#recoveryPicker [data-r-group="${t.dataset.rGroupToggle}"]`).forEach(b => { b.checked = t.checked; });
    if (t.dataset.rGroupToggle !== undefined || t.dataset.rGroup !== undefined) syncRecoveryPicker();
  });
  function sendRecovery() {
    if (recovery.mode === 'recordatorio') {
      if (!document.getElementById('recoveryMessage').value.trim()) return triggerToast('Escribí un mensaje para enviar el recordatorio');
      closeAdminModal('recovery-modal');
      return triggerToast(`Recordatorio enviado a ${recovery.name}`);
    }
    const percent = Number(document.getElementById('recoveryDiscount').value);
    if (!(Number.isInteger(percent) && percent >= 1 && percent <= 100)) return triggerToast('El descuento debe ser un entero entre 1 y 100');
    if (recovery.scope === 'custom' && !document.querySelector('#recoveryPicker [data-r-group]:checked')) return triggerToast('Elegí al menos un producto o categoría');
    closeAdminModal('recovery-modal');
    triggerToast(`Descuento de ${percent}% enviado a ${recovery.name}`);
  }

  /* ---------- Bienvenida: acciones inmediatas (llevan al módulo y abren su formulario) ---------- */
  document.querySelectorAll('#view-bienvenida button').forEach(btn => {
    const text = btn.textContent.replace(/\s+/g,' ').trim();
    if (text.includes('Añadir Producto')) btn.addEventListener('click', () => goToView('productos', 'nuevoProducto'));
    else if (text.includes('Crear Usuario')) btn.addEventListener('click', () => goToView('usuarios', 'nuevoUsuario'));
    else if (text.includes('Despachar Lote')) btn.addEventListener('click', () => goToView('pedidos', 'despacharLote'));
    else if (text.includes('Descargar Reporte')) btn.addEventListener('click', () => goToView('pedidos', 'exportar'));
  });

  /* Cada página inicializa solo su propia vista. */
  if (hasView('usuarios')) applyUserFilters();
  if (hasView('pedidos')) { initializeOrderDates(); applyOrderFilters(); applyFailedFilters(); }

  /* ---------- Banners ---------- */
  const bannerData = document.getElementById('banner-data');
  let banners = bannerData ? JSON.parse(bannerData.textContent || '[]') : [];
  if (!Array.isArray(banners)) banners = [];
  let bannerView = 'list';
  const bannerBody = document.getElementById('bannerBody');
  const bannerDeleteBody = document.getElementById('bannerDeleteBody');

  function updateBannerCount() {
    const el = document.getElementById('bannerCount');
    if (el) el.textContent = banners.length === 1 ? '1 banner activo' : banners.length + ' banners activos';
  }
  /* El catálogo vive en la página de productos: allí se lee el DOM vivo; en el inicio se carga esa página una vez. */
  function getCatalogProducts() {
    if (hasView('productos')) {
      return [...document.querySelectorAll('#view-productos article[data-product-id]')].map(article => ({
        id: article.dataset.productId,
        name: article.querySelector('h3')?.textContent.trim() || '',
        category: article.dataset.category || 'Sin categoría'
      }));
    }
    const catalog = document.getElementById('banner-catalog-data');
    if (!catalog) return [];
    const products = JSON.parse(catalog.textContent || '[]');
    return Array.isArray(products) ? products : [];
  }
  function openBannerManager() {
    bannerView = 'list';
    renderBannerList();
    openAdminModal('banner-modal');
  }
  /* Estructura común del modal: cabecera fija (volver + cerrar), cuerpo con scroll y pie fijo con las acciones. */
  function bannerShell({ title, subtitle, back, body, foot }) {
    bannerBody.innerHTML = `<div class="bn-head">${back ? '<button aria-label="Volver a la lista de banners" class="bn-icon-btn" data-action="back" type="button"><span class="material-symbols-outlined">arrow_back</span></button>' : '<span class="bn-head-icon material-symbols-outlined">campaign</span>'}<div class="min-w-0 flex-1"><div class="admin-modal-title">${title}</div><p class="admin-modal-subtitle">${subtitle}</p></div><button aria-label="Cerrar" class="bn-icon-btn" data-action="close" type="button"><span class="material-symbols-outlined">close</span></button></div><div class="bn-body">${body}</div>${foot ? `<div class="bn-foot">${foot}</div>` : ''}`;
  }
  function bannerDiscountPill(b) {
    return b.discount ? `<span class="banner-pill">-${b.discount}%</span>` : '<span class="banner-pill is-none">Sin descuento</span>';
  }
  function renderBannerList() {
    bannerView = 'list';
    const catalog = new Map(getCatalogProducts().map(p => [p.id, p]));
    const items = banners.map(b => {
      const names = b.products.map(id => catalog.get(id)).filter(Boolean);
      const shown = names.slice(0, 4).map(p => `<span class="banner-tag">${adminEscape(p.name)}</span>`).join('');
      const extra = names.length > 4 ? `<span class="banner-tag is-more">+${names.length - 4} más</span>` : '';
      const tags = shown + extra || '<span class="banner-tag">Sin productos</span>';
      return `<div class="banner-item"><div class="flex items-start justify-between gap-2"><span class="banner-name">${adminEscape(b.name)}</span>${bannerDiscountPill(b)}</div>${b.description ? `<p class="admin-modal-subtitle mt-1">${adminEscape(b.description)}</p>` : ''}<div class="banner-tags">${tags}</div><div class="banner-actions"><button class="admin-btn-secondary bn-btn flex-1" data-action="edit" data-id="${adminEscape(b.id)}" type="button"><span class="material-symbols-outlined">edit</span>Editar</button><button class="bn-btn-soft-danger bn-btn flex-1" data-action="delete" data-id="${adminEscape(b.id)}" type="button"><span class="material-symbols-outlined">delete</span>Eliminar</button></div></div>`;
    }).join('') || '<div class="admin-empty mt-2">Todavía no hay banners activos.</div>';
    bannerShell({
      title: 'Administrar banners',
      subtitle: `${banners.length === 1 ? '1 banner activo' : banners.length + ' banners activos'} en la tienda.`,
      body: items,
      foot: '<button class="admin-btn-primary flex-1 bn-btn" data-action="new" type="button"><span class="material-symbols-outlined">add</span>Crear banner</button>'
    });
  }
  /* Confirmación de borrado: ventana aparte con el detalle completo del banner. */
  function openBannerDelete(id) {
    const b = banners.find(x => x.id === id); if (!b) return;
    const catalog = new Map(getCatalogProducts().map(p => [p.id, p]));
    const found = b.products.map(pid => catalog.get(pid)).filter(Boolean);
    const missing = b.products.length - found.length;
    const tags = found.map(p => `<span class="banner-tag">${adminEscape(p.name)}</span>`).join('') || '<span class="banner-tag">Sin productos</span>';
    const missingNote = missing > 0 ? `<p class="bn-del-note">${missing === 1 ? '1 prenda ya no figura' : missing + ' prendas ya no figuran'} en el catálogo.</p>` : '';
    bannerDeleteBody.innerHTML = `<div class="bn-del-top"><span class="bn-del-icon material-symbols-outlined">delete_forever</span><div class="admin-modal-title" id="bannerDeleteTitle">¿Eliminar este banner?</div><p class="admin-modal-subtitle">Se va a borrar de forma <strong>permanente</strong> y no se puede deshacer.</p></div>
<div class="bn-del-card"><div class="bn-del-row"><span class="bn-del-label">Nombre</span><span class="bn-del-value">${adminEscape(b.name)}</span></div>
${b.description ? `<div class="bn-del-row"><span class="bn-del-label">Descripción</span><span class="bn-del-value">${adminEscape(b.description)}</span></div>` : ''}
<div class="bn-del-row"><span class="bn-del-label">Descuento</span><span class="bn-del-value">${bannerDiscountPill(b)}</span></div>
<div class="bn-del-row is-col"><span class="bn-del-label">Prendas incluidas (${found.length})</span><div class="banner-tags bn-del-tags">${tags}</div>${missingNote}</div></div>
<div class="bn-foot bn-del-foot"><button class="admin-btn-secondary flex-1 bn-btn" data-action="cancel-delete" type="button">Cancelar</button><button class="bn-btn-danger flex-1 bn-btn" data-action="confirm-delete" data-id="${adminEscape(b.id)}" type="button"><span class="material-symbols-outlined">delete</span>Sí, eliminar</button></div>`;
    openAdminModal('banner-delete-modal');
    bannerDeleteBody.querySelector('[data-action="cancel-delete"]')?.focus();
  }
  function renderBannerForm(id = null) {
    const banner = banners.find(b => b.id === id);
    const selected = new Set(banner?.products || []);
    const groups = {};
    getCatalogProducts().forEach(p => (groups[p.category] ||= []).push(p));
    const picker = Object.entries(groups).map(([cat, prods], gi) => `<div class="banner-group"><label class="banner-group-head"><input data-group-toggle="${gi}" type="checkbox"><span>${adminEscape(cat)}</span><small>${prods.length}</small></label>${prods.map(p => `<label class="banner-prod"><input data-group="${gi}" type="checkbox" name="productos" value="${adminEscape(p.id)}"${selected.has(p.id) ? ' checked' : ''}><span>${adminEscape(p.name)}</span><small>#${adminEscape(p.sku || p.id)}</small></label>`).join('')}</div>`).join('') || '<div class="admin-empty">No hay productos en el catálogo.</div>';
    bannerView = 'form';
    bannerShell({
      title: banner ? 'Editar banner' : 'Nuevo banner',
      subtitle: 'Definí el nombre, el descuento y los productos incluidos.',
      back: true,
      body: `<form class="flex flex-col gap-3" data-id="${adminEscape(banner?.id || '')}" id="bannerForm">
<input type="hidden" name="activo" value="on"/>
<p class="text-sm text-error" id="bannerFormError" hidden role="alert"></p>
<label class="text-sm font-semibold text-primary">Nombre del banner<input class="admin-field mt-1" id="bannerName" name="nombre" maxlength="60" placeholder="Ej. Rebajas de primavera" required value="${adminEscape(banner?.name || '')}"/></label>
<label class="text-sm font-semibold text-primary">Descripción<textarea class="admin-field mt-1" id="bannerDesc" name="descripcion" maxlength="160" placeholder="Texto breve que acompaña al banner" rows="2">${adminEscape(banner?.description || '')}</textarea></label>
<label class="text-sm font-semibold text-primary">Descuento (%) · opcional<input class="admin-field mt-1" id="bannerDiscount" name="descuento" max="100" min="0" step="1" type="number" value="${banner?.discount ?? 0}"/></label>
<div><div class="flex items-center justify-between mb-1"><span class="text-sm font-semibold text-primary">Productos incluidos</span><span class="text-xs text-secondary" id="bannerPickCount"></span></div>
<div class="banner-bulk"><button class="admin-btn-secondary" data-action="select-all" type="button">Todos</button><button class="admin-btn-secondary" data-action="select-none" type="button">Ninguno</button></div>
<div class="banner-picker" id="bannerPicker">${picker}</div></div>
</form>`,
      foot: '<button class="admin-btn-secondary flex-1 bn-btn" data-action="back" type="button">Cancelar</button><button class="admin-btn-primary flex-1 bn-btn" form="bannerForm" type="submit">Guardar banner</button>'
    });
    syncBannerPicker();
  }
  function syncBannerPicker() {
    const picker = document.getElementById('bannerPicker'); if (!picker) return;
    picker.querySelectorAll('[data-group-toggle]').forEach(toggle => {
      const boxes = [...picker.querySelectorAll(`[data-group="${toggle.dataset.groupToggle}"]`)];
      const checked = boxes.filter(b => b.checked).length;
      toggle.checked = checked === boxes.length; toggle.indeterminate = checked > 0 && checked < boxes.length;
    });
    const total = picker.querySelectorAll('[data-group]:checked').length;
    document.getElementById('bannerPickCount').textContent = total === 1 ? '1 seleccionado' : total + ' seleccionados';
  }
  bannerBody?.addEventListener('change', e => {
    const t = e.target, picker = document.getElementById('bannerPicker');
    if (t.dataset.groupToggle !== undefined) picker.querySelectorAll(`[data-group="${t.dataset.groupToggle}"]`).forEach(b => { b.checked = t.checked; });
    if (t.dataset.groupToggle !== undefined || t.dataset.group !== undefined) syncBannerPicker();
  });
  bannerBody?.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]'); if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'close') closeAdminModal('banner-modal');
    else if (action === 'new') renderBannerForm();
    else if (action === 'edit') renderBannerForm(id);
    else if (action === 'delete') openBannerDelete(id);
    else if (action === 'back') renderBannerList();
    else if (action === 'select-all' || action === 'select-none') {
      document.querySelectorAll('#bannerPicker [data-group]').forEach(b => { b.checked = action === 'select-all'; }); syncBannerPicker();
    }
  });
  bannerDeleteBody?.addEventListener('click', e => {
    const btn = e.target.closest('[data-action]'); if (!btn) return;
    if (btn.dataset.action === 'cancel-delete') closeAdminModal('banner-delete-modal');
    else if (btn.dataset.action === 'confirm-delete') {
      const deleteUrl = document.body.dataset.urlBannerDeleteTemplate.replace('/0/', `/${encodeURIComponent(btn.dataset.id)}/`);
      postAdminForm(deleteUrl, new FormData()).then(() => {
        banners = banners.filter(b => b.id !== btn.dataset.id);
        updateBannerCount();
        closeAdminModal('banner-delete-modal');
        renderBannerList();
        triggerToast('Banner eliminado correctamente');
      }).catch(requestError => triggerErrorToast(requestError.message));
    }
  });
  /* Esc = volver un paso: confirmación → lista, formulario → lista, lista → cerrar. */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (document.getElementById('banner-delete-modal')?.classList.contains('is-open')) { closeAdminModal('banner-delete-modal'); return; }
    if (!document.getElementById('banner-modal')?.classList.contains('is-open')) return;
    if (bannerView === 'form') renderBannerList(); else closeAdminModal('banner-modal');
  });
  bannerBody?.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target;
    const id = form.dataset.id;
    const name = document.getElementById('bannerName').value.trim();
    const description = document.getElementById('bannerDesc').value.trim();
    const discountRaw = document.getElementById('bannerDiscount').value.trim();
    const discount = discountRaw === '' ? 0 : Number(discountRaw);
    const products = [...document.querySelectorAll('#bannerPicker [data-group]:checked')].map(b => b.value);
    const error = document.getElementById('bannerFormError');
    error.hidden = true;
    error.textContent = '';
    if (!name) { error.textContent = 'Escribí el nombre del banner.'; error.hidden = false; return; }
    if (!(Number.isInteger(discount) && discount >= 0 && discount <= 100)) { error.textContent = 'El descuento debe ser un entero entre 0 y 100.'; error.hidden = false; return; }
    if (!products.length) { error.textContent = 'Elegí al menos un producto.'; error.hidden = false; return; }
    const url = id
      ? document.body.dataset.urlBannerEditTemplate.replace('/0/', `/${encodeURIComponent(id)}/`)
      : document.body.dataset.urlBannerCreate;
    try {
      const result = await postAdminForm(url, new FormData(form));
      const savedBanner = result.banner;
      if (id) {
        const index = banners.findIndex(b => b.id === id);
        if (index >= 0) banners[index] = savedBanner;
      } else {
        banners.push(savedBanner);
      }
      updateBannerCount();
      renderBannerList();
      triggerToast(id ? 'Banner actualizado' : 'Banner creado correctamente');
    } catch (requestError) {
      error.textContent = requestError.message;
      error.hidden = false;
    }
  });
  updateBannerCount();
    /* ---------- Flechas de categorías y selects personalizados ---------- */
  (() => {
    'use strict';
    const shells=[...document.querySelectorAll('.pretty-select-shell')];
    function closeAll(except=null){shells.forEach(shell=>{if(shell===except)return;const b=shell.querySelector('.pretty-select-toggle'),m=shell.querySelector('.pretty-select-menu');b?.setAttribute('aria-expanded','false');if(m)m.hidden=true;});}
    shells.forEach(shell=>{
      const select=shell.querySelector('select'),toggle=shell.querySelector('.pretty-select-toggle'),menu=shell.querySelector('.pretty-select-menu'),text=toggle?.querySelector('.pretty-select-text');
      if(!select||!toggle||!menu)return;
      function updateText(){text.textContent=select.selectedOptions[0]?.textContent||'Seleccionar';}
      function build(){
        updateText();menu.replaceChildren();
        [...select.options].forEach(option=>{
          const b=document.createElement('button');b.type='button';b.className='pretty-select-option';b.textContent=option.textContent;b.setAttribute('role','option');b.setAttribute('aria-selected',String(option.value===select.value));
          b.addEventListener('click',()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));updateText();closeAll();});
          menu.appendChild(b);
        });
      }
      toggle.addEventListener('click',()=>{const opening=menu.hidden;closeAll();if(opening){build();menu.hidden=false;toggle.setAttribute('aria-expanded','true');}});
      select.addEventListener('change',()=>{updateText();if(!menu.hidden)build();});
      if('MutationObserver' in window)new MutationObserver(updateText).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['selected']});
      updateText();
    });
    document.addEventListener('click',e=>{if(!e.target.closest('.pretty-select-shell'))closeAll();});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeAll();});
  })();

  /* ---------- Acción pedida desde los atajos del inicio (?accion=...) ---------- */
  const PAGE_ACTIONS = {
    nuevoProducto: { view: 'productos', run: () => document.querySelector('#view-productos [data-on-click="openProductModal"][data-arg="new"]')?.click() },
    nuevoUsuario: { view: 'usuarios', run: () => openUserModal() },
    despacharLote: { view: 'pedidos', run: () => { document.getElementById('orderStatusFilter').value = 'pendiente'; applyOrderFilters(); } },
    exportar: { view: 'pedidos', run: () => openModal('exportModal') }
  };
  const pendingAction = PAGE_ACTIONS[new URLSearchParams(location.search).get('accion')];
  if (pendingAction && pendingAction.view === VIEW_NAME) {
    pendingAction.run();
    if (!pendingAction.preserveQuery) history.replaceState(null, '', location.pathname + location.hash);
  }
});