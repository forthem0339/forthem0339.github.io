import { ILLUSTRATIONS } from "./illustrations.js";
import { ANIMATIONS } from "./animations.js";
import { ARTBOOK } from "./artbook.js";

const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

// ==========================================
// Top-Layer <dialog> Exit Helper (shared by Illustration & Artbook lightboxes)
// ==========================================
let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return Boolean(window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay());
}

async function closeTopLayer(element) {
  if (!element || !element.open) return;
  if (!supportsTopLayerExit()) {
    element.setAttribute("data-closing", "");
    const animations = element.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    }
    if (!element.hasAttribute("data-closing")) return;
    element.removeAttribute("data-closing");
  }
  element.close();
}

function bindDialogDismiss(dialog) {
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeTopLayer(dialog);
  });

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) closeTopLayer(dialog);
    });
  }
}

// ==========================================
// 0. Global SPA Navigation + View Transitions + Locked Data Analyst Toast
// ==========================================
const VIEWS = {
  art: { el: document.getElementById("view-art"), heading: "illustration-heading", title: "Forthem Portofolio — Art" },
  app: { el: document.getElementById("view-app"), heading: "app-heading", title: "Forthem Portofolio — App" },
  profile: { el: document.getElementById("view-profile"), heading: "profile-heading", title: "Forthem Portofolio — Profile" },
};

const navLinks = Array.from(document.querySelectorAll(".nav-link[data-view-target]"));
const brandLink = document.querySelector(".brand[data-view-target]");
const lockedBtn = document.getElementById("nav-data-locked");
const lockedToast = document.getElementById("locked-toast");
const artCategoryStack = document.getElementById("art-category-stack");
const artCatButtons = Array.from(document.querySelectorAll("#art-category-stack [data-scroll-to]"));
const artSectionIds = ["illustration", "animation", "artbook"];
const artSections = artSectionIds
  .map((id) => document.getElementById(id))
  .filter(Boolean);
let lockedToastTimer = null;
let scrollSpyLockedTarget = null;
let scrollSpySettleTimer = null;
let scrollSpyRaf = null;
let currentArtCategory = "illustration";
let currentView = "art";
let currentLang = "en";

try {
  const saved = localStorage.getItem("forthem_lang");
  if (saved === "ja" || saved === "en") currentLang = saved;
} catch {
  // Ignore storage restrictions
}

function setActiveArtCategory(sectionId) {
  currentArtCategory = sectionId;
  artCatButtons.forEach((btn) => {
    const active = btn.dataset.scrollTo === sectionId;
    btn.classList.toggle("is-active", active);
    if (active) {
      btn.setAttribute("aria-current", "true");
    } else {
      btn.removeAttribute("aria-current");
    }
  });
}

function clearScrollSpyLock() {
  scrollSpyLockedTarget = null;
  clearTimeout(scrollSpySettleTimer);
  scrollSpySettleTimer = null;
}

function lockScrollSpyFor(targetId) {
  clearScrollSpyLock();
  if (reduceMotionQuery.matches) return;
  scrollSpyLockedTarget = targetId;
  // Rolling post-scroll debounce so long Illustration <-> Artbook jumps never expire mid-flight
  scrollSpySettleTimer = setTimeout(() => {
    clearScrollSpyLock();
    syncArtCategoryFromScroll();
  }, 520);
}

function syncArtCategoryFromScroll() {
  if (currentView !== "art" || !artSections.length) return;
  if (scrollSpyLockedTarget) {
    clearTimeout(scrollSpySettleTimer);
    scrollSpySettleTimer = setTimeout(() => {
      clearScrollSpyLock();
      syncArtCategoryFromScroll();
    }, 160);
    return;
  }

  if (window.scrollY < 120) {
    setActiveArtCategory("illustration");
    return;
  }

  const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40;
  if (nearBottom) {
    setActiveArtCategory("artbook");
    return;
  }

  const probeY = window.innerHeight * 0.42;
  const hysteresis = 36;
  const currentEl = document.getElementById(currentArtCategory);
  if (currentEl) {
    const cr = currentEl.getBoundingClientRect();
    if (cr.top <= probeY + hysteresis && cr.bottom >= probeY - hysteresis) {
      return;
    }
  }

  let activeId = "illustration";
  for (const section of artSections) {
    const rect = section.getBoundingClientRect();
    if (rect.top <= probeY && rect.bottom >= probeY) {
      activeId = section.id;
      break;
    }
    if (rect.top <= probeY) activeId = section.id;
  }
  setActiveArtCategory(activeId);
}

function requestScrollSpySync() {
  if (scrollSpyRaf !== null) return;
  scrollSpyRaf = window.requestAnimationFrame(() => {
    scrollSpyRaf = null;
    syncArtCategoryFromScroll();
  });
}

window.addEventListener("scroll", requestScrollSpySync, { passive: true });
window.addEventListener("scrollend", () => {
  if (scrollSpyLockedTarget) {
    clearScrollSpyLock();
    syncArtCategoryFromScroll();
  }
}, { passive: true });
window.addEventListener("resize", requestScrollSpySync, { passive: true });
window.addEventListener("wheel", clearScrollSpyLock, { passive: true });
window.addEventListener("touchstart", clearScrollSpyLock, { passive: true });

const siteHeaderEl = document.getElementById("site-header");

function syncChromeMetrics() {
  const rootStyle = document.documentElement.style;
  if (siteHeaderEl) {
    rootStyle.setProperty("--header-actual-h", `${siteHeaderEl.offsetHeight}px`);
  }
  const subnavH = (artCategoryStack && !artCategoryStack.hidden && window.innerWidth <= 1180)
    ? artCategoryStack.offsetHeight
    : 0;
  rootStyle.setProperty("--subnav-actual-h", `${subnavH}px`);
}

if (window.ResizeObserver) {
  const chromeObserver = new ResizeObserver(() => syncChromeMetrics());
  if (siteHeaderEl) chromeObserver.observe(siteHeaderEl);
  if (artCategoryStack) chromeObserver.observe(artCategoryStack);
}
window.addEventListener("resize", syncChromeMetrics, { passive: true });
syncChromeMetrics();

function resolveHeadingId(scrollTargetId, viewKey) {
  if (!scrollTargetId) return VIEWS[viewKey].heading;
  if (scrollTargetId === "artbook") return "artbook-section-heading";
  return `${scrollTargetId}-heading`;
}

function pauseActiveVideo() {
  const vid = document.getElementById("anim-video");
  if (vid && !vid.paused) vid.pause();
  const amb = document.getElementById("anim-ambient-video");
  if (amb && !amb.paused) amb.pause();
}

function applyViewState(viewKey, scrollTargetId = null) {
  if (!VIEWS[viewKey]) viewKey = "art";
  currentView = viewKey;

  if (viewKey !== "art") pauseActiveVideo();

  Object.entries(VIEWS).forEach(([key, { el }]) => {
    const active = key === viewKey;
    el.classList.toggle("is-inactive", !active);
    el.setAttribute("aria-hidden", String(!active));
    if (active) {
      el.removeAttribute("inert");
    } else {
      el.setAttribute("inert", "inert");
    }
  });

  navLinks.forEach((link) => {
    const isActive = link.dataset.viewTarget === viewKey;
    const wrap = link.closest(".nav-item-wrap");
    if (wrap) wrap.classList.toggle("is-active", isActive);
    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });

  document.title = VIEWS[viewKey].title;

  if (artCategoryStack) {
    artCategoryStack.hidden = viewKey !== "art";
  }
  syncChromeMetrics();

  if (viewKey === "art") {
    const targetId = scrollTargetId || "illustration";
    setActiveArtCategory(targetId);
    if (typeof syncAmbientPlayback === "function") syncAmbientPlayback();
    if (typeof scheduleAutoroll === "function") scheduleAutoroll();
    if (targetId === "illustration") {
      window.scrollTo({ top: 0, behavior: "auto" });
    } else {
      const section = document.getElementById(targetId);
      if (section) {
        lockScrollSpyFor(targetId);
        section.scrollIntoView({ behavior: reduceMotionQuery.matches ? "auto" : "smooth", block: "start" });
        const heading = section.querySelector("h1, h2");
        heading?.focus({ preventScroll: true });
        return;
      }
    }
  } else {
    if (typeof scheduleAutoroll === "function") scheduleAutoroll();
    window.scrollTo({ top: 0, behavior: "auto" });
  }
}

function navigateToView(viewKey, { updateHash = true, scrollTargetId = null } = {}) {
  const hashName = scrollTargetId || viewKey;
  if (viewKey === currentView && !scrollTargetId) {
    window.scrollTo({ top: 0, behavior: reduceMotionQuery.matches ? "auto" : "smooth" });
    return;
  }

  const runUpdate = () => {
    applyViewState(viewKey, scrollTargetId);
    if (updateHash && window.location.hash !== `#${hashName}`) {
      history.replaceState(null, "", `#${hashName}`);
    }
  };

  if (scrollTargetId && currentView === "art" && viewKey === "art") {
    runUpdate();
    return;
  }

  if (!document.startViewTransition || reduceMotionQuery.matches) {
    runUpdate();
    const targetHeading = document.getElementById(resolveHeadingId(scrollTargetId, viewKey));
    targetHeading?.focus({ preventScroll: true });
    return;
  }

  const transition = document.startViewTransition(runUpdate);
  transition.finished.finally(() => {
    const targetHeading = document.getElementById(resolveHeadingId(scrollTargetId, viewKey));
    targetHeading?.focus({ preventScroll: true });
  });
}

navLinks.forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    navigateToView(link.dataset.viewTarget);
  });
});

brandLink?.addEventListener("click", (event) => {
  event.preventDefault();
  navigateToView("art", { scrollTargetId: "illustration" });
});

// Locked Data Analyst button stays on current view and shows status notice
lockedBtn?.addEventListener("click", () => {
  clearTimeout(lockedToastTimer);
  lockedToast.textContent = currentLang === "ja"
    ? "データ分析のポートフォリオは現在準備中です。"
    : "Data Analyst portfolio is currently in progress.";
  lockedToast.hidden = false;
  lockedToastTimer = setTimeout(() => {
    lockedToast.hidden = true;
  }, 3200);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && lockedToast && !lockedToast.hidden) {
    lockedToast.hidden = true;
  }
});

// Single fixed .category-stack scroll shortcuts across Art sections
document.querySelectorAll("[data-scroll-to]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetId = btn.dataset.scrollTo;
    if (currentView !== "art") {
      navigateToView("art", { scrollTargetId: targetId });
      return;
    }
    const section = document.getElementById(targetId);
    if (!section) return;
    setActiveArtCategory(targetId);
    lockScrollSpyFor(targetId);
    if (targetId === "illustration") {
      window.scrollTo({ top: 0, behavior: reduceMotionQuery.matches ? "auto" : "smooth" });
    } else {
      section.scrollIntoView({ behavior: reduceMotionQuery.matches ? "auto" : "smooth", block: "start" });
    }
    history.replaceState(null, "", `#${targetId}`);
    const heading = section.querySelector("h1, h2");
    heading?.focus({ preventScroll: true });
  });
});

