# syntax=docker/dockerfile:1
FROM rust:1.85-slim-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
# Cargo needs at least one target to parse the manifest, even for `fetch`.
RUN mkdir -p src && echo 'fn main() {}' > src/main.rs \
    && cargo fetch --locked \
    && rm -rf src
COPY . .
RUN cargo build --release --locked

FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /src/target/release/zarx-matching-engine /usr/local/bin/engine
RUN chmod 0755 /usr/local/bin/engine
USER 10001:10001
EXPOSE 8081
ENTRYPOINT ["/usr/local/bin/engine"]
