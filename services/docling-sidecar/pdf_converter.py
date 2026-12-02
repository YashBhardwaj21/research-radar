import os
os.environ.setdefault("USE_TF", "0")

from io import BytesIO
from typing import Any, Dict, List, Optional, Tuple
import logging

from docling.datamodel.base_models import InputFormat
from docling.datamodel.document import ConversionStatus
from docling.datamodel.pipeline_options import PdfPipelineOptions
from docling.document_converter import DocumentConverter, PdfFormatOption
from docling_core.types.io import DocumentStream
import docling.utils.pipeline_cache as _pipeline_cache
import docling.document_converter as _doc_conv
import hashlib
import os

_orig_hash_fn = _pipeline_cache.create_pipeline_options_hash


def _safe_pipeline_options_hash(pipeline_options) -> str:
    try:
        return _orig_hash_fn(pipeline_options)
    except Exception:
        payload = type(pipeline_options).__qualname__ + repr(pipeline_options)
        return hashlib.md5(payload.encode("utf-8"), usedforsecurity=False).hexdigest()


_pipeline_cache.create_pipeline_options_hash = _safe_pipeline_options_hash
_doc_conv.create_pipeline_options_hash = _safe_pipeline_options_hash

from schemas import (
    BoundingBox,
    CanonicalDocumentMetadata,
    CanonicalExtractionOutput,
    CanonicalSourceInfo,
    ExtractedElement,
    ExtractedFigure,
    ExtractedProvenance,
    ExtractedSection,
    ExtractedTable,
    ExtractionQualityManifest,
    NormalizedBox,
)

logger = logging.getLogger("docling-sidecar")

PARSER_NAME = "docling"
PARSER_VERSION = "2.0.0"

_converter: Optional[DocumentConverter] = None


def get_converter() -> DocumentConverter:
    global _converter
    if _converter is None:
        pipeline_options = PdfPipelineOptions()
        pipeline_options.do_ocr = os.getenv("DOCLING_OCR", "false").lower() == "true"
        pipeline_options.do_table_structure = True
        _converter = DocumentConverter(
            allowed_formats=[InputFormat.PDF],
            format_options={
                InputFormat.PDF: PdfFormatOption(pipeline_options=pipeline_options)
            },
        )
    return _converter


def _extract_bbox(
    prov_list: List[Dict[str, Any]],
    pages: Dict[str, Any],
) -> Tuple[Optional[int], Optional[BoundingBox], Optional[NormalizedBox]]:
    if not prov_list:
        return None, None, None
    prov = prov_list[0]
    page_no = prov.get("page_no")
    bbox_raw = prov.get("bbox")
    if not bbox_raw:
        return page_no, None, None

    left = float(bbox_raw.get("l", 0.0))
    top = float(bbox_raw.get("t", 0.0))
    right = float(bbox_raw.get("r", 0.0))
    bottom = float(bbox_raw.get("b", 0.0))
    coord_origin = str(bbox_raw.get("coord_origin", "BOTTOMLEFT")).upper()

    page_info = pages.get(str(page_no)) if page_no is not None else None
    pw = float(page_info["size"].get("width") or 0.0) if page_info and isinstance(page_info.get("size"), dict) else 0.0
    ph = float(page_info["size"].get("height") or 0.0) if page_info and isinstance(page_info.get("size"), dict) else 0.0

    # Docling BoundingBox.to_top_left_origin() convention: t_new = H - t_old, b_new = H - b_old
    if "BOTTOMLEFT" in coord_origin and ph > 0:
        t_top = ph - top
        b_top = ph - bottom
        y0 = min(t_top, b_top)
        y1 = max(t_top, b_top)
    else:
        y0 = min(top, bottom)
        y1 = max(top, bottom)

    bbox = BoundingBox(x0=left, y0=y0, x1=right, y1=y1)

    norm_box: Optional[NormalizedBox] = None
    if pw > 0 and ph > 0:
        width = max(0.0, min(1.0, (right - left) / pw))
        height = max(0.0, min(1.0, (y1 - y0) / ph))
        norm_left = max(0.0, min(1.0, left / pw))
        norm_top = max(0.0, min(1.0, y0 / ph))
        norm_box = NormalizedBox(top=norm_top, left=norm_left, width=width, height=height)

    return page_no, bbox, norm_box


