(function () {
  "use strict";

  function isChristmasWeek(date = new Date()) {
    return date.getMonth() === 11 && date.getDate() >= 19 && date.getDate() <= 26;
  }

  function applyChristmasTheme(doc = document, date = new Date()) {
    if (isChristmasWeek(date)) {
      doc.documentElement.setAttribute("data-theme", "christmas");
      const meta = doc.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", "#0a1a14");
    } else {
      doc.documentElement.removeAttribute("data-theme");
    }
  }

  globalThis.SlotchinkoChristmas = { isChristmasWeek, applyChristmasTheme };

  if (typeof document !== "undefined") {
    applyChristmasTheme();
  }
})();
