# Stage 1: Build Frontend (Node Alpine mới nhất)
FROM node:alpine AS ui-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Backend Go (Go Alpine mới nhất, Pure Go không cần CGO)
FROM golang:alpine AS go-builder
ARG VERSION=dev
ARG COMMIT=none
ARG BUILD_DATE=unknown
WORKDIR /app
COPY go.mod go.sum* ./
RUN go mod download
COPY cmd/ ./cmd/
COPY internal/ ./internal/
COPY web/ ./web/
COPY --from=ui-builder /app/web/dist ./web/dist
RUN go mod tidy && \
    CGO_ENABLED=0 GOOS=linux go build \
    -trimpath \
    -ldflags="-s -w -X github.com/boystyle2010/home-os/internal/config.Version=${VERSION} -X github.com/boystyle2010/home-os/internal/config.Commit=${COMMIT} -X github.com/boystyle2010/home-os/internal/config.BuildDate=${BUILD_DATE}" \
    -o /home-os ./cmd/server

# Stage 3: Runtime siêu nhẹ (Alpine mới nhất)
FROM alpine:latest
RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=go-builder /home-os /usr/local/bin/home-os
VOLUME ["/data"]
EXPOSE 8085
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8085/api/health || exit 1
ENTRYPOINT ["/usr/local/bin/home-os"]
