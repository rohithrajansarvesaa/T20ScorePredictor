# IPL Score Predictor — convenience targets
# Usage: make features  /  make train  /  make predict  /  make backend  /  make frontend

LIBOMP := /Library/Frameworks/Python.framework/Versions/3.14/lib/python3.14/site-packages/sklearn/.dylibs
DYLD   := DYLD_LIBRARY_PATH=$(LIBOMP)

.PHONY: features train predict pipeline backend frontend

# ── ML pipeline ──────────────────────────────────────────────────────────────
features:
	python3 backend/features.py

train:
	$(DYLD) python3 backend/train.py

predict:
	$(DYLD) python3 backend/predict.py

pipeline: features train predict

# ── Servers ───────────────────────────────────────────────────────────────────
backend:
	$(DYLD) uvicorn backend.main:app --reload --port 8000

frontend:
	cd frontend && PATH="/Users/rohithsarvesaa/local/node/bin:$$PATH" npm run dev
