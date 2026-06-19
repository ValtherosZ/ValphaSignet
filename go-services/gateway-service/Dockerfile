# syntax=docker/dockerfile:1
# ---- Build stage ----
FROM golang:1.22-alpine AS builder
WORKDIR /src

# go.sum is generated at build time (GOFLAGS=-mod=mod) so the module can build
# straight from source without a committed go.sum.
ENV GOFLAGS=-mod=mod

COPY go.mod ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/gateway-service ./cmd/server

# ---- Runtime stage ----
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=builder /out/gateway-service /app/gateway-service

# Cloud Run injects PORT automatically; the app reads it (config.go).
ENV PORT=8788
EXPOSE 8788

# distroless has no shell/curl — rely on Cloud Run TCP health probes.
USER nonroot:nonroot
ENTRYPOINT ["/app/gateway-service"]
