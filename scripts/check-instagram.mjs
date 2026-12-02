// Verifica la lógica de Instagram que no llama a la API (lib/admin/instagram-shared.ts):
// el puntaje de cada post, los promedios por plantilla, qué publica hoy la tarea
// diaria y las fechas válidas para programar. node scripts/check-instagram.mjs
import assert from "node:assert/strict";

const { pubScore, groupResults, duePublications, validScheduleDate, pubId } = await import("../lib/admin/instagram-shared.ts");

// Puntaje: guardados y compartidos x3, comentarios x2, likes x1, seguidores x4, cada 100 alcanzados.
assert.equal(pubScore({ reach: 1000, saved: 10, shares: 5, comments: 4, likes: 50, follows: 2 }), 11.1); // 111 puntos cada 1000
assert.equal(pubScore({ reach: 0, saved: 10 }), null);
assert.equal(pubScore(null), null);

// Promedios por grupo, el mejor primero; sin alcance no cuenta.
const grupos = groupResults([
  { key: "Mitos", metrics: { reach: 100, saved: 10 } },
  { key: "Mitos", metrics: { reach: 300, saved: 0 } },
  { key: "Caso", metrics: { reach: 200, saved: 20, shares: 10 } },
  { key: "Checklist", metrics: null },
]);
assert.deepEqual(grupos.map((g) => g.key), ["Caso", "Mitos"]);
assert.equal(grupos[1].posts, 2);
assert.equal(grupos[1].reach, 200);
assert.equal(grupos[1].score, 15);

// La tarea diaria: lo programado hasta hoy y lo que quedó a medio publicar.
const hoy = "2026-12-10";
const due = duePublications(
  [
    { id: "a", status: "programado", scheduled_for: "2026-12-10" },
    { id: "b", status: "programado", scheduled_for: "2026-12-11" },
    { id: "c", status: "publicando", scheduled_for: null },
    { id: "d", status: "publicado", scheduled_for: "2026-12-01" },
    { id: "e", status: "programado", scheduled_for: null },
    { id: "f", status: "error", scheduled_for: "2026-12-09" },
    { id: "g", status: "error", scheduled_for: "2026-12-07" },
    { id: "h", status: "error", scheduled_for: null },
  ],
  hoy,
);
// f falló ayer: se reintenta; g es de hace más de dos días y h era «publicar ya» (lo reintenta la persona).
assert.deepEqual(due.map((p) => p.id), ["a", "c", "f"]);

// Fechas para programar: de hoy en adelante, bien escritas.
assert.equal(validScheduleDate("2026-12-10", hoy), true);
assert.equal(validScheduleDate("2026-12-09", hoy), false);
assert.equal(validScheduleDate("10/12/2026", hoy), false);
assert.equal(pubId("altum-123", "reel"), "altum-123-reel");

console.log("check-instagram: ok");