// ==========================================
// 1A. ART — ILLUSTRATION Carousel & Lightbox (Exact Approved Behavior)
// ==========================================
const track = document.getElementById("carousel-track");
const backdropPanels = Array.from(document.querySelectorAll(".backdrop-panel"));
const activeTitleEl = document.getElementById("active-art-title");
const statusEl = document.getElementById("carousel-status");
const prevBtn = document.getElementById("btn-prev");
const nextBtn = document.getElementById("btn-next");
const illusIndexCurrentEl = document.getElementById("illus-index-current");
const illusIndexTotalEl = document.getElementById("illus-index-total");
const illusIndexFillEl = document.getElementById("illus-index-fill");
let lastRenderedIllusIndex = -1;
let indexTickAnim = null;

const lightbox = document.getElementById("lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxTitle = document.getElementById("lightbox-title");
const lightboxClose = document.getElementById("lightbox-close");
const lightboxPrev = document.getElementById("lightbox-prev");
const lightboxNext = document.getElementById("lightbox-next");

const totalIllustrations = ILLUSTRATIONS.length;
let currentIndex = 0;
let activeBuffer = 0;
let titleSwapTimer = null;

function shortestSignedOffset(index, active, count) {
  let diff = index - active;
  if (diff > count / 2) diff -= count;
  if (diff < -count / 2) diff += count;
  return diff;
}

const slides = ILLUSTRATIONS.map((item, idx) => {
  const figure = document.createElement("figure");
  figure.className = "slide-card";
  figure.setAttribute("role", "group");
  figure.setAttribute("aria-roledescription", "slide");
  figure.setAttribute("aria-label", `${idx + 1} of ${totalIllustrations}`);
  figure.dataset.index = String(idx);
  figure.dataset.title = item.title;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "slide-btn";
  btn.setAttribute("aria-label", idx === 0 ? `Expand ${item.title}` : `Show ${item.title}`);

  const frame = document.createElement("div");
  frame.className = "slide-frame";

  const img = document.createElement("img");
  img.className = "art-img";
  img.src = item.cardSrc;
  img.alt = item.title;
  img.draggable = false;
  img.style.objectPosition = item.focus || "50% 50%";
  img.decoding = "async";
  const initialDist = Math.abs(shortestSignedOffset(idx, 0, totalIllustrations));
  img.loading = initialDist <= 4 ? "eager" : "lazy";
  if (idx === 0) img.setAttribute("fetchpriority", "high");

  frame.appendChild(img);
  btn.appendChild(frame);

  const bar = document.createElement("span");
  bar.className = "slide-accent-bar";
  bar.setAttribute("aria-hidden", "true");

  figure.appendChild(btn);
  figure.appendChild(bar);

  btn.addEventListener("click", (event) => {
    if (performance.now() < suppressSlideClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (idx === currentIndex) {
      openLightbox(idx);
    } else {
      goTo(idx, true);
    }
  });

  track.appendChild(figure);
  return { figure, btn, img, item };
});

function updateBackdrop(item, instant = false) {
  const src = item.cardSrc;
  const focus = item.focus || "50% 50%";
  const nextBuf = instant ? activeBuffer : 1 - activeBuffer;
  backdropPanels.forEach((panel) => {
    const layers = panel.querySelectorAll(".ambient-layer");
    const targetLayer = layers[nextBuf];
    const otherLayer = layers[1 - nextBuf];
    const img = targetLayer.querySelector("img");
    if (img.getAttribute("src") !== src) img.src = src;
    img.style.objectPosition = focus;
    targetLayer.classList.add("is-visible");
    if (otherLayer && otherLayer !== targetLayer) otherLayer.classList.remove("is-visible");
  });
  activeBuffer = nextBuf;
}

function updateLightboxContent() {
  const item = ILLUSTRATIONS[currentIndex];
  if (!item) return;
  lightboxImg.src = item.fullSrc;
  lightboxImg.alt = item.title;
  lightboxTitle.textContent = item.title;
}

function fitActiveIllustrationTitle() {
  if (!activeTitleEl) return;
  if (window.innerWidth > 760) {
    activeTitleEl.classList.remove("is-multiline");
    activeTitleEl.style.removeProperty("--mobile-art-title-size");
    return;
  }

  activeTitleEl.classList.remove("is-multiline");
  const sizes = [20, 18, 16, 15, 14, 13, 12];
  for (const sz of sizes) {
    activeTitleEl.style.setProperty("--mobile-art-title-size", `${sz}px`);
    if (activeTitleEl.scrollWidth <= activeTitleEl.clientWidth + 1) {
      return;
    }
  }
  activeTitleEl.style.setProperty("--mobile-art-title-size", "12.5px");
  activeTitleEl.classList.add("is-multiline");
}

window.addEventListener("resize", () => window.requestAnimationFrame(fitActiveIllustrationTitle), { passive: true });

function renderSlides(announce = false, instantBackdrop = false) {
  slides.forEach(({ figure, btn, img, item }, idx) => {
    const offset = shortestSignedOffset(idx, currentIndex, totalIllustrations);
    figure.dataset.slot = String(offset);
    figure.dataset.side = offset > 4 ? "right" : offset < -3 ? "left" : "center";

    const isVisible = offset >= -3 && offset <= 4;
    btn.tabIndex = isVisible ? 0 : -1;
    btn.setAttribute("aria-label", offset === 0 ? `Expand ${item.title}` : `Show ${item.title}`);

    if (isVisible && img.loading !== "eager") img.loading = "eager";
  });

  const activeItem = ILLUSTRATIONS[currentIndex];
  updateBackdrop(activeItem, instantBackdrop);

  const paddedCurrent = String(currentIndex + 1).padStart(2, "0");
  const paddedTotal = String(totalIllustrations).padStart(2, "0");
  if (illusIndexTotalEl) illusIndexTotalEl.textContent = paddedTotal;
  if (illusIndexFillEl) {
    illusIndexFillEl.style.width = `${((currentIndex + 1) / totalIllustrations) * 100}%`;
  }
  if (illusIndexCurrentEl) {
    const indexChanged = lastRenderedIllusIndex !== -1 && lastRenderedIllusIndex !== currentIndex;
    illusIndexCurrentEl.textContent = paddedCurrent;
    if (indexChanged && !instantBackdrop && !reduceMotionQuery.matches && illusIndexCurrentEl.animate) {
      indexTickAnim?.cancel();
      indexTickAnim = illusIndexCurrentEl.animate(
        [
          { transform: "translateY(-6px)", opacity: 0.35 },
          { transform: "translateY(0)", opacity: 1 },
        ],
        { duration: 180, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    }
  }
  lastRenderedIllusIndex = currentIndex;

  if (lightbox.open) updateLightboxContent();

  const nextTitle = activeItem.title;
  if (activeTitleEl.textContent !== nextTitle) {
    if (instantBackdrop || reduceMotionQuery.matches) {
      activeTitleEl.textContent = nextTitle;
      fitActiveIllustrationTitle();
    } else {
      clearTimeout(titleSwapTimer);
      activeTitleEl.classList.add("is-swapping");
      titleSwapTimer = setTimeout(() => {
        activeTitleEl.textContent = nextTitle;
        fitActiveIllustrationTitle();
        activeTitleEl.classList.remove("is-swapping");
      }, 140);
    }
  } else {
    fitActiveIllustrationTitle();
  }

  if (announce) {
    statusEl.textContent = `Slide ${currentIndex + 1} of ${totalIllustrations}: ${nextTitle}`;
  }
}

const illusSectionEl = document.getElementById("illustration");
const carouselControlsEl = illusSectionEl?.querySelector(".carousel-controls");
const autorollBtn = document.getElementById("btn-autoroll");
const autorollIconPause = autorollBtn?.querySelector(".icon-autoroll-pause");
const autorollIconPlay = autorollBtn?.querySelector(".icon-autoroll-play");

const AUTOROLL_INTERVAL_MS = 3000;
const canHoverAutoroll = window.matchMedia("(hover: hover)");
let autorollUserPaused = reduceMotionQuery.matches;
let autorollHoverPaused = false;
let autorollFocusPaused = false;
let illusStageInView = true;
let autorollTimer = null;

function canAutorollRun() {
  return (
    !autorollUserPaused &&
    !reduceMotionQuery.matches &&
    !document.body.classList.contains("is-gate-locked") &&
    currentView === "art" &&
    illusStageInView &&
    !document.hidden &&
    !lightbox.open &&
    !dragState &&
    !autorollHoverPaused &&
    !autorollFocusPaused
  );
}

function syncAutorollButton() {
  if (!autorollBtn) return;
  const paused = autorollUserPaused || reduceMotionQuery.matches;
  autorollBtn.dataset.paused = String(paused);
  const label = currentLang === "ja"
    ? (paused ? "自動スライドを再開" : "自動スライドを一時停止")
    : (paused ? "Resume auto-scroll" : "Pause auto-scroll");
  autorollBtn.setAttribute("aria-label", label);
}

function stopAutorollTimer() {
  clearTimeout(autorollTimer);
  autorollTimer = null;
}

function scheduleAutoroll() {
  stopAutorollTimer();
  if (!canAutorollRun()) return;
  autorollTimer = setTimeout(() => {
    autorollTimer = null;
    if (canAutorollRun()) {
      goTo(currentIndex + 1, false);
    }
    scheduleAutoroll();
  }, AUTOROLL_INTERVAL_MS);
}

function goTo(targetIndex, announce = true) {
  const normalized = ((targetIndex % totalIllustrations) + totalIllustrations) % totalIllustrations;
  if (normalized === currentIndex) {
    scheduleAutoroll();
    return;
  }
  currentIndex = normalized;
  renderSlides(announce, false);
  scheduleAutoroll();
}

function openLightbox(idx) {
  stopAutorollTimer();
  currentIndex = idx;
  updateLightboxContent();
  lightbox.removeAttribute("data-closing");
  lightbox.showModal();
  const next = ILLUSTRATIONS[(idx + 1) % totalIllustrations];
  const prev = ILLUSTRATIONS[(idx - 1 + totalIllustrations) % totalIllustrations];
  if (next) new Image().src = next.fullSrc;
  if (prev) new Image().src = prev.fullSrc;
}

lightbox.addEventListener("close", scheduleAutoroll);

autorollBtn?.addEventListener("click", () => {
  autorollUserPaused = !autorollUserPaused;
  syncAutorollButton();
  scheduleAutoroll();
});

if (illusSectionEl && window.IntersectionObserver) {
  const illusObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.target !== illusSectionEl) continue;
        illusStageInView = entry.isIntersecting;
        scheduleAutoroll();
      }
    },
    { threshold: 0.25 }
  );
  illusObserver.observe(illusSectionEl);
}

[track, carouselControlsEl].forEach((el) => {
  if (!el) return;
  el.addEventListener("mouseenter", () => {
    if (!canHoverAutoroll.matches) return;
    autorollHoverPaused = true;
    stopAutorollTimer();
  });
  el.addEventListener("mouseleave", () => {
    if (!canHoverAutoroll.matches) return;
    autorollHoverPaused = false;
    scheduleAutoroll();
  });
});

illusSectionEl?.addEventListener("focusin", () => {
  autorollFocusPaused = true;
  stopAutorollTimer();
});
illusSectionEl?.addEventListener("focusout", (event) => {
  if (illusSectionEl.contains(event.relatedTarget)) return;
  autorollFocusPaused = false;
  scheduleAutoroll();
});

