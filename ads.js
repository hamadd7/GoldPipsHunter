(function () {
  const intervalMs = 10000;
  const blockId = "int-65506";

  if (!window.Adsgram || typeof window.Adsgram.init !== "function") {
    console.error("[ADSGRAM INIT] SDK did not load.");
    return;
  }

  let controller;
  try {
    controller = window.Adsgram.init({ blockId });
    if (!controller || typeof controller.show !== "function") {
      throw new Error("AdsGram controller is unavailable");
    }
  } catch (error) {
    console.error("[ADSGRAM INIT]", error);
    return;
  }

  let adShowing = false;
  function scheduleAdRequest() {
    window.setTimeout(async function () {
      if (document.visibilityState === "visible" && !adShowing) {
        adShowing = true;
        try {
          await controller.show();
        } catch (error) {
          console.error("[ADSGRAM AD]", error);
        } finally {
          adShowing = false;
        }
      }

      scheduleAdRequest();
    }, intervalMs);
  }

  scheduleAdRequest();
})();
