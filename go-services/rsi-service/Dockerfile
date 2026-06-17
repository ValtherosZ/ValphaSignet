# syntax=docker/dockerfile:1
# ---- Build stage ----
FROM golang:1.22-alpine AS builder
WORKDIR /src

# Cache deps first.
COPY go.mod ./
RUN go mod download

COPY . .
# Static-ish build for a scratch/distroless runtime.
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/rsi-service ./cmd/server

# ---- Runtime stage ----
FROM gcr.io/distroless/static-debian12:nonroot
WORKDIR /app
COPY --from=builder /out/rsi-service /app/rsi-service

ENV PORT=8787
EXPOSE 8787

# Health probe (requires wget/curl in base; distroless has none, so rely on TCP probe instead).
USER nonroot:nonroot
ENTRYPOINT ["/app/rsi-service"]
