import { formatDate } from "../../shared/dom.js";

function node(tag, className, text) {
	const element = document.createElement(tag);
	if (className) element.className = className;
	if (text) element.textContent = text;
	return element;
}

function pieceImage(piece) {
	const image = node("img");
	image.src = `assets/artifacts/${piece.image}`;
	image.alt = piece.name;
	image.loading = "lazy";
	return image;
}

function buildArtifactCard(set, open) {
	const card = node("button", "artifact-card");
	card.type = "button";
	card.dataset.rarity = set.rarity;
	const pieces = node("div", "artifact-piece-strip");
	for (const piece of set.pieces) pieces.appendChild(pieceImage(piece));
	card.append(pieces, node("span", "artifact-card-name", set.name));
	card.addEventListener("click", () => open(set));
	return card;
}

export function buildArtifactRelease(sets, open) {
	const release = node("div", "artifact-release");
	if (!sets.length) {
		release.appendChild(node("p", "artifact-empty", "No new artifact sets"));
		return release;
	}
	for (const rarity of [5, 4, 3]) {
		const group = sets.filter(set => set.rarity === rarity);
		if (!group.length) continue;
		const section = node("section", "artifact-rarity-group");
		section.dataset.rarity = rarity;
		section.appendChild(node("h4", "artifact-rarity-title", `${rarity}-star sets · ${group.length}`));
		const grid = node("div", "artifact-grid");
		for (const set of group) grid.appendChild(buildArtifactCard(set, open));
		section.appendChild(grid);
		release.appendChild(section);
	}
	return release;
}

export function buildArtifactDetails(set, version) {
	const view = node("article", "artifact-detail-view");
	view.dataset.rarity = set.rarity;
	const header = node("header", "artifact-detail-header");
	header.append(node("p", "artifact-rarity-title", `${set.rarity}-star artifact set`),
		node("h2", "artifact-detail-title", set.name),
		node("p", "artifact-detail-date", `Introduced in Version ${version.version} · ${formatDate(version.date)}`));
	const labels = {flower: "Flower of Life", plume: "Plume of Death", sands: "Sands of Eon", goblet: "Goblet of Eonothem", circlet: "Circlet of Logos"};
	const stage = node("div", "artifact-showcase");
	if (set.pieces.length === 1) view.classList.add("is-single");
	const focus = node("div", "artifact-focus");
	const focusImage = pieceImage(set.pieces[0]);
	const caption = node("div", "artifact-focus-caption");
	caption.setAttribute("aria-live", "polite");
	const type = node("span", "artifact-piece-type");
	const name = node("strong", "artifact-focus-name");
	caption.append(type, name);
	focus.appendChild(focusImage);
	stage.append(focus, caption);
	const slots = node("div", "artifact-slot-selector");
	const controls = [];
	let selected = -1;
	let reveal;
	function select(index) {
		if (index === selected) return;
		const piece = set.pieces[index];
		focusImage.src = `assets/artifacts/${piece.image}`;
		focusImage.alt = piece.name;
		type.textContent = labels[piece.slot];
		name.textContent = piece.name;
		controls.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
		if (selected !== -1 && matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)").matches) {
			reveal?.cancel();
			reveal = focusImage.animate([{ opacity: .45, transform: "scale(.94)" }, { opacity: 1, transform: "scale(1)" }], { duration: 230, easing: "ease-out" });
		}
		selected = index;
	}
	for (const [index, piece] of set.pieces.entries()) {
		const slot = node("button", "artifact-slot");
		slot.type = "button";
		slot.setAttribute("aria-label", `${labels[piece.slot]} — ${piece.name}`);
		const text = node("span", "artifact-slot-text");
		text.append(node("span", "artifact-slot-label", labels[piece.slot]),
			node("span", "artifact-slot-short", labels[piece.slot].split(" ")[0]),
			node("strong", "artifact-slot-name", piece.name));
		slot.append(pieceImage(piece), text);
		slot.addEventListener("click", () => select(index));
		controls.push(slot);
		slots.appendChild(slot);
	}
	select(0);
	view.append(header, stage, slots);
	return view;
}
