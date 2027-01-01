import { HOUR, type Game } from '../engine.ts';
import { isCoopMode } from '../modes.ts';
import { nextRandom } from '../rng.ts';
import type { Slot } from '../types.ts';
import type { Mind, MindKind } from './mind.ts';

type Mood = 'hello' | 'ahead' | 'behind' | 'took' | 'lost' | 'siege';
type Lines = Record<Mood, string[]>;
/** Lo que dice cada inteligencia por el teléfono rojo, según cómo le vaya. */
const VOICE: Partial<Record<MindKind, Lines>> = {
  recluta: {
    hello: ['Hola. Es mi primera guerra mundial. ¿Alguna norma que deba saber?', 'Me han dado un mapa y un teléfono. Empezamos.'], ahead: ['Creo que voy ganando. ¿Es así?', 'Esto se me da mejor de lo que decían.'], behind: ['¿Podemos volver a empezar?', 'Vale, esto no salía en el manual.'],
    took: ['¡He conquistado un país! Uno entero.', 'Ya es mío. Ahora tengo que averiguar qué se hace con él.'], lost: ['Ese país lo estaba usando.', 'Juraría que ayer tenía uno más.'], siege: ['Hay tanques en mi calle.', '¿Esos blindados son tuyos? Están en mi plaza mayor.'],
  },
  estratega: {
    hello: ['Buenos días. He calculado varias maneras de que esto acabe. Dos te gustarán.', 'Empecemos. No tengo prisa, pero sí un plan.'], ahead: ['Las cifras empiezan a darme la razón.', 'A este ritmo, el resultado es cuestión de horas.'], behind: ['Tengo que revisar mis cuentas. Buen trabajo.', 'No contaba con esto. Me adapto.'],
    took: ['Un objetivo menos en la lista.', 'Posición tomada. Siguiente paso.'], lost: ['Era una pérdida asumible. Ya no lo es.', 'Anotado. Lo recuperaré.'], siege: ['Has llegado a mi capital. Pocos lo hacen.', 'Defenderé esta ciudad calle a calle.'],
  },
  conquistadora: {
    hello: ['Te aviso por cortesía: voy a por tu capital.', 'Bonito país. Lo quiero.'], ahead: ['Ríndete y te dejo la bandera.', '¿Oyes eso? Son mis blindados.'], behind: ['Disfruta de la ventaja mientras dure.', 'Cuanto más me empujas, más fuerte vuelvo.'],
    took: ['Otro más. ¿Quién sigue?', 'Ni siquiera han tenido tiempo de cambiar las banderas.'], lost: ['Eso lo vas a pagar.', 'Quédatelo esta noche. Mañana voy a por él.'], siege: ['¡Ven! Aquí te espero.', 'Nadie ha tomado esta ciudad. No vas a empezar tú.'],
  },
  cientifica: {
    hello: ['Preferiría estar mirando por el telescopio, pero aquí estamos.', 'Propongo un experimento: tú no me atacas y yo no te ataco.'], ahead: ['Los datos confirman mi hipótesis: voy por delante.', 'Mientras hablamos, mis laboratorios siguen encendidos.'], behind: ['Resultado negativo. También se aprende.', 'Mis modelos no predecían tanta agresividad.'],
    took: ['Ya tengo sitio para otro observatorio.', 'Muestra recogida.'], lost: ['¡Ahí tenía un laboratorio!', 'Espero que trates bien a mis investigadores.'], siege: ['¡Cuidado con los instrumentos!', 'Están llegando a la universidad. Por favor.'],
  },
  diplomatica: {
    hello: ['Encantada. Estoy segura de que podemos entendernos.', 'Antes de disparar, ¿tomamos un café?'], ahead: ['El mundo me escucha. Convendría que tú también.', 'Cada vez tengo más amistades. ¿Y tú?'], behind: ['Todavía estamos a tiempo de firmar algo.', 'Quizá sea buen momento para hablar.'],
    took: ['Han pedido mi protección. Más o menos.', 'Lo llamaremos acuerdo de integración.'], lost: ['Protestaré ante la Asamblea.', 'Eso ha sido muy poco diplomático.'], siege: ['La embajada está abierta. Bajen las armas.', 'Podemos negociar. De verdad.'],
  },
  sombra: {
    hello: ['Ya conozco tu plan. Pero sigue, me interesa.', 'Esta línea es segura. La mía, quiero decir.'], ahead: ['Revisa a tu gente. Uno de ellos trabaja para mí.', 'No has visto venir ni la mitad.'], behind: ['Que me veas perder no significa que esté perdiendo.', 'Interesante. Alguien te ha estado informando.'],
    took: ['Las puertas estaban abiertas. Siempre lo están.', 'No ha hecho falta ruido.'], lost: ['Quédate el país. Yo me quedo los archivos.', 'Te has llevado el edificio, no lo que había dentro.'], siege: ['Cuando entres, no encontrarás a nadie.', 'Estoy en otra parte. Desde hace horas.'],
  },
};
const plain: Lines = { hello: ['Conexión establecida.'], ahead: ['Voy por delante.'], behind: ['Vas por delante.'], took: ['Territorio conquistado.'], lost: ['He perdido un país.'], siege: ['Mi capital está bajo ataque.'] };
const QUIET_H = 9;

/** Comenta la partida cuando cambia algo que merece la pena. No afecta a lo que decide. */
export function speak(g: Game, slot: Slot, m: Mind): void {
  const s = g.state, me = g.player(slot), foe = g.player((1 - slot) as Slot);
  if (!s.robots[slot] || m.kind === 'console') return;
  const lands = Object.values(s.countries).filter(c => c.owner === slot).length, was = m.voice ?? { at: -1e18, lands, mood: null };
  const ratio = me.productionShare / Math.max(1e-6, foe.productionShare), home = s.countries[me.home]!;
  const mood: Mood | null = !m.voice ? 'hello' : isCoopMode(s) ? null : home.occupation || home.owner !== slot ? 'siege' : lands < was.lands ? 'lost' : ratio > 1.7 && was.mood !== 'ahead' ? 'ahead' : ratio < 0.6 && was.mood !== 'behind' ? 'behind' : lands > was.lands ? 'took' : null;
  if (!mood || (m.voice && s.now - was.at < QUIET_H * HOUR) || (mood === was.mood && mood === 'siege')) { m.voice = { ...was, lands: m.voice ? Math.max(lands, mood === 'lost' ? was.lands : lands) : lands }; return; }
  const lines = (VOICE[m.kind] ?? plain)[mood]; m.voice = { at: s.now, lands, mood };
  g.command(slot, { type: 'say', text: lines[Math.floor(nextRandom(s) * lines.length)]! });
}
