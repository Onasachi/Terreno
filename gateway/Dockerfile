# Build context: the repository root.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY gateway/package.json gateway/
COPY web/package.json web/
RUN npm ci --workspace gateway --omit=dev
COPY gateway gateway
WORKDIR /app/gateway
USER node
EXPOSE 8787
CMD ["npx", "tsx", "src/server.ts"]
