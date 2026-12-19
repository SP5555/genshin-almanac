// Generic animation helpers for the shared detail panel. No dependencies on
// any other module in this project.

/**
 * Generic "swap this container's content with a smooth fade + resize."
 * Locks the container's current dimensions as px values, fades fadeEls out,
 * calls renderFn once invisible, measures the new natural size, then
 * animates to it while fading back in — CSS can't transition to/from
 * `auto`, so the dimensions have to be measured/set explicitly on both ends.
 * @param {HTMLElement} container - resizes to match the new content. Its own
 *   CSS must include the dimensions it should animate in its transition list.
 * @param {HTMLElement[]} fadeEls - elements toggled `.is-fading` during the
 *   swap (component CSS defines what that means, e.g.
 *   `.trivia-text.is-fading{opacity:0}`). Often just [container]; sometimes
 *   specific children (Calendar fades header+content while the panel itself
 *   resizes).
 * @param {() => void} renderFn - mutates the DOM to the new state, called
 *   once invisible.
 * @param {{fadeMs?: number, resizeWidth?: boolean}} [options]
 * @returns {(() => void) | undefined} Cancels a pending swap.
 *
 * Respects prefers-reduced-motion — renders instantly, no animation.
 */
export function swapWithFade(container, fadeEls, renderFn, { fadeMs = 200, resizeWidth = false } = {}) {
	const dimensions = resizeWidth ? ["width", "height"] : ["height"];
	function measure() {
		const style = getComputedStyle(container);
		return dimensions.map(property => style[property]);
	}
	function setSize(values) {
		dimensions.forEach((property, index) => {
			container.style[property] = values?.[index] || "";
		});
	}
	if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
		setSize();
		renderFn();
		return;
	}
	const startSize = measure();
	setSize(startSize);
	fadeEls.forEach(el => el.classList.add("is-fading"));
	let canceled = false;
	let timeout = setTimeout(() => {
		renderFn();
		// Measure both dimensions together, so height reflects the new width.
		let transition = container.style.transition;
		container.style.transition = "none";
		setSize();
		const endSize = measure();
		setSize(startSize);
		container.offsetHeight; // force reflow so the revert above commits before animating
		container.style.transition = transition;
		setSize(endSize);
		fadeEls.forEach(el => el.classList.remove("is-fading"));
		timeout = null;
		const resizes = container.getAnimations().filter(animation => dimensions.includes(animation.transitionProperty));
		Promise.allSettled(resizes.map(animation => animation.finished)).then(() => {
			if (!canceled) setSize();
		});
	}, fadeMs);
	return () => {
		canceled = true;
		if (timeout === null) return;
		clearTimeout(timeout);
		timeout = null;
		setSize();
		fadeEls.forEach(el => el.classList.remove("is-fading"));
	};
}

/**
 * Mobile drag-to-dismiss for the detail panel's grabber pill: 1:1 finger
 * tracking via inline transform, and a qualifying swipe (>25% of the
 * panel's height) calls onDismiss() — always a full close, matching a
 * backdrop tap, never a partial action, on both Timeline's single-level
 * panel and Calendar's panel stack. A non-qualifying release just lets the
 * existing CSS transition snap back into place.
 * @param {() => void} onDismiss
 */
export function initPanelGrabberDrag(onDismiss) {
	let grabber = document.getElementById("detailPanelGrabber");
	let panel = document.getElementById("detailPanel");
	let dragging = false;
	let startY = 0;
	let dragDistance = 0;

	grabber.addEventListener("pointerdown", e => {
		dragging = true;
		startY = e.clientY;
		dragDistance = 0;
		panel.style.transition = "none";
		grabber.setPointerCapture(e.pointerId);
	});
	grabber.addEventListener("pointermove", e => {
		if (!dragging) return;
		dragDistance = Math.max(0, e.clientY - startY);
		panel.style.transform = `translateY(${dragDistance}px)`;
	});
	function endGrabberDrag() {
		if (!dragging) return;
		dragging = false;
		let shouldDismiss = dragDistance > panel.offsetHeight * 0.25;
		panel.style.transition = "";
		panel.style.transform = "";
		if (shouldDismiss) onDismiss();
	}
	grabber.addEventListener("pointerup", endGrabberDrag);
	grabber.addEventListener("pointercancel", endGrabberDrag);
}

export function createDetailDialog(panel, backdrop) {
	const slot = panel.querySelector("[data-dialog-view]");
	let opener;
	let background = [];
	let open = false;

	panel.addEventListener("keydown", event => {
		if (event.key !== "Tab") return;
		let controls = [...panel.querySelectorAll("button, a[href], input, [tabindex]")]
			.filter(node => node.tabIndex >= 0 && !node.disabled && node.getClientRects().length);
		let first = controls[0];
		let last = controls.at(-1);
		if (!first) {
			event.preventDefault();
			return;
		}
		let focused = document.activeElement;
		if (!controls.includes(focused) || focused === (event.shiftKey ? first : last)) {
			event.preventDefault();
			(event.shiftKey ? last : first).focus();
		}
	});

	return {
		slot,
		setView(element, label) {
			slot.replaceChildren(element);
			panel.setAttribute("aria-label", label);
		},
		show(trigger = document.activeElement) {
			if (!open) {
				opener = trigger;
				background = [...panel.parentElement.children].filter(node =>
					node !== panel && node !== backdrop && !node.inert && node.tagName !== "SCRIPT");
				background.forEach(node => { node.inert = true; });
			}
			open = true;
			panel.inert = false;
			panel.classList.add("is-open");
			panel.setAttribute("aria-hidden", "false");
			backdrop.classList.add("is-open");
			document.documentElement.classList.add("panel-open");
			document.body.classList.add("panel-open");
			panel.focus({ preventScroll: true });
		},
		hide() {
			if (!open) return;
			open = false;
			panel.classList.remove("is-open");
			backdrop.classList.remove("is-open");
			document.documentElement.classList.remove("panel-open");
			document.body.classList.remove("panel-open");
			background.forEach(node => { node.inert = false; });
			if (opener?.isConnected) opener.focus({ preventScroll: true });
			if (panel.contains(document.activeElement)) document.activeElement.blur();
			panel.inert = true;
			panel.setAttribute("aria-hidden", "true");
		},
	};
}

// An optional layout for views with a fixed cover and an independently
// scrolling body. The dialog itself accepts any view element.
export function createCoverView() {
	const element = document.createElement("div");
	element.className = "detail-cover-view";
	const cover = document.createElement("header");
	cover.className = "detail-cover";
	const body = document.createElement("div");
	body.className = "detail-cover-body";
	element.append(cover, body);
	return { element, cover, body };
}
