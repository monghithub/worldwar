import { html, nothing, type TemplateResult } from 'lit-html';
import { ARK_PARTS, DOOM_LIMIT, KEYS, MODES, WAVES, type Mode, type ModeId } from '@worldwar/sim';

/** Cómo se juega cada modo. Las cifras que están en las reglas salen de las reglas, para que no se contradigan. */
type Guide = { aim: string; steps: string[]; win: string[]; lose: string[]; time: string; start: string };
const G: Record<ModeId, Guide> = {
  conquest: {
    aim: 'Ser la única gran potencia del planeta.', time: 'De una a tres horas a velocidad ×1; con ×3 o ×10, bastante menos.',
    steps: ['Empiezas con tu país, cinco unidades y algo de dinero. Cada país que conquistas suma su producción y su recurso.', 'Fabrica unidades y edificios en Países, investiga en Estudios y mueve tropas con clic derecho.', 'Los neutrales se conquistan por la fuerza o se ganan como aliados con ayuda y embajadas.', 'Al atacar la capital enemiga se abre un asalto en sus calles: tomarla no basta, hay que conservarla.'],
    win: [], lose: [], start: 'Una fábrica, un centro de investigación y la invasión de tu vecino más débil.',
  },
  blitz: {
    aim: 'Golpear antes que el otro. No hay tiempo para construir un imperio.', time: 'Menos de una hora.',
    steps: ['Producción, estudios y obras van dos veces y media más deprisa, y sales con tres blindados de más.', 'Conservar la capital enemiga seis horas de juego ya da la victoria.', 'Si nadie lo consigue, el reloj decide: gana quien más produzca.'],
    win: [], lose: [], start: 'Blindados hacia el vecino más rico desde el primer minuto.',
  },
  keys: {
    aim: 'Dominar los cruces del planeta, no sus países más grandes.', time: 'De una a dos horas.',
    steps: [`Hay siete llaves: ${Object.values(KEYS).join(', ')}. Cada una es un país.`, 'Cada hora de juego sumas un punto por llave que ocupes. Un aliado no puntúa: el país tiene que ser tuyo.', 'Casi todas están lejos: hacen falta transportes navales o aéreos.'],
    win: [], lose: [], start: 'Mira en Partida qué llave tienes más cerca y fabrica un transporte.',
  },
  coldwar: {
    aim: 'Convencer al mundo sin disparar contra tu rival.', time: 'De una a dos horas.',
    steps: ['No podéis atacaros mientras la tensión esté por debajo de 100.', 'Cada hora ganas influencia por tus aliados, estudios, satélites y bases. Un aliado influye más que el doble que un país ocupado.', 'Los hitos espaciales dan doce veces sus puntos.', 'La tensión sube al anexionar neutrales (9, o 30 si eran aliados del rival), presionar países (4), perder espías (8) o derribar satélites (20). Baja sola, despacio.'],
    win: [], lose: [], start: 'Ayuda a los países que mejor te ven y abre embajadas en los grandes.',
  },
  spacerace: {
    aim: 'Llegar antes: a la órbita, a la Luna y a otras estrellas.', time: 'De una a dos horas.',
    steps: ['Investigas el triple de rápido. Los cohetes y los satélites abren el resto del árbol espacial.', 'Cada hito da sus puntos enteros a quien llega primero y la mitad al segundo. Están en Partida.', 'El puerto espacial construye naves; desde Espacio se envían a cada mundo.', 'La guerra sigue abierta: un puerto espacial sin defensa es un objetivo.'],
    win: [], lose: [], start: 'Estudia cohetes, construye el puerto espacial y pon un satélite en órbita.',
  },
  defense: {
    aim: 'Salvar la Tierra juntos.', time: 'Alrededor de una hora.',
    steps: [`Llegan ${WAVES} oleadas: asteroides, drones y naves nodriza. Jugáis en el mismo bando y no podéis atacaros.`, 'Contra los asteroides, impactadores con tiempo o misiles en las doce últimas horas. Contra las naves, cazas, antiaéreos y misiles.', 'Cada impacto resta integridad a la Tierra. Podéis enviaros recursos y repartiros el planeta.', 'El escudo Centinela se paga entre los dos y debilita todo lo que llega.', 'Las naves nodriza llegan con un escudo cifrado: una persona ve los signos y la otra la tabla. Hablad. El cañón orbital necesita las dos llaves.', 'Cada dos oleadas votáis una mejora para el equipo. Con «Mundo desatado» llega el doble de enemigos.'],
    win: [`Las ${WAVES} oleadas pasan y la integridad sigue por encima de cero. Ganáis los dos.`], lose: ['La integridad llega a cero. Perdéis los dos.'], start: 'Un puerto espacial e impactadores antes de la hora 16.',
  },
  turns: {
    aim: 'Ganar pensando, sin prisa con el ratón.', time: 'Unos 20 a 40 turnos de dos minutos como mucho.',
    steps: ['El mundo está parado mientras dais órdenes. Cuando los dos termináis el turno, pasan seis horas de golpe.', 'Ninguno ve las órdenes del otro hasta que se cumplen.', 'Si se acaban los dos minutos, el turno termina solo.'],
    win: [], lose: [], start: 'Llena la cola de estudios y la de producción: seis horas son muchas.',
  },
  empire: {
    aim: 'Dos papeles distintos: conservar lo conquistado o liberarlo.', time: 'Una a dos horas.',
    steps: ['El Imperio empieza con diez países ocupados y descontentos. La Resistencia, con uno solo, más dinero y la simpatía del mundo.', 'Un país cuenta como libre si se rebela, si lo conquista la Resistencia o si lo pierde el Imperio de cualquier forma.', 'En la sala podéis cambiar los papeles.'],
    win: ['La Resistencia, si seis de los diez países están libres a la vez.', 'El Imperio, si llega a la hora 120 sin que ocurra.'], lose: [], start: 'Imperio: ayuda y guarniciones donde haya descontento. Resistencia: arma partisanos y envía agentes a provocar revueltas.',
  },
  hidden: {
    aim: 'Descubrir dónde se esconde el Gobierno rival y que no descubra el tuyo.', time: 'De una a dos horas.',
    steps: ['Tu Gobierno empieza en tu país de origen. En cuanto tengas otro país, múdalo desde Partida: cuesta 250 y se puede cada 12 horas.', 'Consigues pistas al conquistar países del rival, con operaciones de tus agentes y con una filtración cada 20 horas para los dos.', 'Las pistas son geográficas: hemisferio, continente, puerto, población o una frontera. El panel Partida dice qué países encajan.', 'Mudarse invalida las pistas del otro. Perder la capital no decide nada si el Gobierno no estaba allí.'],
    win: ['Conquista el país donde se esconde el Gobierno enemigo.'], lose: [], start: 'Un vecino conquistado y el Gobierno fuera de casa antes de la primera filtración.',
  },
  siege: {
    aim: 'Estar en el sitio correcto cuando ya no quede otro.', time: 'Alrededor de hora y media.',
    steps: ['El centro del ojo se ve desde el principio, en un país neutral a distancia parecida de las dos capitales.', 'A partir de la hora 10 el ojo se cierra, de 9.000 a 1.200 km de radio.', 'Fuera del ojo los países se arruinan, las guarniciones se deshacen y las tropas de tierra se consumen.', 'Puntúa el peso económico de los países que tienes dentro del ojo.'],
    win: ['Domina más que tu rival dentro del ojo cuando se cumplan 84 horas.'], lose: [], start: 'Busca el centro en Partida y conquista hacia allí, no hacia los lados.',
  },
  tour: {
    aim: 'Una bandera en cada continente: África, Asia, Europa, Oceanía y las dos Américas.', time: 'De una a dos horas.',
    steps: ['Basta un país por continente, y vale cualquiera. El tuyo ya cuenta.', 'Casi todo está al otro lado del mar: necesitas transportes navales y aéreos.', 'Cuando alguien tiene los seis, los dos lo sabéis. Aguantar 12 horas es lo difícil.', 'Para frenar a tu rival basta con quitarle su país en un solo continente.'],
    win: ['Mantén los seis continentes 12 horas de juego seguidas.'], lose: [], start: 'Dos transportes y países pequeños, mal defendidos y con puerto.',
  },
  loot: {
    aim: 'Salvar la Tierra juntos y salir bien parado del reparto.', time: 'Menos de una hora.',
    steps: ['Llegan seis oleadas, como en Defensa de la Tierra. Cada una que aguantáis aumenta el botín.', 'Después se abre la cámara: hay 12 horas de juego para decidir en secreto si repartir o quedárselo todo.', 'Podéis prometeros lo que queráis por el teléfono rojo. Cumplirlo es otra cosa.', 'Quien no decide, reparte.'],
    win: ['Los dos repartís: ganáis los dos.', 'Te lo quedas todo y el otro reparte: ganas tú.'], lose: ['Repartes y el otro se lo queda todo.', 'Los dos queréis quedároslo: perdéis los dos.', 'La Tierra no aguanta las seis oleadas.'], start: 'Un puerto espacial e impactadores antes de la hora 16.',
  },
  shadows: {
    aim: 'Tener la mejor red de espías del mundo.', time: 'Alrededor de una hora.',
    steps: ['Recluta agentes en Inteligencia, envíalos a un país y dales una operación. Cada una tiene sus opciones de éxito.', 'Puntúan: operación cumplida 10, agente capturado 15, agente convertido 20 y desertor extraído 25.', 'Cada operación deja pistas. Con suficientes, el rival encuentra el escondite y detiene a tu agente.'],
    win: [], lose: [], start: 'Dos agentes: uno a la capital rival y otro en casa para cazar a los suyos.',
  },
};