document.addEventListener("visibilitychange", scheduleAutoroll);
reduceMotionQuery.addEventListener?.("change", () => {
  if (reduceMotionQuery.matches) autorollUserPaused = true;
  syncAutorollButton();
  scheduleAutoroll();
});
syncAutorollButton();

bindDialogDismiss(lightbox);
lightboxClose.addEventListener("click", () => closeTopLayer(lightbox));
lightboxPrev.addEventListener("click", () => goTo(currentIndex - 1, true));
lightboxNext.addEventListener("click", () => goTo(currentIndex + 1, true));
lightbox.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") {
    event.preventDefault();
    goTo(currentIndex + 1, true);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    goTo(currentIndex - 1, true);
  }
});

prevBtn.addEventListener("click", () => goTo(currentIndex - 1, true));
nextBtn.addEventListener("click", () => goTo(currentIndex + 1, true));

track.addEventListener("keydown", (event) => {
  if (event.target !== track) return;
  if (event.key === "ArrowRight") {
    event.preventDefault();
    goTo(currentIndex + 1, true);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    goTo(currentIndex - 1, true);
  }
});

// Reusable swipe / drag & drag-to-scroll helpers
function bindHorizontalSwipe(el, onPrev, onNext, { threshold = 42, ignoreSelector = "button, a, input" } = {}) {
  if (!el) return;
  let startX = null;
  let startY = null;
  let pointerId = null;
  let suppressClickUntil = 0;

  el.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (ignoreSelector && event.target.closest(ignoreSelector)) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
  });

  el.addEventListener("pointerup", (event) => {
    if (pointerId !== event.pointerId || startX === null) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    pointerId = null;
    startX = null;
    startY = null;
    if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy) * 1.2) {
      suppressClickUntil = performance.now() + 260;
      if (dx < 0) onNext();
      else onPrev();
    }
  });

  el.addEventListener(
    "click",
    (event) => {
      if (performance.now() < suppressClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    true
  );

  const cancel = () => {
    pointerId = null;
    startX = null;
    startY = null;
  };
  el.addEventListener("pointercancel", cancel);
  el.addEventListener("pointerleave", cancel);
}

function bindMouseDragScroll(el) {
  if (!el) return;
  let active = false;
  let moved = false;
  let startX = 0;
  let startScrollLeft = 0;
  let suppressClickUntil = 0;

  el.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    active = true;
    moved = false;
    startX = event.clientX;
    startScrollLeft = el.scrollLeft;
  });

  el.addEventListener("pointermove", (event) => {
    if (!active) return;
    const dx = event.clientX - startX;
    if (!moved && Math.abs(dx) > 6) {
      moved = true;
      el.style.cursor = "grabbing";
    }
    if (moved) {
      el.scrollLeft = startScrollLeft - dx;
    }
  });

  const end = () => {
    if (!active) return;
    active = false;
    el.style.cursor = "";
    if (moved) suppressClickUntil = performance.now() + 200;
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("pointerleave", end);
  el.addEventListener("click", (event) => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
}

// Disable native ghost-drag on expandable/book imagery
lightboxImg.draggable = false;
const bookImgLeftEl = document.getElementById("book-img-left");
const bookImgRightEl = document.getElementById("book-img-right");
const bookImgWideEl = document.getElementById("book-img-wide");
if (bookImgLeftEl) bookImgLeftEl.draggable = false;
if (bookImgRightEl) bookImgRightEl.draggable = false;
if (bookImgWideEl) bookImgWideEl.draggable = false;

// Interactive drag + swipe + velocity flick + wheel deltaX on carousel track
let dragState = null;
let suppressSlideClickUntil = 0;
let lastWheelStepAt = 0;

function resetTrackDragVisual() {
  track.classList.remove("is-dragging");
  track.style.setProperty("--drag-x", "0px");
}

track.addEventListener("dragstart", (event) => event.preventDefault());

track.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  stopAutorollTimer();
  dragState = {
    id: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    lastX: event.clientX,
    lastT: performance.now(),
    vx: 0,
    dragging: false,
    lockedAxis: null,
  };
});

track.addEventListener("pointermove", (event) => {
  if (!dragState || dragState.id !== event.pointerId) return;
  const now = performance.now();
  const dx = event.clientX - dragState.startX;
  const dy = event.clientY - dragState.startY;
  const dt = Math.max(1, now - dragState.lastT);
  dragState.vx = (event.clientX - dragState.lastX) / dt;
  dragState.lastX = event.clientX;
  dragState.lastT = now;

  if (!dragState.lockedAxis) {
    if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
    if (Math.abs(dy) > Math.abs(dx) && event.pointerType !== "mouse") {
      dragState = null;
      return;
    }
    dragState.lockedAxis = "x";
    dragState.dragging = true;
    track.classList.add("is-dragging");
    track.setPointerCapture?.(event.pointerId);
  }

  if (dragState.lockedAxis === "x") {
    event.preventDefault();
    const clamped = Math.max(-180, Math.min(180, dx));
    track.style.setProperty("--drag-x", `${clamped}px`);

    if (Math.abs(dx) >= 150) {
      const dir = dx < 0 ? 1 : -1;
      goTo(currentIndex + dir, true);
      dragState.startX += dir < 0 ? -130 : 130;
      track.style.setProperty("--drag-x", `${Math.max(-180, Math.min(180, event.clientX - dragState.startX))}px`);
    }
  }
});

function finishTrackDrag(event) {
  if (!dragState || (event && dragState.id !== event.pointerId)) return;
  const state = dragState;
  dragState = null;
  const dx = event ? event.clientX - state.startX : 0;
  resetTrackDragVisual();

  if (state.dragging) {
    suppressSlideClickUntil = performance.now() + 260;
    if (Math.abs(dx) >= 36 || Math.abs(state.vx) >= 0.38) {
      const dir = Math.abs(dx) >= 12 ? (dx < 0 ? 1 : -1) : (state.vx < 0 ? 1 : -1);
      goTo(currentIndex + dir, true);
    }
  }
  scheduleAutoroll();
}

track.addEventListener("pointerup", finishTrackDrag);
track.addEventListener("pointercancel", finishTrackDrag);

track.addEventListener(
  "wheel",
  (event) => {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.3 && Math.abs(event.deltaX) > 18) {
      event.preventDefault();
      const now = performance.now();
      if (now - lastWheelStepAt < 260) return;
      lastWheelStepAt = now;
      goTo(currentIndex + (event.deltaX > 0 ? 1 : -1), true);
    }
  },
  { passive: false }
);

bindHorizontalSwipe(
  lightbox.querySelector(".lightbox-stage"),
  () => goTo(currentIndex - 1, true),
  () => goTo(currentIndex + 1, true)
);

renderSlides(false, true);

// ==========================================
// 1B. ART — ANIMATION (VHS Screening Theater + Waveform Deck + Sliding Rack)
// ==========================================
const cinemaCanvas = document.getElementById("cinema-canvas");
const animSectionEl = document.getElementById("animation");
const animAmbientVideo = document.getElementById("anim-ambient-video");
const animVideo = document.getElementById("anim-video");
let animStageInView = false;

if (animAmbientVideo) {
  animAmbientVideo.muted = true;
  animAmbientVideo.defaultMuted = true;
  animAmbientVideo.volume = 0;
}

function syncAmbientPlayback() {
  if (!animAmbientVideo) return;
  const hasSrc = Boolean(animAmbientVideo.getAttribute("src"));
  const shouldPlay =
    currentView === "art" &&
    animStageInView &&
    !document.hidden &&
    !reduceMotionQuery.matches &&
    hasSrc;
  if (shouldPlay) {
    animAmbientVideo.muted = true;
    animAmbientVideo.defaultMuted = true;
    animAmbientVideo.volume = 0;
    if (animAmbientVideo.paused) {
      animAmbientVideo.play().catch(() => {});
    }
  } else if (!animAmbientVideo.paused) {
    animAmbientVideo.pause();
  }
}

if (animSectionEl && window.IntersectionObserver) {
  const ambientObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.target !== animSectionEl) continue;
        animStageInView = entry.isIntersecting;
        syncAmbientPlayback();
      }
    },
    { threshold: 0.18 }
  );
  ambientObserver.observe(animSectionEl);
}
document.addEventListener("visibilitychange", syncAmbientPlayback);
reduceMotionQuery.addEventListener?.("change", syncAmbientPlayback);
const cinemaPlayTrigger = document.getElementById("cinema-play-trigger");
const animTitleEl = document.getElementById("anim-active-title");
const animInlineListEl = document.getElementById("anim-inline-list");
const animWaveformEl = document.getElementById("anim-waveform");
const animTogglePlayBtn = document.getElementById("anim-toggle-play");
const animPrevBtn = document.getElementById("anim-prev");
const animNextBtn = document.getElementById("anim-next");
const rackPrevBtn = document.getElementById("rack-prev");
const rackNextBtn = document.getElementById("rack-next");
const animSeekEl = document.getElementById("anim-seek");
const animTimeEl = document.getElementById("anim-time");
const animMuteBtn = document.getElementById("anim-mute");
const animFullscreenBtn = document.getElementById("anim-fullscreen");
const vhsRackEl = document.getElementById("vhs-rack");
const animStatusEl = document.getElementById("anim-status");

let animIndex = 0;
let waveBars = [];
let animTitleSwapTimer = null;
let animHasInitialized = false;
let activeListAnims = [];
let videoLazyActivated = Object.hasOwn(HTMLMediaElement.prototype, "loading");

function formatClock(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const s = Math.floor(sec);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function updateAnimProgressUI() {
  const duration = Number.isFinite(animVideo.duration) && animVideo.duration > 0
    ? animVideo.duration
    : (ANIMATIONS[animIndex]?.durationSec || 0);
  const current = animVideo.currentTime || 0;
  const pct = duration > 0 ? Math.min(100, (current / duration) * 100) : 0;

  animSeekEl.value = String(pct);
  animSeekEl.style.setProperty("--progress", `${pct}%`);
  animTimeEl.textContent = `${formatClock(current)} / ${formatClock(duration)}`;

  const playedIdx = Math.floor((pct / 100) * waveBars.length);
  waveBars.forEach((bar, i) => {
    bar.classList.toggle("is-played", i < playedIdx);
    bar.classList.toggle("is-current", i === playedIdx && current > 0);
  });
}

function renderWaveform(waveform) {
  const data = Array.isArray(waveform) && waveform.length ? waveform : Array(24).fill(0.5);
  if (waveBars.length !== data.length) {
    animWaveformEl.textContent = "";
    waveBars = data.map((amp, i) => {
      const bar = document.createElement("span");
      bar.className = "wave-bar";
      bar.style.setProperty("--bar-i", String(i));
      bar.style.setProperty("--amp", String(amp));
      bar.dataset.index = String(i);
      animWaveformEl.appendChild(bar);
      return bar;
    });
    return;
  }
  waveBars.forEach((bar, i) => {
    bar.style.setProperty("--amp", String(data[i] ?? 0.5));
  });
}

const vhsTapeButtons = ANIMATIONS.map((clip, idx) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "vhs-tape";
  btn.setAttribute("aria-pressed", String(idx === 0));

  const sheen = document.createElement("span");
  sheen.className = "tape-sheen";
  sheen.setAttribute("aria-hidden", "true");

  const win = document.createElement("span");
  win.className = "tape-window";
  win.setAttribute("aria-hidden", "true");
  win.innerHTML = `<img src="${clip.poster}" alt="" class="tape-thumb" loading="lazy" decoding="async">`;

  const meta = document.createElement("span");
  meta.className = "tape-meta";
  meta.innerHTML = `<span class="tape-title">${clip.title}</span><span class="tape-duration">${clip.durationLabel}</span>`;

  btn.append(sheen, win, meta);
  btn.addEventListener("click", () => selectAnimation(idx, false, true));
  vhsRackEl.appendChild(btn);
  return { btn, sheen, meta };
});

