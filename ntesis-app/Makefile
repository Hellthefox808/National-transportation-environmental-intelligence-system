# NTEIS Makefile
# Common development commands

.PHONY: help build test lint format clean deploy-all deploy-staging deploy-prod

help:
	@echo "NTEIS Development Commands"
	@echo "========================"
	@echo "  make build          - Build all Docker images"
	@echo "  make up             - Start all services (docker compose)"
	@echo "  make down           - Stop all services"
	@echo "  make test           - Run all tests"
	@echo "  make test-backend   - Run backend tests"
	@echo "  make test-frontend  - Run frontend tests"
	@echo "  make lint           - Run all linters"
	@echo "  make format         - Format all code"
	@echo "  make typecheck      - Run type checking"
	@echo "  make security       - Run security scans"
	@echo "  make clean          - Clean build artifacts"
	@echo "  make deploy-staging - Deploy to staging"
	@echo "  make deploy-prod    - Deploy to production (requires approval)"

build:
	docker compose build

up:
	docker compose up -d

down:
	docker compose down

test-backend:
	cd backend && pytest tests/ -v

test-frontend:
	cd frontend && npm test

test: test-backend test-frontend

lint:
	cd backend && flake8 app/ --max-line-length=100
	cd frontend && npm run lint

format:
	cd backend && black app/
	cd frontend && npm run format

typecheck:
	cd backend && mypy app/ --ignore-missing-imports
	cd frontend && npm run typecheck

security:
	cd backend && bandit -r app/ -f json -o bandit-report.json || true
	cd backend && safety check --file requirements.txt || true
	cd frontend && npm audit --audit-level=moderate || true

clean:
	docker compose down -v
	rm -rf backend/.pytest_cache frontend/.next coverage .nyc_output

deploy-staging:
	@echo "Deploying to staging..."
	@echo "Requires environment protection approval"

deploy-prod:
	@echo "Deploying to production..."
	@echo "Requires manual approval and release sign-off"
