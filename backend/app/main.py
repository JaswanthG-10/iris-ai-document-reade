from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.core.database import engine, ensure_performance_indexes
from app.core.exceptions import DocuMindException, ProviderException
from app.core.http_client import close_http_client
from app.core.logging import logger, setup_logging
from app.models.base import Base

setup_logging()


INSECURE_DEFAULT_SECRET_KEYS = {
    "",
    "supersecretkey_change_me_in_production",
    "replace_with_a_strong_random_secret_key",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting Iris AI Platform (environment=%s)...", settings.ENVIRONMENT)

    if settings.SECRET_KEY.strip() in INSECURE_DEFAULT_SECRET_KEYS:
        if settings.is_production:
            raise RuntimeError(
                "FATAL: Refusing to start in production with a default or empty SECRET_KEY. "
                "Set a strong SECRET_KEY environment variable."
            )
        logger.warning(
            "SECURITY WARNING: Using default SECRET_KEY. Set a strong SECRET_KEY environment variable in production."
        )
    if settings.DATABASE_URL.startswith("sqlite:////tmp") or str(settings.UPLOAD_DIR).startswith("/tmp"):
        logger.warning(
            "PERSISTENCE WARNING: Ephemeral /tmp storage detected. Configure external PostgreSQL (DATABASE_URL) "
            "and persistent vector/object storage for production deployments."
        )

    try:
        Base.metadata.create_all(bind=engine)
        ensure_performance_indexes(engine)
        logger.info("Database tables and indexes initialized successfully.")
    except Exception as exc:
        logger.exception("Database initialization failed (%s)", type(exc).__name__)

    yield

    close_http_client()
    logger.info("Stopping Iris AI Platform...")


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Intelligent Document Understanding and Retrieval API Platform",
    version="1.0.0",
    lifespan=lifespan,
)

allowed_origins = [
    origin.strip()
    for origin in settings.CORS_ORIGINS.split(",")
    if origin.strip() and origin.strip() != "*"
]

configured_origin_regex = settings.CORS_ORIGIN_REGEX.strip() or None
if settings.is_production:
    cors_origin_regex = configured_origin_regex
else:
    cors_origin_regex = (
        configured_origin_regex or r"https?://(localhost|127\.0\.0\.1)(:\d+)?"
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=cors_origin_regex,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)


def _sanitize_loc(loc) -> list:
    if not isinstance(loc, (list, tuple)):
        return []
    return [
        part if isinstance(part, (str, int)) else str(type(part).__name__)
        for part in loc
    ]


def sanitize_error_details(errors) -> list[dict]:
    """Extracts only safe validation metadata, stripping raw inputs and context."""
    sanitized = []
    for err in errors:
        raw_input = err.get("input") if isinstance(err, dict) else None
        msg = str(err.get("msg", "Invalid value.")) if isinstance(err, dict) else "Invalid value."

        # Redact any non-trivial string input if a validator echoed it into msg.
        if isinstance(raw_input, str) and len(raw_input) >= 4 and raw_input in msg:
            msg = msg.replace(raw_input, "[REDACTED]")

        safe_entry = {
            "loc": _sanitize_loc(err.get("loc")) if isinstance(err, dict) else [],
            "type": str(err.get("type", "validation_error")) if isinstance(err, dict) else "validation_error",
            "msg": msg,
        }
        sanitized.append(safe_entry)
    return sanitized


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    request: Request,
    exc: RequestValidationError,
):
    sanitized_details = sanitize_error_details(exc.errors())
    logger.warning(
        "Validation error on %s %s: %s",
        request.method,
        request.url.path,
        sanitized_details,
    )

    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": "Invalid request payload or parameters.",
            "details": sanitized_details,
        },
    )


@app.exception_handler(DocuMindException)
async def documind_exception_handler(
    request: Request,
    exc: DocuMindException,
):
    logger.warning(
        "Application error on %s: %s",
        request.url.path,
        exc.message,
    )

    payload = {"error": exc.message}
    if isinstance(exc, ProviderException):
        payload["provider"] = exc.provider

    return JSONResponse(
        status_code=exc.status_code,
        content=payload,
    )


@app.exception_handler(Exception)
async def generic_exception_handler(
    request: Request,
    exc: Exception,
):
    logger.exception(
        "Unhandled error on %s %s (%s)",
        request.method,
        request.url.path,
        type(exc).__name__,
    )

    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"error": "Internal server error."},
    )


@app.get("/")
def read_root():
    return {
        "message": "Welcome to Iris AI Platform API",
        "docs_url": "/docs",
        "health_url": "/api/v1/health",
    }


from app.api import auth, chat, documents, health, workflows

app.include_router(
    auth.router,
    prefix=f"{settings.API_V1_STR}/auth",
    tags=["Authentication"],
)

app.include_router(
    health.router,
    prefix=f"{settings.API_V1_STR}/health",
    tags=["Observability"],
)

app.include_router(
    documents.router,
    prefix=f"{settings.API_V1_STR}/documents",
    tags=["Documents"],
)

app.include_router(
    chat.router,
    prefix=f"{settings.API_V1_STR}/chat",
    tags=["Chat"],
)

app.include_router(
    workflows.router,
    prefix=f"{settings.API_V1_STR}/workflows",
    tags=["Multi-Agent Workflows"],
)
