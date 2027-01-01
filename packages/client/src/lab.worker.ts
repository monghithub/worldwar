import { NavGrid, playMatch, type Fighter, type GridData, type MatchSetup, type Nation } from '@worldwar/sim';
import nations from '../../sim/data/countries.json';
import grid from '../../sim/data/grid.json';

const world = { nations: nations as unknown as Nation[], grid: new NavGrid(grid as unknown as GridData) };
addEventListener('message', (e: MessageEvent<{ id: number; sides: [Fighter, Fighter]; setup: MatchSetup }>) => {
  const { id, sides, setup } = e.data;
  try { postMessage({ id, result: playMatch(world, sides, setup) }); } catch (x) { postMessage({ id, error: String(x) }); }
});