/** Condiciones de victoria que se deducen de las reglas del modo. */
function wins(id: ModeId): string[] {
  const m: Mode = MODES[id], out = [...G[id].win];
  if (m.points && id !== 'empire') out.push(`Llega a ${m.points.target.toLocaleString('es-ES')} ${m.points.label === 'influencia' ? 'de influencia' : 'puntos'} con ventaja sobre tu rival.`);
  if (m.hold) out.push(`Conserva la capital enemiga ${m.hold} horas de juego seguidas${id === 'coldwar' ? ', si llega a estallar la guerra' : ''}.`);
  if (m.share) out.push(`Controla el ${Math.round(m.share * 100)} % de la producción mundial.`);
  if (m.limit && id !== 'empire') out.push(`Sé quien más produce cuando se cumplan ${m.limit} horas.`);
  if (m.war !== 'never') out.push(`Termina las ${ARK_PARTS.length} piezas del arca interestelar, el final más largo y caro.`);
  return out;
}
const losses = (id: ModeId): string[] => [...G[id].lose, ...(MODES[id].war === 'never' ? [] : ['Tu rival cumple antes cualquiera de esas condiciones, o te rindes.', `Estallan ${DOOM_LIMIT} bombas nucleares en total: invierno nuclear y perdéis los dos.`])];

