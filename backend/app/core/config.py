import os
from pathlib import Path

from dotenv import load_dotenv
from pydantic import BaseModel, Field

load_dotenv()

IS_VERCEL = os.getenv("VERCEL") == "1"

DEFAULT_UPLOAD_DIR = "/tmp/uploads" if IS_VERCEL else "uploads"

DEFAULT_DATABASE_URL = (
    "sqlite:////tmp/documind.db"
    if IS_VERCEL
    else "sqlite:///./documind.db"
)

DEFAULT_CHROMA_DIR = (
    "/tmp/chroma_db"
    if IS_VERCEL
    else "chroma_db"
)


def _env_bool(name: str, default: bool = False) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int) -> int:
    val = os.getenv(name)
    if val is None or not val.strip():
        return default
    try:
        return int(val.strip())
    except ValueError:
        return default


class Settings(BaseModel):
    PROJECT_NAME: str = Field(default_factory=lambda: os.getenv("PROJECT_NAME", "Iris AI"))
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = Field(
        default_factory=lambda: os.getenv(
            "ENVIRONMENT",
            os.getenv("APP_ENV", "production" if IS_VERCEL else "development"),
        )
        .strip()
        .lower()
    )
    DEBUG: bool = Field(default_factory=lambda: _env_bool("DEBUG", False))

    # ---------------------------------------------------------
    # Security & CORS
    # ---------------------------------------------------------
    SECRET_KEY: str = Field(
        default_factory=lambda: os.getenv(
            "SECRET_KEY",
            "supersecretkey_change_me_in_production",
        )
    )
    ALGORITHM: str = Field(default_factory=lambda: os.getenv("ALGORITHM", "HS256"))
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(
        default_factory=lambda: _env_int("ACCESS_TOKEN_EXPIRE_MINUTES", 60 * 24 * 7)
    )
    CORS_ORIGINS: str = Field(
        default_factory=lambda: os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5176,http://127.0.0.1:5176,http://localhost:3000,http://127.0.0.1:3000",
        )
    )
    CORS_ORIGIN_REGEX: str = Field(default_factory=lambda: os.getenv("CORS_ORIGIN_REGEX", ""))

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT in {"prod", "production"}

    # ---------------------------------------------------------
    # Database
    # ---------------------------------------------------------
    DATABASE_URL: str = Field(
        default_factory=lambda: os.getenv(
            "DATABASE_URL",
            DEFAULT_DATABASE_URL,
        )
    )

    # ---------------------------------------------------------
    # File storage & Limits
    # ---------------------------------------------------------
    UPLOAD_DIR: Path = Field(
        default_factory=lambda: Path(
            os.getenv(
                "UPLOAD_DIR",
                DEFAULT_UPLOAD_DIR,
            )
        )
    )
    MAX_FILE_SIZE_MB: int = Field(default_factory=lambda: _env_int("MAX_FILE_SIZE_MB", 20))
    MAX_PDF_PAGES: int = Field(default_factory=lambda: _env_int("MAX_PDF_PAGES", 500))

    # ---------------------------------------------------------
    # OCR Configuration
    # ---------------------------------------------------------
    OCR_ENABLED: bool = Field(default_factory=lambda: _env_bool("OCR_ENABLED", True))
    OCR_MIXED_PAGES: bool = Field(default_factory=lambda: _env_bool("OCR_MIXED_PAGES", True))
    OCR_MIN_TEXT_CHARS: int = Field(default_factory=lambda: _env_int("OCR_MIN_TEXT_CHARS", 20))
    OCR_DPI: int = Field(default_factory=lambda: _env_int("OCR_DPI", 200))
    OCR_TIMEOUT_SECONDS: int = Field(default_factory=lambda: _env_int("OCR_TIMEOUT_SECONDS", 30))
    OCR_MIN_IMAGE_DIM: int = Field(default_factory=lambda: _env_int("OCR_MIN_IMAGE_DIM", 64))
    TESSERACT_CMD: str = Field(default_factory=lambda: os.getenv("TESSERACT_CMD", ""))

    # ---------------------------------------------------------
    # ChromaDB (Local Persistent or Remote HttpClient)
    # ---------------------------------------------------------
    CHROMA_PERSIST_DIR: str = Field(
        default_factory=lambda: os.getenv(
            "CHROMA_PERSIST_DIR",
            DEFAULT_CHROMA_DIR,
        )
    )
    CHROMA_HOST: str = Field(default_factory=lambda: os.getenv("CHROMA_HOST", ""))
    CHROMA_PORT: int = Field(default_factory=lambda: _env_int("CHROMA_PORT", 8000))
    CHROMA_SSL: bool = Field(default_factory=lambda: _env_bool("CHROMA_SSL", False))

    # ---------------------------------------------------------
    # Gemini Embeddings & Reranking
    # ---------------------------------------------------------
    EMBEDDING_MODEL_NAME: str = Field(
        default_factory=lambda: os.getenv(
            "EMBEDDING_MODEL_NAME",
            "text-embedding-004",
        )
    )
    GEMINI_EMBEDDING_MODEL: str = Field(
        default_factory=lambda: os.getenv(
            "GEMINI_EMBEDDING_MODEL",
            "text-embedding-004",
        )
    )
    EMBEDDING_DIMENSIONALITY: int = Field(
        default_factory=lambda: _env_int("EMBEDDING_DIMENSIONALITY", 768)
    )
    RERANKING_ENABLED: bool = Field(default_factory=lambda: _env_bool("RERANKING_ENABLED", False))
    RERANK_MODEL_NAME: str = Field(
        default_factory=lambda: os.getenv(
            "RERANK_MODEL_NAME",
            "gemini-2.0-flash",
        )
    )

    # ---------------------------------------------------------
    # Gemini Generation API & Summarization
    # ---------------------------------------------------------
    GEMINI_API_KEY: str = Field(
        default_factory=lambda: os.getenv(
            "GEMINI_API_KEY",
            "",
        )
    )
    LLM_MODEL_NAME: str = Field(
        default_factory=lambda: os.getenv(
            "LLM_MODEL_NAME",
            "gemini-2.0-flash",
        )
    )
    LLM_TIMEOUT_SECONDS: int = Field(
        default_factory=lambda: _env_int("LLM_TIMEOUT_SECONDS", 30)
    )
    SUMMARIZATION_BATCH_CHARS: int = Field(
        default_factory=lambda: _env_int("SUMMARIZATION_BATCH_CHARS", 12000)
    )
    SUMMARIZATION_MAX_RETRIES: int = Field(
        default_factory=lambda: _env_int("SUMMARIZATION_MAX_RETRIES", 2)
    )

    # ---------------------------------------------------------
    # Durable Background Workflows (Redis + Celery)
    # ---------------------------------------------------------
    REDIS_URL: str = Field(default_factory=lambda: os.getenv("REDIS_URL", ""))
    CELERY_BROKER_URL: str = Field(
        default_factory=lambda: os.getenv("CELERY_BROKER_URL", os.getenv("REDIS_URL", ""))
    )
    CELERY_RESULT_BACKEND: str = Field(
        default_factory=lambda: os.getenv("CELERY_RESULT_BACKEND", os.getenv("REDIS_URL", ""))
    )
    WORKFLOW_EXECUTOR: str = Field(
        default_factory=lambda: (
            os.getenv("WORKFLOW_EXECUTOR", "").strip().lower()
            or (
                "celery"
                if (os.getenv("CELERY_BROKER_URL") or os.getenv("REDIS_URL"))
                else "thread"
            )
        )
    )
    WORKFLOW_TASK_MAX_RETRIES: int = Field(
        default_factory=lambda: _env_int("WORKFLOW_TASK_MAX_RETRIES", 2)
    )
    WORKFLOW_TASK_SOFT_TIME_LIMIT: int = Field(
        default_factory=lambda: _env_int("WORKFLOW_TASK_SOFT_TIME_LIMIT", 240)
    )
    WORKFLOW_TASK_TIME_LIMIT: int = Field(
        default_factory=lambda: _env_int("WORKFLOW_TASK_TIME_LIMIT", 300)
    )

    class Config:
        arbitrary_types_allowed = True


settings = Settings()


# -------------------------------------------------------------
# Ensure required directories exist
# -------------------------------------------------------------

for _dir in (
    settings.UPLOAD_DIR,
    Path(settings.CHROMA_PERSIST_DIR),
):
    try:
        _dir.mkdir(
            parents=True,
            exist_ok=True,
        )
    except OSError:
        pass
