/** The clock of the departures board, on split-flap tiles. */
const clock = document.getElementById("clock") as HTMLTimeElement;
function tick(): void {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  clock.dateTime = time;
  const old = [...clock.children].map((c) => c.textContent);
  // Only the digits that change are replaced, so only those flip.
  [...time].forEach((c, i) => {
    if (old[i] === c) return;
    const tile = Object.assign(document.createElement("i"), { textContent: c });
    if (clock.children[i]) clock.children[i]!.replaceWith(tile); else clock.append(tile);
  });
  setTimeout(tick, 60_000 - (now.getTime() % 60_000) + 50);
}
clock.className = "flaps";
tick();
