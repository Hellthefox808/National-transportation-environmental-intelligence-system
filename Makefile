.PHONY: help lint test backend-test frontend-test tf-validate docker-up

help:
	@echo "NTEIS targets: lint, test, backend-test, frontend-test, tf-validate, docker-up"

lint:
	cd nteis-app/backend && flake8 app/ tests/ --max-line-length=100 --extend-ignore=E203,W503
	cd nteis-app/frontend && npm run typecheck && npm run lint

backend-test:
	cd nteis-app/backend && python -m tests.test_smoke && python -m tests.test_verification && python -m pytest tests/ -v -p no:cacheprovider
	cd ntesis-app && python -m pytest backend/tests/ -q -o addopts="" -p no:cacheprovider -W default
	cd ntesis-app && python -m pytest tests/ -q -o addopts="" -p no:cacheprovider -W default

frontend-test:
	cd nteis-app/frontend && npm test && npm audit --audit-level=high && npm run build

test: backend-test frontend-test

tf-validate:
	terraform -chdir=nteis-app/infra/terraform fmt -check -recursive -diff
	terraform -chdir=nteis-app/infra/terraform init -backend=false
	terraform -chdir=nteis-app/infra/terraform validate

docker-up:
	cd nteis-app && docker compose up --build
