import LibcurlClient from "@mercuryworkshop/libcurl-transport";
import { defaultConfigDev } from "@mercuryworkshop/scramjet";
import { Controller } from "@mercuryworkshop/scramjet-controller";
import {
  EventHandlerPlugin,
  HttpCachePlugin,
  ManagedPlugin,
  UrlWatcherPlugin,
} from "@mercuryworkshop/scramjet-utils";

const form = document.querySelector("#address-form");
const addressInput = document.querySelector("#address");
const proxyPicker = document.querySelector("#proxy-picker");
const openProxyButton = document.querySelector("#open-proxy");
const fullscreenButton = document.querySelector("#fullscreen-toggle");
const browserFrame = document.querySelector("#browser-frame");
const browserViews = document.querySelector("#browser-views");
const tabBar = document.querySelector("#tab-bar");
const newTabButton = document.querySelector("#new-tab");
const status = document.querySelector("#browser-status");

let controller;
let activeTab;
let nextTabId = 1;
const tabs = [];

class TargetBlankTabsPlugin extends ManagedPlugin {
  constructor(onNewTab) {
    super("target-blank-tabs", ["event-handler"]);
    this.onNewTab = onNewTab;
  }

  install(frame) {
    super.install(frame);
    this.tap(
      frame.hooks.init.post,
      ({ window: proxyWindow, client }) => {
        const eventHandler = frame.getPlugin("event-handler");
        const getDefaultTarget = () =>
          proxyWindow.document.querySelector("base[target]")?.target ?? "";
        const openTargetBlankLink = (event, button) => {
          if (event.button !== button || event.defaultPrevented) return;

          const link = event
            .composedPath()
            .find(
              (target) =>
                target instanceof proxyWindow.HTMLAnchorElement ||
                target instanceof proxyWindow.HTMLAreaElement
            );
          if (!link || link.hasAttribute("download")) return;

          const target = link.target || getDefaultTarget();
          if (target.toLowerCase() !== "_blank") return;

          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          this.onNewTab(link.href, null, "_blank", false);
        };

        eventHandler.addEventListener(
          proxyWindow.document,
          "click",
          (event) => openTargetBlankLink(event, 0)
        );
        eventHandler.addEventListener(
          proxyWindow.document,
          "auxclick",
          (event) => openTargetBlankLink(event, 1)
        );
        eventHandler.addEventListener(
          proxyWindow.document,
          "submit",
          (event) => {
            if (event.defaultPrevented) return;

            const form = event
              .composedPath()
              .find((target) => target instanceof proxyWindow.HTMLFormElement);
            if (!form) return;

            const submitterTarget = event.submitter?.formTarget ?? "";
            const target = submitterTarget || form.target || getDefaultTarget();
            if (target.toLowerCase() !== "_blank") return;

            const popupTab = this.onNewTab("about:blank", proxyWindow, "", true);
            if (!popupTab) return;
            form.target = popupTab.windowName;
            if (event.submitter?.hasAttribute("formtarget")) {
              event.submitter.formTarget = popupTab.windowName;
            }
          }
        );

        const proxyPermissions = [
          "autoplay",
          "clipboard-read",
          "clipboard-write",
          "cross-origin-isolated",
          "encrypted-media",
          "fullscreen",
          "gamepad",
          "pointer-lock",
          "picture-in-picture",
          "screen-wake-lock",
        ].join("; ");
        const grantFramePermissions = () => {
          for (const childFrame of proxyWindow.document.querySelectorAll("iframe")) {
            const existing = new Set(
              (childFrame.getAttribute("allow") ?? "")
                .split(";")
                .map((permission) => permission.trim())
                .filter(Boolean)
            );
            for (const permission of proxyPermissions.split("; ")) {
              existing.add(permission);
            }
            childFrame.setAttribute("allow", [...existing].join("; "));
          }
        };
        grantFramePermissions();
        const observer = new proxyWindow.MutationObserver(grantFramePermissions);
        observer.observe(proxyWindow.document, {
          childList: true,
          subtree: true,
        });

        client.Proxy("window.open", {
          apply: (context) => {
            const [rawUrl, target, features] = context.args;
            const targetName = typeof target === "string" ? target : "";
            if (["_self", "_top", "_parent"].includes(targetName.toLowerCase())) {
              return context.call();
            }

            const popupAddress = rawUrl ? String(rawUrl).trim() : "about:blank";
            let decodedPopupAddress = popupAddress;
            for (let attempt = 0; attempt < 2; attempt += 1) {
              if (/^(?:https?:|about:)/i.test(decodedPopupAddress)) break;
              try {
                const decodedAddress = decodeURIComponent(decodedPopupAddress);
                if (decodedAddress === decodedPopupAddress) break;
                decodedPopupAddress = decodedAddress;
              } catch {
                break;
              }
            }
            const targetUrl = new URL(decodedPopupAddress, client.url.href);
            if (!["http:", "https:", "about:"].includes(targetUrl.protocol)) {
              return context.call();
            }

            const noOpener =
              /(?:^|[\s,])(?:noopener|noreferrer)(?:\s*=\s*(?:yes|1|true))?(?:$|[\s,])/i.test(
                String(features ?? "")
              );
            const popupTab = this.onNewTab(
              targetUrl.href,
              noOpener ? null : proxyWindow,
              noOpener ? "_blank" : targetName,
              true
            );
            context.return(
              noOpener ? null : popupTab?.iframe.contentWindow ?? null
            );
          },
        });
      },
      { after: ["event-handler"] }
    );
  }
}

function showStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function normalizeAddress(value) {
  let address = value.trim();
  if (!address) {
    throw new Error("Enter a URL or search term.");
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (/^https?:\/\//i.test(address)) break;
    try {
      const decodedAddress = decodeURIComponent(address);
      if (decodedAddress === address) break;
      address = decodedAddress;
    } catch {
      break;
    }
  }

  if (/^https?:\/\//i.test(address)) {
    return new URL(address).href;
  }

  if (address.startsWith("//")) {
    return new URL(`https:${address}`).href;
  }

  if (!/\s/.test(address) && address.includes(".")) {
    return new URL(`https://${address}`).href;
  }

  return `https://duckduckgo.com/?q=${encodeURIComponent(address)}`;
}

function getTabLabel(url) {
  try {
    return new URL(url).hostname || "New tab";
  } catch {
    return "New tab";
  }
}

function updateTabLabel(tab) {
  tab.selectButton.textContent = tab.label;
  tab.selectButton.title = tab.url;
}

function selectTab(tab) {
  activeTab = tab;
  for (const candidate of tabs) {
    const isActive = candidate === tab;
    candidate.element.classList.toggle("active", isActive);
    candidate.iframe.classList.toggle("active", isActive);
    candidate.selectButton.setAttribute("aria-selected", String(isActive));
  }

  addressInput.value = tab.url;
  updateFullscreenButton();
  tab.iframe.focus();
}

async function closeTab(tab) {
  const index = tabs.indexOf(tab);
  if (index === -1) return;

  const wasActive = activeTab === tab;
  try {
    if (document.fullscreenElement === tab.iframe) {
      await document.exitFullscreen();
    }
  } catch (error) {
    showStatus(`Could not close fullscreen tab: ${error.message}`, true);
    return;
  }

  tabs.splice(index, 1);
  const frameIndex = controller.frames.indexOf(tab.frame);
  if (frameIndex !== -1) controller.frames.splice(frameIndex, 1);
  tab.element.remove();
  tab.iframe.remove();

  for (const candidate of tabs) updateTabLabel(candidate);

  if (tabs.length === 0) {
    openInternalTab("https://duckduckgo.com/");
  } else if (wasActive) {
    selectTab(tabs[Math.min(index, tabs.length - 1)]);
  }
}

function updateFullscreenButton() {
  fullscreenButton.disabled = !document.fullscreenEnabled || !activeTab;
  const isFullscreen = document.fullscreenElement === activeTab?.iframe;
  fullscreenButton.textContent = isFullscreen ? "Exit fullscreen" : "Fullscreen";
  fullscreenButton.setAttribute("aria-pressed", String(isFullscreen));
}

function openInternalTab(url, iframe, openerWindow, windowName, isPopup = false) {
  const tab = {
    id: nextTabId++,
    url,
    label: getTabLabel(url),
    iframe: iframe ?? document.createElement("iframe"),
    frame: null,
    element: document.createElement("div"),
    selectButton: document.createElement("button"),
  };
  const isReusableWindowName =
    windowName &&
    !["_blank", "_self", "_top", "_parent"].includes(windowName.toLowerCase());
  if (isReusableWindowName || isPopup) {
    tab.windowName = isReusableWindowName
      ? windowName
      : `scramjet-popup-${tab.id}`;
    tab.iframe.name = tab.windowName;
  }
  tab.iframe.title = `Scramjet tab ${tab.id}`;
  tab.iframe.allow = [
    "autoplay",
    "clipboard-read",
    "clipboard-write",
    "cross-origin-isolated",
    "encrypted-media",
    "fullscreen",
    "gamepad",
    "pointer-lock",
    "picture-in-picture",
    "screen-wake-lock",
  ].join("; ");
  tab.iframe.allowFullscreen = true;
  tab.iframe.tabIndex = 0;
  tab.iframe.classList.add("browser-tab-frame");
  if (!iframe) browserViews.append(tab.iframe);
  if (openerWindow) tab.iframe.contentWindow.opener = openerWindow;

  tab.element.className = "browser-tab";
  tab.element.setAttribute("role", "presentation");
  tab.selectButton.className = "browser-tab-select";
  tab.selectButton.type = "button";
  tab.selectButton.setAttribute("role", "tab");
  tab.selectButton.addEventListener("click", () => selectTab(tab));

  const closeButton = document.createElement("button");
  closeButton.className = "browser-tab-close";
  closeButton.type = "button";
  closeButton.textContent = "×";
  closeButton.setAttribute("aria-label", `Close ${tab.label}`);
  closeButton.title = `Close ${tab.label}`;
  tab.closeButton = closeButton;
  closeButton.addEventListener("click", () => closeTab(tab));
  tab.element.append(tab.selectButton, closeButton);
  updateTabLabel(tab);
  tabBar.insertBefore(tab.element, newTabButton);
  tabs.push(tab);
  for (const candidate of tabs) updateTabLabel(candidate);

  const eventHandler = new EventHandlerPlugin({
    events: ["click", "auxclick", "contextmenu", "submit"],
  });
  const targetBlankTabs = new TargetBlankTabsPlugin(
    (targetUrl, openerWindow, targetName, isPopup) => {
      const reusableTargetName =
        targetName &&
        !["_blank", "_self", "_top", "_parent"].includes(
          targetName.toLowerCase()
        )
          ? targetName
          : null;
      let tab = reusableTargetName
        ? tabs.find((candidate) => candidate.windowName === reusableTargetName)
        : null;

      if (tab) {
        tab.iframe.contentWindow.opener = openerWindow;
        tab.url = targetUrl;
        tab.label = getTabLabel(targetUrl);
        updateTabLabel(tab);
        selectTab(tab);
        tab.frame.go(targetUrl);
      } else {
        tab = openInternalTab(
          targetUrl,
          undefined,
          openerWindow,
          reusableTargetName,
          isPopup
        );
      }

      return tab;
    }
  );
  const urlWatcher = new UrlWatcherPlugin((currentUrl) => {
    tab.url = currentUrl;
    tab.label = getTabLabel(currentUrl);
    updateTabLabel(tab);
    if (activeTab === tab) addressInput.value = currentUrl;
  });

  tab.frame = controller.createFrame(tab.iframe, {
    plugins: [
      new HttpCachePlugin(),
      eventHandler,
      targetBlankTabs,
      urlWatcher,
    ],
  });
  selectTab(tab);
  tab.frame.go(url);
  showStatus("Loading");
  return tab;
}

async function loadProxyChoices() {
  const response = await fetch("/proxies.html");
  if (!response.ok) {
    throw new Error(`Could not load the proxy list (${response.status}).`);
  }

  const html = new DOMParser().parseFromString(await response.text(), "text/html");
  const links = html.querySelectorAll(".proxy-container a.btn[href]");
  proxyPicker.replaceChildren();

  for (const link of links) {
    const option = document.createElement("option");
    option.value = link.href;
    option.textContent = link.textContent.trim();
    proxyPicker.append(option);
  }

  if (links.length === 0) {
    throw new Error("No proxy links were found on the Proxies page.");
  }

  const preferredProxy = Array.from(proxyPicker.options).find((option) =>
    option.textContent.includes("CroxyProxy")
  );
  if (preferredProxy) {
    proxyPicker.value = preferredProxy.value;
  }

  openProxyButton.disabled = false;
}

async function startBrowser() {
  if (!("serviceWorker" in navigator)) {
    throw new Error("This browser does not support service workers.");
  }

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  const serviceWorker =
    navigator.serviceWorker.controller ?? registration.active;
  if (!serviceWorker) {
    throw new Error("The Scramjet service worker did not activate. Reload the page and try again.");
  }

  const wispUrl = new URL("/wisp/", window.location.href);
  wispUrl.protocol = wispUrl.protocol === "https:" ? "wss:" : "ws:";

  controller = new Controller({
    serviceworker: serviceWorker,
    transport: new LibcurlClient({ wisp: wispUrl.href }),
    scramjetConfig: defaultConfigDev,
  });
  await controller.wait();

  const initialUrl = new URLSearchParams(window.location.search).get("url");
  const startUrl = initialUrl ? normalizeAddress(initialUrl) : "https://duckduckgo.com/";
  addressInput.value = startUrl;
  openInternalTab(startUrl, browserFrame);
  showStatus("Ready");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    if (!activeTab) {
      throw new Error("The browser is still starting. Try again in a moment.");
    }

    const url = normalizeAddress(addressInput.value);
    addressInput.value = url;
    activeTab.url = url;
    activeTab.label = getTabLabel(url);
    updateTabLabel(activeTab);
    activeTab.frame.go(url);
    showStatus("Loading");
  } catch (error) {
    showStatus(error.message, true);
  }
});

