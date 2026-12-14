const requests = new Map();

export function loadJSON(path) {
	if (!requests.has(path)) {
		requests.set(path, fetch(path).then(response => {
			if (!response.ok) throw new Error(`Failed to load ${path}: ${response.status}`);
			return response.json();
		}).catch(error => {
			requests.delete(path);
			throw error;
		}));
	}
	return requests.get(path);
}
