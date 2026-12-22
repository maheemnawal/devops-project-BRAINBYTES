# Dockerfile — first attempt (maryam-1173, 23-ntu-cs-1173)
FROM node:24
WORKDIR /app
COPY . .
RUN npm ci
RUN mkdir -p out && for f in src/*.md; do \
      node tools/build.js "$f" "out/$(basename "$f" .md).html"; \
    done
CMD ["node", "tools/server.js"]
