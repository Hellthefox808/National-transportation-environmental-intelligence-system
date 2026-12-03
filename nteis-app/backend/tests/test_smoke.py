"""Quick smoke test for FastAPI app."""

from app.main import app

print("FastAPI app loaded successfully")
routes = [r.path for r in app.routes if hasattr(r, "path")]
print(f"Routes: {routes}")