const vhsActiveIndicator = document.createElement("span");
vhsActiveIndicator.className = "vhs-active-indicator is-instant";
vhsActiveIndicator.id = "vhs-active-indicator";
vhsActiveIndicator.setAttribute("aria-hidden", "true");
vhsRackEl?.appendChild(vhsActiveIndicator);

const inlineAnimButtons = ANIMATIONS.map((clip, idx) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "anim-inline-item";
  btn.setAttribute("aria-label", `Select ${clip.title}`);
  btn.setAttribute("aria-pressed", String(idx === 0));
  btn.innerHTML = `<img src="${clip.poster}" alt="" class="anim-inline-thumb" loading="lazy" decoding="async">`;
  btn.addEventListener("click", () => selectAnimation(idx, false, true));
  if (animInlineListEl) animInlineListEl.appendChild(btn);
  return btn;
});

const inlineActiveIndicator = document.createElement("span");
inlineActiveIndicator.className = "inline-active-indicator is-instant";
inlineActiveIndicator.id = "inline-active-indicator";
inlineActiveIndicator.setAttribute("aria-hidden", "true");
animInlineListEl?.appendChild(inlineActiveIndicator);

function syncVideoListIndicators(instant = false) {
  const activeVhs = vhsTapeButtons[animIndex]?.btn;
  if (activeVhs && vhsActiveIndicator && activeVhs.offsetHeight > 0) {
    vhsActiveIndicator.classList.toggle("is-instant", instant);
    vhsActiveIndicator.style.setProperty("--ind-y", `${activeVhs.offsetTop}px`);
    vhsActiveIndicator.style.setProperty("--ind-h", `${activeVhs.offsetHeight}px`);
    if (instant) {
      void vhsActiveIndicator.offsetHeight;
      vhsActiveIndicator.classList.remove("is-instant");
    }
  }

  const activeInline = inlineAnimButtons[animIndex];
  if (activeInline && inlineActiveIndicator && activeInline.offsetWidth > 0) {
    inlineActiveIndicator.classList.toggle("is-instant", instant);
    inlineActiveIndicator.style.setProperty("--ind-x", `${activeInline.offsetLeft}px`);
    inlineActiveIndicator.style.setProperty("--ind-y", `${activeInline.offsetTop}px`);
    inlineActiveIndicator.style.setProperty("--ind-w", `${activeInline.offsetWidth}px`);
    inlineActiveIndicator.style.setProperty("--ind-h", `${activeInline.offsetHeight}px`);
    if (instant) {
      void inlineActiveIndicator.offsetHeight;
      inlineActiveIndicator.classList.remove("is-instant");
    }
  }
}

