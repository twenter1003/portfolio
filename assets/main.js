/* 세 개의 문: 문 타일, 스크롤로 열리는 문, 실제 앱을 여는 창. */
(() => {
  "use strict";

  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  /* 첫 화면의 세 문이 차례로 살짝 열린다 */
  function initHeroDoors() {
    const doors = document.querySelector(".doors");
    if (!doors) return;
    const SETTLE_MS = 1600;
    requestAnimationFrame(() => requestAnimationFrame(() => doors.classList.add("is-ready")));
    window.setTimeout(() => doors.classList.add("is-settled"), SETTLE_MS);
  }

  /* 스크롤에 따라 두 글자가 문짝처럼 갈라지고, 그 사이로 창이 자란다 */
  function initScenes() {
    const scenes = Array.from(document.querySelectorAll("[data-scene]"));
    if (!scenes.length || reduceMotion.matches || !("IntersectionObserver" in window)) return;
    root.classList.add("js-motion");

    const active = new Set();
    let queued = false;

    const paint = (scene) => {
      const rect = scene.getBoundingClientRect();
      const travel = Math.max(1, rect.height - window.innerHeight);
      const p = clamp(-rect.top / travel, 0, 1);
      scene.style.setProperty("--open", smooth(0.08, 0.6, p).toFixed(4));
      scene.style.setProperty("--grow", smooth(0.14, 0.66, p).toFixed(4));
      scene.style.setProperty("--cap", (1 - smooth(0.04, 0.28, p)).toFixed(4));
    };
    const update = () => {
      queued = false;
      active.forEach(paint);
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(update);
    };

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          active.add(entry.target);
        } else {
          paint(entry.target);
          active.delete(entry.target);
        }
      });
      queue();
    });
    scenes.forEach((scene) => {
      paint(scene);
      io.observe(scene);
    });
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
  }

  /* 창: 누르면 그 자리에서 화면 가득 커지고, 안의 실제 앱을 바로 쓸 수 있다 */
  function initWindows() {
    const NAV_DELAY_MS = 120;
    let current = null;
    let returnFocus = null;

    const freshUrl = (href) => {
      const url = new URL(href);
      url.searchParams.set("open", String(Date.now()));
      return url.toString();
    };

    const partsOf = (win) => ({
      stage: win.closest(".stage"),
      frame: win.querySelector("iframe"),
      tab: win.querySelector(".win-tab"),
      close: win.querySelector(".win-close"),
      traps: win.querySelectorAll(".trap"),
    });

    const flipFrom = (win, from) => {
      if (reduceMotion.matches) return;
      const to = win.getBoundingClientRect();
      if (!to.width || !to.height) return;
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      const sx = from.width / to.width;
      const sy = from.height / to.height;
      win.style.setProperty("--fx", `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`);
      win.classList.add("is-flip");
      win.getBoundingClientRect();
      requestAnimationFrame(() => win.classList.remove("is-flip"));
    };

    const open = (win, href, origin) => {
      if (current) close();
      const { stage, frame, tab, close: closeBtn, traps } = partsOf(win);
      if (!frame || !closeBtn) return;
      const from = (origin || win).getBoundingClientRect();
      if (href && tab) tab.href = href;
      returnFocus = document.activeElement;
      if (stage) stage.classList.add("is-raised");
      win.classList.add("is-open");
      win.setAttribute("role", "dialog");
      win.setAttribute("aria-modal", "true");
      root.classList.add("is-locked");
      frame.tabIndex = 0;
      traps.forEach((trap) => { trap.tabIndex = 0; });
      current = win;
      flipFrom(win, from);
      closeBtn.focus({ preventScroll: true });
      /* 앱을 새로 불러와야 앱이 직접 #장 위치로 이동한다.
         이미 열린 앱에서 # 부분만 바꾸면 위쪽 내용이 펼쳐지며 위치가 어긋난다. */
      if (href) window.setTimeout(() => { frame.src = freshUrl(href); }, NAV_DELAY_MS);
    };

    function close() {
      if (!current) return;
      const win = current;
      const { stage, frame, traps } = partsOf(win);
      win.classList.remove("is-open", "is-flip");
      win.removeAttribute("role");
      win.removeAttribute("aria-modal");
      if (stage) stage.classList.remove("is-raised");
      root.classList.remove("is-locked");
      if (frame) frame.tabIndex = -1;
      traps.forEach((trap) => { trap.tabIndex = -1; });
      current = null;
      if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
    }

    document.addEventListener("click", (event) => {
      const opener = event.target.closest("[data-open]");
      if (opener) {
        const win = document.getElementById(opener.dataset.open);
        if (!win) return;
        event.preventDefault();
        const fromInside = win.contains(opener);
        open(win, opener.dataset.href, fromInside ? null : opener);
        return;
      }
      if (event.target.closest("[data-close]")) close();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && current) close();
    });

    /* 열린 창 안에서만 탭 이동이 돌도록 양 끝에 보초를 둔다 */
    document.addEventListener("focusin", (event) => {
      const trap = event.target.closest && event.target.closest(".trap");
      if (!trap || !current || !current.contains(trap)) return;
      const { frame, tab } = partsOf(current);
      const target = trap.dataset.trap === "start" ? frame : tab;
      if (target) target.focus();
    });
  }

  /* 지금 보고 있는 문을 위쪽 막대에 표시한다 */
  function initNav() {
    const links = Array.from(document.querySelectorAll(".bar nav a"));
    if (!links.length || !("IntersectionObserver" in window)) return;
    const byId = new Map(links.map((a) => [a.getAttribute("href").slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const link = byId.get(entry.target.id);
        if (!link) return;
        if (entry.isIntersecting) {
          links.forEach((a) => a.removeAttribute("aria-current"));
          link.setAttribute("aria-current", "true");
        } else if (link.getAttribute("aria-current")) {
          link.removeAttribute("aria-current");
        }
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    byId.forEach((_, id) => {
      const section = document.getElementById(id);
      if (section) io.observe(section);
    });
  }

  initHeroDoors();
  initScenes();
  initWindows();
  initNav();
})();
