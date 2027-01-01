// La IA externa más sencilla posible: lee la situación y elige las dos primeras jugadas de guerra o producción. Cámbiala por la tuya.
let text = '';
for await (const part of process.stdin) text += part;
const options = [...text.matchAll(/^(\d+)\. \[(.+?)\] (.+)$/gm)].map(m => ({ n: Number(m[1]), topic: m[2], what: m[3] }));
const wanted = [...options.filter(o => o.topic === 'Guerra'), ...options.filter(o => o.topic === 'Producción'), ...options].slice(0, 2);
console.log(JSON.stringify({ choices: wanted.map(o => ({ option: o.n, reason: `Es la primera de ${o.topic.toLowerCase()}.` })), plan: 'Crecer deprisa y atacar en cuanto haya tropas.' }));
