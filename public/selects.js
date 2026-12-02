// Progressive enhancement: native selects retain form values, constraints and change events.
// One shared dropdown is used in page forms, dialogs, toolbars and the chat composer.
export function initializeSelects() {
  const records = new Map();
  let active = null, serial = 0, scheduled = false, typing = '', typedAt = 0;

  function close(focus = false) {
    if (!active) return;
    const { button, popup } = active;
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-activedescendant');
    popup.remove();
    active = null;
    if (focus && button.isConnected) button.focus();
  }

  function labelFor(select) {
    return select.getAttribute('aria-label') || [...(select.labels || [])]
      .map(label => {
        const copy = label.cloneNode(true);
        copy.querySelectorAll('input,select,textarea,button,.select-control,.field-hint').forEach(node => node.remove());
        return copy.textContent.replace(/\s+/g, ' ').trim();
      })
      .join(' ').trim() || '选择';
  }

  function sync(select, record) {
    const value = select.selectedOptions[0]?.textContent || '请选择';
    const disabled = select.matches(':disabled');
    if (record.button.parentElement.hidden !== select.hidden) record.button.parentElement.hidden = select.hidden;
    if (record.text.textContent !== value) record.text.textContent = value;
    if (record.button.disabled !== disabled) record.button.disabled = disabled;
    record.button.setAttribute('aria-label', `${labelFor(select)}：${value}`);
    record.button.setAttribute('aria-required', String(select.required));
    if (disabled && active?.select === select) close();
  }

  function enabledOptions() {
    return active?.options.filter(option => !option.disabled && !option.node.hidden) || [];
  }

  function highlight(index) {
    if (!active) return;
    const enabled = enabledOptions();
    for (const option of active.options) option.node.classList.remove('is-active');
    if (!enabled.length) {
      active.index = -1;
      active.button.removeAttribute('aria-activedescendant');
      active.search?.removeAttribute('aria-activedescendant');
      return;
    }
    active.index = (index + enabled.length) % enabled.length;
    const item = enabled[active.index];
    item.node.classList.add('is-active');
    active.button.setAttribute('aria-activedescendant', item.node.id);
    active.search?.setAttribute('aria-activedescendant', item.node.id);
    item.node.scrollIntoView({ block: 'nearest' });
  }

  function choose(item) {
    if (!active || !item || item.disabled) return;
    const select = active.select;
    select.value = item.value;
    close();
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const record = records.get(select);
    if (record && select.isConnected) {
      sync(select, record);
      record.error.hidden = true;
      record.button.removeAttribute('aria-invalid');
      record.button.focus();
    }
  }

  function position() {
    if (!active) return;
    const { button, popup } = active;
    if (!button.isConnected) return close();
    const rect = button.getBoundingClientRect();
    const viewport = window.visualViewport;
    const height = viewport?.height || innerHeight, width = viewport?.width || innerWidth;
    const top = viewport?.offsetTop || 0, left = viewport?.offsetLeft || 0;
    popup.style.width = `${Math.min(Math.max(rect.width, 200), width - 24)}px`;
    popup.style.left = `${Math.max(left + 12, Math.min(rect.left, left + width - popup.offsetWidth - 12))}px`;
    const below = top + height - rect.bottom - 12, above = rect.top - top - 12;
    popup.style.maxHeight = `${Math.max(80, Math.min(320, Math.max(below, above) - 6))}px`;
    popup.style.top = `${below >= Math.min(240, above) ? rect.bottom + 6 : Math.max(top + 12, rect.top - popup.offsetHeight - 6)}px`;
  }

  function navigate(event, select, record) {
    const isOpen = active?.select === select;
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      if (!isOpen) open(select, record, false);
      if (event.key === 'Home') highlight(0);
      else if (event.key === 'End') highlight(enabledOptions().length - 1);
      else if (isOpen) highlight(active.index + (event.key === 'ArrowDown' ? 1 : -1));
      return;
    }
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if ((event.key === 'Enter' || (event.key === ' ' && event.target !== active?.search)) && isOpen) {
      event.preventDefault();
      choose(enabledOptions()[active.index]);
    } else if (event.key === 'Tab' && isOpen) {
      // Restore the trigger before the browser advances through the form's tab order.
      if (event.target === active.search) record.button.focus();
      close();
    } else if (isOpen && event.target !== active.search && event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      typing = Date.now() - typedAt > 800 ? event.key : typing + event.key;
      typedAt = Date.now();
      const index = enabledOptions().findIndex(option => option.label.toLocaleLowerCase().startsWith(typing.toLocaleLowerCase()));
      if (index >= 0) highlight(index);
    }
  }

  function open(select, record, focusSearch = true) {
    if (select.matches(':disabled')) return;
    if (active?.select === select) return close(true);
    close();
    typing = '';
    const popup = document.createElement('div');
    popup.className = 'select-menu';
    const list = document.createElement('div');
    list.id = record.button.getAttribute('aria-controls');
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', labelFor(select));
    const options = [], groups = [];
    let previousGroup = null;
    for (const nativeOption of [...select.options].filter(option => !option.hidden && !option.closest('optgroup[hidden]'))) {
      const group = nativeOption.parentElement?.tagName === 'OPTGROUP' ? nativeOption.parentElement : null;
      if (group && group !== previousGroup) {
        const heading = document.createElement('div');
        heading.className = 'select-group';
        heading.textContent = group.label;
        heading.setAttribute('role', 'presentation');
        list.append(heading);
        groups.push({ heading, group });
      }
      previousGroup = group;
      const node = document.createElement('div');
      node.id = `${list.id}-${options.length}`;
      node.className = 'select-option';
      node.setAttribute('role', 'option');
      node.setAttribute('aria-selected', String(nativeOption.selected));
      const disabled = nativeOption.disabled || !!group?.disabled;
      node.setAttribute('aria-disabled', String(disabled));
      const label = document.createElement('span');
      label.textContent = nativeOption.textContent;
      node.append(label);
      if (nativeOption.selected) {
        const check = document.createElement('span');
        check.textContent = '✓';
        check.setAttribute('aria-hidden', 'true');
        node.append(check);
      }
      const item = { node, value: nativeOption.value, label: nativeOption.textContent, disabled, group };
      node.addEventListener('pointerdown', event => event.preventDefault());
      node.addEventListener('click', () => choose(item));
      list.append(node);
      options.push(item);
    }
    const empty = document.createElement('div');
    empty.className = 'select-empty';
    empty.setAttribute('role', 'status');
    empty.textContent = options.length ? '没有匹配的选项' : '暂无可选项';
    empty.hidden = options.length > 0;
    let search = null;
    if (options.length > 8 || select.dataset.searchable === 'true') {
      const searchWrap = document.createElement('div');
      searchWrap.className = 'select-search';
      search = document.createElement('input');
      search.type = 'search';
      search.placeholder = '搜索选项';
      search.setAttribute('aria-label', `搜索${labelFor(select)}`);
      search.setAttribute('role', 'combobox');
      search.setAttribute('aria-autocomplete', 'list');
      search.setAttribute('aria-expanded', 'true');
      search.setAttribute('aria-controls', list.id);
      search.addEventListener('input', () => {
        const query = search.value.trim().toLocaleLowerCase();
        for (const option of options) option.node.hidden = !option.label.toLocaleLowerCase().includes(query);
        for (const entry of groups) entry.heading.hidden = !options.some(option => option.group === entry.group && !option.node.hidden);
        empty.hidden = options.some(option => !option.node.hidden);
        highlight(0);
        position();
      });
      search.addEventListener('keydown', event => navigate(event, select, record));
      searchWrap.append(search);
      popup.append(searchWrap);
    }
    popup.append(list, empty);
    (select.closest('dialog[open]') || document.body).append(popup);
    active = { select, button: record.button, popup, options, search, index: 0 };
    record.button.setAttribute('aria-expanded', 'true');
    position();
    highlight(Math.max(0, enabledOptions().findIndex(option => option.value === select.value)));
    (search && focusSearch ? search : record.button).focus();
  }

  function enhance(select) {
    const wrap = document.createElement('span');
    wrap.className = 'select-control';
    select.before(wrap);
    wrap.append(select);
    select.classList.add('select-native');
    select.tabIndex = -1;
    select.setAttribute('aria-hidden', 'true');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'select-trigger';
    button.setAttribute('role', 'combobox');
    button.setAttribute('aria-haspopup', 'listbox');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', `select-list-${++serial}`);
    const text = document.createElement('span');
    text.className = 'select-value';
    const arrow = document.createElement('span');
    arrow.className = 'select-chevron';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 7.5 5 5 5-5"/></svg>';
    button.append(text, arrow);
    wrap.append(button);
    const error = document.createElement('small');
    error.className = 'select-error';
    error.hidden = true;
    error.id = `${button.getAttribute('aria-controls')}-error`;
    error.setAttribute('aria-live', 'polite');
    wrap.append(error);
    button.setAttribute('aria-describedby', [select.getAttribute('aria-describedby'), error.id].filter(Boolean).join(' '));
    const record = { button, text, error };
    records.set(select, record);
    sync(select, record);
    button.addEventListener('click', () => open(select, record));
    button.addEventListener('keydown', event => navigate(event, select, record));
    select.addEventListener('change', () => {
      sync(select, record);
      if (select.validity.valid) {
        error.hidden = true;
        button.removeAttribute('aria-invalid');
      }
    });
    select.addEventListener('invalid', event => {
      event.preventDefault();
      button.setAttribute('aria-invalid', 'true');
      button.focus();
      error.textContent = select.validationMessage;
      error.hidden = false;
    });
    select.addEventListener('focus', () => button.focus());
  }

  function scan() {
    scheduled = false;
    for (const [select, record] of records) {
      if (!select.isConnected) {
        if (active?.select === select) close();
        records.delete(select);
      } else sync(select, record);
    }
    for (const select of document.querySelectorAll('select:not([multiple]):not([data-native-select])')) {
      if (!records.has(select) && select.size <= 1) enhance(select);
    }
  }
  const observer = new MutationObserver(() => {
    if (!scheduled) { scheduled = true; queueMicrotask(scan); }
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'hidden', 'required'] });
  scan();
  document.addEventListener('pointerdown', event => {
    if (active && !active.popup.contains(event.target) && !active.button.contains(event.target)) close();
  }, true);
  document.addEventListener('scroll', event => {
    if (active && !active.popup.contains(event.target)) position();
  }, true);
  window.addEventListener('resize', position);
  window.visualViewport?.addEventListener('resize', position);
  document.addEventListener('close', () => close(), true);
  document.addEventListener('reset', () => setTimeout(scan, 0), true);
}
