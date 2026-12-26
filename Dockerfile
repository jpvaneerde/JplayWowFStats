# Builds the engine to WebAssembly and serves web/ with nginx.
FROM rust:1-slim-bookworm AS engine
WORKDIR /src
RUN rustup target add wasm32-unknown-unknown
COPY Cargo.toml Cargo.lock build.rs ./
COPY src ./src
COPY data ./data
COPY builds ./builds
RUN cargo build --locked --profile dist --lib --target wasm32-unknown-unknown

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY web /usr/share/nginx/html
COPY LICENSE NOTICE /usr/share/nginx/html/
COPY --from=engine /src/target/wasm32-unknown-unknown/dist/forever_sim.wasm /usr/share/nginx/html/fsim.wasm
EXPOSE 8080
