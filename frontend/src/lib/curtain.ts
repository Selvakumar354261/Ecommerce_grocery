const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Green panels sweep over the screen, the page changes behind them, and they sweep away again. */
export async function sweep(change: () => void | Promise<void>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return void (await change());
  const curtain = document.createElement("div");
  curtain.className = "curtain"; curtain.setAttribute("aria-hidden", "true");
  curtain.innerHTML = '<i></i><i></i><i></i><img src="/chinnu-logo-transparent.png" alt="">';
  document.body.append(curtain);
  try { await wait(640); await change(); await wait(120); }
  finally { curtain.classList.add("open"); setTimeout(() => curtain.remove(), 900); }
}
