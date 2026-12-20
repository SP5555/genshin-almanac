// Element-specific particle shapes, colors and trajectories. CSS animates
// the generated layers using transforms/opacity, with no per-frame JS.
const PRESETS = {
	Anemo: {
		color: "#54d9ad", highlight: "#d7fff3", shapes: { trail: 6, mote: 14 },
		x: [65, 140], y: [-55, 20], rotation: [-35, 35], duration: [9, 16],
	},
	Geo: {
		color: "#ffbd4a", highlight: "#fff0ad", shapes: { diamond: 11, mote: 13 },
		x: [-32, 32], y: [-105, -45], rotation: [-50, 50], duration: [8, 14],
	},
	Electro: {
		color: "#bc7dff", highlight: "#f4d9ff", shapes: { arc: 6, mote: 13 },
		x: [-45, 45], y: [-65, 50], rotation: [-45, 45], duration: [6, 11],
	},
	Dendro: {
		color: "#92ce54", highlight: "#dfffaa", shapes: { leaf: 10, mote: 11 },
		x: [-75, 90], y: [-80, 60], rotation: [-120, 120], duration: [8, 15],
	},
	Hydro: {
		color: "#58caff", highlight: "#c9f5ff", shapes: { bubble: 9, drop: 7, mote: 6 },
		x: [-35, 35], y: [-115, -45], rotation: [-20, 20], duration: [8, 14],
	},
	Pyro: {
		color: "#ff7860", highlight: "#ffd394", shapes: { ember: 16, mote: 8 },
		x: [-50, 50], y: [-135, -65], rotation: [-30, 30], duration: [5, 10],
	},
	Cryo: {
		color: "#8de9f5", highlight: "#ebfbff", shapes: { crystal: 11, mote: 11 },
		x: [-50, 50], y: [45, 120], rotation: [-100, 100], duration: [8, 15],
	},
};

const SIZES = {
	mote: [3, 6], trail: [16, 28], diamond: [7, 13], arc: [20, 38],
	leaf: [10, 19], bubble: [9, 19], drop: [5, 9], ember: [4, 8], crystal: [10, 18],
};

function between([min, max]) {
	return min + Math.random() * (max - min);
}

export function buildElementEffects(element, { density = 1 } = {}) {
	const preset = PRESETS[element];
	if (!preset) return null;

	const layer = document.createElement("div");
	layer.className = "element-effects";
	layer.dataset.element = element;
	layer.setAttribute("aria-hidden", "true");
	layer.style.setProperty("--effect-color", preset.color);
	layer.style.setProperty("--effect-highlight", preset.highlight);

	let index = 0;
	for (const [shape, count] of Object.entries(preset.shapes)) {
		let particleCount = Math.round(count * density);
		for (let i = 0; i < particleCount; i++, index++) {
			const particle = document.createElement("span");
			particle.className = `element-particle is-${shape}`;
			// Most particles live around the edges so the face stays readable.
			const center = index % 5 === 0;
			const x = center ? between([30, 70]) : between(index % 2 === 0 ? [5, 34] : [66, 95]);
			const angle = between([-35, 35]);
			const duration = between(preset.duration) * 0.72;
			particle.style.setProperty("--particle-x", `${x}%`);
			particle.style.setProperty("--particle-y", `${between([4, 92])}%`);
			particle.style.setProperty("--particle-size", `${between(SIZES[shape])}px`);
			particle.style.setProperty("--particle-opacity", between(center ? [0.3, 0.5] : [0.55, 0.88]).toFixed(2));
			particle.style.setProperty("--drift-x", `${between(preset.x)}px`);
			particle.style.setProperty("--drift-y", `${between(preset.y)}px`);
			particle.style.setProperty("--particle-angle", `${angle}deg`);
			particle.style.setProperty("--particle-end-angle", `${angle + between(preset.rotation)}deg`);
			particle.style.setProperty("--particle-duration", `${duration}s`);
			particle.style.setProperty("--particle-delay", `${-Math.random() * duration}s`);
			layer.appendChild(particle);
		}
	}
	return layer;
}
