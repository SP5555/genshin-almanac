// Runs at the start of <body> so the cover exists before the page can paint.
// The modulepreload in each entry point starts downloading the page module
// and its dependencies while the document is still being parsed.
(function () {
	const entry = document.querySelector("[data-page-entry]");
	const loader = document.createElement("div");
	loader.className = "page-loader";
	loader.innerHTML = `
		<div class="page-loader-content">
			<div class="page-loader-emblem" aria-hidden="true"><span>✧</span></div>
			<p class="page-loader-status" role="status">Loading the Almanac</p>
			<button type="button" class="page-loader-retry" hidden>Reload page</button>
		</div>`;
	document.body.append(loader);

	const status = loader.querySelector(".page-loader-status");
	const retry = loader.querySelector("button");
	retry.addEventListener("click", () => location.reload());
	loader.addEventListener("wheel", event => event.preventDefault(), { passive: false });

	const showTimer = setTimeout(() => loader.classList.add("is-visible"), 140);
	const slowTimer = setTimeout(() => {
		status.textContent = "Still loading the Almanac…";
		retry.hidden = false;
		loader.inert = false;
	}, 8000);

	function waitForPaint() {
		return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
	}

	function inViewport(element) {
		const rect = element.getBoundingClientRect();
		return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 &&
			rect.top < innerHeight && rect.left < innerWidth;
	}

	function visibleArt() {
		const images = [...document.images].filter(inViewport);
		for (const image of images) image.loading = "eager";

		// Regional art and other opted-in CSS backgrounds also belong to the
		// first viewport, including artwork painted by pseudo-elements.
		const backgrounds = new Set();
		for (const layer of document.querySelectorAll(".region-bg, [data-page-art]")) {
			if (!inViewport(layer)) continue;
			for (const pseudo of [null, "::before", "::after"]) {
				const style = getComputedStyle(layer, pseudo);
				for (const match of style.backgroundImage.matchAll(/url\("([^"\n]+)"\)/g)) {
					backgrounds.add(match[1]);
				}
			}
		}
		for (const url of backgrounds) {
			const image = new Image();
			image.src = url;
			images.push(image);
		}
		return images.map(image => image.decode());
	}

	async function waitForArt() {
		await waitForPaint();
		let timer;
		try {
			// Lazy content below the fold and missing/slow artwork must never
			// keep an otherwise usable page covered.
			await Promise.race([
				Promise.allSettled(visibleArt()),
				new Promise(resolve => { timer = setTimeout(resolve, 1500); }),
			]);
		} finally {
			clearTimeout(timer);
		}
	}

	function reveal() {
		if (!loader.classList.contains("is-visible") || matchMedia("(prefers-reduced-motion: reduce)").matches) {
			loader.remove();
			return;
		}
		loader.classList.add("is-revealing");
		loader.addEventListener("transitionend", event => {
			if (event.target === loader && event.propertyName === "opacity") loader.remove();
		});
		setTimeout(() => loader.remove(), 350);
	}

	async function start() {
		try {
			const page = await import(entry.href);
			await page.bootstrap();
			await waitForArt();
			reveal();
		} catch (error) {
			console.error("Couldn’t start the Almanac page", error);
			loader.classList.add("is-visible", "is-failed");
			loader.inert = false;
			status.textContent = "This page couldn’t load.";
			retry.hidden = false;
		} finally {
			clearTimeout(showTimer);
			clearTimeout(slowTimer);
		}
	}

	document.addEventListener("DOMContentLoaded", start, { once: true });
})();
