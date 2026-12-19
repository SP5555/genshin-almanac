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
	const gallery = node("div", "artifact-detail-gallery");
	const labels = {flower: "Flower of Life", plume: "Plume of Death", sands: "Sands of Eon", goblet: "Goblet of Eonothem", circlet: "Circlet of Logos"};
	for (const piece of set.pieces) {
		const figure = node("figure", "artifact-detail-piece");
		const caption = node("figcaption");
		caption.append(node("span", "artifact-piece-type", labels[piece.slot]), node("strong", "", piece.name));
		figure.append(pieceImage(piece), caption);
		gallery.appendChild(figure);
	}
	view.append(header, gallery);
	return view;
}
