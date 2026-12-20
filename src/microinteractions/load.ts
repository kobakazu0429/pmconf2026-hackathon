// The custom elements from microinteractions.dev, loaded in the browser only: the page is also
// rendered on the server, where HTMLElement does not exist. Elements already on the page are
// upgraded when their definition arrives.
let loading: Promise<void> | null = null;

export function loadMicrointeractions(): Promise<void> {
  loading ??= Promise.all([import("./worm-dots.js"), import("./hold-confirm.js")]).then(
    () => undefined,
  );
  return loading;
}