/** Tarjeta explicativa completa de un modo. */
export function guideCard(id: ModeId, solo = false): TemplateResult {
  const g = G[id];
  return html`<article class="rules"><h2>${MODES[id].name}</h2><p class="aim"><b>Objetivo final.</b> ${g.aim}</p>
    <div class="wins"><h3>Cómo se gana</h3><ul>${wins(id).map(t => html`<li>${t}</li>`)}</ul>${wins(id).length > 1 && id !== 'empire' && id !== 'loot' ? html`<p>Basta con una.</p>` : nothing}</div>
    <div><h3>Cómo se juega</h3><ol>${g.steps.map(t => html`<li>${t}</li>`)}</ol></div>
    <div><h3>Cómo se pierde</h3><ul>${losses(id).map(t => html`<li>${t}</li>`)}</ul><h3>Para empezar</h3><p>${g.start}</p><p class="dim">Duración: ${g.time}</p>${solo && id === 'defense' ? html`<p>La inteligencia es tu aliada en este modo.</p>` : nothing}</div></article>`;
}

/** Maneras de sentarse a jugar. */
export const WAYS = {
  campaign: { name: 'Campaña', about: 'Ocho misiones para una sola persona, cada vez más difíciles.', how: 'Cada misión trae puestos el país, el rival y el modo. Se abren en orden.', end: 'Supera el objetivo del modo. Cuanto antes lo hagas, más estrellas.' },
  duo: { name: 'Contra otra persona', about: 'Cada una desde su navegador, conectadas al mismo servidor.', how: 'Crea la partida y envía el enlace. También puedes entrar con el código de quien te invite.', end: 'Gana quien cumpla antes el objetivo del modo que elijáis.' },
  solo: { name: 'Individual', about: 'Tú contra una inteligencia del juego.', how: 'Elige a tu rival entre ocho, cada una con su carácter. Mandas en la velocidad y puedes pausar cuando quieras.', end: 'Ganas igual que contra una persona: las reglas son las mismas y la inteligencia no ve más que tú.' },
  watch: { name: 'IA contra IA', about: 'Dos inteligencias juegan y tú analizas.', how: 'Elige las dos. En Análisis ves cada decisión: qué opciones había, qué puntuación tenían y qué pasó después.', end: 'Gana la que cumpla antes el objetivo. Puedes tomar el mando de la tuya en cualquier momento.' },
  console: { name: 'Contra una IA por consola', about: 'Un modelo de lenguaje o un programa tuyo toma las decisiones.', how: 'Crea la partida y ejecuta en un terminal la orden que aparece en la sala. La IA recibe la situación y elige entre las jugadas posibles, con sus motivos.', end: 'Las mismas reglas. Sus motivos quedan escritos en Análisis junto a lo que habría hecho la Estratega.' },
} as const;
export type Way = keyof typeof WAYS;
