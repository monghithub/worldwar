// Genera docs/reglas.md a partir del catálogo. Uso: npm run docs
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BOSSES, BRANCHES, BUILDINGS, EFFECT_NAMES, MODES, MODULES, PERKS, RESOURCES, RULE_CARDS, TECHS, UNITS, WONDERS, type Cost, type EffectKey, type Effects, type Mode, type Resource, type UnitType } from '../../packages/sim/src/index.ts';

const cost = (c: Cost) => (Object.entries(c) as [Resource, number][]).map(([r, v]) => `${v} ${RESOURCES[r].name.toLowerCase()}`).join(', ');
const effects = (e: Effects) => (Object.entries(e) as [EffectKey, number][]).map(([k, v]) => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)} % ${EFFECT_NAMES[k]}`).join(', ');
const table = (head: string[], rows: (string | number)[][]) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map(r => `| ${r.join(' | ')} |`)].join('\n');
const WAR = { always: 'sí', tension: 'si la tensión llega a 100', never: 'no, sois aliados' };
const tech = (id?: string) => (id ? TECHS[id]!.name : '');

export function rules(): string {
  const units = Object.values(UNITS) as UnitType[];
  return `# Reglas en números

Generado con \`npm run docs\` desde \`packages/sim/src\`. No lo edites a mano: una prueba comprueba que está al día.

## Modos

${table(['Modo', 'En qué consiste', 'Cómo se gana', 'Guerra'], (Object.values(MODES) as Mode[]).map(m => [m.name, m.about, m.goal, WAR[m.war]]))}

### Modificadores

${table(['Modificador', 'Efecto'], Object.values(RULE_CARDS).map(r => [r.name, r.about]))}

### Defensa en equipo

${table(['Jefe', 'Carácter'], Object.values(BOSSES).map(b => [b.name, b.about]))}

${table(['Mejora', 'Efecto', 'Se repite'], Object.values(PERKS).map(p => [p.name, p.about, p.again ? 'sí' : 'no']))}

## Unidades

Velocidad en km por hora de juego y distancias en km. Ataque a tierra, aire y mar.

${table(['Unidad', 'Velocidad', 'Resistencia', 'Ataque', 'Alcance', 'Detección', 'Coste', 'Horas', 'Requiere'], units.map(u => [u.name, u.speed, u.hp, `${u.attack.land} / ${u.attack.air} / ${u.attack.sea}`, u.range, u.vision, cost(u.cost), u.hours, [u.needs && BUILDINGS[u.needs].name, tech(u.tech)].filter(Boolean).join(', ') || '—']))}

### Módulos de diseño

${table(['Módulo', 'Efecto', 'Coste', 'Estudio'], Object.values(MODULES).map(m => [m.name, m.about, cost(m.cost), tech(m.tech)]))}

## Edificios

${table(['Edificio', 'Para qué sirve', 'Coste', 'Horas', 'Máximo'], Object.values(BUILDINGS).map(b => [b.name, b.about, cost(b.cost), b.hours, b.max]))}

### Megaproyectos

${table(['Proyecto', 'Efecto', 'Estudio', 'Coste por fase'], Object.values(WONDERS).map(w => [w.name, effects(w.effects), tech(w.tech), cost(w.phase)]))}

## Estudios
${Object.entries(BRANCHES).map(([id, name]) => `
### ${name}

${table(['Estudio', 'Ciencia', 'Requiere', 'Efecto', 'Notas'], Object.values(TECHS).filter(t => t.branch === id).map(t => [t.name, t.cost, t.needs.map(n => tech(n)).join(', ') || '—', effects(t.effects) || '—', t.about]))}`).join('\n')}
`;
}
export const FILE = new URL('../../docs/reglas.md', import.meta.url);
if (import.meta.url === pathToFileURL(process.argv[1]!).href) { writeFileSync(FILE, rules()); console.log('docs/reglas.md'); }
