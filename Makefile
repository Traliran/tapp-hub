BINARY := tapp-hub
VERSION ?= dev
LDFLAGS := -s -w -X main.version=$(VERSION)

.PHONY: all build build-amd64 build-arm64 run vet clean

all: build-amd64 build-arm64

build-amd64:
	CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags "$(LDFLAGS)" -o dist/tapp-hub-linux-amd64 .

build-arm64:
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -ldflags "$(LDFLAGS)" -o dist/tapp-hub-linux-arm64 .

build: build-amd64

run:
	go run . -listen :8080 -config ./config.example.json

vet:
	go vet ./...

clean:
	rm -rf dist
