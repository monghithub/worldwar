import { defineConfig } from 'vitest/config';

// Las simulaciones largas son CPU pura: con más procesos que núcleos libres, cada una tarda varias veces más
export default defineConfig({ test: { testTimeout: 20_000, maxWorkers: 6 } });
