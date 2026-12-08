FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV NPM_CONFIG_REGISTRY=https://registry.npmjs.org/

COPY package.json package-lock.json ./
COPY vendor-packages ./vendor-packages
RUN npm ci --omit=dev --no-audit --no-fund --registry=https://registry.npmjs.org

# npm ci installs the bundled browser assets before the application is copied.
COPY --chown=node:node . .
RUN npm run verify:release

RUN mkdir -p /app/var && chown node:node /app/var
USER node
EXPOSE 8080
CMD ["node", "server.js"]
