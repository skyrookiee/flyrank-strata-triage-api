                                                      
 
                                                                            
                                                                          
                                                                            
                                                                   
 
                                                                          
                                                                              

                                                                              
                                                                         
                                                           
                                                                           
                                                                              
FROM node:22-bookworm-slim@sha256:5ec23b7c622b00547753bc6ffd78085dd868a68aeb41c8e0a1418f033e13d96d AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY web ./web
COPY tools ./tools
RUN npm run build && npm prune --omit=dev

                                                                              
FROM node:22-bookworm-slim@sha256:5ec23b7c622b00547753bc6ffd78085dd868a68aeb41c8e0a1418f033e13d96d AS runtime

                                                                       
                                                                          
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
       bash \
       ca-certificates \
       postgresql-15 \
       postgresql-client-15 \
       procps \
       util-linux \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PATH="/usr/lib/postgresql/15/bin:${PATH}" \
    PGDATA=/var/lib/postgresql/data \
    PG_SOCKET_DIR=/var/run/postgresql \
    PG_LOG=/var/log/postgresql/strata.log \
    APP_HOME=/app

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package.json ./package.json

                                                                        
                                                                              
COPY src/capabilities/service-runtime/persistence/migrations ./dist/capabilities/service-runtime/persistence/migrations
COPY prompts ./prompts
COPY tools/scrape.mjs ./tools/scrape.mjs

COPY docker/entrypoint.sh /usr/local/bin/strata-entrypoint
RUN chmod 0755 /usr/local/bin/strata-entrypoint \
  && install -d -o postgres -g postgres -m 700 /var/lib/postgresql/data \
  && install -d -o postgres -g postgres -m 2775 /var/run/postgresql \
  && install -d -o postgres -g postgres -m 755 /var/log/postgresql

EXPOSE 3000
VOLUME /var/lib/postgresql/data

                                                                           
                                                                          
                                          
HEALTHCHECK --interval=10s --timeout=3s --retries=5 --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.APP_PORT || 3000) + '/api/v1/health/ready').then(function (r) { process.exit(r.ok ? 0 : 1); }).catch(function () { process.exit(1); })"

                                                                            
                     
USER postgres

ENTRYPOINT ["/usr/local/bin/strata-entrypoint"]
CMD ["npm", "run", "start:prod"]

                                                                              
                                                                             
                                                                           
                                                                     
                                                

FROM runtime AS test

USER root

ENV NODE_ENV=development

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY tsconfig.json tsconfig.build.json tsconfig.evaluation.json ./
COPY tsconfig.live.json tsconfig.measurement.json tsconfig.rematch.json ./
COPY jest.config.js ./
COPY .gitignore .env.example ./
COPY Dockerfile docker-compose.yml .dockerignore ./
COPY docker ./docker
COPY src ./src
COPY test ./test
COPY tools ./tools

                                                                     
                                                                      
RUN install -d -o postgres -g postgres -m 777 /app/tmp

USER postgres

CMD ["npm", "test"]
