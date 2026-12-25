import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from .api import admin, auth, coach, library, plan, progress
from .config import get_settings
from .deps import Db

logging.basicConfig(level=logging.INFO)
settings = get_settings()

app = FastAPI(
    title="FitPlan API",
    version="3.0.0",
    docs_url=None if settings.is_production else "/api/docs",
    openapi_url=None if settings.is_production else "/api/openapi.json",
    redoc_url=None,
)

CSP = "; ".join([
    "default-src 'self'", "img-src 'self' data: blob:", "style-src 'self' 'unsafe-inline'", "script-src 'self'",
    "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
])


@app.middleware("http")
async def guard(request: Request, call_next):
    is_api = request.url.path.startswith("/api/")
    # A page on another site cannot add this header without a CORS preflight, which is
    # never granted, so it cannot act through a visitor's cookie (CSRF).
    if is_api and request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("x-fitplan") != "1":
        response = JSONResponse({"detail": "This request didn't come from FitPlan."}, 403)
    else:
        response = await call_next(request)

    headers = response.headers
    headers["X-Content-Type-Options"] = "nosniff"
    headers["Referrer-Policy"] = "same-origin"
    headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    headers["Cross-Origin-Opener-Policy"] = "same-origin"
    if not request.url.path.startswith("/api/docs"):
        headers["Content-Security-Policy"] = CSP
    if settings.is_production:
        headers["Strict-Transport-Security"] = "max-age=31536000"
    if is_api:
        headers["Cache-Control"] = "no-store"
    elif request.url.path.startswith("/assets/") and response.status_code == 200:
        headers["Cache-Control"] = "public, max-age=31536000, immutable"  # file names carry a hash
    else:
        headers["Cache-Control"] = "no-cache"
    return response


@app.exception_handler(RequestValidationError)
async def explain_validation(_: Request, error: RequestValidationError):
    """Return one readable sentence plus a message per field, never the submitted values."""
    fields = {}
    for item in error.errors():
        name = str(item["loc"][-1]) if item["loc"] else "request"
        fields.setdefault(name, item["msg"].removeprefix("Value error, "))
    name, message = next(iter(fields.items()))
    return JSONResponse({"detail": f"{name.replace('_', ' ').capitalize()}: {message}", "fields": fields}, 422)


for module in (auth, library, plan, progress, coach, admin):
    app.include_router(module.router, prefix="/api")


@app.get("/api/health", tags=["system"])
def health(db: Db):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def unknown_api(path: str):
    raise HTTPException(404, "There is nothing at this address.")


def serve_frontend(dist: Path) -> None:
    """In production one process serves both the API and the built React app."""
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")
    root_files = {p.name: p for p in dist.iterdir() if p.is_file()}

    @app.get("/{path:path}", include_in_schema=False)
    def page(path: str):
        return FileResponse(root_files.get(path, dist / "index.html"))


if (settings.frontend_dist / "index.html").is_file():
    serve_frontend(settings.frontend_dist)
