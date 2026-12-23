import { closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, SearchQuery, selectMatches, setSearchQuery } from '@codemirror/search';
import { runScopeHandlers, type EditorView, type Panel, type ViewUpdate } from '@codemirror/view';
import { getLocale, subscribeLocale, t } from './i18n';
import { matchPosition } from './search-matches';
import { labelWithShortcut } from './shortcuts';

// Lucide shapes, drawn here because this panel belongs to the editor rather than to React.
const icons = {
  search: '<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>',
  replace: '<path d="M13 21h8"/><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
  previous: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  next: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  caseSensitive: '<path d="m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16"/><path d="M22 9v7"/><path d="M3.304 13h6.392"/><circle cx="18.5" cy="12.5" r="3.5"/>',
  wholeWord: '<circle cx="7" cy="12" r="3"/><path d="M10 9v6"/><circle cx="17" cy="12" r="3"/><path d="M14 7v8"/><path d="M22 17v1c0 .5-.5 1-1 1H3c-.5 0-1-.5-1-1v-1"/>',
  regexp: '<path d="M17 3v10"/><path d="m12.67 5.5 8.66 5"/><path d="m12.67 10.5 8.66-5"/><path d="M9 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2z"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
};
function icon(name: keyof typeof icons) {
  const holder = document.createElement('span');
  holder.className = 'find-icon';
  holder.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
  return holder;
}
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: Node[]) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

/** The find bar: search with its place and count, then replace. Used by every Markdown editor in the app. */
export function searchPanel(view: EditorView): Panel {
  let query = getSearchQuery(view.state);
  const labels: Array<() => void> = [];
  const named = <T extends HTMLElement>(node: T, label: string, keys?: string) => {
    labels.push(() => {
      node.setAttribute('aria-label', t(label));
      node.title = keys ? labelWithShortcut(t(label), keys) : t(label);
    });
    return node;
  };

  const field = (name: 'search' | 'replace', label: string, placeholder: string) => {
    const input = element('input', 'find-input');
    Object.assign(input, { type: 'text', name, autocomplete: 'off', spellcheck: false, value: query[name] });
    input.addEventListener('input', commit);
    labels.push(() => { input.setAttribute('aria-label', t(label)); input.placeholder = t(placeholder); });
    return input;
  };
  const search = field('search', '查找', '查找');
  search.setAttribute('main-field', 'true'); // CodeMirror focuses the field with this mark
  const replace = field('replace', '替换为', '替换为');
  const option = (name: 'caseSensitive' | 'wholeWord' | 'regexp', label: string) => {
    const input = named(element('input', 'find-toggle'), label);
    Object.assign(input, { type: 'checkbox', name, checked: query[name] });
    input.addEventListener('change', commit);
    return { input, node: element('span', 'find-option', input, icon(name)) };
  };
  const matchCase = option('caseSensitive', '区分大小写'), wholeWord = option('wholeWord', '全词匹配'), regexp = option('regexp', '正则表达式');
  const button = (label: string, run: (view: EditorView) => boolean, picture?: keyof typeof icons, keys?: string) => {
    const node = element('button', picture ? 'find-button' : 'find-action');
    node.type = 'button';
    if (picture) { node.append(icon(picture)); named(node, label, keys); } else labels.push(() => { node.textContent = t(label); });
    node.addEventListener('click', () => { run(view); });
    return node;
  };
  const count = element('span', 'find-count');
  count.setAttribute('role', 'status');
  const replacing = [button('替换', replaceNext), button('全部替换', replaceAll)];
  const dom = element('div', 'cm-search find-bar',
    element('div', 'find-row',
      element('div', 'find-field', icon('search'), search, count),
      button('上一个', findPrevious, 'previous', 'Shift+Enter'), button('下一个', findNext, 'next', 'Enter'), element('span', 'find-divider'),
      matchCase.node, wholeWord.node, regexp.node, element('span', 'find-divider'), button('关闭查找', closeSearchPanel, 'close', 'Esc')),
    element('div', 'find-row', ...(view.state.readOnly ? [] : [element('div', 'find-field', icon('replace'), replace), ...replacing]), button('全选匹配', selectMatches)));

  function commit() {
    const next = new SearchQuery({ search: search.value, replace: replace.value, caseSensitive: matchCase.input.checked, wholeWord: wholeWord.input.checked, regexp: regexp.input.checked, test: query.test });
    if (!next.eq(query)) view.dispatch({ effects: setSearchQuery.of(next) });
  }
  function show(next: SearchQuery) {
    query = next;
    for (const input of [search, replace]) if (input.value !== query[input.name as 'search' | 'replace']) input.value = query[input.name as 'search' | 'replace'];
    matchCase.input.checked = query.caseSensitive; wholeWord.input.checked = query.wholeWord; regexp.input.checked = query.regexp;
  }
  function countMatches() {
    const broken = Boolean(query.search) && !query.valid;
    search.setAttribute('aria-invalid', String(broken));
    const { current, total, capped } = matchPosition(view.state, query);
    for (const node of replacing) node.disabled = !total;
    const all = capped ? `${total}+` : String(total);
    // Written here, not in the shared templates: "{0} of {1}" there would match unrelated messages.
    count.textContent = !query.search ? '' : broken ? t('表达式无效') : !total ? t('没有匹配项')
      : getLocale() === 'en' ? (current ? `${current} of ${all}` : `${all} found`) : (current ? `${current} / ${all}` : `共 ${all} 处`);
  }
  const relabel = () => { labels.forEach(label => label()); countMatches(); };
  relabel();
  const stopLocale = subscribeLocale(relabel);

  dom.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return; // Enter is choosing a word, not searching
    if (runScopeHandlers(view, event, 'search-panel')) { event.preventDefault(); return; }
    if (event.key !== 'Enter' || !(event.target === search || event.target === replace)) return;
    event.preventDefault();
    if (event.target === replace) replaceNext(view); else (event.shiftKey ? findPrevious : findNext)(view);
  });

  // Clicking a button must not take the keyboard out of the bar, where Enter and Escape work.
  dom.addEventListener('mousedown', event => {
    if (!(event.target as Element).closest('button, .find-option')) return;
    event.preventDefault();
    if (!dom.contains(document.activeElement)) search.focus({ preventScroll: true });
  });

  let waiting: number | undefined;
  return {
    dom, top: true,
    mount() { search.select(); },
    update(update: ViewUpdate) {
      const next = getSearchQuery(update.state), changed = !next.eq(query);
      if (changed) show(next);
      if (!changed && !update.docChanged && !update.selectionSet) return;
      window.clearTimeout(waiting);
      // Counting a long document takes a moment, so it waits for a pause in typing.
      if (update.docChanged && update.state.doc.length > 200_000) waiting = window.setTimeout(countMatches, 250);
      else countMatches();
    },
    destroy() { window.clearTimeout(waiting); stopLocale(); },
  };
}
