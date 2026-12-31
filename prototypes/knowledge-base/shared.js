/* Helpers shared by every page of the prototype: theme, popovers, toasts. */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const THEME_KEY = 'kbProtoTheme';

function applyStoredTheme() {
  let theme = 'light';
  try {
    theme = localStorage.getItem(THEME_KEY) || 'light';
  } catch (error) {}
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

function toggleTheme() {
  const isDark = document.documentElement.classList.toggle('dark');
  try {
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  } catch (error) {}
  renderThemeButton();
}

function renderThemeButton() {
  const button = $('#theme-toggle');
  if (!button) return;

  const isDark = document.documentElement.classList.contains('dark');
  button.innerHTML = isDark ? icon('sun', 14) : icon('moon', 14);
}

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
}

let activePop = null;

function closePop() {
  if (!activePop) return;

  activePop.el.remove();
  activePop.onClose?.();
  activePop = null;
}

/**
 * Opens a floating menu next to an anchor element or rect.
 * Items with a data-act attribute call onPick(act, element).
 */
function openPop(anchor, html, { onPick, onClose, className = '', align = 'left', keepOpen = false } = {}) {
  closePop();
  const el = document.createElement('div');
  el.className = `pop ${className}`;
  el.innerHTML = html;
  document.body.appendChild(el);

  const rect = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor;
  const popRect = el.getBoundingClientRect();
  let left = align === 'right' ? rect.right - popRect.width : rect.left;
  let top = rect.bottom + 4;
  if (top + popRect.height > window.innerHeight - 8) top = Math.max(8, rect.top - popRect.height - 4);
  left = Math.min(Math.max(8, left), window.innerWidth - popRect.width - 8);
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;

  el.addEventListener('mousedown', (event) => event.preventDefault());
  el.addEventListener('click', (event) => {
    const item = event.target.closest('[data-act]');
    if (!item) return;

    if (!keepOpen) closePop();
    onPick?.(item.dataset.act, item);
  });

  activePop = { el, onClose, anchor };
  return el;
}

document.addEventListener('mousedown', (event) => {
  if (!activePop) return;
  if (activePop.el.contains(event.target)) return;
  if (activePop.anchor?.contains?.(event.target)) return;

  closePop();
});

let toastTimer = null;

function toast(message, action) {
  $('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${message}</span>${action ? `<button class="btn outline sm">${action.label}</button>` : ''}`;
  document.body.appendChild(el);
  if (action) {
    el.querySelector('button').addEventListener('click', () => {
      el.remove();
      action.run();
    });
  }
  toastTimer = setTimeout(() => el.remove(), 4200);
}

function initProtoBar(current) {
  const bar = $('.proto-bar');
  bar.innerHTML = `
    <strong>Knowledge base prototype</strong>
    <span class="pb-links">
      <a href="index.html" class="${current === 'team' ? 'on' : ''}">Team app</a>
      <a href="public.html" class="${current === 'public' ? 'on' : ''}">Help site</a>
      <a href="notes.html" class="${current === 'notes' ? 'on' : ''}">Student notes · later</a>
    </span>
    <span class="pb-spacer"></span>
    <span class="pb-slot"></span>
    <button id="theme-toggle" aria-label="Toggle theme"></button>`;
  $('#theme-toggle').addEventListener('click', toggleTheme);
  renderThemeButton();
}

applyStoredTheme();
