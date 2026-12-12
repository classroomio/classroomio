/*
 * editor-fields.js — schema-driven field renderers. The inspector (Content tab), Navigation panel and page
 * settings are all generated from block.fields schemas; there is no per-block inspector code.
 */
(function () {
  const { $, $$ } = ED;
  const esc = Blocks.esc,
    IC = window.IC,
    get = Blocks.get,
    set = Blocks.set;
  const open = new Set();
  const regs = {};
  const uid = () => SITE_UTILS.uid();
  const resolve = (v, o) => (typeof v === 'function' ? v(o) : v);

  function label(f, extra) {
    return '<div class="f-label"><span>' + esc(f.label || '') + '</span>' + (extra || '') + '</div>';
  }
  function hint(f) {
    return f.hint ? '<div class="hint">' + f.hint + '</div>' : '';
  }

  function fieldHTML(f, obj, base, ns) {
    const path = base ? base + '.' + f.key : f.key;
    const v = get(obj, f.key);
    regs[ns][path] = f;
    const wrap = (inner, cls) => '<div class="f ' + (cls || '') + '" data-fkey="' + path + '">' + inner + '</div>';
    switch (f.type) {
      case 'note':
        return wrap('<div class="note-box">' + IC('info') + '<span>' + f.text + '</span></div>');
      case 'text':
        return wrap(label(f) + '<input class="input" data-f="' + path + '" value="' + esc(v) + '">' + hint(f));
      case 'number':
        return wrap(
          label(f) +
            '<input class="input" type="number" data-f="' +
            path +
            '" data-num="1" value="' +
            esc(v) +
            '">' +
            hint(f)
        );
      case 'textarea':
        return wrap(
          label(f) + '<textarea class="textarea" rows="3" data-f="' + path + '">' + esc(v) + '</textarea>' + hint(f)
        );
      case 'code':
        return wrap(
          label(f) +
            '<textarea class="textarea mono" rows="5" spellcheck="false" data-f="' +
            path +
            '">' +
            esc(v) +
            '</textarea>' +
            hint(f)
        );
      case 'html':
        return wrap(
          label(
            f,
            '<span class="mini-tools"><button type="button" data-act="wrap-em" data-path="' +
              path +
              '" title="Wrap selection in accent colour">Accent</button><button type="button" data-act="ins-br" data-path="' +
              path +
              '" title="Insert line break">↵ Break</button></span>'
          ) +
            '<textarea class="textarea" rows="2" data-f="' +
            path +
            '">' +
            esc(v) +
            '</textarea>' +
            hint(f)
        );
      case 'richtext':
        return wrap(
          label(f) +
            '<div class="rt-bar"><button type="button" data-rt="bold" aria-label="Bold"><b>B</b></button><button type="button" data-rt="italic" aria-label="Italic"><i>I</i></button><button type="button" data-rt="insertUnorderedList" aria-label="Bulleted list">' +
            IC('list') +
            '</button><button type="button" data-rt="createLink" aria-label="Link">' +
            IC('link') +
            '</button></div><div class="rt" contenteditable="true" data-f="' +
            path +
            '" data-rich="1">' +
            (v || '') +
            '</div>'
        );
      case 'toggle':
        return wrap(
          '<label class="f-row"><span class="f-row-l">' +
            esc(f.label) +
            '</span><span class="switch"><input type="checkbox" data-f="' +
            path +
            '"' +
            (v ? ' checked' : '') +
            '><span class="track"></span><span class="knob"></span></span></label>' +
            hint(f),
          'f-inline'
        );
      case 'range':
        return wrap(
          label(f) +
            '<div class="rng"><input type="range" min="' +
            f.min +
            '" max="' +
            f.max +
            '" step="' +
            f.step +
            '" value="' +
            (v == null ? f.min : v) +
            '" data-f="' +
            path +
            '" data-num="1" data-rng="1"><input class="input num" type="number" value="' +
            (v == null ? f.min : v) +
            '" data-f="' +
            path +
            '" data-num="1"></div>'
        );
      case 'select': {
        const opts = resolve(f.options, obj);
        return wrap(
          label(f) +
            '<select class="select" data-f="' +
            path +
            '"' +
            (typeof opts[0][0] === 'number' ? ' data-num="1"' : '') +
            '>' +
            opts
              .map(
                (o) =>
                  '<option value="' +
                  esc(o[0]) +
                  '"' +
                  (String(o[0]) === String(v) ? ' selected' : '') +
                  '>' +
                  esc(o[1]) +
                  '</option>'
              )
              .join('') +
            '</select>' +
            hint(f)
        );
      }
      case 'seg':
        return wrap(
          label(f) +
            '<div class="segc" role="group" aria-label="' +
            esc(f.label) +
            '">' +
            f.options
              .map(
                (o) =>
                  '<button type="button" data-fseg="' +
                  path +
                  '" data-v="' +
                  esc(o[0]) +
                  '" data-vt="' +
                  typeof o[0] +
                  '" class="' +
                  (String(o[0]) === String(v) ? 'on' : '') +
                  '">' +
                  esc(o[1]) +
                  '</button>'
              )
              .join('') +
            '</div>' +
            hint(f)
        );
      case 'image':
        return wrap(
          label(f) +
            '<div class="imgf"><div class="imgf-thumb"' +
            (v && v.charAt(0) !== '{' ? ' style="background-image:url(' + esc(v) + ')"' : '') +
            '>' +
            (v && v.charAt(0) !== '{' ? '' : IC('image')) +
            '</div><div class="imgf-b"><button type="button" class="btn btn-outline btn-sm" data-act="pick-image" data-path="' +
            path +
            '">' +
            (v ? 'Replace' : 'Choose image') +
            '</button>' +
            (v
              ? '<button type="button" class="btn btn-ghost btn-sm" data-act="clear-image" data-path="' +
                path +
                '">Remove</button>'
              : '') +
            '</div></div>' +
            hint(f)
        );
      case 'link': {
        const st = Blocks.linkStatus(v);
        return wrap(
          label(f) +
            '<button type="button" class="linkf ' +
            (st !== 'ok' ? 'is-' + st : '') +
            '" data-act="pick-link" data-path="' +
            path +
            '" data-optional="' +
            (f.optional ? 1 : 0) +
            '">' +
            IC(
              v
                ? {
                    page: 'file',
                    course: 'book',
                    post: 'newspaper',
                    url: 'globe',
                    anchor: 'link',
                    mail: 'mail',
                    tel: 'call'
                  }[v.k] || 'link'
                : 'link'
            ) +
            '<span class="linkf-t">' +
            (v ? esc(Blocks.linkLabel(v)) : 'Choose a link…') +
            '</span>' +
            (st === 'broken'
              ? '<span class="badge badge-destructive-soft">Broken</span>'
              : st === 'draft'
                ? '<span class="badge badge-warning-soft">Draft page</span>'
                : '') +
            IC('chevron-down') +
            '</button>'
        );
      }
      case 'chips':
        return wrap(
          label(f) +
            '<div class="chips-f">' +
            (v || [])
              .map(
                (c, i) =>
                  '<span class="chip-f">' +
                  esc(c) +
                  '<button type="button" aria-label="Remove ' +
                  esc(c) +
                  '" data-act="chip-del" data-path="' +
                  path +
                  '" data-i="' +
                  i +
                  '">' +
                  IC('x') +
                  '</button></span>'
              )
              .join('') +
            '<input class="chip-in" placeholder="Add…" data-act="chip-add" data-path="' +
            path +
            '"></div>' +
            hint(f)
        );
      case 'multi':
        return wrap(
          label(f) +
            '<div class="multi">' +
            f.options
              .map(
                (o) =>
                  '<label class="chk"><input type="checkbox" data-multi="' +
                  path +
                  '" value="' +
                  o[0] +
                  '"' +
                  ((v || []).includes(o[0]) ? ' checked' : '') +
                  '>' +
                  esc(o[1]) +
                  '</label>'
              )
              .join('') +
            '</div>' +
            hint(f)
        );
      case 'show':
        return wrap(
          label({ label: 'Fields to show' }) +
            '<div class="multi two">' +
            f.list
              .map(
                (o) =>
                  '<label class="chk"><input type="checkbox" data-f="' +
                  (path === 'show' ? 'show.' : 'show.') +
                  o[0] +
                  '"' +
                  ((obj.show || {})[o[0]] ? ' checked' : '') +
                  '>' +
                  esc(o[1]) +
                  '</label>'
              )
              .join('') +
            '</div>'
        );
      case 'color':
        return wrap(
          label(f) +
            '<div class="colorf"><input type="color" data-f="' +
            path +
            '" value="' +
            esc(v) +
            '" aria-label="' +
            esc(f.label) +
            ' picker"><input class="input hexin" data-f="' +
            path +
            '" value="' +
            esc(v) +
            '" spellcheck="false"></div>'
        );
      case 'bind':
        return wrap(
          label(f, '<span class="badge badge-primary-soft">' + IC('plug') + 'Bound</span>') +
            '<select class="select" data-f="' +
            path +
            '">' +
            [
              'course.title',
              'course.description',
              'course.excerpt',
              'course.image',
              'course.price',
              'course.duration',
              'course.nextCohort',
              'course.curriculum',
              'course.instructor',
              'course.rating'
            ]
              .map((o) => '<option' + (o === v ? ' selected' : '') + '>' + o + '</option>')
              .join('') +
            '</select><div class="hint">Replaced with each course’s real value on /course/[slug].</div>'
        );
      case 'datasource':
        return wrap(dsHTML(f, obj, path, ns));
      case 'repeater': {
        const arr = v || [];
        return wrap(
          label(f, '<span class="badge badge-muted">' + arr.length + '</span>') +
            '<div class="rep" data-path="' +
            path +
            '"><div class="rep-list">' +
            arr
              .map((it, i) => {
                const key = path + ':' + (it.id || i);
                const isOpen = open.has(key);
                return (
                  '<div class="rep-item' +
                  (isOpen ? ' open' : '') +
                  '" data-i="' +
                  i +
                  '" data-key="' +
                  key +
                  '"><div class="rep-head"><button type="button" class="rep-grip" aria-label="Drag to reorder">' +
                  IC('grip') +
                  '</button><button type="button" class="rep-title" data-act="rep-toggle" data-key="' +
                  key +
                  '">' +
                  esc(f.item.label(it) || 'Item ' + (i + 1)) +
                  '</button><button type="button" class="ib" data-act="rep-dup" data-path="' +
                  path +
                  '" data-i="' +
                  i +
                  '" aria-label="Duplicate item">' +
                  IC('copy') +
                  '</button><button type="button" class="ib" data-act="rep-del" data-path="' +
                  path +
                  '" data-i="' +
                  i +
                  '" aria-label="Delete item">' +
                  IC('trash') +
                  '</button><button type="button" class="ib chev" data-act="rep-toggle" data-key="' +
                  key +
                  '" aria-label="Expand item">' +
                  IC('chevron-down') +
                  '</button></div>' +
                  (isOpen
                    ? '<div class="rep-body">' +
                      f.item.fields
                        .filter((ff) => !ff.show || ff.show(it))
                        .map((ff) => fieldHTML(ff, it, path + '.' + i, ns))
                        .join('') +
                      '</div>'
                    : '') +
                  '</div>'
                );
              })
              .join('') +
            '</div><button type="button" class="btn btn-outline btn-sm rep-add" data-act="rep-add" data-path="' +
            path +
            '">' +
            IC('plus') +
            'Add ' +
            esc(f.item.noun || 'item') +
            '</button></div>'
        );
      }
    }
    return '';
  }

  function dsHTML(f, obj, path, ns) {
    const isCourse = f.kind === 'courses';
    const list = isCourse
      ? SITE.data.courses.filter((c) => c.status === 'published')
      : SITE.data.posts.filter((p) => p.status === 'published');
    const sources = isCourse
      ? [
          ['all', 'All published'],
          ['featured', 'Featured'],
          ['tag', 'Tag'],
          ['picked', 'Hand-picked']
        ]
      : [
          ['latest', 'Latest'],
          ['tag', 'Tag'],
          ['picked', 'Hand-picked']
        ];
    const tags = isCourse
      ? Array.from(new Set(list.map((c) => c.tag).concat(list.map((c) => c.category))))
      : Array.from(
          new Set(
            [].concat.apply(
              [],
              list.map((p) => p.tags)
            )
          )
        );
    const p = obj;
    return (
      '<div class="ds"><div class="ds-h">' +
      IC('plug') +
      '<b>Data source</b><span class="muted">' +
      (isCourse ? 'Courses' : 'Blog posts') +
      '</span></div>' +
      '<div class="f-label"><span>Show</span></div><div class="segc wrap" role="group" aria-label="Source">' +
      sources
        .map(
          (o) =>
            '<button type="button" data-fseg="source" data-v="' +
            o[0] +
            '" data-vt="string" class="' +
            (p.source === o[0] ? 'on' : '') +
            '">' +
            o[1] +
            '</button>'
        )
        .join('') +
      '</div>' +
      (p.source === 'tag'
        ? '<div class="f"><div class="f-label"><span>Tag</span></div><select class="select" data-f="tag"><option value="">Choose a tag…</option>' +
          tags.map((t) => '<option' + (p.tag === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') +
          '</select></div>'
        : '') +
      (p.source === 'picked'
        ? '<div class="f"><div class="f-label"><span>Hand-picked</span><span class="badge badge-muted">' +
          (p.ids || []).length +
          '</span></div><div class="pick">' +
          list
            .map(
              (x) =>
                '<label class="chk"><input type="checkbox" data-pick="' +
                x.id +
                '"' +
                ((p.ids || []).includes(x.id) ? ' checked' : '') +
                '><span>' +
                esc(x.title) +
                '</span></label>'
            )
            .join('') +
          '</div></div>'
        : '') +
      (p.source !== 'picked'
        ? '<div class="f"><div class="f-label"><span>Sort</span></div><select class="select" data-f="sort">' +
          (isCourse
            ? [
                ['featured', 'Featured first'],
                ['newest', 'Newest'],
                ['rating', 'Top rated'],
                ['title', 'A → Z']
              ]
            : [
                ['newest', 'Newest'],
                ['title', 'A → Z']
              ]
          )
            .map(
              (o) => '<option value="' + o[0] + '"' + (p.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'
            )
            .join('') +
          '</select></div>'
        : '') +
      '<div class="f"><div class="f-label"><span>Limit</span></div><div class="rng"><input type="range" min="1" max="12" step="1" value="' +
      p.limit +
      '" data-f="limit" data-num="1" data-rng="1"><input class="input num" type="number" value="' +
      p.limit +
      '" data-f="limit" data-num="1"></div></div></div>'
    );
  }

  ED.fields = {
    html: function (fields, obj, ns, base) {
      regs[ns] = regs[ns] || {};
      return fields
        .filter((f) => !f.show || f.show(obj))
        .map((f) => fieldHTML(f, obj, base || '', ns))
        .join('');
    },
    reset: (ns) => {
      regs[ns] = {};
    },
    bind: function (root, ns, h) {
      root.__h = h;
      const H = () => root.__h;
      if (root.__bound) {
        bindSortables(root, H);
        return;
      }
      root.__bound = true;
      const val = (el) => {
        if (el.type === 'checkbox') return el.checked;
        if (el.dataset.rich) return el.innerHTML;
        if (el.dataset.num) return el.value === '' ? 0 : Number(el.value);
        return el.value;
      };
      const apply = (path, v, meta) => {
        set(H().obj(), path, v);
        H().change(path, v, meta || {});
      };
      root.addEventListener('input', (e) => {
        const el = e.target;
        if (el.dataset.f == null) return;
        if (el.type === 'color' || el.classList.contains('hexin')) {
          const o = root.querySelectorAll('[data-f="' + el.dataset.f + '"]');
          o.forEach((x) => {
            if (x !== el && (x.type === 'color' ? /^#[0-9a-f]{6}$/i.test(el.value) : true)) x.value = el.value;
          });
        } else if (el.dataset.rng) {
          const twin = root.querySelector('input.num[data-f="' + el.dataset.f + '"]');
          if (twin) twin.value = el.value;
        } else if (el.classList.contains('num')) {
          const twin = root.querySelector('input[data-rng][data-f="' + el.dataset.f + '"]');
          if (twin) twin.value = el.value;
        }
        apply(el.dataset.f, val(el));
      });
      root.addEventListener('change', (e) => {
        const el = e.target;
        if (el.dataset.multi) {
          const arr = $$('input[data-multi="' + el.dataset.multi + '"]:checked', root).map((c) => c.value);
          apply(el.dataset.multi, arr, { structural: true });
          return;
        }
        if (el.dataset.pick) {
          const ids = $$('input[data-pick]:checked', root).map((c) => c.dataset.pick);
          apply('ids', ids, { structural: true });
          return;
        }
        if (el.dataset.f != null && (el.tagName === 'SELECT' || el.type === 'checkbox'))
          apply(el.dataset.f, val(el), { structural: true });
      });
      root.addEventListener('keydown', (e) => {
        const el = e.target;
        if (el.dataset.act === 'chip-add' && (e.key === 'Enter' || e.key === ',')) {
          e.preventDefault();
          const t = el.value.trim();
          if (!t) return;
          const arr = get(H().obj(), el.dataset.path) || [];
          arr.push(t);
          set(H().obj(), el.dataset.path, arr);
          H().change(el.dataset.path, arr, { structural: true });
        }
      });
      root.addEventListener('click', (e) => {
        const seg = e.target.closest('[data-fseg]');
        if (seg) {
          apply(seg.dataset.fseg, seg.dataset.vt === 'number' ? Number(seg.dataset.v) : seg.dataset.v, {
            structural: true
          });
          return;
        }
        const rt = e.target.closest('[data-rt]');
        if (rt) {
          const ed = rt.closest('.f').querySelector('.rt');
          ed.focus();
          if (rt.dataset.rt === 'createLink') {
            const u = prompt('Link URL', 'https://');
            if (u) document.execCommand('createLink', false, u);
          } else document.execCommand(rt.dataset.rt);
          apply(ed.dataset.f, ed.innerHTML);
          return;
        }
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const path = b.dataset.path,
          act = b.dataset.act;
        const reg = regs[ns][path];
        if (act === 'rep-toggle') {
          open.has(b.dataset.key) ? open.delete(b.dataset.key) : open.add(b.dataset.key);
          H().structural();
          return;
        }
        if (act === 'rep-add') {
          const arr = get(H().obj(), path) || [];
          const it = reg.item.blank();
          arr.push(it);
          set(H().obj(), path, arr);
          open.add(path + ':' + (it.id || arr.length - 1));
          apply(path, arr, { structural: true, label: 'Add item' });
          return;
        }
        if (act === 'rep-del') {
          const arr = get(H().obj(), path);
          arr.splice(Number(b.dataset.i), 1);
          apply(path, arr, { structural: true, label: 'Delete item' });
          return;
        }
        if (act === 'rep-dup') {
          const arr = get(H().obj(), path);
          const c = JSON.parse(JSON.stringify(arr[Number(b.dataset.i)]));
          if (c.id) c.id = uid();
          arr.splice(Number(b.dataset.i) + 1, 0, c);
          apply(path, arr, { structural: true, label: 'Duplicate item' });
          return;
        }
        if (act === 'chip-del') {
          const arr = get(H().obj(), path);
          arr.splice(Number(b.dataset.i), 1);
          apply(path, arr, { structural: true });
          return;
        }
        if (act === 'clear-image') {
          apply(path, '', { structural: true });
          return;
        }
        if (act === 'pick-image') {
          ED.pickImage((url) => apply(path, url, { structural: true }));
          return;
        }
        if (act === 'pick-link') {
          ED.pickLink(b, get(H().obj(), path), b.dataset.optional === '1', (l) => apply(path, l, { structural: true }));
          return;
        }
        if (act === 'wrap-em' || act === 'ins-br') {
          const ta = b.closest('.f').querySelector('textarea');
          const s = ta.selectionStart,
            en = ta.selectionEnd;
          const sel = ta.value.slice(s, en);
          ta.setRangeText(act === 'wrap-em' ? '<em>' + (sel || 'accent') + '</em>' : '<br>', s, en, 'end');
          apply(ta.dataset.f, ta.value);
        }
      });
      root.addEventListener('focusout', (e) => {
        if (e.target.dataset && e.target.dataset.rich) apply(e.target.dataset.f, e.target.innerHTML);
      });
      bindSortables(root, H);
      function bindSortables(r, HH) {
        $$('.rep', r).forEach((rep) => {
          const list = $('.rep-list', rep);
          ED.sortable(list, '.rep-item', '.rep-grip', (from, to) => {
            const arr = get(HH().obj(), rep.dataset.path);
            const [it] = arr.splice(from, 1);
            arr.splice(to, 0, it);
            set(HH().obj(), rep.dataset.path, arr);
            HH().change(rep.dataset.path, arr, { structural: true, label: 'Reorder items' });
          });
        });
      }
    }
  };
  ED.fields.rebindSortables = () => {};

  /* ---------------- pickers ---------------- */
  ED.pickImage = function (cb) {
    const grid = SITE.assets
      .map(
        (a) =>
          '<button type="button" class="asset" data-url="' +
          esc(a.url) +
          '"><span style="background-image:url(' +
          esc(a.url) +
          ')"></span><em>' +
          esc(a.name) +
          '</em></button>'
      )
      .join('');
    const d = ED.dialog({
      title: 'Choose an image',
      desc: 'From your media library, or upload a new file.',
      width: 720,
      body:
        '<div class="asset-grid">' +
        '<button type="button" class="asset up" data-upload>' +
        IC('upload') +
        '<em>Upload</em></button>' +
        grid +
        '</div>',
      foot: '<button class="btn btn-outline btn-sm" data-close>Cancel</button>'
    });
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return ED.closeDialog();
      if (e.target.closest('[data-upload]')) {
        const u = SITE.assets[(Math.random() * SITE.assets.length) | 0].url;
        SITE.assets.unshift({
          id: 'u' + Date.now(),
          name: 'upload-' + (SITE.assets.length + 1) + '.jpg',
          url: u,
          w: 1600,
          h: 1000,
          size: '240 KB',
          alt: ''
        });
        ED.toast('Uploaded upload-' + SITE.assets.length + '.jpg');
        ED.closeDialog();
        cb(u);
        return;
      }
      const a = e.target.closest('.asset[data-url]');
      if (a) {
        ED.closeDialog();
        cb(a.dataset.url);
      }
    });
  };

  ED.pickLink = function (anchor, current, optional, cb) {
    let tab = current ? current.k : 'page';
    const anchors = [];
    Blocks.walk(ED.page().sections, (n) => {
      if (n.adv && n.adv.anchor) anchors.push(n.adv.anchor);
    });
    const draw = (pop) => {
      const L = SITE_UTILS.L;
      const tabs = [
        ['page', 'Page'],
        ['course', 'Course'],
        ['post', 'Post'],
        ['url', 'URL'],
        ['anchor', 'Anchor'],
        ['mail', 'Email'],
        ['tel', 'Phone']
      ];
      let body = '';
      if (tab === 'page')
        body =
          '<div class="pl">' +
          SITE.pages
            .map(
              (p) =>
                '<button type="button" data-pick="' +
                p.id +
                '" class="' +
                (current && current.k === 'page' && current.v === p.id ? 'on' : '') +
                '">' +
                IC('file') +
                '<span>' +
                esc(p.title) +
                '</span><em>' +
                esc(p.slug) +
                '</em></button>'
            )
            .join('') +
          SITE.systemPages
            .map(
              (p) =>
                '<button type="button" data-pick="' +
                p.id +
                '">' +
                IC('lock') +
                '<span>' +
                esc(p.title) +
                '</span><em>' +
                esc(p.path) +
                '</em></button>'
            )
            .join('') +
          '</div>';
      if (tab === 'course')
        body =
          '<div class="pl">' +
          SITE.data.courses
            .map(
              (c) =>
                '<button type="button" data-pick="' +
                c.slug +
                '" class="' +
                (current && current.k === 'course' && current.v === c.slug ? 'on' : '') +
                '">' +
                IC('book') +
                '<span>' +
                esc(c.title) +
                '</span><em>' +
                (c.status === 'draft' ? 'Draft' : esc(c.duration)) +
                '</em></button>'
            )
            .join('') +
          '</div>';
      if (tab === 'post')
        body =
          '<div class="pl">' +
          SITE.data.posts
            .map(
              (c) =>
                '<button type="button" data-pick="' +
                c.slug +
                '">' +
                IC('newspaper') +
                '<span>' +
                esc(c.title) +
                '</span><em>' +
                esc(c.status) +
                '</em></button>'
            )
            .join('') +
          '</div>';
      if (tab === 'url')
        body =
          '<div class="pl-in"><input class="input" id="pl-v" placeholder="https://" value="' +
          esc(current && current.k === 'url' ? current.v : '') +
          '"><button class="btn btn-primary btn-sm" data-apply>Apply</button></div>';
      if (tab === 'anchor')
        body =
          '<div class="pl">' +
          (anchors.length
            ? anchors
                .map(
                  (a) =>
                    '<button type="button" data-pick="' +
                    a +
                    '">' +
                    IC('link') +
                    '<span>#' +
                    esc(a) +
                    '</span></button>'
                )
                .join('')
            : '<div class="muted pad">No anchors on this page yet. Add one in a block’s Advanced tab.</div>') +
          '</div>';
      if (tab === 'mail' || tab === 'tel')
        body =
          '<div class="pl-in"><input class="input" id="pl-v" placeholder="' +
          (tab === 'mail' ? 'name@company.com' : '+44 20 7946 0321') +
          '" value="' +
          esc(current && current.k === tab ? current.v : '') +
          '"><button class="btn btn-primary btn-sm" data-apply>Apply</button></div>';
      pop.innerHTML =
        '<div class="pl-tabs">' +
        tabs
          .map(
            (t) =>
              '<button type="button" data-tab="' +
              t[0] +
              '" class="' +
              (tab === t[0] ? 'on' : '') +
              '">' +
              t[1] +
              '</button>'
          )
          .join('') +
        '</div>' +
        body +
        (optional
          ? '<div class="menu-sep"></div><button type="button" class="menu-item" data-none>' +
            IC('x') +
            'No link</button>'
          : '');
      hydrateIcons(pop);
    };
    const pop = ED.popover(anchor, '', { width: 330, cls: 'linkpop' });
    draw(pop);
    pop.addEventListener('click', (e) => {
      const L = SITE_UTILS.L;
      const t = e.target.closest('[data-tab]');
      if (t) {
        tab = t.dataset.tab;
        draw(pop);
        return;
      }
      if (e.target.closest('[data-none]')) {
        ED.closePopovers();
        cb(null);
        return;
      }
      if (e.target.closest('[data-apply]')) {
        const v = pop.querySelector('#pl-v').value.trim();
        ED.closePopovers();
        cb({ k: tab, v: v });
        return;
      }
      const p = e.target.closest('[data-pick]');
      if (p) {
        ED.closePopovers();
        cb({ k: tab, v: p.dataset.pick });
      }
    });
  };
})();
