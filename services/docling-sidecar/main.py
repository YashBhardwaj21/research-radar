"""
Research Radar - Docling Document Processing Sidecar
Isolated Python microservice that extracts text structure, tables, and figures from PDFs.
Accepts bounded file uploads only (no arbitrary host paths or external URLs).
"""

import asyncio
import logging
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from pdf_converter import PARSER_NAME, PARSER_VERSION, convert_pdf_bytes
from schemas import CanonicalExtractionOutput

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("docling-sidecar")

MAX_FILE_BYTES = 60 * 1024 * 1024  # 60 MB
MAX_CONCURRENT_PARSES = 2
_parse_semaphore = asyncio.Semaphore(MAX_CONCURRENT_PARSES)

app = FastAPI(title="Docling Document Processing Sidecar", version=PARSER_VERSION)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "docling-sidecar",
        "parserName": PARSER_NAME,
        "parserVersion": PARSER_VERSION,
    }


@app.post("/parse", response_model=CanonicalExtractionOutput)
async def parse_pdf(
    file: UploadFile = File(...),
    paperVersionId: str = Form(...),
    assetId: Optional[str] = Form(None),
    sha256: Optional[str] = Form(None),
):
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Empty PDF upload.")
    if len(pdf_bytes) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail=f"PDF exceeds maximum size of {MAX_FILE_BYTES} bytes.")

    logger.info(
        f"Parsing uploaded PDF ({len(pdf_bytes)} bytes) for version={paperVersionId}, asset={assetId}"
    )

    async with _parse_semaphore:
        try:
            output = await run_in_threadpool(
                convert_pdf_bytes,
                pdf_bytes,
                file.filename or "document.pdf",
                paperVersionId,
                assetId,
                sha256,
            )
            return output
        except ValueError as ve:
            raise HTTPException(status_code=400, detail=str(ve))
        except Exception as exc:
            logger.exception("Docling PDF conversion failed")
            raise HTTPException(status_code=500, detail=f"Docling conversion error: {exc}")
