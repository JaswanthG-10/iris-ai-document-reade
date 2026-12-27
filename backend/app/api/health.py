from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.config import settings
from app.extractors.pdf_extractor import OCREngine
from app.services.vector_service import VectorService
from app.workers.celery_app import get_worker_health

router = APIRouter()


@router.get("", status_code=status.HTTP_200_OK)
def check_health(response: Response, db: Session = Depends(get_db)):
    """Comprehensive health check endpoint verifying critical dependencies and configuration."""
    critical_failure = False
    degraded = False

    # 1. Database connectivity
    db_status = "connected"
    try:
        db.execute(text("SELECT 1"))
    except Exception as e:
        critical_failure = True
        db_status = f"unavailable: {str(e)}"

    # 2. Local upload directory write access
    disk_status = "available"
    try:
        settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        test_file_path = settings.UPLOAD_DIR / ".health_check_temp"
        test_file_path.touch(exist_ok=True)
        test_file_path.unlink(missing_ok=True)
    except Exception as e:
        critical_failure = True
        disk_status = f"unavailable: {str(e)}"

    # 3. Vector database (ChromaDB) connectivity (lightweight heartbeat ping)
    vector_health = VectorService.health_check(include_count=False)
    vector_status = vector_health.get("status", "unavailable")
    if vector_status != "connected":
        critical_failure = True

    # 4. Embedding & Generation provider availability
    has_gemini_key = bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())
    if has_gemini_key:
        embedding_provider_status = f"configured ({settings.GEMINI_EMBEDDING_MODEL})"
        generation_provider_status = f"configured ({settings.LLM_MODEL_NAME})"
    else:
        degraded = True
        embedding_provider_status = "unavailable (missing GEMINI_API_KEY)"
        generation_provider_status = "unavailable (missing GEMINI_API_KEY)"

    # 5. OCR capability (uses TTL cache to avoid spawning subprocess on every probe)
    ocr_info = OCREngine.get_status()

    # 6. Background workflow worker health (Celery/Redis or local thread mode)
    worker_info = get_worker_health()

    # 7. Local system resources (lazy psutil import)
    try:
        import psutil

        system_info = {
            "cpu_percent": psutil.cpu_percent(),
            "memory_percent": psutil.virtual_memory().percent,
            "disk_percent": psutil.disk_usage(str(settings.UPLOAD_DIR)).percent,
        }
    except Exception:
        system_info = {"error": "Could not retrieve system stats"}

    if critical_failure:
        overall_status = "unhealthy"
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    elif degraded:
        overall_status = "degraded"
        response.status_code = status.HTTP_200_OK
    else:
        overall_status = "healthy"
        response.status_code = status.HTTP_200_OK

    return {
        "status": overall_status,
        "database": db_status,
        "vector_database": vector_status,
        "disk": disk_status,
        "embedding_provider": embedding_provider_status,
        "generation_provider": generation_provider_status,
        "ocr": {
            "enabled": settings.OCR_ENABLED,
            "available": ocr_info["available"],
            "version": ocr_info["version"],
            "reason": ocr_info["reason"],
        },
        "worker": worker_info,
        "system": system_info,
        "config": {
            "embedding_model": settings.EMBEDDING_MODEL_NAME,
            "gemini_embedding_model": settings.GEMINI_EMBEDDING_MODEL,
            "llm_model": settings.LLM_MODEL_NAME,
            "reranking_enabled": settings.RERANKING_ENABLED,
            "reranking_model": settings.RERANK_MODEL_NAME,
            "max_file_size_mb": settings.MAX_FILE_SIZE_MB,
            "max_pdf_pages": settings.MAX_PDF_PAGES,
        },
    }