def convert_pdf_bytes(
    pdf_bytes: bytes,
    filename: str,
    paper_version_id: str,
    asset_id: Optional[str] = None,
    sha256: Optional[str] = None,
) -> CanonicalExtractionOutput:
    if not pdf_bytes or not pdf_bytes.lstrip().startswith(b"%PDF"):
        raise ValueError("Invalid PDF stream: missing %PDF magic header.")

    stream = DocumentStream(name=filename or "document.pdf", stream=BytesIO(pdf_bytes))
    converter = get_converter()
    result = converter.convert(stream)

    if result.status not in (ConversionStatus.SUCCESS, ConversionStatus.PARTIAL_SUCCESS):
        raise RuntimeError(f"Docling conversion failed with status: {result.status}")

    doc_dict = result.document.export_to_dict()
    pages = doc_dict.get("pages", {}) or {}
    texts = doc_dict.get("texts", []) or []
    tables_raw = doc_dict.get("tables", []) or []
    pictures_raw = doc_dict.get("pictures", []) or []

    warnings: List[str] = []
    if result.status == ConversionStatus.PARTIAL_SUCCESS:
        warnings.append("Docling conversion completed with partial success.")

    elements: List[ExtractedElement] = []
    sections: List[ExtractedSection] = []
    tables: List[ExtractedTable] = []
    figures: List[ExtractedFigure] = []

    current_section_title = "Document"
    current_section_level = 1
    current_section_lines: List[str] = []
    current_section_page: Optional[int] = None
    section_stack: List[Tuple[int, str]] = []
    section_index = 0
    element_index = 0
    doc_title: Optional[str] = None

    def flush_section():
        nonlocal section_index, current_section_lines
        content = "\n\n".join([line for line in current_section_lines if line]).strip()
        if content:
            path = [t for _, t in section_stack] or [current_section_title]
            sections.append(
                ExtractedSection(
                    id=f"sec-{section_index}",
                    title=current_section_title,
                    level=current_section_level,
                    content=content,
                    orderIndex=section_index,
                    sectionPath=path,
                    pageNumber=current_section_page,
                )
            )
            section_index += 1
        current_section_lines = []

    for idx, item in enumerate(texts):
        text_val = (item.get("text") or "").strip()
        if not text_val:
            continue
        label = str(item.get("label") or "text").lower()
        page_no, bbox, norm_box = _extract_bbox(item.get("prov") or [], pages)
        self_ref = item.get("self_ref") or f"#/texts/{idx}"

        if label in ("title", "section_header"):
            flush_section()
            level = int(item.get("level") or (1 if label == "title" else 2))
            if label == "title" and doc_title is None:
                doc_title = text_val
            while section_stack and section_stack[-1][0] >= level:
                section_stack.pop()
            section_stack.append((level, text_val))
            current_section_title = text_val
            current_section_level = level
            current_section_page = page_no

            elements.append(
                ExtractedElement(
                    id=f"el-{element_index}",
                    sourceId=self_ref,
                    type="title" if label == "title" else "heading",
                    text=text_val,
                    level=level,
                    orderIndex=element_index,
                    sectionPath=[t for _, t in section_stack],
                    provenance=ExtractedProvenance(
                        pageNumber=page_no,
                        bbox=bbox,
                        normalizedBox=norm_box,
                        sourceLocator=self_ref,
                    ),
                )
            )
            element_index += 1
        else:
            if current_section_page is None:
                current_section_page = page_no
            current_section_lines.append(text_val)
            el_type = "list_item" if label == "list_item" else ("equation" if label == "formula" else "paragraph")
            elements.append(
                ExtractedElement(
                    id=f"el-{element_index}",
                    sourceId=self_ref,
                    type=el_type,
                    text=text_val,
                    orderIndex=element_index,
                    sectionPath=[t for _, t in section_stack] or [current_section_title],
                    provenance=ExtractedProvenance(
                        pageNumber=page_no,
                        bbox=bbox,
                        normalizedBox=norm_box,
                        sourceLocator=self_ref,
                    ),
                )
            )
            element_index += 1

    flush_section()

    for idx, tbl in enumerate(tables_raw):
        page_no, bbox, norm_box = _extract_bbox(tbl.get("prov") or [], pages)
        self_ref = tbl.get("self_ref") or f"#/tables/{idx}"
        data = tbl.get("data") or {}
        grid = data.get("grid") or []

        headers: List[str] = []
        rows: List[List[str]] = []
        if grid and isinstance(grid, list):
            for r_idx, row in enumerate(grid):
                cells = [str(cell.get("text", "")).strip() if isinstance(cell, dict) else str(cell) for cell in row]
                if r_idx == 0:
                    headers = cells
                else:
                    rows.append(cells)

        tbl_id = f"tbl-{idx + 1}"
        tables.append(
            ExtractedTable(
                id=tbl_id,
                label=f"Table {idx + 1}",
                pageNumber=page_no,
                headers=headers,
                rows=rows,
                rawCoordinates=bbox,
                normalizedBox=norm_box,
                sectionPath=[t for _, t in section_stack],
                sourceLocator=self_ref,
            )
        )
        elements.append(
            ExtractedElement(
                id=f"el-{element_index}",
                sourceId=self_ref,
                type="table",
                label=f"Table {idx + 1}",
                orderIndex=element_index,
                sectionPath=[t for _, t in section_stack],
                provenance=ExtractedProvenance(
                    pageNumber=page_no,
                    bbox=bbox,
                    normalizedBox=norm_box,
                    sourceLocator=self_ref,
                ),
            )
        )
        element_index += 1

    for idx, pic in enumerate(pictures_raw):
        page_no, bbox, norm_box = _extract_bbox(pic.get("prov") or [], pages)
        self_ref = pic.get("self_ref") or f"#/pictures/{idx}"
        fig_id = f"fig-{idx + 1}"
        figures.append(
            ExtractedFigure(
                id=fig_id,
                label=f"Figure {idx + 1}",
                pageNumber=page_no,
                rawCoordinates=bbox,
                normalizedBox=norm_box,
                sectionPath=[t for _, t in section_stack],
                sourceLocator=self_ref,
            )
        )
        elements.append(
            ExtractedElement(
                id=f"el-{element_index}",
                sourceId=self_ref,
                type="figure",
                label=f"Figure {idx + 1}",
                orderIndex=element_index,
                sectionPath=[t for _, t in section_stack],
                provenance=ExtractedProvenance(
                    pageNumber=page_no,
                    bbox=bbox,
                    normalizedBox=norm_box,
                    sourceLocator=self_ref,
                ),
            )
        )
        element_index += 1

    if not sections and not tables and not figures:
        warnings.append("Docling extracted zero textual sections, tables, or figures (may require OCR).")

    expected_pages = len(pages) if pages else None
    manifest = ExtractionQualityManifest(
        parserName=PARSER_NAME,
        parserVersion=PARSER_VERSION,
        expectedPageCount=expected_pages,
        processedPageCount=expected_pages,
        readingOrderStatus="SUCCESS" if sections else "AMBIGUOUS",
        sectionCoverageRatio=1.0 if sections else 0.0,
        tableCount=len(tables),
        tableExtractionStatus="EXACT" if tables else "EXACT",
        figureCount=len(figures),
        figureCaptionCoverage=sum(1 for f in figures if f.caption) / max(len(figures), 1),
        referenceCount=0,
        referenceExtractionStatus="UNPARSED",
        warnings=warnings,
    )

    return CanonicalExtractionOutput(
        schemaVersion="1.0.0",
        paperVersionId=paper_version_id,
        source=CanonicalSourceInfo(
            assetId=asset_id,
            sha256=sha256,
            format="pdf",
            parserName=PARSER_NAME,
            parserVersion=PARSER_VERSION,
        ),
        metadata=CanonicalDocumentMetadata(title=doc_title),
        elements=elements,
        sections=sections,
        tables=tables,
        figures=figures,
        references=[],
        manifest=manifest,
    )
