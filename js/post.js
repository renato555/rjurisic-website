// Click a picture or a diagram in a post to see it as large as the screen allows,
// then zoom in and out: pinch, scroll, or the + and − buttons. Drag to move around.
// A click or tap anywhere (that isn't a drag), ×, or Esc closes it.
(function () {
  const MAX_SCALE = 5;

  document.addEventListener("DOMContentLoaded", () => {
    const targets = document.querySelectorAll(".post-body figure > img, .post-body figure .diagram, .post-body figure .chat");
    if (!targets.length) return;

    const box = document.createElement("dialog");
    box.className = "lightbox";
    box.setAttribute("aria-label", "Enlarged figure");
    document.body.append(box);

    const controls = document.createElement("div");
    controls.className = "lightbox-controls";
    const button = (label, text, action) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", label);
      b.textContent = text;
      b.addEventListener("click", action);
      controls.append(b);
    };
    button("Zoom out", "−", () => zoomAtCentre(1 / 1.6));
    button("Zoom in", "+", () => zoomAtCentre(1.6));
    button("Close", "×", () => box.close());

    let opener = null;
    let content = null;
    // Where the content sits at scale 1, then how it is zoomed and moved.
    let base = null;
    let scale = 1, tx = 0, ty = 0;

    function measure() {
      scale = 1; tx = 0; ty = 0;
      content.style.transform = "";
      const page = content.querySelector(".lightbox-page");
      if (page) fitPage(page);
      const r = content.getBoundingClientRect();
      base = { left: r.left, top: r.top, width: r.width, height: r.height };
      apply();
    }

    // A conversation is text laid out as in the post, so it is scaled as a whole
    // until it fills the screen's width or height.
    function fitPage(page) {
      const pad = getComputedStyle(box);
      const room = (total, a, b) => total - parseFloat(pad[a]) - parseFloat(pad[b]);
      page.style.zoom = 1;
      page.style.width = opener.offsetWidth + "px";
      page.style.zoom = Math.min(
        room(window.innerWidth, "paddingLeft", "paddingRight") / page.offsetWidth,
        room(window.innerHeight, "paddingTop", "paddingBottom") / page.offsetHeight
      );
    }

    // Keep the content on screen: when it is wider (or taller) than the screen
    // its edges may not come inside it; when it is smaller it stays centred.
    function clamp() {
      const margin = 16;
      const fit = (t, start, size, view) => {
        const scaled = size * scale;
        if (scale <= 1) return 0;
        if (scaled <= view - 2 * margin) return (view - scaled) / 2 - start;
        // At most the gap the fitted content had, so scale 1 needs no shift.
        const gap = Math.min(margin, start);
        return Math.min(gap - start, Math.max(view - gap - start - scaled, t));
      };
      tx = fit(tx, base.left, base.width, window.innerWidth);
      ty = fit(ty, base.top, base.height, window.innerHeight);
    }

    function apply() {
      clamp();
      content.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
      box.classList.toggle("zoomed", scale > 1.01);
    }

    // Zoom to a new scale, keeping the point under (x, y) where it is.
    function zoomAt(next, x, y) {
      next = Math.min(MAX_SCALE, Math.max(1, next));
      const k = next / scale;
      tx = x - base.left - k * (x - base.left - tx);
      ty = y - base.top - k * (y - base.top - ty);
      scale = next;
      apply();
    }
    const zoomAtCentre = (factor) => zoomAt(scale * factor, window.innerWidth / 2, window.innerHeight / 2);

    // Pointers: one drags, two pinch. A short press that barely moves is a tap.
    const pointers = new Map();
    let gesture = null;
    let dragged = false;

    box.addEventListener("click", (e) => {
      if (e.target.closest(".lightbox-controls")) return;
      if (dragged) { dragged = false; return; }
      box.close();
    });

    function startGesture() {
      const [a, b] = [...pointers.values()];
      gesture = b
        ? { pinch: true, distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, scale, tx, ty,
            mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
        : { pinch: false, x: a.x, y: a.y, tx, ty, tap: true, at: performance.now() };
    }

    box.addEventListener("pointerdown", (e) => {
      if (!content || e.target.closest(".lightbox-controls")) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      box.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      startGesture();
    });

    box.addEventListener("pointermove", (e) => {
      if (!pointers.has(e.pointerId) || !gesture) return;
      pointers.set(e.pointerId, { ...pointers.get(e.pointerId), x: e.clientX, y: e.clientY });
      const [a, b] = [...pointers.values()];
      if (gesture.pinch && b) {
        // From where the pinch started: zoom about its first midpoint, then follow the fingers.
        scale = gesture.scale; tx = gesture.tx; ty = gesture.ty;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const next = Math.min(MAX_SCALE, Math.max(1, gesture.scale * Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance));
        const k = next / scale;
        tx = gesture.mid.x - base.left - k * (gesture.mid.x - base.left - tx) + mid.x - gesture.mid.x;
        ty = gesture.mid.y - base.top - k * (gesture.mid.y - base.top - ty) + mid.y - gesture.mid.y;
        scale = next;
        apply();
      } else if (!gesture.pinch) {
        const dx = a.x - gesture.x, dy = a.y - gesture.y;
        if (Math.hypot(dx, dy) > 6) gesture.tap = false;
        if (!gesture.tap && scale > 1) {
          tx = gesture.tx + dx;
          ty = gesture.ty + dy;
          apply();
        }
      }
    });

    function endPointer(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      const tapped = gesture && !gesture.pinch && gesture.tap && performance.now() - gesture.at < 500;
      if (pointers.size) { startGesture(); gesture.tap = false; return; }
      gesture = null;
      // Closing waits for the click that follows: closing here would let that
      // click land on the page underneath and open the figure again.
      dragged = !tapped;
    }
    box.addEventListener("pointerup", endPointer);
    box.addEventListener("pointercancel", endPointer);

    box.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!content) return;
      // Trackpad pinches arrive as wheel events with ctrlKey set.
      zoomAt(scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX, e.clientY);
    }, { passive: false });

    box.addEventListener("keydown", (e) => {
      if (e.key === "+" || e.key === "=") zoomAtCentre(1.6);
      else if (e.key === "-") zoomAtCentre(1 / 1.6);
      else if (e.key === "0") zoomAt(1, window.innerWidth / 2, window.innerHeight / 2);
    });

    window.addEventListener("resize", () => { if (box.open && content) measure(); });

    box.addEventListener("close", () => {
      if (box.open) return;
      document.documentElement.classList.remove("lightbox-open");
      box.replaceChildren();
      box.classList.remove("zoomed");
      pointers.clear();
      gesture = null;
      content = null;
      if (opener) opener.focus();
    });

    function enlarged(el) {
      if (el.tagName === "IMG") {
        const big = document.createElement("img");
        big.src = el.currentSrc || el.src;
        big.alt = el.alt;
        big.draggable = false;
        return big;
      }
      const legend = el.parentElement.querySelector(".legend");
      if (el.classList.contains("chat")) {
        const page = document.createElement("div");
        page.className = "lightbox-page";
        page.append(el.cloneNode(true));
        page.firstChild.classList.remove("zoomable");
        for (const name of ["role", "tabindex", "aria-label"]) page.firstChild.removeAttribute(name);
        if (legend) page.append(legend.cloneNode(true));
        const holder = document.createElement("div");
        holder.append(page);
        return holder;
      }
      // A diagram is copied with its legend onto a sheet sized to its shape.
      const sheet = document.createElement("div");
      sheet.className = "lightbox-sheet";
      const svg = el.querySelector("svg");
      const vb = svg.viewBox.baseVal;
      if (vb && vb.height) sheet.style.setProperty("--ratio", vb.width / vb.height);
      sheet.append(svg.cloneNode(true));
      if (legend) sheet.append(legend.cloneNode(true));
      return sheet;
    }

    function open(el) {
      opener = el;
      content = enlarged(el);
      content.classList.add("lightbox-content");
      box.replaceChildren(content, controls);
      document.documentElement.classList.add("lightbox-open");
      box.showModal();
      controls.lastChild.focus();
      if (content.tagName === "IMG" && !content.complete) content.addEventListener("load", measure, { once: true });
      measure();
    }

    targets.forEach((el) => {
      const chat = el.classList.contains("chat");
      const label = chat ? "conversation" : el.tagName === "IMG" ? el.alt : el.querySelector("svg")?.getAttribute("aria-label") || "diagram";
      el.classList.add("zoomable");
      el.tabIndex = 0;
      // A button's content isn't read out, and a conversation's should be.
      el.setAttribute("role", chat ? "group" : "button");
      el.setAttribute("aria-label", "Enlarge: " + label);
      el.addEventListener("click", () => {
        // Selecting text in a conversation isn't a click on it.
        if (chat && !window.getSelection().isCollapsed) return;
        open(el);
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open(el);
        }
      });
    });
  });
})();
