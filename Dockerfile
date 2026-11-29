# One-service image for hosting (Render). Local judging uses docker-compose.yml instead.
FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm install --omit=dev
COPY backend/ .
COPY --from=web /web/dist ./public
ENV PORT=10000
EXPOSE 10000
CMD ["node", "server.js"]