function animateVideoListSwitch(prevIdx, nextIdx) {
  activeListAnims.forEach((a) => a.cancel());
  activeListAnims = [];
  if (reduceMotionQuery.matches) return;

  const nextTape = vhsTapeButtons[nextIdx];
  const prevTape = vhsTapeButtons[prevIdx];
  if (nextTape?.btn?.animate && nextTape.btn.offsetHeight > 0) {
    activeListAnims.push(
      nextTape.btn.animate(
        [
          { transform: "translate3d(18px, 0, 0) scale(0.985)" },
          { transform: "translate3d(4px, 0, 0) scale(1.008)", offset: 0.68 },
          { transform: "translate3d(6px, 0, 0) scale(1)" },
        ],
        { duration: 340, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      )
    );
    if (nextTape.meta?.animate) {
      activeListAnims.push(
        nextTape.meta.animate(
          [
            { transform: "translateX(10px)", opacity: 0.45 },
            { transform: "translateX(0)", opacity: 1 },
          ],
          { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        )
      );
    }
    if (nextTape.sheen?.animate) {
      activeListAnims.push(
        nextTape.sheen.animate(
          [
            { transform: "translateX(-115%)" },
            { transform: "translateX(125%)" },
          ],
          { duration: 380, easing: "ease-out" }
        )
      );
    }
  }

  if (prevTape?.btn?.animate && prevIdx !== nextIdx && prevTape.btn.offsetHeight > 0) {
    activeListAnims.push(
      prevTape.btn.animate(
        [
          { transform: "translate3d(6px, 0, 0)" },
          { transform: "translate3d(-3px, 0, 0)", offset: 0.55 },
          { transform: "translate3d(0, 0, 0)" },
        ],
        { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      )
    );
  }

  const nextInline = inlineAnimButtons[nextIdx];
  if (nextInline?.animate && nextInline.offsetWidth > 0) {
    activeListAnims.push(
      nextInline.animate(
        [
          { transform: "translateY(3px) scale(0.92)" },
          { transform: "translateY(-2px) scale(1)" },
        ],
        { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      )
    );
  }
}

if (window.ResizeObserver) {
  const listObserver = new ResizeObserver(() => syncVideoListIndicators(true));
  if (vhsRackEl) listObserver.observe(vhsRackEl);
  if (animInlineListEl) listObserver.observe(animInlineListEl);
}
window.addEventListener("resize", () => syncVideoListIndicators(true), { passive: true });

bindMouseDragScroll(animInlineListEl);

function scrollChildIntoContainerY(container, child) {
  if (!container || !child) return;
  const cTop = container.scrollTop;
  const cBottom = cTop + container.clientHeight;
  const elTop = child.offsetTop;
  const elBottom = elTop + child.offsetHeight;
  if (elTop < cTop) {
    container.scrollTo({ top: Math.max(0, elTop - 4), behavior: reduceMotionQuery.matches ? "auto" : "smooth" });
  } else if (elBottom > cBottom) {
    container.scrollTo({ top: elBottom - container.clientHeight + 4, behavior: reduceMotionQuery.matches ? "auto" : "smooth" });
  }
}

function scrollChildIntoContainerX(container, child) {
  if (!container || !child) return;
  const cLeft = container.scrollLeft;
  const cRight = cLeft + container.clientWidth;
  const elLeft = child.offsetLeft;
  const elRight = elLeft + child.offsetWidth;
  if (elLeft < cLeft) {
    container.scrollTo({ left: Math.max(0, elLeft - 4), behavior: reduceMotionQuery.matches ? "auto" : "smooth" });
  } else if (elRight > cRight) {
    container.scrollTo({ left: elRight - container.clientWidth + 4, behavior: reduceMotionQuery.matches ? "auto" : "smooth" });
  }
}

function applyClipAspect(width, height, posterUrl) {
  const w = Number(width) > 0 ? Number(width) : 1920;
  const h = Number(height) > 0 ? Number(height) : 1080;
  const ratio = w / h;
  const isSquare = Math.abs(ratio - 1) < 0.04;
  animVideo.width = w;
  animVideo.height = h;
  cinemaCanvas.style.setProperty("--video-aspect", isSquare ? "1 / 1" : `${w} / ${h}`);
  cinemaCanvas.style.setProperty("--video-ratio", ratio.toFixed(6));
  cinemaCanvas.dataset.aspect = isSquare ? "1:1" : "16:9";
  if (animAmbientVideo && posterUrl && animAmbientVideo.getAttribute("poster") !== posterUrl) {
    animAmbientVideo.poster = posterUrl;
  }
}

function loadVideoSource(clip) {
  applyClipAspect(clip.width, clip.height, clip.poster);
  if (animAmbientVideo && animAmbientVideo.getAttribute("src") !== clip.src) {
    animAmbientVideo.muted = true;
    animAmbientVideo.defaultMuted = true;
    animAmbientVideo.volume = 0;
    animAmbientVideo.poster = clip.poster;
    animAmbientVideo.src = clip.src;
    animAmbientVideo.load();
  }
  if (videoLazyActivated) {
    animVideo.poster = clip.poster;
    animVideo.src = clip.src;
    animVideo.preload = "metadata";
  } else {
    animVideo.dataset.poster = clip.poster;
    animVideo.dataset.src = clip.src;
    animVideo.preload = "none";
  }
}

function selectAnimation(idx, autoplay = false, announce = true) {
  if (!ANIMATIONS.length) return;
  const prevAnimIndex = animIndex;
  const nextIndex = ((idx % ANIMATIONS.length) + ANIMATIONS.length) % ANIMATIONS.length;
  const clipChanged = animHasInitialized && nextIndex !== prevAnimIndex;
  animIndex = nextIndex;
  animHasInitialized = true;
  const clip = ANIMATIONS[animIndex];

  const wasPlaying = !animVideo.paused;
  animVideo.pause();
  loadVideoSource(clip);
  animVideo.currentTime = 0;
  if (animAmbientVideo && clipChanged) {
    try { animAmbientVideo.currentTime = 0; } catch {}
  }
  syncAmbientPlayback();
  cinemaCanvas.classList.remove("is-playing");
  animTogglePlayBtn.setAttribute("aria-pressed", "false");
  animTogglePlayBtn.setAttribute("aria-label", `Play ${clip.title}`);
  cinemaPlayTrigger.setAttribute("aria-label", `Play ${clip.title}`);

  if (animTitleEl) {
    clearTimeout(animTitleSwapTimer);
    if (clipChanged && !reduceMotionQuery.matches) {
      animTitleEl.classList.add("is-swapping");
      animTitleSwapTimer = setTimeout(() => {
        animTitleEl.textContent = clip.title;
        animTitleEl.classList.remove("is-swapping");
      }, 120);
    } else {
      animTitleEl.textContent = clip.title;
      animTitleEl.classList.remove("is-swapping");
    }
  }
  renderWaveform(clip.waveform);
  updateAnimProgressUI();

  vhsTapeButtons.forEach(({ btn }, i) => {
    const active = i === animIndex;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
    if (active) scrollChildIntoContainerY(vhsRackEl, btn);
  });

  inlineAnimButtons.forEach((btn, i) => {
    const active = i === animIndex;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
    if (active) scrollChildIntoContainerX(animInlineListEl, btn);
  });

  syncVideoListIndicators(!clipChanged || reduceMotionQuery.matches);
  if (clipChanged) {
    animateVideoListSwitch(prevAnimIndex, animIndex);
  }

  if (announce) animStatusEl.textContent = `Selected animation: ${clip.title}`;

  if (autoplay || wasPlaying) {
    videoLazyActivated = true;
    if (!animVideo.src && animVideo.dataset.src) {
      animVideo.src = animVideo.dataset.src;
      delete animVideo.dataset.src;
    }
    if (!animVideo.poster && animVideo.dataset.poster) {
      animVideo.poster = animVideo.dataset.poster;
      delete animVideo.dataset.poster;
    }
    animVideo.play().catch(() => {});
  }
}

function toggleAnimPlayback() {
  if (!videoLazyActivated) {
    videoLazyActivated = true;
    const clip = ANIMATIONS[animIndex];
    if (clip) {
      animVideo.poster = clip.poster;
      animVideo.src = clip.src;
      delete animVideo.dataset.poster;
      delete animVideo.dataset.src;
    }
  }
  if (animVideo.paused) {
    animVideo.play().catch(() => {});
  } else {
    animVideo.pause();
  }
}

// Fallback IntersectionObserver for browsers without native <video loading="lazy">
if (!videoLazyActivated) {
  const mediaObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        videoLazyActivated = true;
        if (animVideo.dataset.poster) {
          animVideo.poster = animVideo.dataset.poster;
          delete animVideo.dataset.poster;
        }
        if (animVideo.dataset.src) {
          animVideo.src = animVideo.dataset.src;
          delete animVideo.dataset.src;
        }
        animVideo.preload = "metadata";
        animVideo.load();
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "240px 0px" }
  );
  mediaObserver.observe(animVideo);
}

cinemaPlayTrigger.addEventListener("click", toggleAnimPlayback);
animTogglePlayBtn.addEventListener("click", toggleAnimPlayback);
animVideo.addEventListener("click", toggleAnimPlayback);
animPrevBtn?.addEventListener("click", () => selectAnimation(animIndex - 1, false, true));
animNextBtn?.addEventListener("click", () => selectAnimation(animIndex + 1, false, true));
rackPrevBtn?.addEventListener("click", () => selectAnimation(animIndex - 1, false, true));
rackNextBtn?.addEventListener("click", () => selectAnimation(animIndex + 1, false, true));

animVideo.addEventListener("play", () => {
  cinemaCanvas.classList.add("is-playing");
  animTogglePlayBtn.setAttribute("aria-pressed", "true");
  animTogglePlayBtn.setAttribute("aria-label", "Pause animation");
  if (animAmbientVideo && Math.abs((animAmbientVideo.currentTime || 0) - (animVideo.currentTime || 0)) > 0.25) {
    try { animAmbientVideo.currentTime = animVideo.currentTime; } catch {}
  }
  syncAmbientPlayback();
});
animVideo.addEventListener("seeked", () => {
  if (animAmbientVideo && Number.isFinite(animVideo.currentTime)) {
    try { animAmbientVideo.currentTime = animVideo.currentTime; } catch {}
  }
});
animVideo.addEventListener("pause", () => {
  cinemaCanvas.classList.remove("is-playing");
  animTogglePlayBtn.setAttribute("aria-pressed", "false");
  animTogglePlayBtn.setAttribute("aria-label", `Play ${ANIMATIONS[animIndex]?.title || "animation"}`);
});
animVideo.addEventListener("timeupdate", updateAnimProgressUI);
animVideo.addEventListener("loadedmetadata", () => {
  if (animVideo.videoWidth > 0 && animVideo.videoHeight > 0) {
    applyClipAspect(animVideo.videoWidth, animVideo.videoHeight, ANIMATIONS[animIndex]?.poster);
  }
  updateAnimProgressUI();
});
animVideo.addEventListener("ended", () => {
  cinemaCanvas.classList.remove("is-playing");
  animTogglePlayBtn.setAttribute("aria-pressed", "false");
});

animSeekEl.addEventListener("input", () => {
  const pct = Number(animSeekEl.value) / 100;
  const duration = Number.isFinite(animVideo.duration) && animVideo.duration > 0
    ? animVideo.duration
    : (ANIMATIONS[animIndex]?.durationSec || 0);
  if (duration > 0) animVideo.currentTime = pct * duration;
  updateAnimProgressUI();
});

animWaveformEl.addEventListener("click", (event) => {
  const rect = animWaveformEl.getBoundingClientRect();
  const pct = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const duration = Number.isFinite(animVideo.duration) && animVideo.duration > 0
    ? animVideo.duration
    : (ANIMATIONS[animIndex]?.durationSec || 0);
  if (duration > 0) animVideo.currentTime = pct * duration;
  updateAnimProgressUI();
});

animMuteBtn.addEventListener("click", () => {
  animVideo.muted = !animVideo.muted;
  animMuteBtn.setAttribute("aria-pressed", String(animVideo.muted));
  animMuteBtn.setAttribute("aria-label", animVideo.muted ? "Unmute audio" : "Mute audio");
});

animFullscreenBtn.addEventListener("click", () => {
  if (document.fullscreenElement) {
    document.exitFullscreen?.();
  } else {
    cinemaCanvas.requestFullscreen?.().catch(() => {});
  }
});

if (ANIMATIONS.length > 0) {
  selectAnimation(0, false, false);
}

// ==========================================
// 1C. ART — ARTBOOK (Open Spread Codex + Floating Dock + Fullscreen Reader)
// ==========================================
const pageCountEl = document.getElementById("artbook-page-count");
const openSpreadEl = document.getElementById("open-book-spread");
const bookPageLeft = document.getElementById("book-page-left");
const bookPageRight = document.getElementById("book-page-right");
const bookImgLeft = document.getElementById("book-img-left");
const bookImgRight = document.getElementById("book-img-right");
const bookSpineCrease = document.querySelector(".book-spine-crease");
const bookImgWide = document.getElementById("book-img-wide");
const bookPrevBtn = document.getElementById("book-prev");
const bookNextBtn = document.getElementById("book-next");
const spreadExpandBtn = document.getElementById("spread-expand-btn");
const readArtbookBtn = document.getElementById("btn-read-artbook");
const spreadCounterEl = document.getElementById("spread-counter");
const spreadProgressEl = document.getElementById("spread-progress");
const spreadThumbRail = document.getElementById("spread-thumb-rail");
const artbookStatusEl = document.getElementById("artbook-status");

const artbookLightbox = document.getElementById("artbook-lightbox");
const artbookLbSpread = document.getElementById("artbook-lb-spread");
const artbookLbLeft = document.getElementById("artbook-lb-left");
const artbookLbRight = document.getElementById("artbook-lb-right");
const artbookLbWide = document.getElementById("artbook-lb-wide");
const artbookLbCounter = document.getElementById("artbook-lb-counter");
const artbookLbClose = document.getElementById("artbook-lb-close");
const artbookLbPrev = document.getElementById("artbook-lb-prev");
const artbookLbNext = document.getElementById("artbook-lb-next");

const spreads = ARTBOOK.spreads || [];
let spreadIndex = 0;
let flipToken = 0;
if (pageCountEl) pageCountEl.textContent = String(ARTBOOK.totalPages || 0);

function makeBookView(ids, coverRoot) {
  const byId = (id) => document.getElementById(id);
  return {
    coverRoot,
    pageLeft: byId(ids.pageLeft),
    imgLeft: byId(ids.imgLeft),
    pageRight: byId(ids.pageRight),
    imgRight: byId(ids.imgRight),
    imgWide: byId(ids.imgWide),
    spine: byId(ids.spine),
    flipLeaf: byId(ids.flipLeaf),
    flipFront: byId(ids.flipFront),
    flipBack: byId(ids.flipBack),
    shadeFront: byId(ids.shadeFront),
    shadeBack: byId(ids.shadeBack),
    shadowCast: byId(ids.shadowCast),
    anims: [],
  };
}

const inlineBookView = makeBookView(
  {
    pageLeft: "book-page-left",
    imgLeft: "book-img-left",
    pageRight: "book-page-right",
    imgRight: "book-img-right",
    imgWide: "book-img-wide",
    spine: "book-spine-crease",
    flipLeaf: "page-flip-leaf",
    flipFront: "flip-img-front",
    flipBack: "flip-img-back",
    shadeFront: "flip-shade-front",
    shadeBack: "flip-shade-back",
    shadowCast: "turn-shadow-cast",
  },
  openSpreadEl
);

const lightboxBookView = makeBookView(
  {
    pageLeft: "lb-page-left",
    imgLeft: "artbook-lb-left",
    pageRight: "lb-page-right",
    imgRight: "artbook-lb-right",
    imgWide: "artbook-lb-wide",
    spine: "lb-spine-crease",
    flipLeaf: "lb-flip-leaf",
    flipFront: "lb-flip-front",
    flipBack: "lb-flip-back",
    shadeFront: "lb-shade-front",
    shadeBack: "lb-shade-back",
    shadowCast: "lb-shadow-cast",
  },
  null
);

[inlineBookView, lightboxBookView].forEach((view) => {
  [view.imgLeft, view.imgRight, view.imgWide, view.flipFront, view.flipBack].forEach((img) => {
    if (img) img.draggable = false;
  });
});

// ---- Preload + decode cache so the turning sheet never paints a blank frame ----
const spreadImageCache = new Map();

function getSpreadImageUrls(spread) {
  if (!spread) return [];
  if (spread.kind === "wide" && spread.wide) return [spread.wide.src];
  return [spread.left?.src, spread.right?.src].filter(Boolean);
}

function preloadImage(url) {
  let entry = spreadImageCache.get(url);
  if (!entry) {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    const promise = (img.decode
      ? img.decode()
      : new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
        })
    ).catch(() => {});
    entry = { img, promise };
    spreadImageCache.set(url, entry);
  }
  return entry.promise;
}

function preloadSpread(spread) {
  return Promise.all(getSpreadImageUrls(spread).map(preloadImage));
}

function preloadNeighborSpreads(centerIdx) {
  const keep = new Set();
  for (let i = centerIdx - 2; i <= centerIdx + 2; i += 1) {
    const spread = spreads[i];
    if (!spread) continue;
    getSpreadImageUrls(spread).forEach((url) => keep.add(url));
    preloadSpread(spread);
  }
  for (const url of Array.from(spreadImageCache.keys())) {
    if (!keep.has(url)) spreadImageCache.delete(url);
  }
}

function setImgSrc(imgEl, src) {
  if (imgEl.getAttribute("src") !== src) imgEl.src = src;
}

function setHalfSlotImage(imgEl, spread, side) {
  if (!imgEl) return;
  imgEl.classList.remove("is-wide-left", "is-wide-right");
  imgEl.hidden = false;
  if (spread?.kind === "wide" && spread.wide) {
    setImgSrc(imgEl, spread.wide.src);
    imgEl.alt = `WAR OF SAMUDERA \u2014 ${spread.label}`;
    imgEl.classList.add(side === "left" ? "is-wide-left" : "is-wide-right");
    imgEl.style.visibility = "visible";
    return;
  }
  const page = spread?.[side];
  if (page && page.src) {
    setImgSrc(imgEl, page.src);
    imgEl.alt = `WAR OF SAMUDERA \u2014 Page ${page.number}`;
    imgEl.style.visibility = "visible";
  } else {
    imgEl.removeAttribute("src");
    imgEl.alt = "";
    imgEl.style.visibility = "hidden";
  }
}

function cancelViewAnims(view) {
  view.anims.forEach((anim) => anim.cancel());
  view.anims = [];
}

function applyStaticSpread(view, spread, idx) {
  cancelViewAnims(view);
  view.flipLeaf.hidden = true;
  if (view.coverRoot) view.coverRoot.classList.toggle("is-cover", idx === 0);

  if (spread.kind === "wide" && spread.wide) {
    view.pageLeft.hidden = true;
    view.pageRight.hidden = true;
    view.spine.hidden = true;
    view.imgWide.hidden = false;
    setImgSrc(view.imgWide, spread.wide.src);
    view.imgWide.alt = `WAR OF SAMUDERA \u2014 ${spread.label}`;
  } else {
    view.imgWide.hidden = true;
    view.pageLeft.hidden = false;
    view.pageRight.hidden = false;
    view.spine.hidden = false;
    setHalfSlotImage(view.imgLeft, spread, "left");
    setHalfSlotImage(view.imgRight, spread, "right");
  }
}

