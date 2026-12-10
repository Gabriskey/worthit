const CLOUD_LOADING_APPS =
  new Set([
    "home",
    "earnit",
    "spendit",
    "planit",
    "wishlist",
    "saveit",
    "ownit"
  ]);
const blockedPageElements = new Map();

function resetCloudError() {
  for (const [element, previous] of blockedPageElements) element.inert = previous;
  blockedPageElements.clear();
  const screen = document.querySelector("[data-worthit-cloud-loading]");
  if (!screen) return;
  screen.classList.remove("is-error");
  screen.removeAttribute("role");
  screen.querySelector("button")?.remove();
  screen.querySelector(".worthit-cloud-loading__text").textContent = "Loading WorthIt...";
}


function shouldShowCloudLoading() {
  const shell =
    document.getElementById(
      "worthitShell"
    );

  const appName =
    String(
      shell?.dataset.app || ""
    )
      .trim()
      .toLowerCase();

  return CLOUD_LOADING_APPS.has(
    appName
  );
}

function createCloudLoadingScreen() {
  if (
    document.querySelector(
      "[data-worthit-cloud-loading]"
    )
  ) {
    return;
  }

  const loadingScreen =
    document.createElement("div");

  loadingScreen.className =
    "worthit-cloud-loading";

  loadingScreen.dataset
    .worthitCloudLoading = "";

  loadingScreen.innerHTML = `
    <div class="worthit-cloud-loading__inner">
      <div class="worthit-cloud-loading__mark">
        <img src="/assets/worthit_favicon.png?v=20261210-branding-1" width="56" height="56" alt="">
      </div>

      <div class="worthit-cloud-loading__text">
        Loading WorthIt...
      </div>
    </div>
  `;

  document.body.appendChild(
    loadingScreen
  );
}


function showCloudLoading() {
  if (!shouldShowCloudLoading()) {
    return;
  }

  createCloudLoadingScreen();
  resetCloudError();

  document.documentElement.classList.add(
    "worthit-cloud-is-loading"
  );
}


function hideCloudLoading() {
  document.documentElement.classList.remove(
    "worthit-cloud-is-loading"
  );
}

function failCloudLoading(message) {
  createCloudLoadingScreen();
  hideCloudLoading();
  const screen = document.querySelector("[data-worthit-cloud-loading]");
  if (!screen) return;
  screen.classList.add("is-error");
  const text = screen.querySelector(".worthit-cloud-loading__text");
  text.textContent = message;
  screen.setAttribute("role", "alert");
  if (!screen.querySelector("button")) {
    const reload = document.createElement("button");
    reload.className = "btn";
    reload.type = "button";
    reload.textContent = "Reload latest data";
    reload.addEventListener("click", async () => {
      const confirmed = !window.WorthItModal || await window.WorthItModal.confirm(
        "Reload the latest cloud data? Any changes that did not reach the cloud will be discarded.",
        { title: "Reload latest data?", confirmLabel: "Reload" }
      );
      if (confirmed) window.location.reload();
    });
    screen.querySelector(".worthit-cloud-loading__inner").appendChild(reload);
  }
  screen.querySelector("button").focus();
  // Keep keyboard users out of forms whose cloud data is unavailable.
  for (const child of document.body.children) {
    if (child !== screen && !["worthitShell", "worthitUniversalDialog"].includes(child.id) && child.tagName !== "SCRIPT") {
      if (!blockedPageElements.has(child)) blockedPageElements.set(child, child.inert);
      child.inert = true;
    }
  }
}

window.failWorthItCloudLoading = failCloudLoading;
window.resetWorthItCloudError = resetCloudError;

let pendingFinancialSaves = 0;
window.addEventListener("worthit:cloud-saving", event => {
  if (event.detail?.financial !== false) pendingFinancialSaves++;
});
for (const name of ["worthit:cloud-saved", "worthit:cloud-error"]) {
  window.addEventListener(name, event => {
    if (event.detail?.financial !== false) pendingFinancialSaves = Math.max(0, pendingFinancialSaves - 1);
  });
}
window.addEventListener("beforeunload", event => {
  if (pendingFinancialSaves > 0) {
    event.preventDefault();
    event.returnValue = "";
  }
});


window.showWorthItCloudLoading =
  showCloudLoading;

window.hideWorthItCloudLoading =
  hideCloudLoading;

  window.finishWorthItCloudLoading =
  hideCloudLoading;


if (
  document.readyState === "loading"
) {
  document.addEventListener(
    "DOMContentLoaded",
    showCloudLoading,
    { once: true }
  );
} else {
  showCloudLoading();
}
