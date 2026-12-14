import { previewNow, liveBannerState, isLocalDevHost } from "./dates.js";
import { smoothScrollY } from "./scroll.js";
import { loadJSON } from "./data.js";

const pages = [
	{ id: "timeline", url: "timeline.html", label: "Timeline" },
	{ id: "calendar", url: "calendar.html", label: "Calendar" },
	{ id: "clocks", url: "clocks.html", label: "Server Clocks" },
];

function renderHeader() {
	const header = document.querySelector(".site-header[data-page]");
	if (!header) return;
	const currentPage = header.dataset.page;
	header.innerHTML = `
		<div class="site-header-inner container">
			<a href="index.html" class="site-brand"${currentPage === "landing" ? ' aria-current="page"' : ""}>
				<span class="site-brand-mark" aria-hidden="true">✧</span>
				<span class="site-brand-name">Genshin Almanac<span id="brandLiveDot" class="brand-live-dot" aria-hidden="true"></span></span>
			</a>
			<nav class="page-nav" aria-label="Main navigation">
				${pages.map(({ id, url, label }) => `
					<a href="${url}" class="page-nav-link"${currentPage === id ? ' aria-current="page"' : ""}>${label}</a>
				`).join("")}
			</nav>
		</div>`;
}

function initBackToTop() {
	let btn = document.getElementById("backToTop");
	if (!btn) return;
	let SHOW_AFTER_PX = 250;
	function onScroll() {
		btn.classList.toggle("is-visible", window.scrollY > SHOW_AFTER_PX);
	}
	window.addEventListener("scroll", onScroll, { passive: true });
	onScroll();
	btn.addEventListener("click", () => smoothScrollY(0));
}

async function initBrandLivePulse() {
	let dot = document.getElementById("brandLiveDot");
	if (!dot) return;
	try {
		let data = await loadJSON("data/versions.json");
		let live = liveBannerState(data, previewNow().getTime());
		if (live.isLive) {
			dot.classList.add("is-live");
			dot.title = `${live.entry.version} is the current live version`;
		}
	} catch (err) {
		console.error(err);
	}
}

renderHeader();
initBackToTop();
initBrandLivePulse();
preserveFakeDateOnLinks();

// Localhost only: copy ?fakeDate= onto same-origin page links so Timeline
// / Calendar / Clocks / landing keep the same preview. GitHub and hashes
// stay untouched. Production never has a non-zero offset anyway.
function preserveFakeDateOnLinks() {
	if (!isLocalDevHost()) return;
	let fake = new URLSearchParams(location.search).get("fakeDate");
	if (!fake) return;
	function apply(a) {
		let href = a.getAttribute("href");
		if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;
		let url;
		try { url = new URL(href, location.href); }
		catch { return; }
		if (url.origin !== location.origin) return;
		url.searchParams.set("fakeDate", fake);
		let file = url.pathname.replace(/^.*\//, "") || "index.html";
		a.setAttribute("href", file + url.search + url.hash);
	}
	document.querySelectorAll("a[href]").forEach(apply);
	document.addEventListener("click", e => {
		let a = e.target.closest("a[href]");
		if (a) apply(a);
	}, true);
}