function runPhysicalPageTurn(view, fromSpread, toSpread, dir, fromIdx, toIdx) {
  cancelViewAnims(view);
  if (!view.flipLeaf.animate) {
    applyStaticSpread(view, toSpread, toIdx);
    return;
  }

  const isNext = dir > 0;
  view.imgWide.hidden = true;
  view.pageLeft.hidden = false;
  view.pageRight.hidden = false;
  view.spine.hidden = false;
  if (view.coverRoot) view.coverRoot.classList.toggle("is-cover", (isNext ? fromIdx : toIdx) === 0);

  if (isNext) {
    setHalfSlotImage(view.imgLeft, fromSpread, "left");
    setHalfSlotImage(view.imgRight, toSpread, "right");
    setHalfSlotImage(view.flipFront, fromSpread, "right");
    setHalfSlotImage(view.flipBack, toSpread, "left");
  } else {
    setHalfSlotImage(view.imgLeft, toSpread, "left");
    setHalfSlotImage(view.imgRight, fromSpread, "right");
    setHalfSlotImage(view.flipFront, fromSpread, "left");
    setHalfSlotImage(view.flipBack, toSpread, "right");
  }

  view.flipLeaf.classList.toggle("is-next", isNext);
  view.flipLeaf.classList.toggle("is-prev", !isNext);
  view.flipLeaf.hidden = false;

  const timing = { duration: 680, easing: "cubic-bezier(0.45, 0.02, 0.20, 1)", fill: "forwards" };
  const endAngle = isNext ? -180 : 180;
  const leafAnim = view.flipLeaf.animate(
    [{ transform: "rotateY(0deg)" }, { transform: `rotateY(${endAngle}deg)` }],
    timing
  );
  const anims = [leafAnim];

  if (view.shadeFront?.animate) {
    anims.push(
      view.shadeFront.animate(
        [{ opacity: 0 }, { opacity: 0.65, offset: 0.48 }, { opacity: 0.65 }],
        timing
      )
    );
  }
  if (view.shadeBack?.animate) {
    anims.push(
      view.shadeBack.animate(
        [{ opacity: 0.68 }, { opacity: 0.68, offset: 0.5 }, { opacity: 0 }],
        timing
      )
    );
  }
  if (view.shadowCast?.animate) {
    const from = isNext ? "translateX(36%)" : "translateX(-36%)";
    const to = isNext ? "translateX(-36%)" : "translateX(36%)";
    anims.push(
      view.shadowCast.animate(
        [
          { opacity: 0, transform: from },
          { opacity: 0.85, transform: "translateX(0)", offset: 0.5 },
          { opacity: 0, transform: to },
        ],
        timing
      )
    );
  }

  view.anims = anims;
  leafAnim.onfinish = () => {
    if (view.anims[0] !== leafAnim) return;
    applyStaticSpread(view, toSpread, toIdx);
  };
}

const spreadThumbs = spreads.map((spread, idx) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "spread-thumb";
  btn.setAttribute("aria-label", `Spread ${idx + 1}: ${spread.label}`);
  btn.setAttribute("aria-pressed", String(idx === 0));

  if (spread.kind === "wide" && spread.wide) {
    const img = document.createElement("img");
    img.src = spread.wide.thumb;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    btn.appendChild(img);
  } else {
    if (spread.left) {
      const imgL = document.createElement("img");
      imgL.src = spread.left.thumb;
      imgL.alt = "";
      imgL.loading = idx <= 6 ? "eager" : "lazy";
      imgL.decoding = "async";
      btn.appendChild(imgL);
    }
    if (spread.right) {
      const imgR = document.createElement("img");
      imgR.src = spread.right.thumb;
      imgR.alt = "";
      imgR.loading = idx <= 6 ? "eager" : "lazy";
      imgR.decoding = "async";
      btn.appendChild(imgR);
    }
  }

  btn.addEventListener("click", () => renderSpread(idx, true, true));
  spreadThumbRail.appendChild(btn);
  return btn;
});

function renderSpread(idx, announce = true, scrollThumb = false) {
  if (!spreads.length) return;
  const clamped = Math.max(0, Math.min(spreads.length - 1, idx));
  const prevIndex = spreadIndex;
  const prevSpread = spreads[prevIndex];
  const spread = spreads[clamped];
  const shouldFlip = announce && clamped !== prevIndex && Boolean(prevSpread) && !reduceMotionQuery.matches;
  spreadIndex = clamped;

  const counterText = `${String(spreadIndex + 1).padStart(2, "0")} \u2014 ${String(spreads.length).padStart(2, "0")}`;
  spreadCounterEl.textContent = counterText;
  artbookLbCounter.textContent = counterText;
  spreadProgressEl.style.width = `${((spreadIndex + 1) / spreads.length) * 100}%`;

  bookPrevBtn.disabled = spreadIndex === 0;
  bookNextBtn.disabled = spreadIndex === spreads.length - 1;
  artbookLbPrev.disabled = spreadIndex === 0;
  artbookLbNext.disabled = spreadIndex === spreads.length - 1;

  spreadThumbs.forEach((btn, i) => {
    const active = i === spreadIndex;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  if (scrollThumb && spreadThumbs[spreadIndex]) {
    spreadThumbs[spreadIndex].scrollIntoView({
      block: "nearest",
      inline: "nearest",
      container: "nearest",
      behavior: reduceMotionQuery.matches ? "auto" : "smooth",
    });
  }

  flipToken += 1;
  const token = flipToken;
  preloadNeighborSpreads(clamped);

  if (!shouldFlip) {
    applyStaticSpread(inlineBookView, spread, clamped);
    applyStaticSpread(lightboxBookView, spread, clamped);
  } else {
    const dir = clamped > prevIndex ? 1 : -1;
    Promise.race([preloadSpread(spread), new Promise((resolve) => setTimeout(resolve, 90))]).then(() => {
      if (token !== flipToken) return;
      runPhysicalPageTurn(inlineBookView, prevSpread, spread, dir, prevIndex, clamped);
      if (artbookLightbox.open) {
        runPhysicalPageTurn(lightboxBookView, prevSpread, spread, dir, prevIndex, clamped);
      } else {
        applyStaticSpread(lightboxBookView, spread, clamped);
      }
    });
  }

  if (announce) {
    artbookStatusEl.textContent = `Spread ${spreadIndex + 1} of ${spreads.length}: ${spread.label}`;
  }
}

function openArtbookLightbox() {
  artbookLightbox.removeAttribute("data-closing");
  artbookLightbox.showModal();
  renderSpread(spreadIndex, false, false);
}

bookPrevBtn.addEventListener("click", () => renderSpread(spreadIndex - 1, true, true));
bookNextBtn.addEventListener("click", () => renderSpread(spreadIndex + 1, true, true));
readArtbookBtn.addEventListener("click", openArtbookLightbox);
spreadExpandBtn.addEventListener("click", openArtbookLightbox);
bindHorizontalSwipe(
  openSpreadEl,
  () => renderSpread(spreadIndex - 1, true, true),
  () => renderSpread(spreadIndex + 1, true, true),
  { ignoreSelector: ".book-paddle" }
);
bindHorizontalSwipe(
  artbookLightbox.querySelector(".artbook-lb-stage"),
  () => renderSpread(spreadIndex - 1, true, true),
  () => renderSpread(spreadIndex + 1, true, true)
);
bindMouseDragScroll(spreadThumbRail);

bindDialogDismiss(artbookLightbox);
artbookLbClose.addEventListener("click", () => closeTopLayer(artbookLightbox));
artbookLbPrev.addEventListener("click", () => renderSpread(spreadIndex - 1, true, true));
artbookLbNext.addEventListener("click", () => renderSpread(spreadIndex + 1, true, true));
artbookLightbox.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") {
    event.preventDefault();
    renderSpread(spreadIndex + 1, true, true);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    renderSpread(spreadIndex - 1, true, true);
  }
});

if (spreads.length > 0) {
  renderSpread(0, false, false);
}

// ==========================================
// 2. APP — Standing Cartridge Slot Dock & Real Anki Attack Showcase
// ==========================================
const APP_BUILDS = [
  {
    id: "anki-attack",
    status: "Web & Android App",
    shortLabel: "ANKI ATTACK",
    title: "ANKI ATTACK",
    desc: "RPG-style Japanese JLPT (N5–N1) vocabulary trainer featuring 9,021 unique words, Spaced Repetition (SRS), weapon upgrades, and gacha collection.",
    platform: "Web & Android APK",
    category: "RPG Vocab Trainer",
    content: "9,021 JLPT Words",
    stack: "HTML / JS • Capacitor",
    url: "forthem0339.github.io/Anki-Attack",
    liveHref: "https://forthem0339.github.io/Anki-Attack/",
    repoHref: "https://github.com/forthem0339/Anki-Attack",
    icon: "./assets/apps/anki-attack/icon.webp",
    desktopShot: "./assets/apps/anki-attack/desktop-landscape.webp",
    mobileScreens: [
      { label: "Menu", src: "./assets/apps/anki-attack/mobile-01-menu.webp" },
      { label: "JLPT", src: "./assets/apps/anki-attack/mobile-02-jlpt.webp" },
      { label: "Battle", src: "./assets/apps/anki-attack/mobile-03-quiz.webp" },
      { label: "Shop", src: "./assets/apps/anki-attack/mobile-04-shop.webp" },
      { label: "Gacha", src: "./assets/apps/anki-attack/mobile-05-gacha.webp" },
      { label: "Vocab", src: "./assets/apps/anki-attack/mobile-06-vocab.webp" },
    ],
    locked: false,
  },
  { id: "slot-02", shortLabel: "LOCKED", locked: true },
  { id: "slot-03", shortLabel: "LOCKED", locked: true },
];

const appStatusChip = document.getElementById("app-status-chip");
const appTitleEl = document.getElementById("app-heading");
const appDescEl = document.getElementById("app-build-desc");
const appSpecPlatform = document.getElementById("app-spec-platform");
const appSpecCategory = document.getElementById("app-spec-category");
const appSpecInterface = document.getElementById("app-spec-interface");
const appSpecBuild = document.getElementById("app-spec-build");
const appUrlBar = document.getElementById("app-url-bar");
const appActionStatus = document.getElementById("app-action-status");
const appScreenTabsEl = document.getElementById("app-screen-tabs");
const appDesktopShot = document.getElementById("app-desktop-shot");
const appMobileShot = document.getElementById("app-mobile-shot");
const mobilePreviewFrame = document.getElementById("mobile-preview-frame");
const cartridgeRow = document.getElementById("cartridge-row");
const dockLeds = Array.from(document.querySelectorAll("#dock-slot-leds .slot-led"));
const dualDeviceStage = document.getElementById("dual-device-stage");
const modeDesktopBtn = document.getElementById("app-mode-desktop");
const modeMobileBtn = document.getElementById("app-mode-mobile");
const launchBuildBtn = document.getElementById("btn-launch-build");
const viewSourceBtn = document.getElementById("btn-view-source");

let activeAppIndex = 0;
let activeScreenIndex = 0;
let appScreenButtons = [];

