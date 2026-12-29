import "../components";

function enhancePageRegions(): void {
  document.querySelectorAll("main").forEach((main) => {
    if (main.closest("aro-page") || main.hasAttribute("data-aro-enhanced")) return;
    const page = document.createElement("aro-page");
    if (main.id) page.id = main.id;
    for (const attr of main.getAttributeNames()) {
      if (attr !== "id") page.setAttribute(attr, main.getAttribute(attr) ?? "");
    }
    while (main.firstChild) page.append(main.firstChild);
    main.replaceWith(page);
  });

  document.querySelectorAll(".notice").forEach((notice) => {
    if (notice.closest("aro-status-notice") || notice.hasAttribute("data-aro-enhanced")) return;
    const status = document.createElement("aro-status-notice");
    if (notice.classList.contains("error") || notice.classList.contains("status-error")) status.setAttribute("tone", "error");
    else if (notice.classList.contains("attention") || notice.classList.contains("status-attention")) status.setAttribute("tone", "attention");
    else if (notice.classList.contains("ready") || notice.classList.contains("status-ready")) status.setAttribute("tone", "ready");
    while (notice.firstChild) status.append(notice.firstChild);
    notice.replaceWith(status);
  });

  document.querySelectorAll(".table-wrap").forEach((wrap) => {
    if (wrap.closest("aro-data-table") || wrap.hasAttribute("data-aro-enhanced")) return;
    const table = document.createElement("aro-data-table");
    if (wrap.id) table.id = wrap.id;
    while (wrap.firstChild) table.append(wrap.firstChild);
    wrap.replaceWith(table);
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", enhancePageRegions, { once: true });
} else {
  enhancePageRegions();
}
