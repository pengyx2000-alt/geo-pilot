(function () {
  var script = document.currentScript;
  if (!script) return;
  var key = script.getAttribute("data-site");
  if (!key) return;
  var origin;
  try {
    origin = new URL(script.src).origin;
  } catch {
    return;
  }
  var payload = JSON.stringify({
    siteKey: key,
    url: String(location.href || "").slice(0, 2000),
    referrer: String(document.referrer || "").slice(0, 2000),
  });
  var endpoint = origin + "/api/collect";
  try {
    if (navigator.sendBeacon) {
      var blob = new Blob([payload], { type: "text/plain" });
      if (navigator.sendBeacon(endpoint, blob)) return;
    }
  } catch {}
  try {
    fetch(endpoint, {
      method: "POST",
      body: payload,
      headers: { "Content-Type": "text/plain" },
      keepalive: true,
      mode: "cors",
      credentials: "omit",
    }).catch(function () {});
  } catch {}
})();
