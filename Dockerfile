FROM node:22-slim

# Polish diacritics fonts for PDFKit reports and manual PDF
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-liberation fonts-dejavu-core ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm install --include=dev --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV BASE_PATH=/

EXPOSE 3000

CMD ["node", "server.ts"]
