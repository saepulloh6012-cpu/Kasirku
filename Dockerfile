FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build

FROM rust:1.89-slim-bookworm AS build
WORKDIR /src
COPY --from=web /web/dist ./web/dist
COPY backend ./backend
RUN cargo build --release --locked --manifest-path backend/Cargo.toml

FROM debian:bookworm-slim
COPY --from=build /src/backend/target/release/kasirku-server /usr/local/bin/
USER nobody
ENV BIND_ADDR=0.0.0.0:8080
EXPOSE 8080
CMD ["kasirku-server"]
