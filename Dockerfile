FROM node:24.14.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps ./apps
COPY packages ./packages
COPY fixtures ./fixtures
COPY tsconfig.json vitest.config.ts ./
RUN npm ci --ignore-scripts || npm install --ignore-scripts
RUN npm run build

FROM node:24.14.0-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 3000
CMD ["npm", "run", "start"]
