# Dashboard de Escalações – Movidesk
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/app/dados IN_CONTAINER=1 PORT=3000
COPY package.json server.js auth.js sla.js carregar-env.js mock.js feriados.json testar-conexao.js redefinir-admin.js ./
COPY public ./public
RUN mkdir -p /app/dados && chown node:node /app/dados
VOLUME /app/dados
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/saude').then(()=>process.exit(0),()=>process.exit(1))"
CMD ["node", "server.js"]
