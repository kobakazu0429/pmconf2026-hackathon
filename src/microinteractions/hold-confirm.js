/* eslint-disable */
/* Copied from https://microinteractions.dev/hold-confirm/ (## Implementation). Only the text read to
   screen readers was translated to Japanese. Keep the rest as it is: the timings, distances and
   thresholds were tuned together. Lint and formatting are off for this file (.prettierignore). */
const HOLD_DURATION = 1200;
let holdId = 0;
class HoldToConfirm extends HTMLElement {
  #controller;
  connectedCallback() {
    this.#controller = new AbortController();
    const { signal } = this.#controller;
    const button = this.querySelector("button");
    const progress = this.querySelector("[data-hold-progress]");
    const instructions = this.querySelector("[data-hold-instructions]");
    const status = this.querySelector('[role="status"]');
    const dialog = this.querySelector("dialog");
    if (!button || !progress || !instructions || !status || !dialog) {
      throw new Error("HoldToConfirm: missing required elements.");
    }
    let activeInput = null;
    let spent = false;
    let pointerHold;
    let holdStart = 0;
    let holdTimer;
    let resetTimer;
    let scrollStyle;
    const unlockScroll = () => {
      if (!scrollStyle) return;
      Object.assign(document.documentElement.style, scrollStyle);
      scrollStyle = void 0;
    };
    button.style.setProperty("--hold-duration", `${HOLD_DURATION}ms`);
    instructions.id = `hold-instructions-${++holdId}`;
    instructions.textContent = `${HOLD_DURATION / 1e3}秒押し続けると実行します。途中で離すと取り消します。クリックすると確認のダイアログが開きます。`;
    button.setAttribute("aria-describedby", instructions.id);
    const reset = () => {
      button.dataset.state = "idle";
      button.removeAttribute("aria-disabled");
      status.textContent = "";
    };
    const startHold = (input, type) => {
      progress.getAnimations().forEach((animation) => animation.finish());
      activeInput = input;
      holdStart = performance.now();
      status.textContent = "";
      button.dataset.input = type;
      button.dataset.state = "holding";
      holdTimer = setTimeout(confirmHold, HOLD_DURATION);
    };
    const disarm = () => {
      delete button.dataset.pressed;
      clearTimeout(holdTimer);
      if (button.dataset.state !== "holding") return;
      button.dataset.state = "idle";
      if (performance.now() - holdStart > 300)
        status.textContent = "取り消しました";
    };
    const cancelHold = () => {
      activeInput = null;
      pointerHold?.abort();
      pointerHold = void 0;
      disarm();
    };
    const isOver = (event) => {
      const rect = button.getBoundingClientRect();
      const x = event.width / 2;
      const y = event.height / 2;
      return event.clientX + x >= rect.left && event.clientX - x <= rect.right && event.clientY + y >= rect.top && event.clientY - y <= rect.bottom;
    };
    const confirmHold = () => {
      spent = true;
      button.dataset.state = "confirmed";
      button.setAttribute("aria-disabled", "true");
      status.textContent = "実行しました";
      resetTimer = setTimeout(reset, 1400);
      button.dispatchEvent(new CustomEvent("holdconfirm", { bubbles: true }));
    };
    button.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || !event.isPrimary || button.matches(":disabled"))
          return;
        event.preventDefault();
        button.dataset.pointerFocus = "";
        button.focus({ preventScroll: true });
        if (activeInput !== null || button.dataset.state === "confirmed")
          return;
        spent = false;
        button.setPointerCapture(event.pointerId);
        button.dataset.pressed = "";
        startHold(event.pointerId, "pointer");
        pointerHold = new AbortController();
        document.addEventListener(
          "scroll",
          (scroll) => {
            if (scroll.target.contains(button)) cancelHold();
          },
          { capture: true, signal: pointerHold.signal }
        );
      },
      { signal }
    );
    button.addEventListener(
      "pointermove",
      (event) => {
        if (activeInput !== event.pointerId) return;
        const armed = "pressed" in button.dataset;
        const over = isOver(event);
        if (armed && !over) disarm();
        else if (!armed && over && !spent && button.dataset.state === "idle") {
          button.dataset.pressed = "";
          startHold(event.pointerId, "pointer");
        }
      },
      { signal }
    );
    button.addEventListener(
      "lostpointercapture",
      (event) => {
        if (activeInput === event.pointerId) cancelHold();
      },
      { signal }
    );
    button.addEventListener(
      "contextmenu",
      (event) => {
        if (button.dataset.state === "holding") event.preventDefault();
      },
      { signal }
    );
    button.addEventListener(
      "blur",
      () => {
        delete button.dataset.pointerFocus;
        cancelHold();
      },
      { signal }
    );
    window.addEventListener("blur", cancelHold, { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) cancelHold();
      },
      { signal }
    );
    button.addEventListener(
      "keydown",
      (event) => {
        delete button.dataset.pointerFocus;
        if (event.key === "Escape" && button.dataset.state === "holding") {
          event.preventDefault();
          event.stopPropagation();
          cancelHold();
          return;
        }
        if (event.key !== " " && event.key !== "Enter") return;
        if (event.metaKey || event.ctrlKey || event.altKey || button.matches(":disabled")) return;
        event.preventDefault();
        if (event.repeat || activeInput !== null || button.dataset.state === "confirmed")
          return;
        startHold(event.key, "keyboard");
      },
      { signal }
    );
    button.addEventListener(
      "keyup",
      (event) => {
        if (event.key === " ") event.preventDefault();
        if (activeInput === event.key) cancelHold();
      },
      { signal }
    );
    button.addEventListener(
      "click",
      (event) => {
        if (event.detail !== 0 || activeInput !== null || button.dataset.state === "confirmed")
          return;
        status.textContent = "";
        dialog.returnValue = "";
        dialog.showModal();
        const { overflow, scrollbarGutter } = document.documentElement.style;
        scrollStyle = { overflow, scrollbarGutter };
        document.documentElement.style.scrollbarGutter = "stable";
        document.documentElement.style.overflow = "hidden";
      },
      { signal }
    );
    dialog.addEventListener(
      "click",
      (event) => {
        const choice = event.target.closest("button[value]");
        if (choice) dialog.close(choice.value);
      },
      { signal }
    );
    dialog.addEventListener(
      "close",
      () => {
        unlockScroll();
        if (dialog.returnValue !== "confirm") {
          status.textContent = "取り消しました";
          return;
        }
        button.dataset.input = "virtual";
        confirmHold();
      },
      { signal }
    );
    signal.addEventListener("abort", () => {
      unlockScroll();
      cancelHold();
      clearTimeout(resetTimer);
      reset();
    });
  }
  disconnectedCallback() {
    this.#controller?.abort();
  }
}
const define = () => customElements.define("hold-to-confirm", HoldToConfirm);
if (document.readyState === "loading")
  document.addEventListener("DOMContentLoaded", define);
else define();