openProxyButton.addEventListener("click", () => {
  if (!proxyPicker.value || !activeTab) return;
  addressInput.value = proxyPicker.value;
  activeTab.url = proxyPicker.value;
  activeTab.label = getTabLabel(proxyPicker.value);
  updateTabLabel(activeTab);
  activeTab.frame.go(proxyPicker.value);
  showStatus("Loading selected proxy");
});

fullscreenButton.addEventListener("click", async () => {
  try {
    if (!activeTab) return;
    if (document.fullscreenElement === activeTab.iframe) {
      await document.exitFullscreen();
      return;
    }

    await activeTab.iframe.requestFullscreen();
  } catch (error) {
    showStatus(`Fullscreen unavailable: ${error.message}`, true);
  }
});

document.addEventListener("fullscreenchange", () => {
  updateFullscreenButton();
});

newTabButton.addEventListener("click", () => {
  if (controller) openInternalTab("https://duckduckgo.com/");
});

document.addEventListener("keydown", (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;

  if (event.key.toLowerCase() === "t") {
    event.preventDefault();
    if (controller) openInternalTab("https://duckduckgo.com/");
  } else if (event.key.toLowerCase() === "w" && activeTab) {
    event.preventDefault();
    closeTab(activeTab);
  }
});

loadProxyChoices().catch((error) => {
  showStatus(error.message, true);
});

startBrowser().catch((error) => {
  showStatus(`Scramjet could not start: ${error.message}`, true);
});
