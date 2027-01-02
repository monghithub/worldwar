# El cliente se compila antes (npm run build): sus texturas no están en git (npm run assets:fetch).
FROM node:22-alpine
ENV NODE_ENV=production PORT=2567 WORLDWAR_DB=/data/worldwar.db
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/sim/package.json packages/sim/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci --omit=dev --ignore-scripts -w @worldwar/server -w @worldwar/sim && npm cache clean --force
# Lo que pesa y casi nunca cambia va en sus propias capas: una versión nueva solo descarga lo demás
COPY packages/client/dist/ground packages/client/dist/ground
COPY packages/client/dist/tiles packages/client/dist/tiles
COPY packages/client/dist/flags packages/client/dist/flags
COPY packages/sim/src packages/sim/src
COPY packages/sim/data packages/sim/data
COPY packages/server/src packages/server/src
COPY packages/client/dist/assets packages/client/dist/assets
COPY packages/client/dist/index.html* packages/client/dist/
RUN mkdir /data && chown node /data
USER node
VOLUME ["/data"]
EXPOSE 2567
# Un 403 también vale: está vivo y pide permiso
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD node -e "fetch('http://127.0.0.1:2567/api/open',{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"
# Node 22 ejecuta TypeScript sin compilar
CMD ["node", "--disable-warning=ExperimentalWarning", "packages/server/src/index.ts"]