function selectMobileScreen(idx) {
  const app = APP_BUILDS[activeAppIndex];
  if (!app || !app.mobileScreens?.length) return;
  activeScreenIndex = ((idx % app.mobileScreens.length) + app.mobileScreens.length) % app.mobileScreens.length;
  const screen = app.mobileScreens[activeScreenIndex];
  if (appMobileShot) {
    appMobileShot.src = screen.src;
    appMobileShot.alt = `${app.title} ${screen.label} screenshot`;
  }
  appScreenButtons.forEach((btn, i) => {
    const active = i === activeScreenIndex;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function renderAppScreenTabs(app) {
  if (!appScreenTabsEl) return;
  appScreenTabsEl.textContent = "";
  const screens = app.mobileScreens || [];
  appScreenButtons = screens.map((screen, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "app-screen-tab";
    btn.textContent = screen.label;
    btn.setAttribute("aria-pressed", String(idx === 0));
    btn.addEventListener("click", () => selectMobileScreen(idx));
    appScreenTabsEl.appendChild(btn);
    return btn;
  });
  selectMobileScreen(0);
}

const cartridgeButtons = APP_BUILDS.map((app, idx) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `game-cartridge${app.locked ? " is-locked" : ""}`;
  btn.setAttribute("aria-pressed", String(idx === 0));
  if (app.locked) btn.setAttribute("aria-disabled", "true");

  const emblemMarkup = app.icon
    ? `<img src="${app.icon}" alt="" class="cart-icon-img" loading="lazy" decoding="async">`
    : `<span></span><span></span><span></span><span></span>`;

  btn.innerHTML = `
    <span class="cart-grip" aria-hidden="true">
      <span class="cart-grip-notch"></span>
      <span class="cart-grip-notch"></span>
      <span class="cart-grip-notch"></span>
    </span>
    <span class="cart-emblem" aria-hidden="true">${emblemMarkup}</span>
    <span class="cart-label">${app.shortLabel}</span>
    <span class="cart-pins" aria-hidden="true"></span>
  `;
  btn.addEventListener("click", () => {
    if (app.locked) {
      appActionStatus.textContent = currentLang === "ja"
        ? "今後のアプリプロジェクト用の拡張スロットです。"
        : "Expansion slot reserved for upcoming app project.";
      return;
    }
    selectAppBuild(idx);
  });
  cartridgeRow.appendChild(btn);
  return btn;
});

function selectAppBuild(idx) {
  const app = APP_BUILDS[idx];
  if (!app || app.locked) return;
  activeAppIndex = idx;
  if (appStatusChip) appStatusChip.textContent = I18N[currentLang]["app.status"];
  appTitleEl.textContent = app.title;
  appDescEl.textContent = I18N[currentLang]["app.desc"];
  appSpecPlatform.textContent = I18N[currentLang]["app.spec.platform"];
  appSpecCategory.textContent = I18N[currentLang]["app.spec.category"];
  appSpecInterface.textContent = I18N[currentLang]["app.spec.content"];
  appSpecBuild.textContent = I18N[currentLang]["app.spec.stack"];
  appUrlBar.textContent = app.url;
  if (appDesktopShot && app.desktopShot) appDesktopShot.src = app.desktopShot;
  if (launchBuildBtn && app.liveHref) launchBuildBtn.href = app.liveHref;
  if (viewSourceBtn && app.repoHref) viewSourceBtn.href = app.repoHref;
  appActionStatus.textContent = "";

  cartridgeButtons.forEach((btn, i) => {
    const active = i === idx;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
  dockLeds.forEach((led, i) => led.classList.toggle("is-active", i === idx));
  renderAppScreenTabs(app);
  applyDynamicLangLabels(false);
}

function setAppPreviewMode(mode) {
  dualDeviceStage.dataset.mode = mode;
  const isDesktop = mode === "desktop";
  modeDesktopBtn.classList.toggle("is-active", isDesktop);
  modeDesktopBtn.setAttribute("aria-pressed", String(isDesktop));
  modeMobileBtn.classList.toggle("is-active", !isDesktop);
  modeMobileBtn.setAttribute("aria-pressed", String(!isDesktop));
}

modeDesktopBtn.addEventListener("click", () => setAppPreviewMode("desktop"));
modeMobileBtn.addEventListener("click", () => setAppPreviewMode("mobile"));
bindHorizontalSwipe(
  mobilePreviewFrame,
  () => selectMobileScreen(activeScreenIndex - 1),
  () => selectMobileScreen(activeScreenIndex + 1),
  { ignoreSelector: "button, a" }
);

// ==========================================
// 4. EN / JP Language Switcher with Scramble Text Decode
// ==========================================
const I18N = {
  en: {
    "nav.art": "Art",
    "nav.app": "App",
    "nav.data": "Data Analyst",
    "nav.profile": "Profile",
    "cat.illustration": "Illustration",
    "cat.animation": "Animation",
    "cat.artbook": "Artbook",
    "heading.illustration": "ILLUSTRATION",
    "heading.animation": "ANIMATION",
    "heading.artbook": "ARTBOOK",
    "anim.play": "PLAY",
    "anim.list": "Video List",
    "book.kicker": "Digital Monograph",
    "book.pages": "Pages",
    "book.format": "Format",
    "book.formatValue": "Digital PDF",
    "book.summary": "Original worldbuilding, character sheets, and visual development plates.",
    "book.read": "READ ARTBOOK",
    "book.download": "Download PDF",
    "book.preview": "Spread Preview",
    "app.status": "Web & Android App",
    "app.desc": "RPG-style Japanese JLPT (N5–N1) vocabulary trainer featuring 9,021 unique words, Spaced Repetition (SRS), weapon upgrades, and gacha collection.",
    "app.spec.platformLabel": "Platform",
    "app.spec.platform": "Web & Android APK",
    "app.spec.categoryLabel": "Category",
    "app.spec.category": "RPG Vocab Trainer",
    "app.spec.contentLabel": "Content",
    "app.spec.content": "9,021 JLPT Words",
    "app.spec.stackLabel": "Tech Stack",
    "app.spec.stack": "HTML / JS • Capacitor",
    "app.launch": "PLAY WEB APP",
    "app.repo": "GitHub Repo",
    "app.mode.desktop": "Desktop",
    "app.mode.mobile": "Mobile",
    "app.live": "Live Preview",
    "profile.nameTag": "NAME",
    "profile.bioTag": "BIO",
    "profile.bio": "A 2D artist who frequently experiments across disciplines. Experienced in 2D illustration, animation, design, motion graphics, and video editing. Currently majoring in Japanese Literature while actively building skills in data analytics. Proficient in both Japanese and English.",
  },
  ja: {
    "nav.art": "アート",
    "nav.app": "アプリ",
    "nav.data": "データ分析",
    "nav.profile": "プロフィール",
    "cat.illustration": "イラスト",
    "cat.animation": "アニメーション",
    "cat.artbook": "アートブック",
    "heading.illustration": "イラスト",
    "heading.animation": "アニメーション",
    "heading.artbook": "アートブック",
    "anim.play": "再生",
    "anim.list": "動画リスト",
    "book.kicker": "デジタル画集",
    "book.pages": "ページ",
    "book.format": "形式",
    "book.formatValue": "デジタルPDF",
    "book.summary": "オリジナルの世界観設定、キャラクターシート、ビジュアル開発資料を収録。",
    "book.read": "画集を読む",
    "book.download": "PDFをダウンロード",
    "book.preview": "見開きプレビュー",
    "app.status": "Web・Androidアプリ",
    "app.desc": "9,021語のJLPT（N5〜N1）語彙を収録したRPG型単語トレーナー。分散学習（SRS）、武器強化、ガチャコレクションに対応。",
    "app.spec.platformLabel": "対応環境",
    "app.spec.platform": "Web・Android APK",
    "app.spec.categoryLabel": "カテゴリ",
    "app.spec.category": "RPG単語トレーナー",
    "app.spec.contentLabel": "収録内容",
    "app.spec.content": "JLPT 9,021語",
    "app.spec.stackLabel": "技術スタック",
    "app.spec.stack": "HTML / JS • Capacitor",
    "app.launch": "Webアプリを起動",
    "app.repo": "GitHubリポジトリ",
    "app.mode.desktop": "デスクトップ",
    "app.mode.mobile": "モバイル",
    "app.live": "プレビュー",
    "profile.nameTag": "名前",
    "profile.bioTag": "経歴",
    "profile.bio": "ジャンルを越えて実験的に制作する2Dアーティスト。2Dイラストレーション、アニメーション、デザイン、モーショングラフィックス、映像編集を経験。現在は日本文学を専攻しながらデータ分析のスキルを磨いています。日本語と英語の両方に対応可能。",
  },
};

const SCREEN_LABELS_JA = {
  Menu: "メニュー",
  JLPT: "JLPT",
  Battle: "バトル",
  Shop: "ショップ",
  Gacha: "ガチャ",
  Vocab: "単語",
};

const SCRAMBLE_GLYPHS_EN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%*+/=";
const SCRAMBLE_GLYPHS_JA = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモラリルレロワヲン0123456789";
const scrambleFrames = new WeakMap();
const langButtons = Array.from(document.querySelectorAll("[data-lang-btn]"));
const i18nElements = Array.from(document.querySelectorAll("[data-i18n]"));

function scrambleElementText(el, targetText, animate = true) {
  const prevRaf = scrambleFrames.get(el);
  if (prevRaf) cancelAnimationFrame(prevRaf);

  if (!animate || reduceMotionQuery.matches || !targetText) {
    el.textContent = targetText;
    return;
  }

  const glyphs = currentLang === "ja" ? SCRAMBLE_GLYPHS_JA : SCRAMBLE_GLYPHS_EN;
  const duration = 380;
  const start = performance.now();
  const len = targetText.length;

  function step(now) {
    const progress = Math.min(1, (now - start) / duration);
    if (progress >= 1) {
      el.textContent = targetText;
      scrambleFrames.delete(el);
      return;
    }

    const revealed = Math.floor(progress * len);
    let out = "";
    for (let i = 0; i < len; i++) {
      const ch = targetText[i];
      if (ch === " " || ch === "\n" || ch === "\u00a0" || i < revealed) {
        out += ch;
      } else {
        out += glyphs[Math.floor(Math.random() * glyphs.length)];
      }
    }
    el.textContent = out;
    scrambleFrames.set(el, requestAnimationFrame(step));
  }

  scrambleFrames.set(el, requestAnimationFrame(step));
}

function applyDynamicLangLabels(animate = false) {
  const lockedLabel = currentLang === "ja" ? "ロック中" : "LOCKED";
  cartridgeButtons.forEach((btn, idx) => {
    const app = APP_BUILDS[idx];
    if (!app?.locked) return;
    const labelEl = btn.querySelector(".cart-label");
    if (labelEl) scrambleElementText(labelEl, lockedLabel, animate);
  });

  const app = APP_BUILDS[activeAppIndex];
  if (app?.mobileScreens?.length) {
    appScreenButtons.forEach((btn, idx) => {
      const base = app.mobileScreens[idx]?.label || "";
      const localized = currentLang === "ja" ? (SCREEN_LABELS_JA[base] || base) : base;
      scrambleElementText(btn, localized, animate);
    });
  }
}

function updateViewTitles() {
  const suffix = currentLang === "ja"
    ? { art: "アート", app: "アプリ", profile: "プロフィール" }
    : { art: "Art", app: "App", profile: "Profile" };
  VIEWS.art.title = `Forthem Portofolio — ${suffix.art}`;
  VIEWS.app.title = `Forthem Portofolio — ${suffix.app}`;
  VIEWS.profile.title = `Forthem Portofolio — ${suffix.profile}`;
  document.title = VIEWS[currentView]?.title || VIEWS.art.title;
}

let langMetricsTimer = null;

function setLanguage(lang, animate = true) {
  if (lang !== "en" && lang !== "ja") return;
  currentLang = lang;
  document.documentElement.lang = lang;
  try {
    localStorage.setItem("forthem_lang", lang);
  } catch {
    // Ignore storage restrictions
  }

  langButtons.forEach((btn) => {
    const active = btn.dataset.langBtn === lang;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  const dict = I18N[lang];
  i18nElements.forEach((el) => {
    const key = el.dataset.i18n;
    const val = dict[key];
    if (typeof val === "string") scrambleElementText(el, val, animate);
  });

  applyDynamicLangLabels(animate);
  updateViewTitles();
  syncChromeMetrics();
  syncVideoListIndicators(true);
  if (typeof syncAutorollButton === "function") syncAutorollButton();
  window.requestAnimationFrame(fitActiveIllustrationTitle);

  clearTimeout(langMetricsTimer);
  if (animate && !reduceMotionQuery.matches) {
    langMetricsTimer = setTimeout(() => {
      syncChromeMetrics();
      syncVideoListIndicators(true);
      fitActiveIllustrationTitle();
    }, 410);
  }
}

langButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.langBtn;
    if (target && target !== currentLang) setLanguage(target, true);
  });
});

selectAppBuild(0);
setLanguage(currentLang, false);

// ==========================================
// Initial URL Hash Sync
// ==========================================
const initialHash = window.location.hash.replace("#", "").toLowerCase();
if (initialHash === "app") {
  applyViewState("app");
} else if (initialHash === "profile") {
  applyViewState("profile");
} else if (initialHash === "animation" || initialHash === "artbook" || initialHash === "illustration") {
  applyViewState("art", initialHash);
} else {
  applyViewState("art");
}

// ==========================================
// Multi-Plane 3D Industrial Hangar Blast-Gate Loader
// ==========================================
(function runIndustrialGateLoader() {
  const gateEl = document.getElementById("industrial-gate");
  const gateWorldEl = document.getElementById("gate-world");
  const gateBarFill = document.getElementById("gate-bar-fill");
  const gatePctEl = document.getElementById("gate-pct");
  const gateStatusText = document.getElementById("gate-status-text");
  const gateA11yStatus = document.getElementById("gate-a11y-status");

  if (!gateEl) {
    document.body.classList.remove("is-gate-locked");
    scheduleAutoroll();
    return;
  }

  const labelLoading = currentLang === "ja" ? "読込中" : "CACHE";
  const labelReady = currentLang === "ja" ? "完了" : "READY";
  if (gateStatusText) gateStatusText.textContent = labelLoading;
  if (gateA11yStatus) {
    gateA11yStatus.textContent = currentLang === "ja" ? "ポートフォリオを読み込み中" : "Loading portfolio assets";
  }

  const uniqueUrls = new Set();
  const tasks = [];

  function preloadImage(src) {
    if (!src || uniqueUrls.has(src)) return null;
    uniqueUrls.add(src);
    return () => new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
      const done = () => resolve();
      if (img.decode) {
        img.decode().then(done).catch(done);
      } else {
        img.onload = done;
        img.onerror = done;
      }
      setTimeout(done, 4500);
    });
  }

  // 1. Display font (+ Japanese fonts eagerly when lang="ja")
  if (document.fonts?.load) {
    tasks.push(() => Promise.race([
      document.fonts.load('400 24px "Spectrashell"').catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]));
    if (currentLang === "ja") {
      tasks.push(() => Promise.race([
        document.fonts.load('400 24px "Makinas 4 Flat"').catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]));
      tasks.push(() => Promise.race([
        document.fonts.load('400 16px "Kiwi Maru"').catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 2500)),
      ]));
    }
  }

  // 2. Initial 10 illustration carousel cards (slot -4..+5)
  for (let i = 0; i < totalIllustrations; i++) {
    const off = shortestSignedOffset(i, 0, totalIllustrations);
    if (off >= -4 && off <= 5) {
      const fn = preloadImage(ILLUSTRATIONS[i]?.cardSrc);
      if (fn) tasks.push(fn);
    }
  }

  // 3. All 4 animation poster WebPs
  ANIMATIONS.forEach((clip) => {
    const fn = preloadImage(clip?.poster);
    if (fn) tasks.push(fn);
  });

  // 4. Active ambient sneak-peek video loadeddata (capped at 1800ms)
  if (animAmbientVideo && animAmbientVideo.getAttribute("src")) {
    tasks.push(() => new Promise((resolve) => {
      if (animAmbientVideo.readyState >= 2) {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        animAmbientVideo.removeEventListener("loadeddata", finish);
        animAmbientVideo.removeEventListener("canplay", finish);
        animAmbientVideo.removeEventListener("error", finish);
        resolve();
      };
      animAmbientVideo.addEventListener("loadeddata", finish, { once: true });
      animAmbientVideo.addEventListener("canplay", finish, { once: true });
      animAmbientVideo.addEventListener("error", finish, { once: true });
      setTimeout(finish, 1800);
    }));
  }

  // 5. First 3 artbook spreads + first 8 artbook thumbnails
  const spreads = ARTBOOK?.spreads || [];
  spreads.slice(0, 3).forEach((sp) => {
    [sp.left?.src, sp.right?.src, sp.wide?.src].forEach((url) => {
      const fn = preloadImage(url);
      if (fn) tasks.push(fn);
    });
  });
  let thumbCount = 0;
  for (const sp of spreads) {
    if (thumbCount >= 8) break;
    for (const url of [sp.left?.thumb, sp.right?.thumb, sp.wide?.thumb]) {
      if (!url || thumbCount >= 8) continue;
      const fn = preloadImage(url);
      if (fn) {
        tasks.push(fn);
        thumbCount += 1;
      }
    }
  }

  // 6. App & Profile hero WebPs
  [
    "./assets/apps/anki-attack/icon.webp",
    "./assets/apps/anki-attack/desktop-landscape.webp",
    "./assets/apps/anki-attack/mobile-01-menu.webp",
    "./assets/profile/avatar.webp",
  ].forEach((url) => {
    const fn = preloadImage(url);
    if (fn) tasks.push(fn);
  });

  const totalTasks = Math.max(1, tasks.length);
  let completedTasks = 0;
  let targetProgress = 0;
  let displayProgress = 0;
  let gateClosed = false;
  let finishTriggered = false;
  const startedAt = performance.now();
  const minFloorMs = 950;
  const hardTimeoutMs = 6500;

  // Damped 3D camera parallax (desktop pointers only)
  let targetNx = 0;
  let targetNy = 0;
  let curNx = 0;
  let curNy = 0;
  const enableParallax = !reduceMotionQuery.matches && window.matchMedia("(hover: hover)").matches;

  function onGatePointerMove(event) {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    targetNx = ((event.clientX / w) - 0.5) * 2;
    targetNy = ((event.clientY / h) - 0.5) * 2;
  }
  if (enableParallax) {
    window.addEventListener("pointermove", onGatePointerMove, { passive: true });
  }

  function renderCamera() {
    if (!gateWorldEl || reduceMotionQuery.matches) return;
    curNx += (targetNx - curNx) * 0.08;
    curNy += (targetNy - curNy) * 0.08;
    const camZ = (displayProgress / 100) * 34;
    const camX = -curNx * 12;
    const camY = -curNy * 8;
    const camRy = curNx * 2.2;
    const camRx = -curNy * 1.4;
    gateWorldEl.style.setProperty("--cam-z", `${camZ.toFixed(2)}px`);
    gateWorldEl.style.setProperty("--cam-x", `${camX.toFixed(2)}px`);
    gateWorldEl.style.setProperty("--cam-y", `${camY.toFixed(2)}px`);
    gateWorldEl.style.setProperty("--cam-ry", `${camRy.toFixed(2)}deg`);
    gateWorldEl.style.setProperty("--cam-rx", `${camRx.toFixed(2)}deg`);
  }

  function renderProgress(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    if (gateBarFill) gateBarFill.style.width = `${clamped.toFixed(1)}%`;
    if (gatePctEl) gatePctEl.textContent = `${clamped.toFixed(1).padStart(4, "0")}%`;
  }

  function cleanupGateListeners() {
    if (enableParallax) {
      window.removeEventListener("pointermove", onGatePointerMove);
    }
  }

  function unlockAndRemoveGate() {
    if (gateClosed) return;
    gateClosed = true;
    renderProgress(100);
    if (gateStatusText) gateStatusText.textContent = labelReady;
    if (gateA11yStatus) {
      gateA11yStatus.textContent = currentLang === "ja" ? "読み込み完了" : "Portfolio ready";
    }
    cleanupGateListeners();

    if (reduceMotionQuery.matches) {
      gateEl.classList.add("is-reduced-exit");
      setTimeout(() => {
        document.body.classList.remove("is-gate-locked");
        gateEl.remove();
        syncAmbientPlayback();
        scheduleAutoroll();
      }, 220);
      return;
    }

    // Beat 1: t=0ms — latches snap outward, lintel beacon locks lime
    gateEl.classList.add("is-unlocking");
    // Beat 2: t=200ms — cross-beam drops, diagonal girder retracts, sight-window leaves part, deep core fades
    setTimeout(() => {
      gateEl.classList.add("is-opening");
      syncAmbientPlayback();
    }, 200);
    // Beat 3: t=300ms — camera flies forward past foreground ribs through open archway
    setTimeout(() => {
      gateEl.classList.add("is-flying");
    }, 300);
    // Cleanup: t=1020ms — unlock body & start 3s illustration auto-scroll
    setTimeout(() => {
      document.body.classList.remove("is-gate-locked");
      gateEl.remove();
      scheduleAutoroll();
      if (currentLang !== "ja" && document.fonts?.load) {
        setTimeout(() => {
          document.fonts.load('400 24px "Makinas 4 Flat"').catch(() => {});
          document.fonts.load('400 16px "Kiwi Maru"').catch(() => {});
        }, 1200);
      }
    }, 1020);
  }

  function scheduleFinish() {
    if (finishTriggered) return;
    finishTriggered = true;
    targetProgress = 100;
    const elapsed = performance.now() - startedAt;
    const waitMs = Math.max(0, minFloorMs - elapsed);
    setTimeout(() => {
      displayProgress = 100;
      renderProgress(100);
      renderCamera();
      unlockAndRemoveGate();
    }, waitMs);
  }

  function tick() {
    if (gateClosed) return;
    displayProgress += (targetProgress - displayProgress) * 0.16;
    if (Math.abs(targetProgress - displayProgress) < 0.15) {
      displayProgress = targetProgress;
    }
    renderProgress(displayProgress);
    renderCamera();
    if (!gateClosed) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // Bounded hard fail-safe timeout
  setTimeout(scheduleFinish, hardTimeoutMs);

  Promise.allSettled(
    tasks.map((run) =>
      Promise.resolve()
        .then(run)
        .finally(() => {
          completedTasks += 1;
          targetProgress = Math.min(100, (completedTasks / totalTasks) * 100);
        })
    )
  ).then(scheduleFinish);
})();
