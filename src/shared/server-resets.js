export const SERVERS = [
	{ name: "America", offset: -5 },
	{ name: "Europe", offset: 1 },
	{ name: "Asia", offset: 8 },
	{ name: "TW, HK, MO", offset: 8 },
];

export const RESET_LOCAL_HOUR = 4;

function nextServerReset(offsetHours, now) {
	let serverNowMs = now.getTime() + offsetHours * 3600000;
	let serverNow = new Date(serverNowMs);
	let resetLocal = new Date(Date.UTC(
		serverNow.getUTCFullYear(), serverNow.getUTCMonth(), serverNow.getUTCDate(),
		RESET_LOCAL_HOUR, 0, 0, 0
	));
	if (resetLocal.getTime() <= serverNowMs) resetLocal.setUTCDate(resetLocal.getUTCDate() + 1);
	return new Date(resetLocal.getTime() - offsetHours * 3600000);
}

export function serverResets(now) {
	let resets = SERVERS.map(server => ({ server, time: nextServerReset(server.offset, now) }));
	let earliest = Math.min(...resets.map(reset => reset.time.getTime()));
	return resets.map(reset => ({ ...reset, isNext: reset.time.getTime() === earliest }));
}
