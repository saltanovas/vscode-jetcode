RENDERER := extensions/workbench/renderer
LOADED := $(HOME)/.local/share/jetcode/renderer

.DEFAULT_GOAL := help
.PHONY: help install build test format

help:
	@awk -F ':.*## ' '/^[a-z]+:.*## / { printf "make %-9s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

install: node_modules/.package-lock.json ## Build and install into VS Code, then print what to do next
	npm run install:local
	@echo
	@if cmp -s $(RENDERER)/custom.css "$(LOADED)/custom.css" && cmp -s $(RENDERER)/custom.js "$(LOADED)/custom.js"; then \
		echo "Next: run 'Developer: Reload Window' in VS Code."; \
	else \
		echo "Next: 1. Restart VS Code."; \
		echo "      2. Run 'Reload Custom CSS and JS'."; \
		echo "      3. Restart VS Code again."; \
	fi

build: node_modules/.package-lock.json
	npm run build

test: node_modules/.package-lock.json
	npm test

format: node_modules/.package-lock.json
	npx prettier --write .

# Installs dependencies only when they have changed.
node_modules/.package-lock.json: package.json package-lock.json $(wildcard extensions/*/package.json)
	npm install
	@touch $@
