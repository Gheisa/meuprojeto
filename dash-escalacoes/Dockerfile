FROM node:20-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production DATA_DIR=/app/dados
RUN mkdir -p /app/dados && chown node:node /app/dados
VOLUME /app/dados
EXPOSE 3000
USER node
CMD ["node", "server.js"]
