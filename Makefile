.PHONY: up down logs test

up:
	docker compose up --build

down:
	docker compose down

logs:
	docker compose logs -f

test:
	npm run lint
	npm test
	npm run test:e2e
