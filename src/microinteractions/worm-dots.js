/* eslint-disable */
/* Copied from https://microinteractions.dev/worm-dots/ (## Implementation). Only the text read to
   screen readers was translated to Japanese. Keep the rest as it is: the timings, distances and
   thresholds were tuned together. Lint and formatting are off for this file (.prettierignore). */
const TRAIL_START = 0.5;
const MOUSE_SLOP = 4;
const TOUCH_SLOP = 10;
const SNAP = 180;
const TRAVEL = 280;
const PER_DOT = 20;
const CATCH_UP = 60;
const PRESS_DELAY = 100;
const TOUCH_GHOST = 50;
const ANNOUNCE_AFTER = 250;
const easeOut = (t) => {
  const at = (a, b, s2) => 3 * a * s2 * (1 - s2) ** 2 + 3 * b * s2 * s2 * (1 - s2) + s2 ** 3;
  let lo = 0;
  let hi = 1;
  let s = t;
  for (let i = 0; i < 20; i++) {
    const x = at(0.23, 0.32, s);
    if (Math.abs(x - t) < 1e-5) break;
    if (x < t) lo = s;
    else hi = s;
    s = (lo + hi) / 2;
  }
  return at(1, 1, s);
};
const clamp = (value, min = 0, max = 1) => Math.min(Math.max(value, min), max);
const smoothstep = (t) => t * t * (3 - 2 * t);
class WormDots extends HTMLElement {
  #controller;
  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const track = this.querySelector("[data-track]");
    const strip = this.querySelector("[data-strip]");
    const worm = this.querySelector("[data-worm]");
    const halo = this.querySelector("[data-ring]");
    const counter = this.querySelector("[data-counter]");
    const status = this.querySelector("[data-status]");
    const slides = [...this.querySelectorAll("[data-slide]")];
    const dots = [...this.querySelectorAll("[data-dot]")];
    if (!track || !strip || !worm || !halo || slides.length < 2 || slides.length !== dots.length) {
      throw new Error("WormDots: needs a track, a strip, a worm, a ring, and one dot per slide.");
    }
    const count = slides.length;
    const last = count - 1;
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
    let size = { dot: 0, pill: 0, gap: 0, ring: 0, step: 0 };
    const measure = () => {
      const style = getComputedStyle(this);
      const read = (name) => parseFloat(style.getPropertyValue(name)) || 0;
      size = {
        dot: read("--wd-dot"),
        pill: read("--wd-pill"),
        gap: read("--wd-gap"),
        ring: read("--wd-ring"),
        step: slides[1].offsetLeft - slides[0].offsetLeft
      };
    };
    const position = () => size.step > 0 ? clamp(track.scrollLeft / size.step, 0, last) : 0;
    let current = -1;
    let drawn = 0;
    let frame = 0;
    let driving = false;
    let pointer;
    let hovered = -1;
    const placeRing = (index, instant) => {
      hovered = index;
      const pad = size.ring - size.dot;
      const width = index === current ? Math.max(size.ring, size.pill + pad) : size.ring;
      if (instant) halo.style.transition = "none";
      halo.style.transform = `translateX(${index * size.gap + size.gap / 2 - width / 2}px)`;
      halo.style.width = `${width}px`;
      if (instant) {
        void halo.offsetWidth;
        halo.style.transition = "";
      }
    };
    const hideRing = () => {
      hovered = -1;
      halo.removeAttribute("data-visible");
    };
    let spoken = 0;
    let quiet = 0;
    const announceLater = () => {
      clearTimeout(quiet);
      quiet = window.setTimeout(() => {
        if (pointer !== void 0 || current === spoken) return;
        spoken = current;
        if (strip.contains(document.activeElement)) dots[current].focus({ preventScroll: true });
        else if (status) status.textContent = `${count}枚中 ${current + 1}枚目`;
      }, ANNOUNCE_AFTER);
    };
    const render = () => {
      const p = position();
      drawn = p;
      const i = Math.min(Math.floor(p), last);
      const f = p - i;
      const span = 1 - TRAIL_START;
      const lead = smoothstep(clamp(f / span));
      const trail = smoothstep(clamp((f - TRAIL_START) / span));
      const left = i * size.gap + size.gap / 2 - size.pill / 2 + size.gap * trail;
      const right = i * size.gap + size.gap / 2 + size.pill / 2 + size.gap * lead;
      worm.style.transform = `translateX(${left}px)`;
      worm.style.width = `${right - left}px`;
      const nearest = Math.round(p);
      if (nearest === current) return;
      current = nearest;
      dots.forEach((dot, index) => {
        dot.tabIndex = index === nearest ? 0 : -1;
        if (index === nearest) dot.setAttribute("aria-current", "true");
        else dot.removeAttribute("aria-current");
      });
      if (counter) counter.textContent = `${nearest + 1} / ${count}`;
      if (hovered >= 0) placeRing(hovered, false);
    };
    track.addEventListener(
      "scroll",
      () => {
        render();
        announceLater();
      },
      { passive: true, signal }
    );
    const takeOver = () => {
      cancelAnimationFrame(frame);
      driving = true;
      track.style.scrollSnapType = "none";
    };
    const release = () => {
      cancelAnimationFrame(frame);
      driving = false;
      track.style.scrollSnapType = "";
    };
    const jump = (index) => {
      takeOver();
      track.scrollLeft = index * size.step;
      render();
      release();
    };
    const travel = (index, duration) => {
      const from2 = position();
      if (reduceMotion.matches || Math.abs(index - from2) < 1e-3) return jump(index);
      takeOver();
      const start = performance.now();
      const tick = (now) => {
        const t = clamp((now - start) / duration);
        track.scrollLeft = (from2 + (index - from2) * easeOut(t)) * size.step;
        render();
        if (t < 1) frame = requestAnimationFrame(tick);
        else release();
      };
      frame = requestAnimationFrame(tick);
    };
    const settle = (index, duration) => {
      if (strip.contains(document.activeElement)) {
        spoken = index;
        dots[index].focus({ preventScroll: true });
      }
      travel(index, duration);
    };
    const yieldToTrack = () => driving && pointer === void 0 && release();
    track.addEventListener("pointerdown", (event) => event.pointerType !== "mouse" && yieldToTrack(), { signal });
    track.addEventListener("wheel", (event) => Math.abs(event.deltaX) > Math.abs(event.deltaY) && yieldToTrack(), {
      passive: true,
      signal
    });
    const toPosition = (clientX) => clamp((clientX - dots[0].getBoundingClientRect().left - size.gap / 2) / size.gap, 0, last);
    let downX = 0;
    let slop = MOUSE_SLOP;
    let goal = 0;
    let from = 0;
    let caught = false;
    let scrubbing = false;
    let pressed;
    let pressTimer = 0;
    let lastTouch = -Infinity;
    const unpress = () => {
      clearTimeout(pressTimer);
      pressed?.removeAttribute("data-pressed");
      pressed = void 0;
    };
    const follow = () => {
      caught = false;
      let then = performance.now();
      const tick = (now) => {
        const elapsed = Math.max(now - then, 0);
        then = now;
        const p = position();
        if (!caught && Math.abs(goal - p) < 0.05) caught = true;
        const blend = reduceMotion.matches || caught ? 1 : 1 - Math.exp(-elapsed / CATCH_UP);
        track.scrollLeft = (p + (goal - p) * blend) * size.step;
        render();
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    strip.addEventListener(
      "pointerdown",
      (event) => {
        if (pointer !== void 0 || event.button !== 0) return;
        pointer = event.pointerId;
        downX = event.clientX;
        const fine = event.pointerType === "mouse";
        slop = fine ? MOUSE_SLOP : TOUCH_SLOP;
        const target = dots[Math.round(toPosition(downX))];
        pressed = target;
        if (fine) target.setAttribute("data-pressed", "");
        else pressTimer = window.setTimeout(() => target.setAttribute("data-pressed", ""), PRESS_DELAY);
        strip.setPointerCapture(event.pointerId);
      },
      { signal }
    );
    strip.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== pointer) return;
        if (!scrubbing) {
          if (Math.abs(event.clientX - downX) < slop) return;
          scrubbing = true;
          from = Math.round(position());
          unpress();
          takeOver();
          this.toggleAttribute("data-scrubbing", true);
          follow();
        }
        goal = toPosition(event.clientX);
      },
      { signal }
    );
    const end = (event) => {
      if (event.pointerId !== pointer) return;
      const committed = event.type === "pointerup";
      pointer = void 0;
      unpress();
      this.removeAttribute("data-scrubbing");
      if (hovered >= 0 && !strip.matches(":hover")) hideRing();
      const wasScrubbing = scrubbing;
      scrubbing = false;
      if (wasScrubbing) cancelAnimationFrame(frame);
      if (!committed) {
        if (wasScrubbing) travel(Math.round(position()), SNAP);
        return;
      }
      if (!wasScrubbing) {
        const index = Math.round(toPosition(downX));
        settle(index, TRAVEL + PER_DOT * Math.max(Math.abs(index - position()) - 1, 0));
        return;
      }
      settle(Math.round(goal), SNAP);
    };
    strip.addEventListener("pointerup", end, { signal });
    strip.addEventListener("pointercancel", end, { signal });
    strip.addEventListener("lostpointercapture", end, { signal });
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape" || pointer === void 0) return;
        event.preventDefault();
        const id = pointer;
        pointer = void 0;
        unpress();
        this.removeAttribute("data-scrubbing");
        if (strip.hasPointerCapture(id)) strip.releasePointerCapture(id);
        if (scrubbing) travel(from, SNAP);
        scrubbing = false;
      },
      { signal }
    );
    strip.addEventListener(
      "pointerup",
      (event) => {
        if (event.pointerType !== "mouse") lastTouch = performance.now();
      },
      { signal }
    );
    const afterTouch = () => performance.now() - lastTouch < TOUCH_GHOST;
    strip.addEventListener(
      "click",
      (event) => {
        const dot = event.target.closest("[data-dot]");
        if (!dot || event.detail !== 0) return;
        spoken = dots.indexOf(dot);
        jump(spoken);
      },
      { signal }
    );
    strip.addEventListener(
      "keydown",
      (event) => {
        let next;
        if (event.key === "ArrowRight") next = Math.min(current + 1, last);
        else if (event.key === "ArrowLeft") next = Math.max(current - 1, 0);
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = last;
        if (next === void 0) return;
        event.preventDefault();
        spoken = next;
        jump(next);
        dots[next].focus({ preventScroll: true });
      },
      { signal }
    );
    strip.addEventListener(
      "pointerenter",
      (event) => {
        if (event.pointerType !== "mouse" || !finePointer.matches || afterTouch()) return;
        placeRing(Math.round(toPosition(event.clientX)), true);
        halo.setAttribute("data-visible", "");
      },
      { signal }
    );
    strip.addEventListener(
      "pointermove",
      (event) => {
        if (hovered < 0 || event.pointerType !== "mouse" || afterTouch()) return;
        const index = Math.round(toPosition(event.clientX));
        if (index !== hovered) placeRing(index, false);
      },
      { signal }
    );
    strip.addEventListener("pointerleave", () => pointer === void 0 && hideRing(), { signal });
    const observer = new ResizeObserver(() => {
      measure();
      if (!driving) track.scrollLeft = drawn * size.step;
      render();
    });
    observer.observe(track);
    signal.addEventListener("abort", () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(quiet);
      track.style.scrollSnapType = "";
      unpress();
      hideRing();
      this.removeAttribute("data-scrubbing");
    });
    measure();
    render();
  }
  disconnectedCallback() {
    this.#controller?.abort();
  }
}
const define = () => {
  if (!customElements.get("worm-dots")) customElements.define("worm-dots", WormDots);
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", define);
else define();
