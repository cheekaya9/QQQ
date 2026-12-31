'use strict';

  /* ================================================================
     SECTION 3: TOAST SYSTEM (Corporate Card Notifications)
     ================================================================ */

  const Toast = {
    _container: null,
    _maxVisible: 3,
    _icons: {
      success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
      error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
      info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
      close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
    },
    _labels: {
      success: 'تم بنجاح',
      error: 'تعذّر التنفيذ',
      info: 'إشعار'
    },
    _init() {
      if (this._container && document.body.contains(this._container)) return;
      this._container = document.createElement('div');
      this._container.className = 'qqq-toast-stack';
      this._container.setAttribute('aria-live', 'polite');
      this._container.setAttribute('aria-atomic', 'false');
      document.body.appendChild(this._container);
    },
    _dismiss(el) {
      if (!el || el._closing) return;
      el._closing = true;
      if (el._timer) { clearTimeout(el._timer); el._timer = null; }
      el.classList.add('is-leaving');
      setTimeout(() => { if (el.parentNode) el.remove(); }, 240);
    },
    _show(message, type) {
      this._init();
      const kind = type === 'success' || type === 'error' ? type : 'info';
      const duration = kind === 'error' ? 4200 : 3200;

      // Limit stacked visible toasts so rapid actions stay clean
      const active = Array.prototype.filter.call(this._container.children, (n) => !n._closing);
      while (active.length >= this._maxVisible) {
        const oldest = active.shift();
        this._dismiss(oldest);
      }

      const el = document.createElement('div');
      el.className = 'qqq-toast qqq-toast--' + kind;
      el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
      el.style.setProperty('--toast-dur', duration + 'ms');

      const iconWrap = document.createElement('div');
      iconWrap.className = 'qqq-toast-icon';
      iconWrap.innerHTML = this._icons[kind];

      const body = document.createElement('div');
      body.className = 'qqq-toast-body';

      const label = document.createElement('div');
      label.className = 'qqq-toast-label';
      label.textContent = this._labels[kind];

      const msg = document.createElement('div');
      msg.className = 'qqq-toast-msg';
      msg.textContent = message == null ? '' : String(message);

      body.appendChild(label);
      body.appendChild(msg);

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'qqq-toast-close';
      closeBtn.setAttribute('aria-label', 'إغلاق الإشعار');
      closeBtn.innerHTML = this._icons.close;
      closeBtn.addEventListener('click', () => this._dismiss(el));

      const bar = document.createElement('div');
      bar.className = 'qqq-toast-progress';

      el.appendChild(iconWrap);
      el.appendChild(body);
      el.appendChild(closeBtn);
      el.appendChild(bar);

      this._container.appendChild(el);

      let remaining = duration;
      let startedAt = Date.now();
      const startTimer = () => {
        startedAt = Date.now();
        el._timer = setTimeout(() => this._dismiss(el), remaining);
      };
      el.addEventListener('mouseenter', () => {
        if (el._closing) return;
        el.classList.add('is-paused');
        if (el._timer) { clearTimeout(el._timer); el._timer = null; }
        remaining = Math.max(400, remaining - (Date.now() - startedAt));
      });
      el.addEventListener('mouseleave', () => {
        if (el._closing) return;
        el.classList.remove('is-paused');
        startTimer();
      });

      startTimer();
    },
    success(msg) { this._show(msg, 'success'); },
    error(msg) { this._show(msg, 'error'); },
    info(msg) { this._show(msg, 'info'); },
  };
