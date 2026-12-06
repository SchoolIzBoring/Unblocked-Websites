for (const link of document.querySelectorAll(".proxy-container a.btn[href]")) {
  const browserLink = document.createElement("a");
  browserLink.className = "btn btn-default btn-block scramjet-launch";
  browserLink.href = `browser.html?url=${encodeURIComponent(link.href)}`;
  browserLink.textContent = "Open in Scramjet";
  browserLink.setAttribute("aria-label", `Open ${link.textContent.trim()} in Scramjet`);
  link.insertAdjacentElement("afterend", browserLink);
}
